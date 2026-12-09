import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(
  new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
);
const solanaDir = path.resolve(scriptDir, "..");
const webNodeModules = path.resolve(solanaDir, "../web/node_modules");

const {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} = require(path.join(webNodeModules, "@solana/web3.js"));
const { createMint } = require(path.join(webNodeModules, "@solana/spl-token"));

const PROGRAM_ID = new PublicKey(
  process.env.SOLANA_PROGRAM_ID || "3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW"
);
const RPC_URL = process.env.SOLANA_RPC_URL || "http://127.0.0.1:8899";
const KEYPAIR_PATH =
  process.env.SOLANA_KEYPAIR_PATH || path.join(os.homedir(), ".config", "solana", "id.json");
const LOCALNET_DIR = path.join(solanaDir, ".localnet");
const CONFIG_OUT_PATH = path.join(LOCALNET_DIR, "escrow-local.json");

function anchorDisc(name) {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function i64Le(val) {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(val), 0);
  return b;
}

async function ensureValidatorReady(conn) {
  for (let i = 0; i < 30; i++) {
    try {
      await conn.getSlot();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(`Solana validator at ${RPC_URL} did not become ready within 30s.`);
}

async function main() {
  const secret = JSON.parse(readFileSync(KEYPAIR_PATH, "utf8"));
  const payer = Keypair.fromSecretKey(Uint8Array.from(secret));
  const conn = new Connection(RPC_URL, "confirmed");

  await ensureValidatorReady(conn);

  const payerBal = await conn.getBalance(payer.publicKey);
  if (payerBal < 10 * LAMPORTS_PER_SOL) {
    const sig = await conn.requestAirdrop(payer.publicKey, 20 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
  }

  let progInfo = await conn.getAccountInfo(PROGRAM_ID);
  if (!progInfo) {
    const soPath = path.join(solanaDir, "target/deploy/solana.so");
    const progKpPath = path.join(solanaDir, "target/deploy/solana-keypair.json");
    console.log("Deploying solana.so to", RPC_URL, "...");
    execSync(
      `solana program deploy "${soPath}" --program-id "${progKpPath}" --url "${RPC_URL}"`,
      { stdio: "inherit" }
    );
    progInfo = await conn.getAccountInfo(PROGRAM_ID);
  }
  if (!progInfo) {
    throw new Error("Program deployment failed.");
  }

  mkdirSync(LOCALNET_DIR, { recursive: true });
  let jurors = Array.from({ length: 5 }, () => Keypair.generate());
  if (existsSync(CONFIG_OUT_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(CONFIG_OUT_PATH, "utf8"));
      if (Array.isArray(prev.jurorSecretKeys) && prev.jurorSecretKeys.length === 5) {
        jurors = prev.jurorSecretKeys.map((sk) => Keypair.fromSecretKey(Uint8Array.from(sk)));
      }
    } catch {
      // ignore corrupt cache and regenerate
    }
  }

  // Ensure all 5 jurors hold SOL on localnet for commit_vote/reveal_vote tx fees
  for (const j of jurors) {
    const bal = await conn.getBalance(j.publicKey);
    if (bal < LAMPORTS_PER_SOL) {
      const sig = await conn.requestAirdrop(j.publicKey, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
    }
  }

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
  const existingCfg = await conn.getAccountInfo(configPda);

  let usdcMint;
  if (existingCfg) {
    usdcMint = new PublicKey(existingCfg.data.subarray(8 + 32, 8 + 64));
    console.log("EscrowConfig already initialized on Localnet:", configPda.toBase58());
  } else {
    usdcMint = await createMint(conn, payer, payer.publicKey, null, 6);
    const data = Buffer.concat([
      anchorDisc("initialize_config"),
      payer.publicKey.toBuffer(), // arbiter
      ...jurors.map((j) => j.publicKey.toBuffer()),
      i64Le(3600),
      i64Le(3600),
      i64Le(3600),
      i64Le(7200),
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
    console.log("Initialized EscrowConfig on Localnet:", configPda.toBase58(), "tx:", sig);
  }

  const out = {
    rpcUrl: RPC_URL,
    programId: PROGRAM_ID.toBase58(),
    configPda: configPda.toBase58(),
    usdcMint: usdcMint.toBase58(),
    payerPubkey: payer.publicKey.toBase58(),
    mintAuthoritySecretKey: Array.from(payer.secretKey),
    arbiterPubkey: payer.publicKey.toBase58(),
    jurorPubkeys: jurors.map((j) => j.publicKey.toBase58()),
    jurorSecretKeys: jurors.map((j) => Array.from(j.secretKey)),
  };
  writeFileSync(CONFIG_OUT_PATH, JSON.stringify(out, null, 2), "utf8");
  console.log("Saved localnet runtime config to", CONFIG_OUT_PATH);
  console.log("Localnet USDC Mint:", out.usdcMint);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
