import { deterministicHex } from "@/lib/format";
import {
  buildCommittedPanel,
  computeStrictMajorityOutcome,
  evaluateRevealedRound,
  isValidAppealReason,
} from "@/lib/juryEvaluator";
import type { JobService } from "@/services/JobService";
import { createSeedData, DEMO_ARBITER, JURY_PANEL_POOL } from "@/services/mock/seedData";
import type {
  AuditEvent,
  AuditEventType,
  CreateJobInput,
  DeliverInput,
  Job,
  Outcome,
  SubmitProofInput,
  Verdict,
} from "@/services/types";

export interface MockServiceOptions {
  delayMs?: number;
}

const DEFAULT_DELAY_MS = 180;

function cloneJob(job: Job): Job {
  return {
    ...job,
    client: { ...job.client },
    provider: { ...job.provider },
    clauses: [...job.clauses],
    evidence: { ...job.evidence },
    appealBond: job.appealBond ? { ...job.appealBond } : undefined,
    verdicts: job.verdicts.map((v) => ({
      ...v,
      citedClauses: v.citedClauses ? [...v.citedClauses] : undefined,
    })),
  };
}

export class MockJobService implements JobService {
  private jobs: Map<string, Job> = new Map();
  private events: Map<string, AuditEvent[]> = new Map();
  private listeners: Map<string, Set<(job: Job, events: AuditEvent[]) => void>> = new Map();
  private delayMs: number;
  private nextId = 109;

  constructor(options: MockServiceOptions = {}) {
    this.delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
    this.loadSeed();
  }

  private loadSeed(): void {
    this.jobs.clear();
    this.events.clear();
    const { jobs, eventsByJob } = createSeedData();
    for (const job of jobs) {
      this.jobs.set(job.id, cloneJob(job));
      this.events.set(job.id, [...(eventsByJob[job.id] ?? [])]);
    }
    this.nextId = 109;
  }

  private async wait(): Promise<void> {
    if (this.delayMs <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, this.delayMs));
  }

  private requireJob(jobId: string): Job {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job "${jobId}" not found.`);
    }
    return job;
  }

  private appendEvent(jobId: string, type: AuditEventType, details: string, actor?: string): void {
    const list = this.events.get(jobId) ?? [];
    const idx = list.length + 1;
    const evt: AuditEvent = {
      id: `${jobId}-evt-${idx}-${Date.now()}`,
      jobId,
      type,
      timestamp: Date.now(),
      txHash: deterministicHex(`${jobId}-${idx}-${type}-${Date.now()}`),
      actor,
      details,
    };
    list.push(evt);
    this.events.set(jobId, list);
  }

  private notify(jobId: string): void {
    const job = this.jobs.get(jobId);
    if (!job) return;
    const jobCopy = cloneJob(job);
    const evtsCopy = [...(this.events.get(jobId) ?? [])];
    const subs = this.listeners.get(jobId);
    if (subs) {
      for (const cb of subs) {
        cb(jobCopy, evtsCopy);
      }
    }
    const globalSubs = this.listeners.get("*");
    if (globalSubs) {
      for (const cb of globalSubs) {
        cb(jobCopy, evtsCopy);
      }
    }
  }

  async listJobs(): Promise<Job[]> {
    await this.wait();
    return Array.from(this.jobs.values())
      .map(cloneJob)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getJob(jobId: string): Promise<Job | null> {
    await this.wait();
    const job = this.jobs.get(jobId);
    return job ? cloneJob(job) : null;
  }

  async getAudit(jobId: string): Promise<AuditEvent[]> {
    await this.wait();
    return [...(this.events.get(jobId) ?? [])];
  }

  subscribe(jobId: string, cb: (job: Job, events: AuditEvent[]) => void): () => void {
    if (!this.listeners.has(jobId)) {
      this.listeners.set(jobId, new Set());
    }
    const set = this.listeners.get(jobId)!;
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  async resetDemoData(): Promise<void> {
    await this.wait();
    this.loadSeed();
    for (const jobId of this.jobs.keys()) {
      this.notify(jobId);
    }
  }

  async createJob(input: CreateJobInput): Promise<Job> {
    await this.wait();
    if (!input.title.trim()) {
      throw new Error("Job title is required.");
    }
    if (input.amount <= 0n) {
      throw new Error("Escrow amount must be greater than 0 USDC.");
    }
    const id = `job-${this.nextId++}`;
    const now = Date.now();
    const job: Job = {
      id,
      title: input.title.trim(),
      description: input.description.trim() || "Escrow agreement created in demo mode.",
      lane: input.lane,
      status: "Created",
      round: 0,
      client: { ...input.client },
      provider: { ...input.provider },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: input.amount,
      clauses: input.clauses.filter((c) => c.trim().length > 0),
      createdAt: now,
      updatedAt: now,
      deliverBy: input.deliverBy,
      reviewWindowSeconds: input.reviewWindowSeconds,
      reviewWindowEnds: input.deliverBy + input.reviewWindowSeconds * 1000,
      labelsCommitment:
        input.lane === "A_OBJECTIVE"
          ? input.labelsCommitment || deterministicHex(`${id}-labels`)
          : undefined,
      thresholdBps: input.lane === "A_OBJECTIVE" ? (input.thresholdBps ?? 9000) : undefined,
      testSetSize: input.lane === "A_OBJECTIVE" ? 64 : undefined,
      proofStatus: "none",
      evidence: {
        deliverableSummary: "Awaiting funding and deliverable submission.",
        testOutput: "No test output yet.",
        clientStatement: "Escrow terms initialized.",
        providerStatement: "Awaiting client deposit.",
      },
      verdicts: [],
    };
    this.jobs.set(id, job);
    this.events.set(id, []);
    this.appendEvent(
      id,
      "JobCreated",
      `Created ${input.lane === "A_OBJECTIVE" ? "Lane A" : "Lane B"} escrow.`,
      input.client.name
    );
    this.notify(id);
    return cloneJob(job);
  }

  async fund(jobId: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status !== "Created") {
      throw new Error(`Cannot fund job in status "${job.status}". Must be "Created".`);
    }
    job.status = "Funded";
    job.evidence.deliverableSummary = "Escrow funded. Awaiting provider deliverable submission.";
    job.evidence.clientStatement = "USDC locked in escrow; awaiting delivery.";
    job.evidence.providerStatement = "Working on deliverable; will submit artifact and test logs.";
    job.updatedAt = Date.now();
    this.appendEvent(jobId, "Funded", "Locked USDC in EscrowVault.", job.client.name);
    this.notify(jobId);
    return cloneJob(job);
  }

  async deliver(jobId: string, input: DeliverInput): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status !== "Funded") {
      throw new Error(`Cannot deliver job in status "${job.status}". Must be "Funded".`);
    }
    const now = Date.now();
    const trimmedHash = input.deliverableHash.trim();
    job.status = "Delivered";
    job.deliverableHash = trimmedHash
      ? trimmedHash.startsWith("0x")
        ? trimmedHash
        : deterministicHex(trimmedHash)
      : deterministicHex(`${jobId}-deliverable-${now}`);
    if (job.lane === "A_OBJECTIVE") {
      job.predictionsCommitment = deterministicHex(`${jobId}-predictions-${now}`);
    }
    job.reviewWindowEnds = now + job.reviewWindowSeconds * 1000;
    job.evidence.deliverableSummary =
      input.deliverableSummary.trim() || "No deliverable summary provided.";
    job.evidence.deliverableContent = input.deliverableContent?.trim() || undefined;
    job.evidence.artifactUri = input.artifactUri?.trim() || undefined;
    job.evidence.testOutput = input.testOutput?.trim() || "No test output provided.";
    job.evidence.providerStatement =
      input.providerStatement?.trim() || "No provider statement provided.";
    job.updatedAt = now;
    this.appendEvent(
      jobId,
      "Delivered",
      "Submitted deliverable hash and started review window.",
      job.provider.name
    );
    this.notify(jobId);
    return cloneJob(job);
  }

  async submitStatement(
    jobId: string,
    side: "client" | "provider",
    statement: string,
    testOutput?: string
  ): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status === "Created" || job.status === "Funded" || job.status === "Settled") {
      throw new Error(`Cannot update evidence statements in status "${job.status}".`);
    }
    const trimmed = statement.trim();
    if (!trimmed) {
      throw new Error("Statement cannot be empty.");
    }
    if (side === "client") {
      job.evidence.clientStatement = trimmed;
    } else {
      job.evidence.providerStatement = trimmed;
    }
    if (testOutput?.trim()) {
      job.evidence.testOutput = testOutput.trim();
    }
    job.updatedAt = Date.now();
    this.notify(jobId);
    return cloneJob(job);
  }

  async approve(jobId: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status !== "Delivered") {
      throw new Error(`Cannot approve job in status "${job.status}". Must be "Delivered".`);
    }
    job.status = "Settled";
    job.ruling = "PayProvider";
    job.rulingReason = "Client approved deliverable during the review window.";
    job.updatedAt = Date.now();
    this.appendEvent(jobId, "Approved", "Client approved deliverable.", job.client.name);
    this.appendEvent(jobId, "Settled", "Released full escrow to provider.", "EscrowVault");
    this.notify(jobId);
    return cloneJob(job);
  }

  async autoRelease(jobId: string, options?: { bypassWindowCheck?: boolean }): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status !== "Delivered") {
      throw new Error(`Cannot auto-release job in status "${job.status}". Must be "Delivered".`);
    }
    if (!options?.bypassWindowCheck && Date.now() < job.reviewWindowEnds) {
      throw new Error("Review window has not expired yet.");
    }
    job.status = "Settled";
    job.ruling = "PayProvider";
    job.rulingReason = "Review window passed in silence. Escrow auto-released to provider.";
    job.updatedAt = Date.now();
    this.appendEvent(
      jobId,
      "Settled",
      "Review window expired without objection; auto-released funds to provider.",
      "EscrowVault"
    );
    this.notify(jobId);
    return cloneJob(job);
  }

  async dispute(jobId: string, reason: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status !== "Delivered") {
      throw new Error(`Cannot dispute job in status "${job.status}". Must be "Delivered".`);
    }
    const now = Date.now();
    job.status = "Disputed";
    job.evidence.clientStatement = reason.trim() || "Client raised an objection during review.";
    job.updatedAt = now;

    if (job.lane === "A_OBJECTIVE") {
      job.proofWindowEnds = now + 48 * 3_600_000;
      job.proofStatus = "none";
      this.appendEvent(
        jobId,
        "Disputed",
        "Client objected; escrow frozen pending 48h zero-knowledge proof submission.",
        job.client.name
      );
    } else {
      job.round = 1;
      job.verdicts = JURY_PANEL_POOL.slice(0, 3).map((j) => ({
        jurorId: j.jurorId,
        vendor: j.vendor,
        model: j.model,
        version: j.version,
        round: 1,
        state: "waiting",
      }));
      this.appendEvent(
        jobId,
        "Disputed",
        "Client objected; escrow frozen and routed to Round 1 AI Jury (3 jurors).",
        job.client.name
      );
    }
    this.notify(jobId);
    return cloneJob(job);
  }

  async submitProof(jobId: string, input: SubmitProofInput): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.lane !== "A_OBJECTIVE") {
      throw new Error("ZK proof submission only applies to Lane A jobs.");
    }
    if (job.status !== "Disputed") {
      throw new Error(`Cannot submit proof in status "${job.status}". Must be "Disputed".`);
    }
    job.predictionsCommitment =
      input.predictionsCommitment || job.predictionsCommitment || deterministicHex(`${jobId}-pred`);
    job.proofStatus = "verified";
    job.proofResult = input.passed ? "Passed" : "Failed";
    job.status = "Settled";
    job.ruling = input.passed ? "PayProvider" : "RefundClient";
    job.rulingReason = input.passed
      ? "Zero-knowledge proof verified threshold met (Passed). Provider paid."
      : "Zero-knowledge proof verified threshold missed (Failed). Client refunded.";
    job.evidence.testOutput = `ZK verifier accepted proof against commitments (revealed: ${job.proofResult}). Exact accuracy remains private.`;
    job.updatedAt = Date.now();
    this.appendEvent(
      jobId,
      "Settled",
      `ZK proof verified (${job.proofResult}). Escrow settled as ${job.ruling}.`,
      "ZKVerifier"
    );
    this.notify(jobId);
    return cloneJob(job);
  }

  async expireProofWindow(jobId: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.lane !== "A_OBJECTIVE" || job.status !== "Disputed") {
      throw new Error("Proof window expiration only applies to disputed Lane A jobs.");
    }
    job.proofWindowEnds = Date.now() - 1000;
    job.proofStatus = "none";
    job.status = "Settled";
    job.ruling = "PayProvider";
    job.rulingReason = "Proof window ended without a verified proof. Provider paid by default.";
    job.updatedAt = Date.now();
    this.appendEvent(
      jobId,
      "Settled",
      "Proof window expired with no proof submitted. Provider paid by default.",
      "EscrowVault"
    );
    this.notify(jobId);
    return cloneJob(job);
  }

  async runJuryCommit(jobId: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.lane !== "B_SUBJECTIVE") {
      throw new Error("AI Jury only applies to Lane B jobs.");
    }
    if (job.status !== "Disputed" && !(job.status === "Revealing" && job.round === 2)) {
      throw new Error(`Cannot commit jury votes in status "${job.status}".`);
    }
    const targetRound = job.round === 0 ? 1 : job.round;
    const otherRoundVerdicts = job.verdicts.filter((v) => v.round !== targetRound);
    const committed = buildCommittedPanel(jobId, targetRound);

    job.round = targetRound;
    job.status = "Revealing";
    job.verdicts = [...otherRoundVerdicts, ...committed];
    job.updatedAt = Date.now();

    for (const v of committed) {
      this.appendEvent(
        jobId,
        "VoteCommitted",
        `Round ${targetRound}: ${v.vendor} (${v.model}) committed sealed vote.`,
        "Orchestrator"
      );
    }
    this.notify(jobId);
    return cloneJob(job);
  }

  async runJuryReveal(jobId: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.lane !== "B_SUBJECTIVE") {
      throw new Error("AI Jury only applies to Lane B jobs.");
    }
    if (job.status !== "Revealing" || (job.round !== 1 && job.round !== 2)) {
      throw new Error(`Cannot reveal jury votes in status "${job.status}" round ${job.round}.`);
    }
    const targetRound = job.round;
    const currentRound = job.verdicts.filter((v) => v.round === targetRound);
    if (currentRound.length === 0 || currentRound.every((v) => v.state === "revealed")) {
      throw new Error("No sealed votes awaiting reveal in the current round.");
    }

    const revealedRound = evaluateRevealedRound(job, currentRound, targetRound);

    job.verdicts = [...job.verdicts.filter((v) => v.round !== targetRound), ...revealedRound];

    this.appendEvent(
      jobId,
      "VoteRevealed",
      `Round ${targetRound}: revealed ${revealedRound.filter((v) => v.state === "revealed").length}/${revealedRound.length} juror votes.`,
      "Orchestrator"
    );
    this.appendEvent(
      jobId,
      "JurorVerdictLogged",
      `Logged prompt and output hashes for Round ${targetRound} jurors.`,
      "Orchestrator"
    );

    const majority = computeStrictMajorityOutcome(revealedRound);
    if (majority) {
      if (job.appealBond && job.appealBond.status === "locked") {
        const baseline = job.appealBond.baselineRuling ?? job.ruling;
        job.appealBond.status = baseline && majority !== baseline ? "refunded" : "forfeited";
      }
      job.ruling = majority;
      job.rulingReason = `Round ${targetRound} majority selected ${majority}. Appeal window open for 48 hours.`;
      job.appealWindowEnds = Date.now() + 48 * 3_600_000;
      this.appendEvent(
        jobId,
        "RoundFinalized",
        `Round ${targetRound} finalized with majority outcome: ${majority}.${
          job.appealBond ? ` Appeal bond ${job.appealBond.status}.` : ""
        }`,
        "EscrowVault"
      );
    } else {
      // No strict majority: escalates!
      if (targetRound === 1) {
        job.ruling = undefined;
        job.rulingReason = "Round 1 produced no strict majority. Escalating to Round 2 (5 jurors).";
        job.round = 2;
        job.verdicts.push(
          ...JURY_PANEL_POOL.slice(0, 5).map((j) => ({
            jurorId: j.jurorId,
            vendor: j.vendor,
            model: j.model,
            version: j.version,
            round: 2,
            state: "waiting" as const,
          }))
        );
        this.appendEvent(
          jobId,
          "RoundFinalized",
          "Round 1 had no strict majority; automatically escalated to Round 2 (5 jurors).",
          "EscrowVault"
        );
      } else {
        job.ruling = undefined;
        job.rulingReason =
          "Round 2 produced no strict majority. Escalated to named Human Arbiter for final ruling.";
        job.round = 3;
        this.appendEvent(
          jobId,
          "RoundFinalized",
          "Round 2 had no strict majority; escalated to Human Arbiter.",
          "EscrowVault"
        );
      }
    }

    job.updatedAt = Date.now();
    this.notify(jobId);
    return cloneJob(job);
  }

  async runJury(jobId: string): Promise<Job> {
    const job = this.requireJob(jobId);
    if (
      job.status === "Disputed" ||
      (job.status === "Revealing" &&
        job.verdicts.filter((v) => v.round === job.round).every((v) => v.state === "waiting"))
    ) {
      await this.runJuryCommit(jobId);
    }
    return this.runJuryReveal(jobId);
  }

  async finalizeRound(jobId: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.status !== "Revealing" || !job.ruling) {
      throw new Error("No finalized ruling available to settle.");
    }
    job.status = "Settled";
    if (job.appealBond && job.appealBond.status === "locked") {
      job.appealBond.status = "refunded";
    }
    job.updatedAt = Date.now();
    this.appendEvent(
      jobId,
      "Settled",
      `Appeal window closed; settled escrow with outcome ${job.ruling}.`,
      "EscrowVault"
    );
    this.notify(jobId);
    return cloneJob(job);
  }

  async appeal(
    jobId: string,
    by: "client" | "provider",
    reason?: string,
    supplementalTestOutput?: string
  ): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.lane !== "B_SUBJECTIVE") {
      throw new Error("Appeals only apply to Lane B disputes.");
    }
    if (job.status !== "Revealing" || !job.ruling) {
      throw new Error("Can only appeal after a jury round has produced a ruling.");
    }
    if (job.round >= 3) {
      throw new Error("Arbiter round is final and cannot be appealed.");
    }
    const cleanReason = reason?.trim() ?? "";
    if (!isValidAppealReason(cleanReason)) {
      throw new Error(
        "A valid appeal reason is required (at least 15 characters and 3 words explaining why the ruling should change)."
      );
    }

    const cleanSupplemental = supplementalTestOutput?.trim();
    const bondAmount = job.amount / 10n; // 10% of escrow amount
    const nextRound = job.round + 1;
    const actorName = by === "client" ? job.client.name : job.provider.name;

    if (by === "client") {
      job.evidence.clientStatement = `${job.evidence.clientStatement} [Appeal R${nextRound}: ${cleanReason}]`;
    } else {
      job.evidence.providerStatement = `${job.evidence.providerStatement} [Appeal R${nextRound}: ${cleanReason}]`;
    }
    if (cleanSupplemental) {
      job.evidence.testOutput = `${job.evidence.testOutput} [Appeal R${nextRound} supplemental log: ${cleanSupplemental}]`;
    }

    job.appealBond = {
      amount: bondAmount,
      postedBy: by,
      round: nextRound,
      status: "locked",
      reason: cleanReason,
      supplementalTestOutput: cleanSupplemental || undefined,
      baselineRuling: job.ruling,
    };
    job.round = nextRound;
    job.appealWindowEnds = undefined;
    if (nextRound === 2) {
      const round2Waiting: Verdict[] = JURY_PANEL_POOL.slice(0, 5).map((j) => ({
        jurorId: j.jurorId,
        vendor: j.vendor,
        model: j.model,
        version: j.version,
        round: 2,
        state: "waiting",
      }));
      job.verdicts = [...job.verdicts.filter((v) => v.round !== 2), ...round2Waiting];
      this.appendEvent(
        jobId,
        "Appealed",
        `${actorName} posted 10% appeal bond and escalated to Round 2 (5 jurors).${
          cleanReason ? ` Reason: "${cleanReason}"` : ""
        }`,
        actorName
      );
    } else {
      this.appendEvent(
        jobId,
        "Appealed",
        `${actorName} posted 10% appeal bond and escalated to Human Arbiter.${
          cleanReason ? ` Reason: "${cleanReason}"` : ""
        }`,
        actorName
      );
    }

    job.updatedAt = Date.now();
    this.notify(jobId);
    return cloneJob(job);
  }

  async arbiterRule(jobId: string, outcome: Outcome, reason: string): Promise<Job> {
    await this.wait();
    const job = this.requireJob(jobId);
    if (job.lane !== "B_SUBJECTIVE") {
      throw new Error("Human arbiter only rules on Lane B disputes.");
    }
    if (job.status !== "Revealing" || job.round !== 3) {
      throw new Error("Job must be in the Arbiter round (Round 3) awaiting a human ruling.");
    }

    const previousRuling = job.appealBond?.baselineRuling ?? job.ruling;
    const rulingChanged = previousRuling ? previousRuling !== outcome : true;

    if (job.appealBond) {
      job.appealBond.status = rulingChanged ? "refunded" : "forfeited";
    }

    job.ruling = outcome;
    job.rulingReason = reason.trim() || `Human Arbiter ${job.arbiterName} ruled ${outcome}.`;
    job.status = "Settled";
    job.updatedAt = Date.now();

    this.appendEvent(
      jobId,
      "ArbiterRuled",
      `Arbiter ${job.arbiterName} ruled ${outcome}.${
        job.appealBond ? ` Appeal bond ${job.appealBond.status}.` : ""
      }`,
      job.arbiterName
    );
    this.appendEvent(
      jobId,
      "Settled",
      `Escrow settled with final arbiter ruling: ${outcome}.`,
      "EscrowVault"
    );
    this.notify(jobId);
    return cloneJob(job);
  }
}

export const mockJobService = new MockJobService();
