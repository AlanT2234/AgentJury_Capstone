import { createHash } from "node:crypto";
import { OUTCOME_TO_UINT, type Outcome } from "./types.js";

/**
 * Computes an Anchor 8-byte instruction discriminator: sha256("global:<name>")[0..8].
 */
export function anchorDiscriminator(snakeName: string): Uint8Array {
  const hash = createHash("sha256").update(`global:${snakeName}`).digest();
  return new Uint8Array(hash.subarray(0, 8));
}

/**
 * Matches Solana program `escrow.rs`:
 *   hashv(&[&job_id.to_le_bytes(), &[round], juror.as_ref(), &[outcome], &salt]) (SHA-256)
 */
export function computeSolanaVoteCommitment(params: {
  jobId: bigint;
  round: number;
  jurorPubkeyBytes: Uint8Array;
  outcome: Outcome;
  salt: Uint8Array;
}): Uint8Array {
  if (params.jurorPubkeyBytes.length !== 32) {
    throw new Error("Expected 32-byte Solana juror pubkey");
  }
  if (params.salt.length !== 32) {
    throw new Error("Expected 32-byte salt");
  }
  const jobIdLe = new Uint8Array(8);
  new DataView(jobIdLe.buffer).setBigUint64(0, params.jobId, true);
  const roundByte = new Uint8Array([params.round]);
  const outcomeByte = new Uint8Array([OUTCOME_TO_UINT[params.outcome]]);

  const digest = createHash("sha256")
    .update(jobIdLe)
    .update(roundByte)
    .update(params.jurorPubkeyBytes)
    .update(outcomeByte)
    .update(params.salt)
    .digest();
  return new Uint8Array(digest);
}

export const SOLANA_DEFAULT_PROGRAM_ID = "3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW";
export const SOLANA_DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
