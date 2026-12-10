import { createHash } from "node:crypto";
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

const CLUSTER_RPCS = {
  devnet: "https://api.devnet.solana.com",
  testnet: "https://api.testnet.solana.com",
  localnet: "http://127.0.0.1:8899",
};

function parseClusterFlag() {
  const idx = process.argv.indexOf("--cluster");
  if (idx !== -1 && process.argv[idx + 1]) {
    const val = process.argv[idx + 1].toLowerCase();
    if (val in CLUSTER_RPCS) return val;
    throw new Error(`Unknown --cluster "${val}". Use devnet, testnet, or localnet.`);
  }
  const rpc = process.env.SOLANA_RPC_URL || "";
  if (rpc.includes("devnet")) return "devnet";
  if (rpc.includes("testnet")) return "testnet";
  return "localnet";
}

const CLUSTER = parseClusterFlag();
const PROGRAM_ID = new PublicKey(
  process.env.SOLANA_PROGRAM_ID || "3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW"
);
const RPC_URL = process.env.SOLANA_RPC_URL || CLUSTER_RPCS[CLUSTER];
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

function resolveJurors(KeypairCls, PublicKeyCls) {
  if (process.env.SOLANA_JUROR_SECRET_KEYS) {
    const raw = JSON.parse(process.env.SOLANA_JUROR_SECRET_KEYS);
    if (!Array.isArray(raw) || raw.length !== 5) {
      throw new Error("SOLANA_JUROR_SECRET_KEYS must be a JSON array of 5 secret keys.");
    }
    const keypairs = raw.map((sk) => KeypairCls.fromSecretKey(Uint8Array.from(sk)));
    return { pubkeys: keypairs.map((kp) => kp.publicKey), keypairs };
  }
  if (process.env.SOLANA_JUROR_PUBKEYS) {
    const raw = process.env.SOLANA_JUROR_PUBKEYS.trim();
    const list = raw.startsWith("[") ? JSON.parse(raw) : raw.split(",").map((s) => s.trim());
    if (!Array.isArray(list) || list.length !== 5) {
      throw new Error("SOLANA_JUROR_PUBKEYS must provide 5 public keys.");
    }
    return { pubkeys: list.map((pk) => new PublicKeyCls(pk)), keypairs: null };
  }
  const keypairs = Array.from({ length: 5 }, () => KeypairCls.generate());
  return { pubkeys: keypairs.map((kp) => kp.publicKey), keypairs };
}

async function main() {
  const secret = JSON.parse(readFileSync(KEYPAIR_PATH, "utf8"));
  const payer = Keypair.fromSecretKey(Uint8Array.from(secret));
  const conn = new Connection(RPC_URL, "confirmed");

  const progInfo = await conn.getAccountInfo(PROGRAM_ID);
  if (!progInfo) {
    throw new Error(
      `Program ${PROGRAM_ID.toBase58()} is not deployed on ${RPC_URL}. Deploy target/deploy/solana.so first.`
    );
  }

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
  const existing = await conn.getAccountInfo(configPda);
  if (existing) {
    const owner = new PublicKey(existing.data.subarray(8, 40));
    const mint = new PublicKey(existing.data.subarray(40, 72));
    const arbiter = new PublicKey(existing.data.subarray(72, 104));
    const jurors = Array.from({ length: 5 }, (_, i) =>
      new PublicKey(existing.data.subarray(104 + i * 32, 104 + (i + 1) * 32)).toBase58()
    );
    console.log("EscrowConfig already initialized:", configPda.toBase58());
    console.log("Owner:", owner.toBase58());
    console.log("Arbiter:", arbiter.toBase58());
    console.log("USDC Mint:", mint.toBase58());
    console.log("Jurors:", jurors.join(", "));
    return;
  }

  const usdcMint = process.env.SOLANA_USDC_MINT
    ? new PublicKey(process.env.SOLANA_USDC_MINT)
    : await createMint(conn, payer, payer.publicKey, null, 6);

  const arbiter = process.env.SOLANA_ARBITER_PUBKEY
    ? new PublicKey(process.env.SOLANA_ARBITER_PUBKEY)
    : payer.publicKey;
  const { pubkeys: jurorPubkeys, keypairs: jurorKeypairs } = resolveJurors(Keypair, PublicKey);

  // Fund freshly generated jurors with tiny fee reserves if payer has headroom
  const fundSol = Number(process.env.JUROR_FUND_SOL || "0.05");
  if (jurorKeypairs && fundSol > 0) {
    const lamportsEach = Math.round(fundSol * LAMPORTS_PER_SOL);
    const payerBal = await conn.getBalance(payer.publicKey);
    if (payerBal > lamportsEach * 5 + 0.05 * LAMPORTS_PER_SOL) {
      const fundTx = new Transaction();
      for (const j of jurorKeypairs) {
        fundTx.add(
          SystemProgram.transfer({
            fromPubkey: payer.publicKey,
            toPubkey: j.publicKey,
            lamports: lamportsEach,
          })
        );
      }
      await sendAndConfirmTransaction(conn, fundTx, [payer]);
    } else {
      console.warn(
        "Skipped funding juror fee accounts (insufficient payer SOL headroom); fund them before running /api/jury."
      );
    }
  }

  const data = Buffer.concat([
    anchorDisc("initialize_config"),
    arbiter.toBuffer(),
    ...jurorPubkeys.map((j) => j.toBuffer()),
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
  console.log(`Initialized EscrowConfig (${CLUSTER}):`, configPda.toBase58());
  console.log("Owner:", payer.publicKey.toBase58());
  console.log("Arbiter:", arbiter.toBase58());
  console.log("USDC Mint:", usdcMint.toBase58());
  console.log("Signature:", sig);

  if (jurorKeypairs) {
    const secretKeys = jurorKeypairs.map((kp) => Array.from(kp.secretKey));
    const outDir = path.join(solanaDir, ".localnet");
    mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, `escrow-${CLUSTER}.json`);
    if (!existsSync(outFile) || process.env.OVERWRITE_CLUSTER_CONFIG === "1") {
      writeFileSync(
        outFile,
        JSON.stringify(
          {
            cluster: CLUSTER,
            rpcUrl: RPC_URL,
            programId: PROGRAM_ID.toBase58(),
            configPda: configPda.toBase58(),
            usdcMint: usdcMint.toBase58(),
            ownerPubkey: payer.publicKey.toBase58(),
            arbiterPubkey: arbiter.toBase58(),
            jurorPubkeys: jurorPubkeys.map((p) => p.toBase58()),
            jurorSecretKeys: secretKeys,
          },
          null,
          2
        )
      );
      console.log(`Saved cluster config (gitignored) to: ${outFile}`);
    }
    console.log("\nAdd to web/.env.local:");
    if (CLUSTER === "devnet") {
      console.log(`NEXT_PUBLIC_SOLANA_DEVNET_USDC_MINT=${usdcMint.toBase58()}`);
    } else if (CLUSTER === "testnet") {
      console.log(`NEXT_PUBLIC_SOLANA_TESTNET_USDC_MINT=${usdcMint.toBase58()}`);
    }
    console.log(`SOLANA_JUROR_SECRET_KEYS=${JSON.stringify(secretKeys)}`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
