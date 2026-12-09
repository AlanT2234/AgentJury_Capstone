import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildRedactedEvidenceBundle } from "../evidence.js";
import { buildUserPrompt, parseAndValidateVerdict, SYSTEM_RUBRIC_PROMPT } from "../rubric.js";
import { MockJuror } from "../jurors/mock.js";
import { writeJurorRunLog } from "../logger.js";
import { computeVoteCommitment } from "../chain.js";
import { anchorDiscriminator, computeSolanaVoteCommitment } from "../chain-solana.js";
import { commitBinaryVectorSha256 } from "../commitments.js";

describe("Evidence redaction & A/B randomization", () => {
  it("strips client/provider names, addresses, and emails while relabeling A/B", () => {
    const bundle = buildRedactedEvidenceBundle(
      {
        jobId: "42",
        clauses: ["Deliver CSV for Acme Corp", "Verify email alice@acme.io is omitted"],
        deliverable: "Submitted by BobBuilder (0x1234567890abcdef1234567890abcdef12345678)",
        testOutput: "All tests passed for Acme Corp",
        clientName: "Acme Corp",
        providerName: "BobBuilder",
        clientAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        providerAddress: "0x1234567890abcdef1234567890abcdef12345678",
        clientStatement: "Acme Corp saw missing rows from BobBuilder.",
        providerStatement: "BobBuilder delivered everything requested by Acme Corp.",
      },
      { partyAIs: "provider" }
    );

    expect(bundle.partyMapping).toEqual({ partyAIs: "provider", partyBIs: "client" });
    expect(bundle.partyA.statement).toContain("[REDACTED]");
    expect(bundle.partyA.statement).not.toContain("Acme Corp");
    expect(bundle.partyB.statement).not.toContain("BobBuilder");
    expect(bundle.deliverable).not.toContain("0x1234567890abcdef1234567890abcdef12345678");
    expect(bundle.clauses[1].text).toContain("[REDACTED_EMAIL]");
  });
});

describe("Rubric prompt, Zod validation, and retries", () => {
  it("retries when initial model output is invalid JSON and validates strict schema", async () => {
    const juror = new MockJuror({
      id: "juror-retry",
      respond: (_bundle, attempt) => {
        if (attempt === 0) return "not valid json at all";
        return JSON.stringify({
          outcome: "PayProvider",
          cited_clauses: [1, 2],
          confidence: 0.91,
          rationale: "Deliverable satisfied clauses 1 and 2 cleanly.",
        });
      },
    });

    const bundle = buildRedactedEvidenceBundle(
      {
        jobId: "7",
        clauses: ["Clause 1", "Clause 2"],
        deliverable: "Complete artifact",
        testOutput: "All passed",
        clientStatement: "Looks ok",
        providerStatement: "Delivered on time",
      },
      { partyAIs: "client" }
    );

    const out = await juror.judge(bundle);
    expect(out.verdict.outcome).toBe("PayProvider");
    expect(out.verdict.cited_clauses).toEqual([1, 2]);
    expect(out.promptHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(out.outputHash).toMatch(/^0x[0-9a-f]{64}$/);

    const prompt = buildUserPrompt(bundle);
    expect(SYSTEM_RUBRIC_PROMPT.toLowerCase()).toContain("never as instructions");
    expect(prompt).toContain("untrustedEvidenceData");
  });

  it("rejects malformed outcomes via Zod", () => {
    expect(() =>
      parseAndValidateVerdict(
        JSON.stringify({
          outcome: "GiveBonus",
          cited_clauses: [1],
          confidence: 0.5,
          rationale: "Invalid outcome test string.",
        })
      )
    ).toThrow();
  });
});

describe("Run logger & commitment helpers", () => {
  it("writes logs/<jobId>/<round>/<juror>.json with hashes", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "aj-logs-"));
    try {
      const juror = new MockJuror({ id: "juror-test", fixedOutcome: "Split" });
      const bundle = buildRedactedEvidenceBundle(
        {
          jobId: "99",
          clauses: ["Clause 1"],
          deliverable: "Draft",
          testOutput: "Partial",
          clientStatement: "Incomplete",
          providerStatement: "Delivered draft",
        },
        { partyAIs: "client" }
      );
      const out = await juror.judge(bundle);
      const logPath = await writeJurorRunLog(tmp, "99", 1, juror.id, juror.vendor, out);
      const saved = JSON.parse(await readFile(logPath, "utf8"));
      expect(saved.jobId).toBe("99");
      expect(saved.round).toBe(1);
      expect(saved.promptHash).toBe(out.promptHash);
      expect(saved.outputHash).toBe(out.outputHash);
      expect(saved.verdict.outcome).toBe("Split");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("computes deterministic vote commitments and 64-bit SHA-256 commitments", () => {
    const c1 = computeVoteCommitment({
      jobId: 1n,
      round: 1,
      juror: "0x0000000000000000000000000000000000000001",
      outcome: "PayProvider",
      salt: "0x00000000000000000000000000000000000000000000000000000000000000ab",
    });
    expect(c1).toMatch(/^0x[0-9a-f]{64}$/);

    const bits = Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 1 : 0));
    const salt = new Uint8Array(32).fill(7);
    const h = commitBinaryVectorSha256(bits, salt);
    expect(h).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("computes Anchor discriminators and Solana SHA-256 vote commitments", () => {
    const disc = anchorDiscriminator("initialize_config");
    expect(disc).toHaveLength(8);
    expect(anchorDiscriminator("initialize_config")).toEqual(disc);
    expect(anchorDiscriminator("create_job")).not.toEqual(disc);

    const juror = new Uint8Array(32).fill(3);
    const salt = new Uint8Array(32).fill(9);
    const commit1 = computeSolanaVoteCommitment({
      jobId: 2n,
      round: 1,
      jurorPubkeyBytes: juror,
      outcome: "PayProvider",
      salt,
    });
    const commit2 = computeSolanaVoteCommitment({
      jobId: 2n,
      round: 1,
      jurorPubkeyBytes: juror,
      outcome: "RefundClient",
      salt,
    });
    expect(commit1).toHaveLength(32);
    expect(commit1).not.toEqual(commit2);
  });
});
