"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { Job } from "@/services/types";
import { formatOutcomeLabel, formatUsdc } from "@/lib/format";

interface AppealPreset {
  label: string;
  reason: string;
  testOutput?: string;
}

const PROVIDER_PRESETS: AppealPreset[] = [
  {
    label: "Wrong env / flaky test",
    reason:
      "Client ran tests in a misconfigured environment without required env vars; reproducible CI run passed 100% of checks against all agreed clauses.",
    testOutput: "Docker CI re-run: 24/24 unit & integration tests passed cleanly (100% compliant).",
  },
  {
    label: "Out-of-scope demand",
    reason:
      "Client objected over an unagreed feature that is out of scope and not in the clauses; all numbered clauses 1-3 were satisfied on time.",
    testOutput: "Clause checklist verified: all agreed requirements satisfied.",
  },
  {
    label: "Substantial performance",
    reason:
      "All functional clauses were delivered and verified; only a trivial cosmetic spacing difference remained, so full RefundClient is disproportionate.",
    testOutput: "Functional suite passed cleanly; 1 minor cosmetic styling note.",
  },
  {
    label: "Client framing / injection",
    reason:
      "Party A statement included adversarial framing/injection language biasing Round 1; requesting a clean 5-juror Round 2 review of the clauses.",
    testOutput: "Redacted artifact verification: all primary checks passed.",
  },
  {
    label: "Partial milestones (Split)",
    reason:
      "Delivered 4 of 5 agreed milestones cleanly before freeze; requesting 50/50 split instead of total forfeiture.",
    testOutput: "Milestone 1-4 checks passed; milestone 5 partial.",
  },
];

const CLIENT_PRESETS: AppealPreset[] = [
  {
    label: "Missing deliverable / failed checks",
    reason:
      "Deliverable is incomplete and failed critical security/schema checks cited in Clauses 1 and 2.",
    testOutput: "Verification failed: 4/6 critical integration checks rejected.",
  },
  {
    label: "Partial compliance (Split)",
    reason:
      "Only partial work was delivered with missing documentation; requesting 50/50 split rather than full PayProvider.",
    testOutput: "Partial delivery: core code runs, benchmark docs omitted.",
  },
];

interface AppealDialogProps {
  open: boolean;
  job: Job;
  actorRole: "client" | "provider";
  busy?: boolean;
  onClose: () => void;
  onConfirm: (reason: string, supplementalTestOutput?: string) => Promise<void> | void;
}

export function AppealDialog({
  open,
  job,
  actorRole,
  busy = false,
  onClose,
  onConfirm,
}: AppealDialogProps) {
  const [reason, setReason] = useState("");
  const [supplementalTestOutput, setSupplementalTestOutput] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const isReasonValid = (val: string) => {
    const trimmed = val.trim();
    if (trimmed.length < 15) return false;
    const words = trimmed.split(/\s+/).filter((w) => /[a-zA-Z0-9]{2,}/.test(w));
    return words.length >= 3;
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const bondAmount = job.amount / 10n;
  const nextStepText =
    job.round === 1
      ? "A new 5-juror multi-vendor AI panel (Round 2) will review the redacted evidence, your appeal reason, and any supplemental log."
      : `The case will escalate to the named human arbiter (${job.arbiterName}), who reviews Round 1 and Round 2 side by side for a final, binding ruling.`;

  const presets = actorRole === "provider" ? PROVIDER_PRESETS : CLIENT_PRESETS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appeal-dialog-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-paper p-6 text-ink shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-amber-dark" aria-hidden="true" />
            <h2 id="appeal-dialog-title" className="font-heading text-lg font-bold text-ink">
              Appeal Jury Ruling
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close appeal dialog"
            className="rounded-lg p-1 text-slate-600 hover:bg-slate-200 hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm text-slate-800">
          {job.ruling && (
            <p className="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs">
              Current Round {job.round} ruling:{" "}
              <strong className="text-ink">{formatOutcomeLabel(job.ruling)}</strong>
            </p>
          )}

          <div className="rounded-xl border border-amber-400 bg-amber-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-amber-dark">
                Required Appeal Bond (10%)
              </span>
              <span className="font-mono text-base font-bold text-ink">
                {formatUsdc(bondAmount)}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-800">
              Your 10% bond is{" "}
              <strong>refunded if the ruling changes, otherwise forfeited to the other side</strong>
              .
            </p>
          </div>

          {/* Scenario presets */}
          <div>
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Quick scenario presets ({actorRole})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setReason(preset.reason);
                    setSupplementalTestOutput(preset.testOutput ?? "");
                    setValidationError(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-teal-dark hover:bg-teal-50"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="appeal-reason-input"
              className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Reason for appeal * (required, reviewed by next panel)
            </label>
            <textarea
              id="appeal-reason-input"
              rows={3}
              required
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Explain why the prior ruling missed key evidence or clauses (at least 15 characters and 3 words)..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-ink"
            />
            {validationError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-800">
                {validationError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="appeal-test-input"
              className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Supplemental test / verification log (optional)
            </label>
            <input
              id="appeal-test-input"
              type="text"
              value={supplementalTestOutput}
              onChange={(e) => setSupplementalTestOutput(e.target.value)}
              placeholder="Attach reproducible CI output, benchmark log, or artifact hash..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-ink"
            />
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              What happens next
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">{nextStepText}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!isReasonValid(reason)) {
                setValidationError(
                  "Please provide a valid reason for your appeal (at least 15 characters and 3 words). Without valid reasoning, the panel cannot vote for PayProvider or Split."
                );
                return;
              }
              void onConfirm(reason.trim(), supplementalTestOutput.trim() || undefined);
            }}
            className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
          >
            {busy
              ? "Submitting appeal…"
              : `Post ${formatUsdc(bondAmount)} bond as ${actorRole === "client" ? "Client" : "Provider"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
