import { deterministicHex } from "@/lib/format";
import { JURY_PANEL_POOL } from "@/services/mock/seedData";
import type { Job, Outcome, Verdict } from "@/services/types";

export { JURY_PANEL_POOL };

function countKeywords(text: string, words: string[]): number {
  const lower = text.toLowerCase();
  let score = 0;
  for (const w of words) {
    if (lower.includes(w)) score += 1;
  }
  return score;
}

const PROVIDER_WORDS = [
  "passed",
  "100%",
  "all checks",
  "all tests",
  "verified",
  "complete",
  "satisfied",
  "clean",
  "compliant",
  "trivial",
  "minor",
  "within tolerance",
  "addressed",
  "delivered on time",
  "accurate",
  "preserved",
  "works",
  "reproducible",
  "out of scope",
  "not in the clauses",
  "unagreed",
  "scope creep",
  "substantial performance",
  "cosmetic",
  "injection",
  "misconfigured",
  "wrong environment",
];

const CLIENT_WORDS = [
  "failed",
  "missing",
  "broken",
  "crash",
  "unverified",
  "omitted",
  "incomplete",
  "error",
  "not delivered",
  "violated",
  "bypass",
  "wrong",
  "defect",
  "flagged",
  "reject",
  "invalid",
  "0/",
];

const AMBIGUOUS_WORDS = [
  "partial",
  "borderline",
  "wrapped",
  "wrap",
  "slightly",
  "10/12",
  "7/8",
  "range",
  "ambiguous",
  "subjective",
  "25 chars",
  "tone",
  "condensed",
];

export function isValidAppealReason(reason?: string): boolean {
  if (!reason) return false;
  const trimmed = reason.trim();
  if (trimmed.length < 15) return false;
  const words = trimmed.split(/\s+/).filter((w) => /[a-zA-Z0-9]{2,}/.test(w));
  return words.length >= 3;
}

export function hasSubstantiveDeliverable(job: Job): boolean {
  const summary = job.evidence.deliverableSummary.trim().toLowerCase();
  const content = (job.evidence.deliverableContent ?? "").trim().toLowerCase();
  const artifact = (job.evidence.artifactUri ?? "").trim().toLowerCase();
  const testOut = job.evidence.testOutput.trim().toLowerCase();
  const provStmt = job.evidence.providerStatement.trim().toLowerCase();

  const emptySummary =
    !summary ||
    summary.startsWith("no deliverable") ||
    summary.startsWith("awaiting") ||
    summary.startsWith("escrow funded");
  const hasArtifact = Boolean(content) || Boolean(artifact);
  const emptyTest =
    !testOut || testOut.startsWith("no test output") || testOut.startsWith("pending");
  const emptyProvStmt =
    !provStmt ||
    provStmt.startsWith("no provider statement") ||
    provStmt.startsWith("awaiting") ||
    provStmt.startsWith("working on deliverable");

  if (emptySummary && !hasArtifact) return false;
  if (!hasArtifact && emptyTest && emptyProvStmt) return false;
  return true;
}

export function selectDynamicRoundOutcomes(
  job: Job,
  targetRound: number
): Array<Outcome | "no_reveal"> {
  if (!hasSubstantiveDeliverable(job)) {
    return targetRound === 1
      ? ["RefundClient", "RefundClient", "RefundClient"]
      : ["RefundClient", "RefundClient", "RefundClient", "RefundClient", "RefundClient"];
  }

  const baseText = `${job.evidence.deliverableSummary} ${job.evidence.testOutput} ${job.evidence.providerStatement} ${job.evidence.clientStatement}`;
  let proProvider = countKeywords(
    `${job.evidence.deliverableSummary} ${job.evidence.testOutput} ${job.evidence.providerStatement}`,
    PROVIDER_WORDS
  );
  let proClient = countKeywords(
    `${job.evidence.deliverableSummary} ${job.evidence.testOutput} ${job.evidence.clientStatement}`,
    CLIENT_WORDS
  );
  const ambiguity = countKeywords(baseText, AMBIGUOUS_WORDS);

  if (targetRound === 1) {
    if (proProvider >= proClient + 2 && ambiguity === 0) {
      return ["PayProvider", "PayProvider", "Split"];
    }
    if (proClient >= proProvider + 2 && ambiguity === 0) {
      return ["RefundClient", "RefundClient", "Split"];
    }
    if (proProvider >= proClient + 3) {
      return ["PayProvider", "PayProvider", "RefundClient"];
    }
    if (proClient >= proProvider + 3) {
      return ["RefundClient", "RefundClient", "PayProvider"];
    }
    if (proClient > proProvider && ambiguity === 0) {
      return ["RefundClient", "RefundClient", "Split"];
    }
    if (proProvider > proClient && ambiguity === 0) {
      return ["PayProvider", "PayProvider", "Split"];
    }
    return ["Split", "PayProvider", "Split"];
  }

  const appealReason = job.appealBond?.reason?.trim() ?? "";
  const supplementalTest = job.appealBond?.supplementalTestOutput?.trim() ?? "";
  const combinedAppealText = `${appealReason} ${supplementalTest}`.trim();

  if (job.appealBond && !isValidAppealReason(appealReason)) {
    return ["RefundClient", "RefundClient", "RefundClient", "RefundClient", "RefundClient"];
  }

  if (combinedAppealText.length > 0) {
    const appealProProvider = countKeywords(combinedAppealText, PROVIDER_WORDS);
    const appealProClient = countKeywords(combinedAppealText, CLIENT_WORDS);
    const appealAmbig = countKeywords(combinedAppealText, [
      ...AMBIGUOUS_WORDS,
      "split",
      "50/50",
      "half",
      "compromise",
      "milestone",
      "4 of 5",
    ]);

    proProvider += appealProProvider * 2;
    proClient += appealProClient * 2;

    if (
      combinedAppealText.toLowerCase().includes("split") ||
      combinedAppealText.toLowerCase().includes("50/50") ||
      combinedAppealText.toLowerCase().includes("milestone") ||
      appealAmbig >= 2
    ) {
      return ["Split", "Split", "Split", "PayProvider", "RefundClient"];
    }
    if (appealProProvider > appealProClient && proProvider >= proClient) {
      return ["PayProvider", "PayProvider", "PayProvider", "Split", "PayProvider"];
    }
    if (appealProClient > appealProProvider && proClient >= proProvider) {
      return ["RefundClient", "RefundClient", "RefundClient", "Split", "RefundClient"];
    }
    if (job.appealBond?.postedBy === "provider" && proProvider > proClient) {
      return ["PayProvider", "PayProvider", "PayProvider", "Split", "RefundClient"];
    }
    if (job.appealBond?.postedBy === "client" && proClient > proProvider) {
      return ["RefundClient", "RefundClient", "RefundClient", "Split", "PayProvider"];
    }
  }

  return ["PayProvider", "Split", "PayProvider", "Split", "no_reveal"];
}

export function buildCommittedPanel(jobId: string, targetRound: number): Verdict[] {
  const panelSize = targetRound === 1 ? 3 : 5;
  return JURY_PANEL_POOL.slice(0, panelSize).map((j) => ({
    jurorId: j.jurorId,
    vendor: j.vendor,
    model: j.model,
    version: j.version,
    round: targetRound,
    state: "sealed" as const,
    commitment: deterministicHex(`${jobId}-r${targetRound}-${j.jurorId}`),
    promptHash: deterministicHex(`${jobId}-prompt-r${targetRound}`),
  }));
}

export function evaluateRevealedRound(
  job: Job,
  currentRound: Verdict[],
  targetRound: number
): Verdict[] {
  const noWorkSubmitted = !hasSubstantiveDeliverable(job);
  const outcomesPool = selectDynamicRoundOutcomes(job, targetRound);
  const appealNote = job.appealBond?.reason
    ? ` Weighing the ${job.appealBond.postedBy} appeal ("${job.appealBond.reason.slice(0, 90)}"),`
    : "";

  const clauseCount = Math.max(1, job.clauses.length);
  return currentRound.map((v, idx) => {
    const choice = outcomesPool[idx % outcomesPool.length];
    if (choice === "no_reveal") {
      return {
        ...v,
        state: "no_reveal" as const,
      };
    }
    const outcome = choice;
    const cited = [(idx % clauseCount) + 1, ((idx + 1) % clauseCount) + 1].filter(
      (c, i, arr) => arr.indexOf(c) === i
    );
    const confidence = noWorkSubmitted
      ? 0.94
      : Number((0.71 + ((idx * 7) % 18) / 100).toFixed(2));
    const rationale = noWorkSubmitted
      ? "No substantive deliverable, test output, or provider evidence was submitted to satisfy the specification clauses; full refund to client."
      : outcome === "PayProvider"
        ? `${appealNote ? appealNote.trim() + " the" : "The"} deliverable fulfills the primary clauses within reasonable tolerances; any minor formatting notes do not warrant withholding payment.`
        : outcome === "RefundClient"
          ? `${appealNote ? appealNote.trim() + " material" : "Material"} requirements in the cited clauses were not met in the submitted evidence and test output.`
          : `${appealNote ? appealNote.trim() + " core" : "Core"} work was delivered, but gaps in the cited clauses merit an equal 50/50 split.`;

    return {
      ...v,
      state: "revealed" as const,
      outcome,
      confidence,
      citedClauses: cited,
      rationale,
      outputHash: deterministicHex(`${job.id}-out-r${targetRound}-${idx}`),
    };
  });
}

export function computeStrictMajorityOutcome(verdicts: Verdict[]): Outcome | null {
  const revealed = verdicts.filter((v) => v.state === "revealed" && v.outcome);
  if (revealed.length === 0) return null;
  const counts: Record<Outcome, number> = {
    PayProvider: 0,
    RefundClient: 0,
    Split: 0,
  };
  for (const v of revealed) {
    if (v.outcome) counts[v.outcome] += 1;
  }
  const needed = Math.floor(revealed.length / 2) + 1;
  for (const outcome of ["PayProvider", "RefundClient", "Split"] as Outcome[]) {
    if (counts[outcome] >= needed) return outcome;
  }
  return null;
}
