import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { keccak256, toBytes, type Address, type Hex } from "viem";
import { buildRedactedEvidenceBundle } from "./evidence.js";
import { createJurorPanel } from "./jurors/index.js";
import { writeJurorRunLog } from "./logger.js";
import {
  computeVoteCommitment,
  createClients,
  ERC20_ABI,
  JURY_ESCROW_ABI,
} from "./chain.js";
import { OUTCOME_TO_UINT, type RawEvidenceInput } from "./types.js";

function parseArgs(argv: string[]): { cmd: string; flags: Record<string, string> } {
  const [cmd = "help", ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = "true";
      } else {
        flags[key] = next;
        i += 1;
      }
    }
  }
  return { cmd, flags };
}

function requireEnv(name: string, fallback?: string): string {
  const val = process.env[name] || fallback;
  if (!val) throw new Error(`Missing required environment variable: ${name}`);
  return val;
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  const rpcUrl = flags.rpc || process.env.ARC_RPC_URL || "http://127.0.0.1:8545";
  const chainId = Number(flags.chainId || process.env.ARC_CHAIN_ID || "31337");

  if (cmd === "help") {
    console.log(
      [
        "AgentJury Orchestrator CLI",
        "Commands:",
        "  create-job --provider <addr> --amount <usdc6> --lane <A|B> [--threshold <bps>] [--labels <hex>]",
        "  deliver    --job <id> --deliverable <hexOrText> [--predictions <hex>]",
        "  dispute    --job <id> --evidence <path/to/evidence.json>",
        "  run-jury   --job <id> --round <1|2> --evidence <path/to/evidence.json> [--mock]",
        "  appeal     --job <id>",
      ].join("\n")
    );
    return;
  }

  const privateKey = (flags.pk || requireEnv("PRIVATE_KEY")) as Hex;
  const escrowAddress = (flags.escrow || requireEnv("JURY_ESCROW_ADDRESS")) as Address;
  const usdcAddress = (flags.usdc ||
    process.env.USDC_ADDRESS ||
    "0x3600000000000000000000000000000000000000") as Address;

  const { account, publicClient, walletClient } = createClients(rpcUrl, chainId, privateKey);

  if (cmd === "create-job") {
    const provider = flags.provider as Address;
    if (!provider) throw new Error("--provider is required");
    const amount = BigInt(flags.amount || "100000000"); // default 100 USDC
    const laneNum = flags.lane === "A" ? 0 : 1;
    const specHash = keccak256(toBytes(flags.spec || "default-spec"));
    const deliverBy = BigInt(Math.floor(Date.now() / 1000) + Number(flags.deliverInSec || 86400));
    const reviewWindow = BigInt(flags.reviewSec || 3600);
    const proofWindow = BigInt(flags.proofSec || 7200);
    const labelsCommitment = (flags.labels ||
      "0x0000000000000000000000000000000000000000000000000000000000000000") as Hex;
    const thresholdBps = Number(flags.threshold || (laneNum === 0 ? 9000 : 0));

    const hash = await walletClient.writeContract({
      address: escrowAddress,
      abi: JURY_ESCROW_ABI,
      functionName: "createJob",
      args: [
        provider,
        amount,
        specHash,
        deliverBy,
        reviewWindow,
        proofWindow,
        laneNum,
        labelsCommitment,
        thresholdBps,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash });

    if (flags.skipFund !== "true") {
      const appHash = await walletClient.writeContract({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [escrowAddress, amount],
      });
      await publicClient.waitForTransactionReceipt({ hash: appHash });

      const nextId = await publicClient.readContract({
        address: escrowAddress,
        abi: JURY_ESCROW_ABI,
        functionName: "nextJobId",
      });
      const jobId = nextId - 1n;
      const fundHash = await walletClient.writeContract({
        address: escrowAddress,
        abi: JURY_ESCROW_ABI,
        functionName: "fund",
        args: [jobId],
      });
      await publicClient.waitForTransactionReceipt({ hash: fundHash });
      console.log(`Created & funded jobId=${jobId} tx=${fundHash}`);
    } else {
      console.log(`Created job tx=${hash}`);
    }
    return;
  }

  if (cmd === "deliver") {
    const jobId = BigInt(flags.job || "1");
    const delivRaw = flags.deliverable || "deliverable-v1";
    const delivHash = delivRaw.startsWith("0x")
      ? (delivRaw as Hex)
      : keccak256(toBytes(delivRaw));
    const predsCommit = (flags.predictions ||
      "0x0000000000000000000000000000000000000000000000000000000000000000") as Hex;

    const hash = await walletClient.writeContract({
      address: escrowAddress,
      abi: JURY_ESCROW_ABI,
      functionName: "deliver",
      args: [jobId, delivHash, predsCommit],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`Delivered jobId=${jobId} tx=${hash}`);
    return;
  }

  if (cmd === "dispute") {
    const jobId = BigInt(flags.job || "1");
    let evidenceRoot = keccak256(toBytes("dispute-evidence"));
    if (flags.evidence) {
      const rawText = await readFile(flags.evidence, "utf8");
      evidenceRoot = keccak256(toBytes(rawText));
    }
    const hash = await walletClient.writeContract({
      address: escrowAddress,
      abi: JURY_ESCROW_ABI,
      functionName: "dispute",
      args: [jobId, evidenceRoot],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`Disputed jobId=${jobId} evidenceRoot=${evidenceRoot} tx=${hash}`);
    return;
  }

  if (cmd === "appeal") {
    const jobId = BigInt(flags.job || "1");
    const amount = BigInt(flags.bond || "10000000");
    const appHash = await walletClient.writeContract({
      address: usdcAddress,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [escrowAddress, amount],
    });
    await publicClient.waitForTransactionReceipt({ hash: appHash });

    const hash = await walletClient.writeContract({
      address: escrowAddress,
      abi: JURY_ESCROW_ABI,
      functionName: "appeal",
      args: [jobId],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`Appealed jobId=${jobId} tx=${hash}`);
    return;
  }

  if (cmd === "run-jury") {
    const jobId = BigInt(flags.job || "1");
    const round = Number(flags.round || "1") as 1 | 2;
    if (!flags.evidence) throw new Error("--evidence <file.json> is required");

    const rawEvidence = JSON.parse(await readFile(flags.evidence, "utf8")) as RawEvidenceInput;
    const panelSize = round === 1 ? 3 : 5;
    const jurors = createJurorPanel(panelSize, { allowMockFallback: flags.mock === "true" });
    const onChainJurors = await publicClient.readContract({
      address: escrowAddress,
      abi: JURY_ESCROW_ABI,
      functionName: "getJurors",
    });

    // Optional per-juror keys passed via JUROR_KEYS=pk1,pk2,... or fall back to single orchestrator signer
    const jurorKeys = (process.env.JUROR_KEYS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean) as Hex[];

    const bundle = buildRedactedEvidenceBundle({ ...rawEvidence, jobId: String(jobId) });
    const logsDir = path.resolve(process.cwd(), "..", "logs");

    const outputs = await Promise.all(
      jurors.map(async (juror, idx) => {
        const res = await juror.judge(bundle);
        const logPath = await writeJurorRunLog(
          logsDir,
          String(jobId),
          round,
          juror.id,
          juror.vendor,
          res
        );
        const salt = `0x${randomBytes(32).toString("hex")}` as Hex;
        const pk = jurorKeys[idx] || privateKey;
        const jurorClients = createClients(rpcUrl, chainId, pk);
        const jurorAddr = jurorKeys[idx] ? jurorClients.account.address : onChainJurors[idx];
        return { juror, res, salt, jurorClients, jurorAddr, logPath };
      })
    );

    // Phase 1 of run-jury: Commit all votes
    for (const item of outputs) {
      const commitment = computeVoteCommitment({
        jobId,
        round,
        juror: item.jurorAddr,
        outcome: item.res.verdict.outcome,
        salt: item.salt,
      });
      const tx = await item.jurorClients.walletClient.writeContract({
        address: escrowAddress,
        abi: JURY_ESCROW_ABI,
        functionName: "commitVote",
        args: [jobId, round, commitment],
      });
      await item.jurorClients.publicClient.waitForTransactionReceipt({ hash: tx });
      console.log(`Committed ${item.juror.id} (${item.jurorAddr}) tx=${tx}`);
    }

    // Phase 2 of run-jury: Reveal all votes
    for (const item of outputs) {
      const tx = await item.jurorClients.walletClient.writeContract({
        address: escrowAddress,
        abi: JURY_ESCROW_ABI,
        functionName: "revealVote",
        args: [
          jobId,
          round,
          OUTCOME_TO_UINT[item.res.verdict.outcome],
          item.salt,
          item.res.outputHash,
        ],
      });
      await item.jurorClients.publicClient.waitForTransactionReceipt({ hash: tx });
      console.log(
        `Revealed ${item.juror.id} -> ${item.res.verdict.outcome} (log: ${item.logPath}) tx=${tx}`
      );
    }

    // Finalize round on-chain
    const finTx = await walletClient.writeContract({
      address: escrowAddress,
      abi: JURY_ESCROW_ABI,
      functionName: "finalizeRound",
      args: [jobId],
    });
    await publicClient.waitForTransactionReceipt({ hash: finTx });
    console.log(`Finalized round ${round} for jobId=${jobId} by ${account.address} tx=${finTx}`);
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
