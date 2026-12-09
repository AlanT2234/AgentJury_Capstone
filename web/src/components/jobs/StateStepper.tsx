import React from "react";
import { Check } from "lucide-react";
import type { Job } from "@/services/types";

const STEPS = [
  { key: "Created", label: "Created", disputeBranch: false },
  { key: "Funded", label: "Funded", disputeBranch: false },
  { key: "Delivered", label: "Delivered", disputeBranch: false },
  { key: "Review", label: "Review", disputeBranch: false },
  { key: "Disputed", label: "Disputed", disputeBranch: true },
  { key: "Ruling", label: "Ruling", disputeBranch: true },
  { key: "Appeal", label: "Appeal", disputeBranch: true },
  { key: "Arbiter", label: "Arbiter", disputeBranch: true },
  { key: "Settled", label: "Settled", disputeBranch: false },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

function getCurrentStep(job: Job): {
  current: StepKey;
  usedDisputeBranch: boolean;
  highestDisputeIdx: number;
} {
  const usedDisputeBranch =
    job.status === "Disputed" ||
    job.status === "Revealing" ||
    job.proofStatus !== "none" ||
    job.verdicts.length > 0 ||
    job.round > 0;

  let highestDisputeIdx = 3; // Review
  if (usedDisputeBranch) {
    highestDisputeIdx = 4; // Disputed
    if (job.round >= 1 && (job.status === "Revealing" || job.status === "Settled")) {
      highestDisputeIdx = 5; // Ruling
    }
    if (job.round >= 2) {
      highestDisputeIdx = 6; // Appeal
    }
    if (job.round >= 3) {
      highestDisputeIdx = 7; // Arbiter
    }
  }

  switch (job.status) {
    case "Created":
      return { current: "Created", usedDisputeBranch: false, highestDisputeIdx: 0 };
    case "Funded":
      return { current: "Funded", usedDisputeBranch: false, highestDisputeIdx: 1 };
    case "Delivered":
      return { current: "Review", usedDisputeBranch: false, highestDisputeIdx: 3 };
    case "Disputed":
      return { current: "Disputed", usedDisputeBranch: true, highestDisputeIdx: 4 };
    case "Revealing":
      if (job.round >= 3) {
        return { current: "Arbiter", usedDisputeBranch: true, highestDisputeIdx: 7 };
      }
      if (job.round === 2) {
        return { current: "Appeal", usedDisputeBranch: true, highestDisputeIdx: 6 };
      }
      return { current: "Ruling", usedDisputeBranch: true, highestDisputeIdx: 5 };
    case "Settled":
      return {
        current: "Settled",
        usedDisputeBranch,
        highestDisputeIdx: usedDisputeBranch ? highestDisputeIdx : 3,
      };
  }
}

export function StateStepper({ job }: { job: Job }) {
  const { current, usedDisputeBranch, highestDisputeIdx } = getCurrentStep(job);
  const currentIdx = STEPS.findIndex((s) => s.key === current);

  return (
    <nav
      aria-label="Escrow lifecycle progress"
      className="rounded-xl border border-slate-700/80 bg-panel p-4"
    >
      <ol className="flex flex-wrap items-center gap-2">
        {STEPS.map((step, idx) => {
          const isCurrent = step.key === current;
          const isSettledSkip =
            step.disputeBranch &&
            ((job.status === "Settled" && !usedDisputeBranch) ||
              (job.status === "Settled" && idx > highestDisputeIdx));

          const isDone =
            !isSettledSkip &&
            idx < currentIdx &&
            (!step.disputeBranch || usedDisputeBranch) &&
            idx <= (job.status === "Settled" ? highestDisputeIdx : currentIdx);

          const isFinalSettled = job.status === "Settled" && step.key === "Settled";

          return (
            <li key={step.key} className="flex items-center gap-2">
              <div
                aria-current={isCurrent ? "step" : undefined}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                  isCurrent || isFinalSettled
                    ? step.disputeBranch
                      ? "border-amber bg-amber/20 text-amber"
                      : "border-teal bg-teal/20 text-teal"
                    : isDone
                      ? "border-teal/40 bg-navy text-slate-100"
                      : isSettledSkip
                        ? "border-slate-700/50 bg-navy/40 text-slate-500 line-through"
                        : "border-slate-700 bg-navy/60 text-slate-400"
                }`}
              >
                {isDone && !isCurrent ? (
                  <Check className="h-3 w-3 text-teal" aria-hidden="true" />
                ) : (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isCurrent ? (step.disputeBranch ? "bg-amber" : "bg-teal") : "bg-slate-500"
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span>{step.label}</span>
              </div>
              {idx < STEPS.length - 1 && (
                <span className="text-xs text-slate-600" aria-hidden="true">
                  ›
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
