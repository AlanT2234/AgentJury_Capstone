import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Connection, Keypair, PublicKey, Transaction, type Signer } from "@solana/web3.js";
import type { Outcome } from "@/services/types";

export interface LocalnetConfigFile {
  rpcUrl: string;
  programId: string;
  configPda: string;
  usdcMint: string;
  payerPubkey: string;
  mintAuthoritySecretKey?: number[];
  arbiterPubkey: string;
  jurorPubkeys: string[];
  jurorSecretKeys: number[][];
}

export function anchorDisc(snakeName: string): Buffer {
  return createHash("sha256").update(`global:${snakeName}`).digest().subarray(0, 8);
}

export function u64Le(val: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(val, 0);
  return b;
}

export function outcomeByte(outcome: Outcome): number {
  return outcome === "PayProvider" ? 0 : outcome === "RefundClient" ? 1 : 2;
}

export function deriveDeterministicSalt(
  jurorSecretKey: Uint8Array,
  jobId: bigint,
  round: number
): Uint8Array {
  return createHash("sha256")
    .update(jurorSecretKey.subarray(0, 32))
    .update(u64Le(jobId))
    .update(Buffer.from([round]))
    .digest();
}

export function computeSolanaVoteCommitment(params: {
  jobId: bigint;
  round: number;
  jurorPubkey: PublicKey;
  outcome: Outcome;
  salt: Uint8Array;
}): Uint8Array {
  return createHash("sha256")
    .update(u64Le(params.jobId))
    .update(Buffer.from([params.round]))
    .update(params.jurorPubkey.toBuffer())
    .update(Buffer.from([outcomeByte(params.outcome)]))
    .update(params.salt)
    .digest();
}

export async function readLocalnetConfig(): Promise<LocalnetConfigFile> {
  const cfgPath = path.resolve(process.cwd(), "../solana/.localnet/escrow-local.json");
  const raw = await readFile(cfgPath, "utf8");
  return JSON.parse(raw) as LocalnetConfigFile;
}

export function resolveClusterRpc(cluster?: string): string {
  if (cluster === "solana-localnet") {
    return process.env.NEXT_PUBLIC_SOLANA_LOCALNET_URL || "http://127.0.0.1:8899";
  }
  if (cluster === "solana-testnet") {
    return process.env.NEXT_PUBLIC_SOLANA_TESTNET_URL || "https://api.testnet.solana.com";
  }
  return process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";
}

export async function loadClusterJurorKeypairs(cluster?: string): Promise<{
  connection: Connection;
  programId: PublicKey;
  jurors: Keypair[];
}> {
  const rpcUrl = resolveClusterRpc(cluster);
  const connection = new Connection(rpcUrl, "confirmed");
  const programId = new PublicKey(
    process.env.NEXT_PUBLIC_SOLANA_PROGRAM_ID || "3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW"
  );

  if (cluster === "solana-localnet" || !cluster) {
    const localCfg = await readLocalnetConfig();
    return {
      connection,
      programId: new PublicKey(localCfg.programId),
      jurors: localCfg.jurorSecretKeys.map((sk) => Keypair.fromSecretKey(Uint8Array.from(sk))),
    };
  }

  const rawEnv = process.env.SOLANA_JUROR_SECRET_KEYS;
  if (!rawEnv) {
    throw new Error(
      `Set SOLANA_JUROR_SECRET_KEYS (JSON array of 5 secret keys) to run live jurors on ${cluster}, or switch to Solana Localnet.`
    );
  }
  const parsed = JSON.parse(rawEnv) as number[][];
  return {
    connection,
    programId,
    jurors: parsed.map((sk) => Keypair.fromSecretKey(Uint8Array.from(sk))),
  };
}

/**
 * Sends a signed transaction and polls getSignatureStatuses over HTTP instead of
 * relying on WebSocket signatureSubscribe (immune to Next.js/ws bufferutil issues).
 */
export async function sendAndConfirmHttp(
  connection: Connection,
  transaction: Transaction,
  signers: Signer[]
): Promise<string> {
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  transaction.recentBlockhash = blockhash;
  transaction.feePayer = signers[0].publicKey;
  transaction.sign(...signers);
  const sig = await connection.sendRawTransaction(transaction.serialize(), {
    skipPreflight: false,
    preflightCommitment: "confirmed",
  });
  for (let i = 0; i < 60; i++) {
    const res = await connection.getSignatureStatuses([sig]);
    const st = res.value[0];
    if (st) {
      if (st.err) {
        throw new Error(`Solana transaction failed: ${JSON.stringify(st.err)}`);
      }
      if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") {
        return sig;
      }
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out confirming Solana transaction ${sig}`);
}
