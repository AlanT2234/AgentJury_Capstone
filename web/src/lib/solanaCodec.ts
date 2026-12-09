import { PublicKey } from "@solana/web3.js";
import type { Job, Lane, Outcome, Status } from "@/services/types";

const LANE_FROM_BYTE: Lane[] = ["A_OBJECTIVE", "B_SUBJECTIVE"];
const STATUS_FROM_BYTE: Status[] = [
  "Created",
  "Funded",
  "Delivered",
  "Disputed",
  "Revealing",
  "Settled",
];
const OUTCOME_FROM_BYTE: Outcome[] = ["PayProvider", "RefundClient", "Split"];

export interface DecodedSolanaJob {
  jobId: bigint;
  client: PublicKey;
  provider: PublicKey;
  amount: bigint;
  deliverBySec: number;
  reviewWindowSec: number;
  deliveredAtSec: number;
  proofWindowSec: number;
  deliverableHex: string;
  isZeroDeliv: boolean;
  labelsHex: string;
  predsHex: string;
  isZeroPreds: boolean;
  thresholdBps: number;
  lane: Lane;
  status: Status;
  round: number;
  ruling: Outcome;
  hasRuling: boolean;
  roundFinalizedAtSec: number;
  appealBondAmount: bigint;
  appealBondPayer: PublicKey;
  appealBaselineRuling: Outcome;
  commitDeadlineSec: number;
  revealDeadlineSec: number;
  commitCount: number;
  revealCount: number;
  votes: [number, number, number];
  commitments: Uint8Array[];
  revealed: boolean[];
  job: Job;
}

export function bytes32ToHex(bytes: Uint8Array): string {
  return (
    "0x" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function decodeSolanaJobAccount(pubkey: PublicKey, data: Uint8Array): DecodedSolanaJob {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8; // skip 8-byte Anchor discriminator

  const readU64 = () => {
    const v = view.getBigUint64(offset, true);
    offset += 8;
    return v;
  };
  const readI64 = () => {
    const v = Number(view.getBigInt64(offset, true));
    offset += 8;
    return v;
  };
  const readU16 = () => {
    const v = view.getUint16(offset, true);
    offset += 2;
    return v;
  };
  const readU8 = () => data[offset++];
  const readPubkey = () => {
    const pk = new PublicKey(data.slice(offset, offset + 32));
    offset += 32;
    return pk;
  };
  const readBytes32 = () => {
    const b = data.slice(offset, offset + 32);
    offset += 32;
    return b;
  };

  const jobId = readU64();
  const client = readPubkey();
  const provider = readPubkey();
  const amount = readU64();
  const _specHash = readBytes32();
  const deliverBySec = readI64();
  const reviewWindowSec = readI64();
  const deliveredAtSec = readI64();
  const proofWindowSec = readI64();
  const deliverableHashBytes = readBytes32();
  const labelsCommitBytes = readBytes32();
  const predsCommitBytes = readBytes32();
  const thresholdBps = readU16();
  const lane = LANE_FROM_BYTE[readU8()] ?? "B_SUBJECTIVE";
  const status = STATUS_FROM_BYTE[readU8()] ?? "Created";
  const round = readU8();
  const _evidenceRoot = readBytes32();
  const ruling = OUTCOME_FROM_BYTE[readU8()] ?? "PayProvider";
  const hasRuling = readU8() === 1;
  const roundFinalizedAtSec = readI64();
  const appealBondAmount = readU64();
  const appealBondPayer = readPubkey();
  const appealBaselineRuling = OUTCOME_FROM_BYTE[readU8()] ?? "PayProvider";
  const commitDeadlineSec = readI64();
  const revealDeadlineSec = readI64();
  const commitCount = readU8();
  const revealCount = readU8();
  const votes: [number, number, number] = [readU8(), readU8(), readU8()];
  const commitments = Array.from({ length: 5 }, () => readBytes32());
  const revealed = Array.from({ length: 5 }, () => readU8() === 1);

  const deliverableHex = bytes32ToHex(deliverableHashBytes);
  const isZeroDeliv = deliverableHashBytes.every((b) => b === 0);
  const labelsHex = bytes32ToHex(labelsCommitBytes);
  const predsHex = bytes32ToHex(predsCommitBytes);
  const isZeroPreds = predsCommitBytes.every((b) => b === 0);

  const job: Job = {
    id: `sol-${jobId.toString()}`,
    title: `Solana Job #${jobId.toString()} (${pubkey.toBase58().slice(0, 6)}…)`,
    description: `On-chain Solana Anchor escrow at PDA ${pubkey.toBase58()}.`,
    lane,
    status,
    round,
    client: {
      name: `${client.toBase58().slice(0, 6)}…${client.toBase58().slice(-4)}`,
      kind: "human",
      address: client.toBase58(),
    },
    provider: {
      name: `${provider.toBase58().slice(0, 6)}…${provider.toBase58().slice(-4)}`,
      kind: "human",
      address: provider.toBase58(),
    },
    arbiterAddress: "Solana Arbiter (Config PDA)",
    arbiterName: "Configured Solana Arbiter",
    amount,
    clauses: ["On-chain specification clauses anchored via specHash."],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deliverBy: deliverBySec * 1000,
    reviewWindowSeconds: reviewWindowSec,
    reviewWindowEnds:
      (deliveredAtSec > 0 ? deliveredAtSec + reviewWindowSec : deliverBySec) * 1000,
    proofWindowEnds: deliveredAtSec > 0 ? (deliveredAtSec + proofWindowSec) * 1000 : undefined,
    appealWindowEnds:
      roundFinalizedAtSec > 0 ? (roundFinalizedAtSec + 3600) * 1000 : undefined,
    deliverableHash: isZeroDeliv ? undefined : deliverableHex,
    labelsCommitment: lane === "A_OBJECTIVE" ? labelsHex : undefined,
    predictionsCommitment: lane === "A_OBJECTIVE" && !isZeroPreds ? predsHex : undefined,
    thresholdBps: lane === "A_OBJECTIVE" ? thresholdBps : undefined,
    testSetSize: lane === "A_OBJECTIVE" ? 64 : undefined,
    proofStatus: status === "Settled" && lane === "A_OBJECTIVE" ? "verified" : "none",
    ruling: hasRuling ? ruling : undefined,
    appealBond:
      appealBondAmount > 0n
        ? {
            amount: appealBondAmount,
            postedBy: appealBondPayer.equals(client) ? "client" : "provider",
            round,
            status: status === "Settled" ? "refunded" : "locked",
            baselineRuling: appealBaselineRuling,
          }
        : undefined,
    evidence: {
      deliverableSummary: isZeroDeliv
        ? "Awaiting provider delivery on Solana."
        : `Deliverable hash anchored on Solana (${deliverableHex.slice(0, 14)}…).`,
      testOutput: "On-chain evidence anchored via evidenceRoot.",
      clientStatement: "Stored on-chain via evidenceRoot.",
      providerStatement: "Stored on-chain via deliverableHash.",
    },
    verdicts: [],
  };

  return {
    jobId,
    client,
    provider,
    amount,
    deliverBySec,
    reviewWindowSec,
    deliveredAtSec,
    proofWindowSec,
    deliverableHex,
    isZeroDeliv,
    labelsHex,
    predsHex,
    isZeroPreds,
    thresholdBps,
    lane,
    status,
    round,
    ruling,
    hasRuling,
    roundFinalizedAtSec,
    appealBondAmount,
    appealBondPayer,
    appealBaselineRuling,
    commitDeadlineSec,
    revealDeadlineSec,
    commitCount,
    revealCount,
    votes,
    commitments,
    revealed,
    job,
  };
}
