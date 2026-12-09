import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { decodeSolanaJobAccount } from "../solanaCodec";
import { computeSolanaVoteCommitment, deriveDeterministicSalt } from "../solanaServer";
import { hydrateJobWithMetadata } from "../evidenceClient";

describe("Solana codec, deterministic salt/commitments, and evidence hydration", () => {
  it("computes deterministic 32-byte vote commitments and salts", () => {
    const kp = Keypair.generate();
    const s1 = deriveDeterministicSalt(kp.secretKey, 1n, 1);
    const s2 = deriveDeterministicSalt(kp.secretKey, 1n, 2);
    expect(s1).toHaveLength(32);
    expect(Buffer.from(s1)).not.toEqual(Buffer.from(s2));

    const cPay = computeSolanaVoteCommitment({
      jobId: 1n,
      round: 1,
      jurorPubkey: kp.publicKey,
      outcome: "PayProvider",
      salt: s1,
    });
    const cRef = computeSolanaVoteCommitment({
      jobId: 1n,
      round: 1,
      jurorPubkey: kp.publicKey,
      outcome: "RefundClient",
      salt: s1,
    });
    expect(cPay).toHaveLength(32);
    expect(Buffer.from(cPay)).not.toEqual(Buffer.from(cRef));
  });

  it("decodes a Borsh Job account and hydrates rich off-chain evidence", () => {
    const pda = Keypair.generate().publicKey;
    const client = Keypair.generate().publicKey;
    const provider = Keypair.generate().publicKey;
    const buf = new Uint8Array(600);
    const view = new DataView(buf.buffer);
    let offset = 8; // discriminator
    view.setBigUint64(offset, 7n, true);
    offset += 8;
    buf.set(client.toBytes(), offset);
    offset += 32;
    buf.set(provider.toBytes(), offset);
    offset += 32;
    view.setBigUint64(offset, 500_000_000n, true); // 500 USDC
    offset += 8;
    offset += 32; // spec_hash
    view.setBigInt64(offset, 1_750_010_000n, true);
    offset += 8;
    view.setBigInt64(offset, 3600n, true);
    offset += 8;
    view.setBigInt64(offset, 0n, true);
    offset += 8;
    view.setBigInt64(offset, 7200n, true);
    offset += 8;
    offset += 32 * 3; // deliverable, labels, preds
    view.setUint16(offset, 0, true);
    offset += 2;
    buf[offset++] = 1; // B_SUBJECTIVE
    buf[offset++] = 3; // Disputed
    buf[offset++] = 1; // round 1
    offset += 32; // evidence_root
    buf[offset++] = 0; // ruling
    buf[offset++] = 0; // has_ruling
    offset += 8; // round_finalized_at
    view.setBigUint64(offset, 0n, true); // appeal_bond_amount
    offset += 8;
    buf.set(PublicKey.default.toBytes(), offset);

    const decoded = decodeSolanaJobAccount(pda, buf);
    expect(decoded.job.id).toBe("sol-7");
    expect(decoded.job.amount).toBe(500_000_000n);
    expect(decoded.job.status).toBe("Disputed");
    expect(decoded.job.lane).toBe("B_SUBJECTIVE");

    const hydrated = hydrateJobWithMetadata(decoded.job, {
      key: "solana-localnet:7",
      title: "Custom Solana UI Deliverable",
      clauses: ["Clause 1", "Clause 2"],
      evidence: {
        deliverableSummary: "Delivered React app + screenshots",
        testOutput: "19/19 vitest passed",
      },
      updatedAt: Date.now(),
    });
    expect(hydrated.title).toBe("Custom Solana UI Deliverable");
    expect(hydrated.clauses).toEqual(["Clause 1", "Clause 2"]);
    expect(hydrated.evidence.deliverableSummary).toBe("Delivered React app + screenshots");
  });
});
