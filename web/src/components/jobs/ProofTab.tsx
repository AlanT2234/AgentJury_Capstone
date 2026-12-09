"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Job } from "@/services/types";
import { formatCountdown, shortHash } from "@/lib/format";
import { GlossaryTooltip } from "@/components/ui/GlossaryTooltip";

interface ProofTabProps {
  job: Job;
  canSubmitProof: boolean;
  onSubmitProof: (passed: boolean) => Promise<void>;
  onExpireProofWindow: () => Promise<void>;
  busy: boolean;
}

export function ProofTab({
  job,
  canSubmitProof,
  onSubmitProof,
  onExpireProofWindow,
  busy,
}: ProofTabProps) {
  const [now, setNow] = useState(() => Date.now());
  const [mockOutcome, setMockOutcome] = useState<"pass" | "fail">("pass");

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const thresholdPct = job.thresholdBps ? (job.thresholdBps / 100).toFixed(1) : "90.0";
  const countdown = job.proofWindowEnds ? formatCountdown(job.proofWindowEnds, now) : null;
  const defaultedToProvider =
    job.proofStatus === "none" &&
    ((countdown && countdown.expired) ||
      (job.status === "Settled" && job.ruling === "PayProvider" && job.proofWindowEnds));

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-dark" aria-hidden="true" />
            <h2 className="font-heading text-lg font-bold text-ink">
              Lane A · <GlossaryTooltip term="zero-knowledge-proof" label="Zero-Knowledge Proof" />
            </h2>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              job.proofStatus === "verified"
                ? "border-teal-400 bg-teal-50 text-teal-dark"
                : job.proofStatus === "submitted"
                  ? "border-amber-400 bg-amber-50 text-amber-dark"
                  : "border-slate-300 bg-slate-100 text-slate-700"
            }`}
          >
            <span>Proof status: {job.proofStatus}</span>
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-700">
          The verifier checks whether committed predictions meet the agreed accuracy rule on the{" "}
          {job.testSetSize ?? 64}-sample private holdout set. Only <strong>Passed</strong> or{" "}
          <strong>Failed</strong> is ever revealed—never the achieved accuracy percentage.
        </p>

        {/* Commitments & threshold */}
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-300 bg-white/80 p-3.5">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Labels commitment
            </dt>
            <dd className="mt-1 break-all font-mono text-xs text-ink">
              {job.labelsCommitment ? shortHash(job.labelsCommitment, 12, 10) : "—"}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-300 bg-white/80 p-3.5">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Predictions commitment
            </dt>
            <dd className="mt-1 break-all font-mono text-xs text-ink">
              {job.predictionsCommitment
                ? shortHash(job.predictionsCommitment, 12, 10)
                : "Awaiting delivery"}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-300 bg-white/80 p-3.5">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Agreed threshold rule
            </dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              ≥ {thresholdPct}% on {job.testSetSize ?? 64} samples
            </dd>
          </div>

          <div className="rounded-lg border border-slate-300 bg-white/80 p-3.5">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Proof window
            </dt>
            <dd className="mt-1 flex items-center gap-1.5 font-mono text-sm font-semibold text-ink">
              <Clock className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>{countdown ? countdown.label : "Not triggered (no dispute)"}</span>
            </dd>
          </div>
        </dl>

        {/* Result banner */}
        <div className="mt-5 rounded-xl border border-slate-300 bg-white p-4">
          {job.proofStatus === "verified" && job.proofResult ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {job.proofResult === "Passed" ? (
                  <CheckCircle2 className="h-6 w-6 text-teal-dark" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-6 w-6 text-rose-700" aria-hidden="true" />
                )}
                <div>
                  <p className="text-sm font-bold text-ink">
                    ZK Proof Result:{" "}
                    <span
                      className={job.proofResult === "Passed" ? "text-teal-dark" : "text-rose-800"}
                    >
                      {job.proofResult}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600">
                    {job.proofResult === "Passed"
                      ? `Verified that committed predictions matched at least the agreed ≥ ${thresholdPct}% threshold on the ${job.testSetSize ?? 64}-sample private holdout (exact score hidden). Escrow paid to provider.`
                      : `Verified that committed predictions fell below the agreed ≥ ${thresholdPct}% threshold on the ${job.testSetSize ?? 64}-sample private holdout (exact score hidden). Escrow refunded to client.`}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Score private
              </span>
            </div>
          ) : defaultedToProvider ? (
            <div className="flex items-center gap-2.5 text-sm font-semibold text-teal-dark">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Provider paid by default (no proof submitted before window ended).</span>
            </div>
          ) : (
            <p className="text-sm text-slate-700">
              No proof verified yet. If a dispute is raised, the client has 48 hours to submit a
              valid proof; otherwise the provider is paid by default.
            </p>
          )}
        </div>

        {/* Plain-English explanation of Passed vs Failed */}
        <section
          aria-labelledby="zk-explain-heading"
          className="mt-5 rounded-xl border border-slate-300 bg-white/80 p-4"
        >
          <h3 id="zk-explain-heading" className="font-heading text-sm font-bold text-ink">
            Why a ZK proof settles as Passed vs. Failed
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">
            Inside the zero-knowledge circuit, three private checks are proven without revealing the
            test labels or raw predictions: (1) private labels hash to the{" "}
            <strong>Labels commitment</strong>, (2) delivered predictions hash to the{" "}
            <strong>Predictions commitment</strong>, and (3) matching count across the{" "}
            {job.testSetSize ?? 64} samples meets the agreed <strong>≥ {thresholdPct}%</strong>{" "}
            rule.
          </p>
          <ul className="mt-3 grid gap-2.5 text-xs sm:grid-cols-3">
            <li className="rounded-lg border border-teal-300 bg-teal-50/70 p-3 text-ink">
              <strong className="block text-teal-dark">Passed</strong>
              Both commitments match and accuracy ≥ {thresholdPct}%. Contract automatically pays the
              provider.
            </li>
            <li className="rounded-lg border border-rose-300 bg-rose-50/70 p-3 text-ink">
              <strong className="block text-rose-800">Failed</strong>
              Both commitments match, but accuracy &lt; {thresholdPct}%. Contract automatically
              refunds the client.
            </li>
            <li className="rounded-lg border border-slate-300 bg-slate-100 p-3 text-ink">
              <strong className="block text-slate-800">Invalid / Timeout</strong>
              Tampered proofs revert on-chain. If no valid proof arrives before the proof window
              closes, the provider is paid by default.
            </li>
          </ul>
        </section>

        {/* Interactive mock proof submission when Disputed */}
        {job.status === "Disputed" && (
          <div className="mt-5 rounded-xl border border-teal-300 bg-teal-50/70 p-4">
            <h3 className="font-heading text-sm font-bold text-ink">
              Submit Lane A ZK Proof (Client)
            </h3>
            <p className="mt-1 text-xs text-slate-700">
              Choose the holdout verification outcome against the {thresholdPct}% threshold (uses{" "}
              <code className="font-mono">circuits/accuracy</code> UltraHonk artifacts via{" "}
              <code className="font-mono">/api/prove</code> when available), or simulate the proof
              window expiring.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <input
                  type="radio"
                  name="mock-zk-result"
                  checked={mockOutcome === "pass"}
                  onChange={() => setMockOutcome("pass")}
                />
                <span>Proof result: Passed</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <input
                  type="radio"
                  name="mock-zk-result"
                  checked={mockOutcome === "fail"}
                  onChange={() => setMockOutcome("fail")}
                />
                <span>Proof result: Failed</span>
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !canSubmitProof}
                onClick={() => void onSubmitProof(mockOutcome === "pass")}
                className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
              >
                {canSubmitProof ? "Submit verified proof" : "Switch Demo view to Client to submit"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onExpireProofWindow()}
                className="rounded-xl border border-slate-400 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100 disabled:opacity-50"
              >
                Simulate proof window timeout
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
