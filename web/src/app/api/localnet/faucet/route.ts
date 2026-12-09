import { NextResponse } from "next/server";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { readLocalnetConfig, resolveClusterRpc, sendAndConfirmHttp } from "@/lib/solanaServer";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { pubkey?: string };
    if (!body?.pubkey) {
      return NextResponse.json({ error: "Missing wallet pubkey." }, { status: 400 });
    }
    const recipient = new PublicKey(body.pubkey);
    const localCfg = await readLocalnetConfig();
    if (!localCfg.mintAuthoritySecretKey) {
      return NextResponse.json(
        { error: "Localnet mintAuthoritySecretKey missing. Re-run setup_localnet.mjs." },
        { status: 500 }
      );
    }

    const conn = new Connection(resolveClusterRpc("solana-localnet"), "confirmed");
    const mintAuth = Keypair.fromSecretKey(Uint8Array.from(localCfg.mintAuthoritySecretKey));
    const mint = new PublicKey(localCfg.usdcMint);

    const bal = await conn.getBalance(recipient);
    if (bal < 3 * LAMPORTS_PER_SOL) {
      const airSig = await conn.requestAirdrop(recipient, 5 * LAMPORTS_PER_SOL);
      for (let i = 0; i < 40; i++) {
        const st = (await conn.getSignatureStatuses([airSig])).value[0];
        if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") {
          break;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    const ata = getAssociatedTokenAddressSync(mint, recipient);
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(mintAuth.publicKey, ata, recipient, mint),
      createMintToCheckedInstruction(mint, ata, mintAuth.publicKey, 5_000_000_000n, 6)
    );
    const sig = await sendAndConfirmHttp(conn, tx, [mintAuth]);

    return NextResponse.json({
      ok: true,
      usdcMint: mint.toBase58(),
      ata: ata.toBase58(),
      signature: sig,
      fundedUsdc: "5000.00",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Localnet faucet failed." },
      { status: 500 }
    );
  }
}
