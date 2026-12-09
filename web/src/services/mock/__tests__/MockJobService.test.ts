import { describe, expect, it } from "vitest";
import { MockJobService } from "@/services/mock/MockJobService";

describe("MockJobService state transitions", () => {
  it("seeds 8 jobs across the expected scenarios", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    const jobs = await svc.listJobs();
    expect(jobs).toHaveLength(8);
  });

  it("runs happy path Created -> Funded -> Delivered -> Settled (approve)", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    const created = await svc.createJob({
      title: "Test happy path",
      description: "Desc",
      lane: "A_OBJECTIVE",
      client: { name: "Client", kind: "company", address: "0x1" },
      provider: { name: "Provider", kind: "agent", address: "0x2" },
      amount: 1_000_000_000n,
      deliverBy: Date.now() + 86_400_000,
      reviewWindowSeconds: 3600,
      clauses: ["Clause 1"],
    });
    expect(created.status).toBe("Created");

    const funded = await svc.fund(created.id);
    expect(funded.status).toBe("Funded");

    const delivered = await svc.deliver(created.id, {
      deliverableHash: "0xabc",
      deliverableSummary: "Done",
      testOutput: "10/10 passed",
      providerStatement: "All clauses completed.",
    });
    expect(delivered.status).toBe("Delivered");
    expect(delivered.evidence.providerStatement).toBe("All clauses completed.");

    const updated = await svc.submitStatement(
      created.id,
      "provider",
      "Clarified test output details.",
      "12/12 passed"
    );
    expect(updated.evidence.providerStatement).toBe("Clarified test output details.");
    expect(updated.evidence.testOutput).toBe("12/12 passed");

    const settled = await svc.approve(created.id);
    expect(settled.status).toBe("Settled");
    expect(settled.ruling).toBe("PayProvider");
  });

  it("enforces invalid state transitions", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    await expect(svc.approve("job-101")).rejects.toThrow();
    await expect(svc.fund("job-102")).rejects.toThrow();
  });

  it("settles Lane A disputes via ZK proof Passed or Failed", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    await svc.fund("job-101");
    await svc.deliver("job-101", { deliverableHash: "0x1", deliverableSummary: "Model" });
    const disputed = await svc.dispute("job-101", "Verify holdout accuracy");
    expect(disputed.status).toBe("Disputed");

    const settled = await svc.submitProof("job-101", {
      predictionsCommitment: "0x2",
      passed: false,
    });
    expect(settled.status).toBe("Settled");
    expect(settled.proofStatus).toBe("verified");
    expect(settled.proofResult).toBe("Failed");
    expect(settled.ruling).toBe("RefundClient");
  });

  it("supports Lane B commit -> reveal -> appeal -> Round 2 -> Arbiter ruling", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    // job-107 starts in Round 1 sealed awaiting reveal
    const revealedR1 = await svc.runJuryReveal("job-107");
    expect(revealedR1.status).toBe("Revealing");
    expect(revealedR1.ruling).toBe("Split");

    // Reject empty/invalid appeal reason
    await expect(svc.appeal("job-107", "provider", "bad")).rejects.toThrow(/valid appeal reason/i);

    // Appeal with 10% bond and contested/neutral reason -> escalates cleanly to Arbiter
    const appealed = await svc.appeal(
      "job-107",
      "provider",
      "Requesting full panel review of clauses 2 and 3 against delivered screen copy."
    );
    expect(appealed.round).toBe(2);
    expect(appealed.appealBond?.amount).toBe(180_000_000n);
    expect(appealed.appealBond?.status).toBe("locked");

    // Round 2 ends in 2-2 tie (with 1 no_reveal) -> escalates to Round 3 Arbiter
    const afterR2 = await svc.runJury("job-107");
    expect(afterR2.round).toBe(3);
    expect(afterR2.status).toBe("Revealing");

    // Arbiter rules PayProvider (changes ruling from Round 1 Split -> bond refunded)
    const settled = await svc.arbiterRule("job-107", "PayProvider", "Evidence supports provider");
    expect(settled.status).toBe("Settled");
    expect(settled.ruling).toBe("PayProvider");
    expect(settled.appealBond?.status).toBe("refunded");
  });

  it("shifts Round 2 jury outcome dynamically based on appeal reason", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    await svc.runJuryReveal("job-107"); // Round 1 -> Split
    await svc.appeal(
      "job-107",
      "provider",
      "All checks passed, all tests verified complete and compliant with clauses."
    );
    const round2 = await svc.runJury("job-107");
    expect(round2.round).toBe(2);
    expect(round2.ruling).toBe("PayProvider");
    expect(round2.appealBond?.status).toBe("refunded");
  });

  it("rules RefundClient when client appeals with concrete failure reasons", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    await svc.runJuryReveal("job-107");
    await svc.appeal("job-107", "client", "Missing mandatory disclosures and broken layout checks.");
    const round2 = await svc.runJury("job-107");
    expect(round2.ruling).toBe("RefundClient");
  });

  it("rules RefundClient unanimously in Round 1 when provider inputs nothing", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    const job = await svc.createJob({
      title: "Empty delivery test",
      description: "Test missing work",
      lane: "B_SUBJECTIVE",
      client: { name: "Client", kind: "human", address: "0x1" },
      provider: { name: "Provider", kind: "agent", address: "0x2" },
      amount: 500_000_000n,
      deliverBy: Date.now() + 86_400_000,
      reviewWindowSeconds: 3600,
      clauses: ["Deliver working artifact."],
    });
    await svc.fund(job.id);
    await svc.deliver(job.id, { deliverableHash: "", deliverableSummary: "" });
    await svc.dispute(job.id, "Nothing was delivered.");

    const r1 = await svc.runJury(job.id);
    expect(r1.ruling).toBe("RefundClient");
    expect(r1.verdicts.every((v) => v.outcome === "RefundClient")).toBe(true);
  });

  it("supports Provider appeal scenarios with supplemental test logs (RefundClient -> PayProvider / Split)", async () => {
    const svc = new MockJobService({ delayMs: 0 });
    // Scenario A: Wrong env in R1 -> Provider appeals with reproducible CI log -> PayProvider + bond refunded
    const jobA = await svc.createJob({
      title: "HMAC verification middleware",
      description: "Env mismatch scenario",
      lane: "B_SUBJECTIVE",
      client: { name: "Client", kind: "company", address: "0x1" },
      provider: { name: "Provider", kind: "human", address: "0x2" },
      amount: 1_000_000_000n,
      deliverBy: Date.now() + 86_400_000,
      reviewWindowSeconds: 3600,
      clauses: ["Verify SHA-256 HMAC", "Pass integration tests"],
    });
    await svc.fund(jobA.id);
    await svc.deliver(jobA.id, {
      deliverableHash: "",
      deliverableSummary: "Delivered middleware and tests.",
      testOutput: "Client local run failed due to missing secret.",
      providerStatement: "Middleware works with configured secret.",
    });
    await svc.dispute(jobA.id, "Client CI failed and rejected deliverable.");
    const r1A = await svc.runJury(jobA.id);
    expect(r1A.ruling).toBe("RefundClient");

    await svc.appeal(
      jobA.id,
      "provider",
      "Client ran tests in a misconfigured environment without env vars; reproducible CI passed.",
      "Docker CI re-run: 24/24 tests passed cleanly (100% compliant)."
    );
    const r2A = await svc.runJury(jobA.id);
    expect(r2A.ruling).toBe("PayProvider");
    expect(r2A.appealBond?.status).toBe("refunded");
    expect(r2A.evidence.testOutput).toContain("24/24 tests passed cleanly");

    // Scenario B: Partial milestones -> Provider appeals RefundClient requesting 50/50 Split
    const jobB = await svc.createJob({
      title: "5-endpoint migration",
      description: "Partial delivery scenario",
      lane: "B_SUBJECTIVE",
      client: { name: "Client", kind: "company", address: "0x1" },
      provider: { name: "Provider", kind: "human", address: "0x2" },
      amount: 2_000_000_000n,
      deliverBy: Date.now() + 86_400_000,
      reviewWindowSeconds: 3600,
      clauses: ["Migrate 5 endpoints"],
    });
    await svc.fund(jobB.id);
    await svc.deliver(jobB.id, {
      deliverableHash: "",
      deliverableSummary: "Delivered 4 of 5 endpoints.",
      testOutput: "5th endpoint failed.",
      providerStatement: "4 of 5 endpoints tested.",
    });
    await svc.dispute(jobB.id, "5th endpoint missing and suite failed.");
    await svc.runJury(jobB.id);
    await svc.appeal(
      jobB.id,
      "provider",
      "Delivered 4 of 5 agreed milestones cleanly; requesting 50/50 split instead of total forfeiture."
    );
    const r2B = await svc.runJury(jobB.id);
    expect(r2B.ruling).toBe("Split");
  });
});
