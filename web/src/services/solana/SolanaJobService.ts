import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { deterministicHex } from "@/lib/format";
import {
  fetchJobMetadata,
  fetchJobMetadataPrefix,
  generateProofApi,
  hydrateJobWithMetadata,
  saveJobMetadata,
  triggerJuryApi,
} from "@/lib/evidenceClient";
import { isValidAppealReason } from "@/lib/juryEvaluator";
import { decodeSolanaJobAccount } from "@/lib/solanaCodec";
import type { JobService } from "@/services/JobService";
import type {
  AuditEvent,
  CreateJobInput,
  DeliverInput,
  Job,
  Outcome,
  SubmitProofInput,
} from "@/services/types";

export const DEFAULT_SOLANA_PROGRAM_ID =
  process.env.NEXT_PUBLIC_SOLANA_PROGRAM_ID || "3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW";

export const DEFAULT_SOLANA_USDC_MINT =
  process.env.NEXT_PUBLIC_SOLANA_USDC_MINT || "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

export function getDefaultSolanaUsdcMint(clusterTag?: string): string {
  if (clusterTag === "solana-localnet") {
    return process.env.NEXT_PUBLIC_SOLANA_LOCALNET_USDC_MINT || DEFAULT_SOLANA_USDC_MINT;
  }
  if (clusterTag === "solana-testnet") {
    return process.env.NEXT_PUBLIC_SOLANA_TESTNET_USDC_MINT || DEFAULT_SOLANA_USDC_MINT;
  }
  if (clusterTag === "solana-devnet") {
    return process.env.NEXT_PUBLIC_SOLANA_DEVNET_USDC_MINT || DEFAULT_SOLANA_USDC_MINT;
  }
  return DEFAULT_SOLANA_USDC_MINT;
}

const CONFIG_SEED = new TextEncoder().encode("config");
const JOB_SEED = new TextEncoder().encode("job");
const VAULT_SEED = new TextEncoder().encode("vault");

export interface SolanaWalletSigner {
  publicKey: PublicKey;
  sendTransaction: (tx: Transaction, connection: Connection) => Promise<string>;
}

async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.length);
  copy.set(data);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return new Uint8Array(digest);
}

async function anchorIxDiscriminator(snakeName: string): Promise<Uint8Array> {
  const hash = await sha256Bytes(new TextEncoder().encode(`global:${snakeName}`));
  return hash.slice(0, 8);
}

async function anchorAccountDiscriminator(accountName: string): Promise<Uint8Array> {
  const hash = await sha256Bytes(new TextEncoder().encode(`account:${accountName}`));
  return hash.slice(0, 8);
}

function u64ToLe(val: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigUint64(0, val, true);
  return buf;
}

function i64ToLe(val: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigInt64(0, val, true);
  return buf;
}

function u16ToLe(val: number): Uint8Array {
  const buf = new Uint8Array(2);
  new DataView(buf.buffer).setUint16(0, val, true);
  return buf;
}

function concatUint8(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function hexToBytes32(hex?: string): Uint8Array {
  const clean = (hex || "").replace(/^0x/, "").padEnd(64, "0").slice(0, 64);
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export class SolanaJobService implements JobService {
  private connection: Connection;
  private clusterTag: string;
  private programId: PublicKey;
  private usdcMint: PublicKey;
  private walletProvider: () => SolanaWalletSigner | null;

  constructor(options: {
    rpcUrl: string;
    clusterTag?: string;
    programId?: string;
    usdcMint?: string;
    getWallet: () => SolanaWalletSigner | null;
  }) {
    this.connection = new Connection(options.rpcUrl, "confirmed");
    this.clusterTag = options.clusterTag || "solana";
    this.programId = new PublicKey(options.programId || DEFAULT_SOLANA_PROGRAM_ID);
    this.usdcMint = new PublicKey(options.usdcMint || getDefaultSolanaUsdcMint(options.clusterTag));
    this.walletProvider = options.getWallet;
  }

  private metaKey(jobId: string | bigint): string {
    const num = typeof jobId === "bigint" ? jobId.toString() : this.parseJobId(jobId).toString();
    return `${this.clusterTag}:${num}`;
  }

  private requireWallet(): SolanaWalletSigner {
    const w = this.walletProvider();
    if (!w) {
      throw new Error("Connect a Solana wallet (Phantom or Solflare) to sign this transaction.");
    }
    return w;
  }

  private getConfigPda(): PublicKey {
    return PublicKey.findProgramAddressSync([CONFIG_SEED], this.programId)[0];
  }

  private getJobPda(jobId: bigint): PublicKey {
    return PublicKey.findProgramAddressSync([JOB_SEED, u64ToLe(jobId)], this.programId)[0];
  }

  private getVaultPda(jobId: bigint): PublicKey {
    return PublicKey.findProgramAddressSync([VAULT_SEED, u64ToLe(jobId)], this.programId)[0];
  }

  private parseJobId(jobIdStr: string): bigint {
    const clean = jobIdStr.replace(/^sol-/, "");
    if (!/^\d+$/.test(clean)) {
      throw new Error(`Invalid Solana job ID "${jobIdStr}".`);
    }
    return BigInt(clean);
  }

  private async readNextJobIdAndMint(): Promise<{
    nextJobId: bigint;
    usdcMint: PublicKey;
    arbiter: PublicKey;
  }> {
    const progInfo = await this.connection.getAccountInfo(this.programId);
    if (!progInfo) {
      throw new Error(
        `AgentJury program (${this.programId.toBase58()}) is not deployed on this Solana cluster yet. Deploy solana/target/deploy/solana.so and initialize EscrowConfig (or use Solana Localnet / Demo Mock).`
      );
    }
    const cfgPda = this.getConfigPda();
    const info = await this.connection.getAccountInfo(cfgPda);
    if (!info) {
      throw new Error(
        `Solana EscrowConfig PDA (${cfgPda.toBase58()}) is not initialized on this cluster yet.`
      );
    }
    const data = info.data;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    // EscrowConfig layout: 8 disc + 32 owner + 32 usdc_mint + 32 arbiter + 160 jurors + 8 next_job_id
    const usdcMint = new PublicKey(data.slice(8 + 32, 8 + 64));
    const arbiter = new PublicKey(data.slice(8 + 64, 8 + 96));
    const nextJobId = view.getBigUint64(8 + 32 + 32 + 32 + 160, true);
    return { nextJobId, usdcMint, arbiter };
  }

  async listJobs(): Promise<Job[]> {
    const disc = await anchorAccountDiscriminator("Job");
    const bs58Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    let num = 0n;
    for (const b of disc) num = (num << 8n) | BigInt(b);
    let encoded = "";
    while (num > 0n) {
      encoded = bs58Alphabet[Number(num % 58n)] + encoded;
      num /= 58n;
    }
    for (const b of disc) {
      if (b === 0) encoded = "1" + encoded;
      else break;
    }

    const [accounts, metaMap, cfg] = await Promise.all([
      this.connection.getProgramAccounts(this.programId, {
        filters: [{ memcmp: { offset: 0, bytes: encoded } }],
      }),
      fetchJobMetadataPrefix(`${this.clusterTag}:`),
      this.readNextJobIdAndMint().catch(() => null),
    ]);
    return accounts
      .map((acc) => {
        const decoded = decodeSolanaJobAccount(acc.pubkey, acc.account.data);
        if (cfg) {
          decoded.job.arbiterAddress = cfg.arbiter.toBase58();
        }
        const key = `${this.clusterTag}:${decoded.jobId.toString()}`;
        return hydrateJobWithMetadata(decoded.job, metaMap[key]);
      })
      .sort((a, b) => Number(this.parseJobId(b.id) - this.parseJobId(a.id)));
  }

  async getJob(jobId: string): Promise<Job | null> {
    if (!/^(sol-)?\d+$/.test(jobId)) return null;
    const id = this.parseJobId(jobId);
    const pda = this.getJobPda(id);
    const [acc, meta, cfg] = await Promise.all([
      this.connection.getAccountInfo(pda),
      fetchJobMetadata(this.metaKey(id)),
      this.readNextJobIdAndMint().catch(() => null),
    ]);
    if (!acc) return null;
    const decoded = decodeSolanaJobAccount(pda, acc.data);
    if (cfg) {
      decoded.job.arbiterAddress = cfg.arbiter.toBase58();
    }
    return hydrateJobWithMetadata(decoded.job, meta);
  }

  async getUsdcBalance(owner: PublicKey): Promise<bigint> {
    try {
      let activeMint = this.usdcMint;
      try {
        const { usdcMint } = await this.readNextJobIdAndMint();
        activeMint = usdcMint;
      } catch {
        // Fallback to default mint if config PDA is not initialized on this cluster
      }
      const ata = getAssociatedTokenAddressSync(
        activeMint,
        owner,
        false,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID
      );
      const tokenAcc = await getAccount(this.connection, ata);
      return tokenAcc.amount;
    } catch {
      return 0n;
    }
  }

  async createJob(input: CreateJobInput): Promise<Job> {
    const wallet = this.requireWallet();
    const { nextJobId, usdcMint } = await this.readNextJobIdAndMint();
    const providerPk = new PublicKey(input.provider.address);
    const configPda = this.getConfigPda();
    const jobPda = this.getJobPda(nextJobId);
    const vaultPda = this.getVaultPda(nextJobId);

    const disc = await anchorIxDiscriminator("create_job");
    const specHash = hexToBytes32(deterministicHex(input.title));
    const deliverBySec = BigInt(Math.floor(input.deliverBy / 1000));
    const reviewSec = BigInt(input.reviewWindowSeconds);
    const proofSec = BigInt(input.reviewWindowSeconds + 172_800);
    const laneByte = new Uint8Array([input.lane === "A_OBJECTIVE" ? 0 : 1]);
    const labelsBytes = hexToBytes32(input.labelsCommitment);
    const thresholdBytes = u16ToLe(input.thresholdBps ?? (input.lane === "A_OBJECTIVE" ? 9000 : 0));

    const data = concatUint8([
      disc,
      providerPk.toBytes(),
      u64ToLe(input.amount),
      specHash,
      i64ToLe(deliverBySec),
      i64ToLe(reviewSec),
      i64ToLe(proofSec),
      laneByte,
      labelsBytes,
      thresholdBytes,
    ]);

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: configPda, isSigner: false, isWritable: true },
        { pubkey: usdcMint, isSigner: false, isWritable: false },
        { pubkey: jobPda, isSigner: false, isWritable: true },
        { pubkey: vaultPda, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(data),
    });

    const tx = new Transaction().add(ix);
    const sig = await wallet.sendTransaction(tx, this.connection);
    await this.connection.confirmTransaction(sig, "confirmed");
    await saveJobMetadata(this.metaKey(nextJobId), {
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
    const created = await this.getJob(nextJobId.toString());
    if (!created) throw new Error("Job account not found after confirmation.");
    return created;
  }

  async fund(jobId: string): Promise<Job> {
    const wallet = this.requireWallet();
    const id = this.parseJobId(jobId);
    const job = await this.getJob(jobId);
    if (!job) throw new Error("Job not found on Solana.");

    const { usdcMint } = await this.readNextJobIdAndMint();
    const clientAta = getAssociatedTokenAddressSync(usdcMint, wallet.publicKey);
    const disc = await anchorIxDiscriminator("fund");

    const createClientAtaIx = createAssociatedTokenAccountIdempotentInstruction(
      wallet.publicKey,
      clientAta,
      wallet.publicKey,
      usdcMint
    );

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: this.getConfigPda(), isSigner: false, isWritable: true },
        { pubkey: usdcMint, isSigner: false, isWritable: false },
        { pubkey: this.getJobPda(id), isSigner: false, isWritable: true },
        { pubkey: clientAta, isSigner: false, isWritable: true },
        { pubkey: this.getVaultPda(id), isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(disc),
    });
    const sig = await wallet.sendTransaction(
      new Transaction().add(createClientAtaIx, ix),
      this.connection
    );
    await this.connection.confirmTransaction(sig, "confirmed");
    await saveJobMetadata(this.metaKey(id), {
      evidence: {
        deliverableSummary: "Escrow funded. Waiting for provider deliverable.",
        providerStatement: "Working on deliverable...",
      },
    });
    return (await this.getJob(jobId))!;
  }

  async deliver(jobId: string, input: DeliverInput): Promise<Job> {
    const wallet = this.requireWallet();
    const id = this.parseJobId(jobId);
    const disc = await anchorIxDiscriminator("deliver");
    const delivHash = hexToBytes32(
      input.deliverableHash || deterministicHex(input.deliverableSummary || jobId)
    );
    const predsHash = hexToBytes32(deterministicHex(`preds-${jobId}`));

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
        { pubkey: this.getJobPda(id), isSigner: false, isWritable: true },
      ],
      data: Buffer.from(concatUint8([disc, delivHash, predsHash])),
    });
    const sig = await wallet.sendTransaction(new Transaction().add(ix), this.connection);
    await this.connection.confirmTransaction(sig, "confirmed");
    await saveJobMetadata(this.metaKey(id), {
      evidence: {
        deliverableSummary: input.deliverableSummary,
        deliverableContent: input.deliverableContent,
        artifactUri: input.artifactUri,
        testOutput: input.testOutput || "No test output yet.",
        providerStatement: input.providerStatement || input.deliverableSummary,
      },
    });
    return (await this.getJob(jobId))!;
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
    if (!updated) throw new Error("Job not found on Solana.");
    return updated;
  }

  private async sendSettleIx(
    jobId: string,
    snakeName: string,
    extraData: Uint8Array = new Uint8Array()
  ): Promise<Job> {
    const wallet = this.requireWallet();
    const id = this.parseJobId(jobId);
    const job = await this.getJob(jobId);
    if (!job) throw new Error("Job not found on Solana.");
    const { usdcMint } = await this.readNextJobIdAndMint();

    const clientPk = new PublicKey(job.client.address);
    const providerPk = new PublicKey(job.provider.address);
    const clientAta = getAssociatedTokenAddressSync(usdcMint, clientPk);
    const providerAta = getAssociatedTokenAddressSync(usdcMint, providerPk);
    const disc = await anchorIxDiscriminator(snakeName);

    const createClientAtaIx = createAssociatedTokenAccountIdempotentInstruction(
      wallet.publicKey,
      clientAta,
      clientPk,
      usdcMint
    );
    const createProviderAtaIx = createAssociatedTokenAccountIdempotentInstruction(
      wallet.publicKey,
      providerAta,
      providerPk,
      usdcMint
    );

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
        { pubkey: this.getConfigPda(), isSigner: false, isWritable: true },
        { pubkey: usdcMint, isSigner: false, isWritable: false },
        { pubkey: this.getJobPda(id), isSigner: false, isWritable: true },
        { pubkey: this.getVaultPda(id), isSigner: false, isWritable: true },
        { pubkey: clientAta, isSigner: false, isWritable: true },
        { pubkey: providerAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(concatUint8([disc, extraData])),
    });

    const sig = await wallet.sendTransaction(
      new Transaction().add(createClientAtaIx, createProviderAtaIx, ix),
      this.connection
    );
    await this.connection.confirmTransaction(sig, "confirmed");
    return (await this.getJob(jobId))!;
  }

  async approve(jobId: string): Promise<Job> {
    return this.sendSettleIx(jobId, "approve");
  }

  async autoRelease(jobId: string): Promise<Job> {
    return this.sendSettleIx(jobId, "auto_release");
  }

  async dispute(jobId: string, reason: string): Promise<Job> {
    const wallet = this.requireWallet();
    const id = this.parseJobId(jobId);
    const disc = await anchorIxDiscriminator("dispute");
    const evRoot = hexToBytes32(deterministicHex(reason || "dispute"));

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
        { pubkey: this.getConfigPda(), isSigner: false, isWritable: false },
        { pubkey: this.getJobPda(id), isSigner: false, isWritable: true },
      ],
      data: Buffer.from(concatUint8([disc, evRoot])),
    });
    const sig = await wallet.sendTransaction(new Transaction().add(ix), this.connection);
    await this.connection.confirmTransaction(sig, "confirmed");
    if (reason.trim()) {
      await saveJobMetadata(this.metaKey(id), {
        evidence: { clientStatement: reason.trim() },
      });
    }
    return (await this.getJob(jobId))!;
  }

  async submitProof(jobId: string, input: SubmitProofInput): Promise<Job> {
    const job = await this.getJob(jobId);
    if (!job) throw new Error("Job not found on Solana.");
    const proved = input.proofHex
      ? null
      : await generateProofApi({ passed: input.passed, thresholdBps: job.thresholdBps });
    // Keep proof payload compact inside Solana's 1232-byte tx limit (SHA-256 digest when Noir UltraHonk proof > 256B)
    const rawHex = (input.proofHex || proved?.proofHex || "0x01").replace(/^0x/, "");
    let proofPayload = new Uint8Array(
      (rawHex.match(/.{1,2}/g) || ["01"]).map((b) => parseInt(b, 16) || 0)
    );
    if (proofPayload.length > 256) {
      const digest = await crypto.subtle.digest("SHA-256", proofPayload);
      proofPayload = new Uint8Array(digest);
    }
    const vecLen = new Uint8Array(4);
    new DataView(vecLen.buffer).setUint32(0, proofPayload.length, true);
    const extra = concatUint8([
      vecLen,
      proofPayload,
      hexToBytes32(job.labelsCommitment),
      hexToBytes32(input.predictionsCommitment || job.predictionsCommitment),
      u16ToLe(job.thresholdBps ?? 9000),
      new Uint8Array([input.passed ? 1 : 0]),
    ]);
    const updated = await this.sendSettleIx(jobId, "submit_check_proof", extra);
    const modeLabel = proved?.mode === "noir-ultrahonk" ? "Noir UltraHonk digest" : "Commitment check";
    await saveJobMetadata(this.metaKey(jobId), {
      proofResult: input.passed ? "Passed" : "Failed",
      rulingReason: input.passed
        ? `${modeLabel}: Lane A proof passed threshold check.`
        : `${modeLabel}: Lane A proof missed threshold check.`,
    });
    return (await this.getJob(jobId)) ?? updated;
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
      cluster: this.clusterTag,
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
    return this.sendSettleIx(jobId, "finalize_round");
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
    const wallet = this.requireWallet();
    const id = this.parseJobId(jobId);
    const { usdcMint } = await this.readNextJobIdAndMint();
    const appellantAta = getAssociatedTokenAddressSync(usdcMint, wallet.publicKey);
    const disc = await anchorIxDiscriminator("appeal");

    const createAppellantAtaIx = createAssociatedTokenAccountIdempotentInstruction(
      wallet.publicKey,
      appellantAta,
      wallet.publicKey,
      usdcMint
    );

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: this.getConfigPda(), isSigner: false, isWritable: true },
        { pubkey: usdcMint, isSigner: false, isWritable: false },
        { pubkey: this.getJobPda(id), isSigner: false, isWritable: true },
        { pubkey: appellantAta, isSigner: false, isWritable: true },
        { pubkey: this.getVaultPda(id), isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(disc),
    });
    const sig = await wallet.sendTransaction(
      new Transaction().add(createAppellantAtaIx, ix),
      this.connection
    );
    await this.connection.confirmTransaction(sig, "confirmed");
    await saveJobMetadata(this.metaKey(id), {
      appealReason: reason?.trim(),
      appealSupplementalOutput: supplementalTestOutput?.trim() || undefined,
      appealPostedBy: by,
    });
    return (await this.getJob(jobId))!;
  }

  async arbiterRule(jobId: string, outcome: Outcome, reason: string): Promise<Job> {
    const outcomeByte = new Uint8Array([
      outcome === "PayProvider" ? 0 : outcome === "RefundClient" ? 1 : 2,
    ]);
    await this.sendSettleIx(jobId, "arbiter_rule", outcomeByte);
    await saveJobMetadata(this.metaKey(jobId), {
      rulingReason: reason.trim() || `Arbiter ruled ${outcome}.`,
    });
    return (await this.getJob(jobId))!;
  }

  async getAudit(jobId: string): Promise<AuditEvent[]> {
    if (!/^(sol-)?\d+$/.test(jobId)) return [];
    const id = this.parseJobId(jobId);
    const pda = this.getJobPda(id);
    const [sigs, meta] = await Promise.all([
      this.connection.getSignaturesForAddress(pda, { limit: 25 }),
      fetchJobMetadata(this.metaKey(id)),
    ]);
    const chainEvents: AuditEvent[] = sigs.map((s, idx) => ({
      id: `${jobId}-sol-${idx}`,
      jobId,
      type: "Settled",
      timestamp: (s.blockTime ?? Math.floor(Date.now() / 1000)) * 1000,
      txHash: s.signature,
      details: s.err ? "Solana transaction failed" : "Confirmed Solana program instruction",
    }));
    const seenHashes = new Set((meta?.extraEvents ?? []).map((e) => e.txHash));
    const filteredChain = chainEvents.filter((e) => !seenHashes.has(e.txHash));
    return [...(meta?.extraEvents ?? []), ...filteredChain].sort(
      (a, b) => a.timestamp - b.timestamp
    );
  }

  subscribe(jobId: string, cb: (job: Job, events: AuditEvent[]) => void): () => void {
    if (typeof window === "undefined" || !/^(sol-)?\d+$/.test(jobId)) {
      return () => {};
    }
    const id = this.parseJobId(jobId);
    const pda = this.getJobPda(id);
    let subId: number | null = null;
    try {
      subId = this.connection.onAccountChange(
        pda,
        () => {
          void Promise.all([this.getJob(jobId), this.getAudit(jobId)]).then(([j, evs]) => {
            if (j) cb(j, evs);
          });
        },
        "confirmed"
      );
    } catch {
      subId = null;
    }
    return () => {
      if (subId !== null) {
        void this.connection.removeAccountChangeListener(subId).catch(() => {});
      }
    };
  }

  async readConfigDetails(): Promise<{
    configPda: string;
    owner: string;
    usdcMint: string;
    arbiter: string;
    jurors: string[];
    nextJobId: bigint;
  } | null> {
    const cfgPda = this.getConfigPda();
    const info = await this.connection.getAccountInfo(cfgPda);
    if (!info || info.data.length < 272) return null;
    const data = info.data;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    // 8 disc + 32 owner + 32 usdc_mint + 32 arbiter + 160 jurors (5*32) + 8 next_job_id
    const owner = new PublicKey(data.slice(8, 40)).toBase58();
    const usdcMint = new PublicKey(data.slice(40, 72)).toBase58();
    const arbiter = new PublicKey(data.slice(72, 104)).toBase58();
    const jurors = Array.from({ length: 5 }, (_, i) =>
      new PublicKey(data.slice(104 + i * 32, 104 + (i + 1) * 32)).toBase58()
    );
    const nextJobId = view.getBigUint64(264, true);
    return { configPda: cfgPda.toBase58(), owner, usdcMint, arbiter, jurors, nextJobId };
  }

  async updateConfig(params: {
    arbiter?: string;
    jurors?: string[];
  }): Promise<string> {
    const wallet = this.requireWallet();
    const disc = await anchorIxDiscriminator("update_config");
    const arbiterBytes = params.arbiter?.trim()
      ? concatUint8([new Uint8Array([1]), new PublicKey(params.arbiter.trim()).toBytes()])
      : new Uint8Array([0]);

    let jurorsBytes: Uint8Array;
    if (params.jurors && params.jurors.length > 0) {
      if (params.jurors.length !== 5) {
        throw new Error("Solana updateConfig requires exactly 5 juror addresses.");
      }
      jurorsBytes = concatUint8([
        new Uint8Array([1]),
        ...params.jurors.map((pk) => new PublicKey(pk.trim()).toBytes()),
      ]);
    } else {
      jurorsBytes = new Uint8Array([0]);
    }

    const windowsBytes = new Uint8Array([0]); // Option<[i64; 4]>::None
    const data = concatUint8([disc, arbiterBytes, jurorsBytes, windowsBytes]);

    const ix = new TransactionInstruction({
      programId: this.programId,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
        { pubkey: this.getConfigPda(), isSigner: false, isWritable: true },
      ],
      data: Buffer.from(data),
    });
    const sig = await wallet.sendTransaction(new Transaction().add(ix), this.connection);
    await this.connection.confirmTransaction(sig, "confirmed");
    return sig;
  }

  async resetDemoData(): Promise<void> {
    throw new Error("Cannot reset on-chain Solana cluster state from the browser.");
  }
}
