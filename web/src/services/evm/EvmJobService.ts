import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  formatUnits,
  http,
  keccak256,
  parseAbi,
  stringToBytes,
  type Address,
  type Chain,
  type Hex,
} from "viem";
import type { JobService } from "@/services/JobService";
import type {
  AuditEvent,
  CreateJobInput,
  DeliverInput,
  Job,
  Lane,
  Outcome,
  Status,
  SubmitProofInput,
} from "@/services/types";
import type { EvmWalletSigner } from "@/services/evm/evmRuntime";
import {
  fetchJobMetadata,
  generateProofApi,
  hydrateJobWithMetadata,
  saveJobMetadata,
  triggerJuryApi,
} from "@/lib/evidenceClient";
import { isValidAppealReason } from "@/lib/juryEvaluator";

export const DEFAULT_ARC_ESCROW_ADDRESS = (process.env.NEXT_PUBLIC_ARC_ESCROW_ADDRESS ||
  "0x0000000000000000000000000000000000000000") as Address;

export const DEFAULT_ARC_USDC_ADDRESS = (process.env.NEXT_PUBLIC_ARC_USDC_ADDRESS ||
  "0x3600000000000000000000000000000000000000") as Address;

export function getArcEscrowAddress(chainId: number): Address {
  if (chainId === 31337) {
    return (process.env.NEXT_PUBLIC_ARC_LOCAL_ESCROW_ADDRESS ||
      DEFAULT_ARC_ESCROW_ADDRESS) as Address;
  }
  return (process.env.NEXT_PUBLIC_ARC_TESTNET_ESCROW_ADDRESS ||
    DEFAULT_ARC_ESCROW_ADDRESS) as Address;
}

export function getArcUsdcAddress(chainId: number): Address {
  if (chainId === 31337) {
    return (process.env.NEXT_PUBLIC_ARC_LOCAL_USDC_ADDRESS ||
      DEFAULT_ARC_USDC_ADDRESS) as Address;
  }
  return (process.env.NEXT_PUBLIC_ARC_TESTNET_USDC_ADDRESS ||
    DEFAULT_ARC_USDC_ADDRESS) as Address;
}

export const arcTestnetChain: Chain = defineChain({
  id: 5042002,
  name: "Arc Testnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: {
    default: { http: [process.env.NEXT_PUBLIC_ARC_RPC_URL || "https://rpc.testnet.arc.io"] },
  },
});

export const arcLocalChain: Chain = defineChain({
  id: 31337,
  name: "Arc Anvil",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.NEXT_PUBLIC_ARC_LOCAL_RPC_URL || "http://127.0.0.1:8545"],
    },
  },
});

const JURY_ESCROW_ABI = parseAbi([
  "function nextJobId() view returns (uint256)",
  "function usdc() view returns (address)",
  "function arbiter() view returns (address)",
  "function getJob(uint256 jobId) view returns ((address client, address provider, uint256 amount, bytes32 specHash, uint64 deliverBy, uint64 reviewWindow, uint64 deliveredAt, uint64 proofWindow, bytes32 deliverableHash, bytes32 labelsCommitment, bytes32 predictionsCommitment, uint16 thresholdBps, uint8 lane, uint8 status, uint8 round, bytes32 evidenceRoot, uint8 ruling, bool hasRuling, uint64 roundFinalizedAt, uint256 appealBondAmount, address appealBondPayer, uint8 appealBaselineRuling))",
  "function getRoundState(uint256 jobId, uint8 round) view returns ((uint64 commitDeadline, uint64 revealDeadline, uint8 commitCount, uint8 revealCount, uint8[3] votes))",
  "function createJob(address provider, uint256 amount, bytes32 specHash, uint64 deliverBy, uint64 reviewWindow, uint64 proofWindow, uint8 lane, bytes32 labelsCommitment, uint16 thresholdBps) returns (uint256)",
  "function fund(uint256 jobId)",
  "function deliver(uint256 jobId, bytes32 deliverableHash, bytes32 predictionsCommitment)",
  "function approve(uint256 jobId)",
  "function autoRelease(uint256 jobId)",
  "function dispute(uint256 jobId, bytes32 evidenceRoot)",
  "function submitCheckProof(uint256 jobId, bytes proof, bytes32[] publicInputs)",
  "function finalizeRound(uint256 jobId)",
  "function appeal(uint256 jobId)",
  "function arbiterRule(uint256 jobId, uint8 outcome)",
]);

const ERC20_ABI = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
]);

const ZERO_BYTES32: Hex =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

function toBytes32Hex(input?: string): Hex {
  if (!input) return ZERO_BYTES32;
  if (/^0x[0-9a-fA-F]{64}$/.test(input)) return input as Hex;
  return keccak256(stringToBytes(input));
}

function mapStatus(code: number): Status {
  const list: Status[] = ["Created", "Funded", "Delivered", "Disputed", "Revealing", "Settled"];
  return list[code] ?? "Created";
}

function mapOutcome(code: number): Outcome {
  const list: Outcome[] = ["PayProvider", "RefundClient", "Split"];
  return list[code] ?? "Split";
}

export class EvmJobService implements JobService {
  private chain: Chain;
  private escrowAddress: Address;
  private usdcAddress: Address;
  private getWallet: () => EvmWalletSigner | null;

  constructor(options: {
    chain: Chain;
    escrowAddress?: Address;
    usdcAddress?: Address;
    getWallet: () => EvmWalletSigner | null;
  }) {
    this.chain = options.chain;
    this.escrowAddress = options.escrowAddress ?? getArcEscrowAddress(options.chain.id);
    this.usdcAddress = options.usdcAddress ?? getArcUsdcAddress(options.chain.id);
    this.getWallet = options.getWallet;
  }

  private getPublicClient() {
    return createPublicClient({
      chain: this.chain,
      transport: http(this.chain.rpcUrls.default.http[0]),
    });
  }

  private requireDeployedContract(): Address {
    if (this.escrowAddress === "0x0000000000000000000000000000000000000000") {
      const envHint =
        this.chain.id === 31337
          ? "NEXT_PUBLIC_ARC_LOCAL_ESCROW_ADDRESS"
          : "NEXT_PUBLIC_ARC_TESTNET_ESCROW_ADDRESS";
      throw new Error(
        `${envHint} (or NEXT_PUBLIC_ARC_ESCROW_ADDRESS) is not configured for ${this.chain.name}. Set it in web/.env.local.`
      );
    }
    return this.escrowAddress;
  }

  private requireWalletClient() {
    const signer = this.getWallet();
    if (!signer) {
      throw new Error("Connect MetaMask to sign this EVM transaction.");
    }
    if (signer.chainId !== null && signer.chainId !== this.chain.id) {
      throw new Error(
        `MetaMask is on chain ${signer.chainId}. Switch MetaMask to ${this.chain.name} (${this.chain.id}).`
      );
    }
    const walletClient = createWalletClient({
      account: signer.address,
      chain: this.chain,
      transport: custom(signer.provider),
    });
    return { address: signer.address, walletClient };
  }

  private parseJobId(jobIdStr: string): bigint {
    const clean = jobIdStr.replace(/^arc-/, "");
    if (!/^\d+$/.test(clean)) {
      throw new Error(`Invalid Arc job ID "${jobIdStr}".`);
    }
    return BigInt(clean);
  }

  private metaKey(jobId: string | bigint): string {
    const num = typeof jobId === "bigint" ? jobId.toString() : this.parseJobId(jobId).toString();
    return `arc-${this.chain.id}:${num}`;
  }

  async getUsdcBalance(owner: Address): Promise<bigint> {
    const client = this.getPublicClient();
    const raw = await client.readContract({
      address: this.usdcAddress,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [owner],
    });
    return raw;
  }

  async getNativeBalanceFormatted(owner: Address): Promise<string> {
    const client = this.getPublicClient();
    const bal = await client.getBalance({ address: owner });
    return Number(formatUnits(bal, 18)).toFixed(3);
  }

  private async ensureAllowance(required: bigint): Promise<void> {
    if (required <= 0n) return;
    const escrow = this.requireDeployedContract();
    const { address, walletClient } = this.requireWalletClient();
    const pub = this.getPublicClient();
    const tokenAddr =
      (await pub
        .readContract({ address: escrow, abi: JURY_ESCROW_ABI, functionName: "usdc" })
        .catch(() => this.usdcAddress)) || this.usdcAddress;

    const current = await pub.readContract({
      address: tokenAddr,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [address, escrow],
    });
    if (current < required) {
      const hash = await walletClient.writeContract({
        address: tokenAddr,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [escrow, required],
      });
      await pub.waitForTransactionReceipt({ hash });
    }
  }

  async getJob(jobId: string): Promise<Job | null> {
    const escrow = this.requireDeployedContract();
    const id = this.parseJobId(jobId);
    const pub = this.getPublicClient();
    try {
      const [raw, arbiterAddr] = await Promise.all([
        pub.readContract({
          address: escrow,
          abi: JURY_ESCROW_ABI,
          functionName: "getJob",
          args: [id],
        }),
        pub
          .readContract({ address: escrow, abi: JURY_ESCROW_ABI, functionName: "arbiter" })
          .catch(() => "Arc Arbiter"),
      ]);
      const lane: Lane = raw.lane === 0 ? "A_OBJECTIVE" : "B_SUBJECTIVE";
      const status = mapStatus(raw.status);
      const round = Number(raw.round) as 0 | 1 | 2 | 3;
      const deliveredAtSec = Number(raw.deliveredAt);
      const reviewWindowSec = Number(raw.reviewWindow);
      const proofWindowSec = Number(raw.proofWindow);
      const roundFinalizedAtSec = Number(raw.roundFinalizedAt);
      const nowMs = Date.now();
      const baseMs = deliveredAtSec > 0 ? deliveredAtSec * 1000 : nowMs;
      const hasDeliv = raw.deliverableHash !== ZERO_BYTES32;

      const deliverBySec = Number(raw.deliverBy);

      const baseJob: Job = {
        id: `arc-${id.toString()}`,
        title: `Arc Escrow #${id.toString()}`,
        description: `On-chain JuryEscrow contract at ${escrow}.`,
        lane,
        status,
        client: {
          name: `${raw.client.slice(0, 6)}…${raw.client.slice(-4)}`,
          kind: "human",
          address: raw.client,
        },
        provider: {
          name: `${raw.provider.slice(0, 6)}…${raw.provider.slice(-4)}`,
          kind: "human",
          address: raw.provider,
        },
        arbiterAddress: String(arbiterAddr),
        arbiterName: "Configured Arc Arbiter",
        amount: raw.amount,
        clauses: [
          `On-chain spec commitment: ${raw.specHash.slice(0, 18)}…`,
          lane === "A_OBJECTIVE"
            ? `Pass threshold: ${(raw.thresholdBps / 100).toFixed(2)}% on N = 64 samples`
            : "Subjective review settled via commit-reveal AI jury + appeal bond",
        ],
        deliverBy: deliverBySec * 1000,
        reviewWindowSeconds: reviewWindowSec,
        reviewWindowEnds:
          (deliveredAtSec > 0 ? deliveredAtSec + reviewWindowSec : deliverBySec) * 1000,
        proofWindowEnds:
          lane === "A_OBJECTIVE" && deliveredAtSec > 0
            ? (deliveredAtSec + proofWindowSec) * 1000
            : undefined,
        round,
        createdAt: baseMs,
        updatedAt: baseMs,
        deliverableHash: hasDeliv ? raw.deliverableHash : undefined,
        labelsCommitment: lane === "A_OBJECTIVE" ? raw.labelsCommitment : undefined,
        predictionsCommitment:
          lane === "A_OBJECTIVE" && raw.predictionsCommitment !== ZERO_BYTES32
            ? raw.predictionsCommitment
            : undefined,
        thresholdBps: lane === "A_OBJECTIVE" ? raw.thresholdBps : undefined,
        testSetSize: lane === "A_OBJECTIVE" ? 64 : undefined,
        proofStatus: status === "Settled" && lane === "A_OBJECTIVE" ? "verified" : "none",
        ruling: raw.hasRuling ? mapOutcome(raw.ruling) : undefined,
        appealWindowEnds:
          roundFinalizedAtSec > 0 ? (roundFinalizedAtSec + 172_800) * 1000 : undefined,
        appealBond:
          raw.appealBondAmount > 0n
            ? {
                amount: raw.appealBondAmount,
                postedBy:
                  raw.appealBondPayer.toLowerCase() === raw.client.toLowerCase()
                    ? "client"
                    : "provider",
                round,
                status: status === "Settled" ? "refunded" : "locked",
              }
            : undefined,
        evidence: {
          deliverableSummary: hasDeliv
            ? `Deliverable hash on Arc (${raw.deliverableHash.slice(0, 14)}…).`
            : "Awaiting provider delivery on Arc.",
          testOutput: "On-chain evidence anchored via evidenceRoot.",
          clientStatement: `Evidence root: ${raw.evidenceRoot.slice(0, 14)}…`,
          providerStatement: `Deliverable hash: ${raw.deliverableHash.slice(0, 14)}…`,
        },
        verdicts: [],
      };
      const meta = await fetchJobMetadata(this.metaKey(id));
      return hydrateJobWithMetadata(baseJob, meta);
    } catch {
      return null;
    }
  }

  async listJobs(): Promise<Job[]> {
    const escrow = this.requireDeployedContract();
    const pub = this.getPublicClient();
    const nextId = await pub.readContract({
      address: escrow,
      abi: JURY_ESCROW_ABI,
      functionName: "nextJobId",
    });
    const out: Job[] = [];
    for (let i = nextId - 1n; i >= 1n && out.length < 30; i--) {
      const job = await this.getJob(i.toString());
      if (job) out.push(job);
    }
    return out;
  }

  async createJob(input: CreateJobInput): Promise<Job> {
    const escrow = this.requireDeployedContract();
    const { walletClient } = this.requireWalletClient();
    const pub = this.getPublicClient();
    const nextId = await pub.readContract({
      address: escrow,
      abi: JURY_ESCROW_ABI,
      functionName: "nextJobId",
    });

    const deliverBySec = BigInt(Math.floor(input.deliverBy / 1000));
    const reviewSec = BigInt(input.reviewWindowSeconds);
    const proofSec = BigInt(input.reviewWindowSeconds + 172_800);

    const hash = await walletClient.writeContract({
      address: escrow,
      abi: JURY_ESCROW_ABI,
      functionName: "createJob",
      args: [
        input.provider.address as Address,
        input.amount,
        toBytes32Hex(input.clauses.join("\n") || input.title),
        deliverBySec,
        reviewSec,
        proofSec,
        input.lane === "A_OBJECTIVE" ? 0 : 1,
        toBytes32Hex(input.labelsCommitment),
        input.thresholdBps ?? (input.lane === "A_OBJECTIVE" ? 9000 : 0),
      ],
    });
    await pub.waitForTransactionReceipt({ hash });
    await saveJobMetadata(this.metaKey(nextId), {
      title: input.title,
      description: input.description,
      clauses: input.clauses,
      clientName: input.client.name,
      providerName: input.provider.name,
      evidence: {
        deliverableSummary: "Awaiting funding and deliverable submission.",
        testOutput: "No test output yet.",
        clientStatement: "Escrow terms initialized.",
        providerStatement: "Awaiting client deposit.",
      },
    });
    return (await this.getJob(nextId.toString()))!;
  }

  private async sendWrite(
    jobId: string,
    functionName:
      | "fund"
      | "deliver"
      | "approve"
      | "autoRelease"
      | "dispute"
      | "submitCheckProof"
      | "finalizeRound"
      | "appeal"
      | "arbiterRule",
    args: readonly unknown[]
  ): Promise<Job> {
    const escrow = this.requireDeployedContract();
    const { walletClient } = this.requireWalletClient();
    const pub = this.getPublicClient();
    const hash = await walletClient.writeContract({
      address: escrow,
      abi: JURY_ESCROW_ABI,
      functionName,
      args: args as never,
    });
    await pub.waitForTransactionReceipt({ hash });
    return (await this.getJob(jobId))!;
  }

  async fund(jobId: string): Promise<Job> {
    const job = await this.getJob(jobId);
    if (!job) throw new Error("Job not found on Arc.");
    await this.ensureAllowance(job.amount);
    return this.sendWrite(jobId, "fund", [this.parseJobId(jobId)]);
  }

  async deliver(jobId: string, input?: DeliverInput): Promise<Job> {
    const updated = await this.sendWrite(jobId, "deliver", [
      this.parseJobId(jobId),
      toBytes32Hex(input?.deliverableHash || input?.deliverableSummary || "delivered-on-arc"),
      toBytes32Hex(input?.deliverableContent || input?.testOutput),
    ]);
    if (input) {
      await saveJobMetadata(this.metaKey(jobId), {
        evidence: {
          deliverableSummary: input.deliverableSummary,
          deliverableContent: input.deliverableContent,
          artifactUri: input.artifactUri,
          testOutput: input.testOutput || "No test output yet.",
          providerStatement: input.providerStatement || input.deliverableSummary,
        },
      });
    }
    return (await this.getJob(jobId)) ?? updated;
  }

  async submitStatement(
    jobId: string,
    side: "client" | "provider",
    statement: string,
    testOutput?: string
  ): Promise<Job> {
    const trimmed = statement.trim();
    if (!trimmed) throw new Error("Statement cannot be empty.");
    const patch: Record<string, string> =
      side === "client" ? { clientStatement: trimmed } : { providerStatement: trimmed };
    if (testOutput?.trim()) {
      patch.testOutput = testOutput.trim();
    }
    await saveJobMetadata(this.metaKey(jobId), { evidence: patch });
    const updated = await this.getJob(jobId);
    if (!updated) throw new Error("Job not found on Arc.");
    return updated;
  }

  async approve(jobId: string): Promise<Job> {
    return this.sendWrite(jobId, "approve", [this.parseJobId(jobId)]);
  }

  async dispute(jobId: string, clientReason?: string): Promise<Job> {
    const updated = await this.sendWrite(jobId, "dispute", [
      this.parseJobId(jobId),
      toBytes32Hex(clientReason || "client-dispute"),
    ]);
    if (clientReason?.trim()) {
      await saveJobMetadata(this.metaKey(jobId), {
        evidence: { clientStatement: clientReason.trim() },
      });
    }
    return (await this.getJob(jobId)) ?? updated;
  }

  async submitProof(jobId: string, input: SubmitProofInput): Promise<Job> {
    const job = await this.getJob(jobId);
    if (!job) throw new Error("Job not found on Arc.");
    const proved = input.proofHex
      ? null
      : await generateProofApi({ passed: input.passed, thresholdBps: job.thresholdBps });

    const matchesNoirCommitments =
      proved?.mode === "noir-ultrahonk" &&
      job.labelsCommitment?.toLowerCase() === proved.labelsCommitment.toLowerCase() &&
      (input.predictionsCommitment || job.predictionsCommitment)?.toLowerCase() ===
        proved.predictionsCommitment.toLowerCase();

    const thresholdHex = `0x${(job.thresholdBps ?? 9000).toString(16).padStart(64, "0")}` as Hex;
    const passedHex = `0x${(input.passed ? 1 : 0).toString(16).padStart(64, "0")}` as Hex;

    const proofHex = (matchesNoirCommitments && proved ? proved.proofHex : input.proofHex || "0x01") as Hex;
    const publicInputs = (
      matchesNoirCommitments && proved
        ? proved.publicInputs
        : input.publicInputs || [
            toBytes32Hex(job.labelsCommitment),
            toBytes32Hex(input.predictionsCommitment || job.predictionsCommitment),
            thresholdHex,
            passedHex,
          ]
    ) as Hex[];

    const updated = await this.sendWrite(jobId, "submitCheckProof", [
      this.parseJobId(jobId),
      proofHex,
      publicInputs,
    ]);
    await saveJobMetadata(this.metaKey(jobId), {
      proofResult: input.passed ? "Passed" : "Failed",
      rulingReason: matchesNoirCommitments
        ? `Verified Noir UltraHonk proof (${input.passed ? "Passed" : "Failed"}).`
        : `Commitment proof check (${input.passed ? "Passed" : "Failed"}).`,
    });
    return (await this.getJob(jobId)) ?? updated;
  }

  async autoRelease(jobId: string): Promise<Job> {
    return this.sendWrite(jobId, "autoRelease", [this.parseJobId(jobId)]);
  }

  async expireProofWindow(jobId: string): Promise<Job> {
    return this.autoRelease(jobId);
  }

  private async runJuryStep(
    jobId: string,
    action: "commit" | "reveal" | "run"
  ): Promise<Job> {
    await triggerJuryApi({
      jobId,
      cluster: `arc-${this.chain.id === 31337 ? "local" : "testnet"}`,
      action,
      metaKey: this.metaKey(jobId),
    });
    const updated = await this.getJob(jobId);
    if (!updated) throw new Error("Job not found after jury execution.");
    return updated;
  }

  async runJuryCommit(jobId: string): Promise<Job> {
    return this.runJuryStep(jobId, "commit");
  }

  async runJuryReveal(jobId: string): Promise<Job> {
    return this.runJuryStep(jobId, "reveal");
  }

  async runJury(jobId: string): Promise<Job> {
    return this.runJuryStep(jobId, "run");
  }

  async finalizeRound(jobId: string): Promise<Job> {
    return this.sendWrite(jobId, "finalizeRound", [this.parseJobId(jobId)]);
  }

  async appeal(
    jobId: string,
    by: "client" | "provider",
    reason?: string,
    supplementalTestOutput?: string
  ): Promise<Job> {
    if (!isValidAppealReason(reason)) {
      throw new Error(
        "A valid appeal requires at least 15 characters and 3+ descriptive words explaining why the ruling should change."
      );
    }
    const job = await this.getJob(jobId);
    if (!job) throw new Error("Job not found on Arc.");
    await this.ensureAllowance(job.amount / 10n);
    const updated = await this.sendWrite(jobId, "appeal", [this.parseJobId(jobId)]);
    await saveJobMetadata(this.metaKey(jobId), {
      appealReason: reason?.trim(),
      appealSupplementalOutput: supplementalTestOutput?.trim() || undefined,
      appealPostedBy: by,
    });
    return (await this.getJob(jobId)) ?? updated;
  }

  async arbiterRule(jobId: string, outcome: Outcome, reason: string): Promise<Job> {
    const code = outcome === "PayProvider" ? 0 : outcome === "RefundClient" ? 1 : 2;
    const updated = await this.sendWrite(jobId, "arbiterRule", [this.parseJobId(jobId), code]);
    await saveJobMetadata(this.metaKey(jobId), {
      rulingReason: reason.trim() || `Arbiter ruled ${outcome}.`,
    });
    return (await this.getJob(jobId)) ?? updated;
  }

  async getAudit(jobId: string): Promise<AuditEvent[]> {
    if (!/^(arc-)?\d+$/.test(jobId)) return [];
    const meta = await fetchJobMetadata(this.metaKey(jobId));
    return (meta?.extraEvents ?? []).sort((a, b) => a.timestamp - b.timestamp);
  }

  subscribe(jobId: string, cb: (job: Job, events: AuditEvent[]) => void): () => void {
    if (typeof window === "undefined" || !/^(arc-)?\d+$/.test(jobId)) {
      return () => {};
    }
    let lastSig = "";
    const timer = window.setInterval(() => {
      void Promise.all([this.getJob(jobId), this.getAudit(jobId)]).then(([j, evs]) => {
        if (!j) return;
        const sig = `${j.status}:${j.round}:${j.ruling ?? ""}:${evs.length}`;
        if (lastSig && sig !== lastSig) {
          cb(j, evs);
        }
        lastSig = sig;
      });
    }, 6_000);
    return () => window.clearInterval(timer);
  }

  async resetDemoData(): Promise<void> {
    throw new Error("Cannot reset on-chain Arc contract state from the browser.");
  }
}
