import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { decodeSolanaJobAccount } from "../solanaCodec";
import { computeSolanaVoteCommitment, deriveDeterministicSalt } from "../solanaServer";
import { hydrateJobWithMetadata } from "../evidenceClient";
import { computeBundleSha256 } from "../evidenceStore";
import { buildRedactedJuryPrompt, parseVerdictJson } from "../liveJurors";
import { resolveEffectiveRole } from "../walletRole";
import { computeEvmVoteCommitment, deriveEvmDeterministicSalt } from "../evmServer";
import { getDefaultSolanaUsdcMint } from "../../services/solana/SolanaJobService";
import { getArcEscrowAddress, getArcUsdcAddress } from "../../services/evm/EvmJobService";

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
    let offset = 8;
    view.setBigUint64(offset, 7n, true);
    offset += 8;
    buf.set(client.toBytes(), offset);
    offset += 32;
    buf.set(provider.toBytes(), offset);
    offset += 32;
    view.setBigUint64(offset, 500_000_000n, true);
    offset += 8;
    offset += 32;
    view.setBigInt64(offset, 1_750_010_000n, true);
    offset += 8;
    view.setBigInt64(offset, 3600n, true);
    offset += 8;
    view.setBigInt64(offset, 0n, true);
    offset += 8;
    view.setBigInt64(offset, 7200n, true);
    offset += 8;
    offset += 32 * 3;
    view.setUint16(offset, 0, true);
    offset += 2;
    buf[offset++] = 1;
    buf[offset++] = 3;
    buf[offset++] = 1;
    offset += 32;
    buf[offset++] = 0;
    buf[offset++] = 0;
    offset += 8;
    view.setBigUint64(offset, 0n, true);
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

    const h1 = computeBundleSha256({
      key: "solana-localnet:7",
      title: "Custom Solana UI Deliverable",
      clauses: ["Clause 1", "Clause 2"],
      updatedAt: 1,
    });
    expect(h1).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("redacts identities for live LLM jurors, parses JSON verdicts, and infers live wallet roles", () => {
    const clientPk = Keypair.generate().publicKey.toBase58();
    const providerPk = Keypair.generate().publicKey.toBase58();
    const arbiterPk = Keypair.generate().publicKey.toBase58();

    const sampleJob = {
      id: "sol-1",
      title: "Test",
      description: "Test",
      lane: "B_SUBJECTIVE" as const,
      status: "Disputed" as const,
      round: 1,
      client: { name: "Acme Corp", kind: "company" as const, address: clientPk },
      provider: { name: "BobBuilder", kind: "agent" as const, address: providerPk },
      arbiterAddress: arbiterPk,
      arbiterName: "Arbiter",
      amount: 100_000_000n,
      clauses: ["Acme Corp requires clean unit tests"],
      createdAt: 0,
      updatedAt: 0,
      deliverBy: 0,
      reviewWindowSeconds: 3600,
      reviewWindowEnds: 0,
      proofStatus: "none" as const,
      evidence: {
        deliverableSummary: `BobBuilder (${providerPk}) delivered full code.`,
        testOutput: "All tests passed",
        clientStatement: "Acme Corp claims clause 1 incomplete.",
        providerStatement: "BobBuilder verified all checks.",
      },
      verdicts: [],
    };

    const { userPrompt, promptHash } = buildRedactedJuryPrompt(sampleJob, 1);
    expect(userPrompt).not.toContain("Acme Corp");
    expect(userPrompt).not.toContain("BobBuilder");
    expect(userPrompt).not.toContain(providerPk);
    expect(promptHash).toMatch(/^0x[0-9a-f]{64}$/);

    const parsed = parseVerdictJson(
      '```json\n{"outcome":"PayProvider","cited_clauses":[1],"confidence":0.89,"rationale":"Passed all checks."}\n```'
    );
    expect(parsed.outcome).toBe("PayProvider");
    expect(parsed.cited_clauses).toEqual([1]);

    expect(
      resolveEffectiveRole({
        chainMode: "solana-localnet",
        demoRole: "observer",
        job: sampleJob,
        solanaAddress: providerPk,
        evmAddress: null,
      }).effectiveRole
    ).toBe("provider");

    expect(
      resolveEffectiveRole({
        chainMode: "solana-localnet",
        demoRole: "client",
        job: sampleJob,
        solanaAddress: Keypair.generate().publicKey.toBase58(),
        evmAddress: null,
      }).effectiveRole
    ).toBe("observer");

    const evmSalt = deriveEvmDeterministicSalt(
      "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
      1n,
      1
    );
    const evmCommit = computeEvmVoteCommitment({
      jobId: 1n,
      round: 1,
      juror: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
      outcome: "Split",
      salt: evmSalt,
    });
    expect(evmCommit).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("resolves per-cluster Solana USDC mint and Arc EVM contract overrides", () => {
    const prevDevMint = process.env.NEXT_PUBLIC_SOLANA_DEVNET_USDC_MINT;
    const prevTestMint = process.env.NEXT_PUBLIC_SOLANA_TESTNET_USDC_MINT;
    const prevLocalEscrow = process.env.NEXT_PUBLIC_ARC_LOCAL_ESCROW_ADDRESS;
    const prevTestEscrow = process.env.NEXT_PUBLIC_ARC_TESTNET_ESCROW_ADDRESS;

    process.env.NEXT_PUBLIC_SOLANA_DEVNET_USDC_MINT =
      "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
    process.env.NEXT_PUBLIC_SOLANA_TESTNET_USDC_MINT =
      "E1vjcpeGWvWh2TGT7VG2bzh5eLEFiiTK3MsZNaXPnPKD";
    process.env.NEXT_PUBLIC_ARC_LOCAL_ESCROW_ADDRESS =
      "0x1111111111111111111111111111111111111111";
    process.env.NEXT_PUBLIC_ARC_TESTNET_ESCROW_ADDRESS =
      "0x2222222222222222222222222222222222222222";

    expect(getDefaultSolanaUsdcMint("solana-devnet")).toBe(
      "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
    );
    expect(getDefaultSolanaUsdcMint("solana-testnet")).toBe(
      "E1vjcpeGWvWh2TGT7VG2bzh5eLEFiiTK3MsZNaXPnPKD"
    );
    expect(getArcEscrowAddress(31337)).toBe("0x1111111111111111111111111111111111111111");
    expect(getArcEscrowAddress(5042002)).toBe("0x2222222222222222222222222222222222222222");
    expect(getArcUsdcAddress(5042002)).toBe("0x3600000000000000000000000000000000000000");

    process.env.NEXT_PUBLIC_SOLANA_DEVNET_USDC_MINT = prevDevMint;
    process.env.NEXT_PUBLIC_SOLANA_TESTNET_USDC_MINT = prevTestMint;
    process.env.NEXT_PUBLIC_ARC_LOCAL_ESCROW_ADDRESS = prevLocalEscrow;
    process.env.NEXT_PUBLIC_ARC_TESTNET_ESCROW_ADDRESS = prevTestEscrow;
  });
});
