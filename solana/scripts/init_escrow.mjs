import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const webNodeModules = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../../web/node_modules");
const {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} = require(path.join(webNodeModules, "@solana/web3.js"));
const { createMint, TOKEN_PROGRAM_ID } = require(path.join(webNodeModules, "@solana/spl-token"));

const PROGRAM_ID = new PublicKey(
  process.env.SOLANA_PROGRAM_ID || "3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW"
);
const RPC_URL = process.env.SOLANA_RPC_URL || "http://127.0.0.1:8899";
const KEYPAIR_PATH =
  process.env.SOLANA_KEYPAIR_PATH || path.join(os.homedir(), ".config", "solana", "id.json");

function anchorDisc(name) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function i64Le(val) {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(val), 0);
  return b;
}

async function main() {
  const secret = JSON.parse(readFileSync(KEYPAIR_PATH, "utf8"));
  const payer = Keypair.fromSecretKey(Uint8Array.from(secret));
  const conn = new Connection(RPC_URL, "confirmed");

  const progInfo = await conn.getAccountInfo(PROGRAM_ID);
  if (!progInfo) {
    throw new Error(
      `Program ${PROGRAM_ID.toBase58()} is not deployed on ${RPC_URL}. Run 'anchor deploy --provider.cluster <cluster>' first.`
    );
  }

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
  const existing = await conn.getAccountInfo(configPda);
  if (existing) {
    const mint = new PublicKey(existing.data.subarray(8 + 32, 8 + 64));
    console.log("EscrowConfig already initialized:", configPda.toBase58());
    console.log("USDC Mint:", mint.toBase58());
    return;
  }

  const usdcMint = process.env.SOLANA_USDC_MINT
    ? new PublicKey(process.env.SOLANA_USDC_MINT)
    : await createMint(conn, payer, payer.publicKey, null, 6);

  const arbiter = payer.publicKey;
  const jurors = Array.from({ length: 5 }, (_, i) => Keypair.generate().publicKey);

  const data = Buffer.concat([
    anchorDisc("initialize_config"),
    arbiter.toBuffer(),
    ...jurors.map((j) => j.toBuffer()),
    i64Le(86400),
    i64Le(86400),
    i64Le(172800),
    i64Le(604800),
  ]);

  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: payer.publicKey, isSigner: true, isWritable: true },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: configPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [payer]);
  console.log("Initialized EscrowConfig:", configPda.toBase58());
  console.log("USDC Mint:", usdcMint.toBase58());
  console.log("Signature:", sig);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
