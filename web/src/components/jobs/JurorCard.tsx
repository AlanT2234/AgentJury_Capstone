"use client";

import React, { useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, Clock, Lock } from "lucide-react";
import type { Verdict } from "@/services/types";
import { shortHash } from "@/lib/format";
import { OutcomeBadge } from "@/components/ui/Badges";

export function JurorCard({ verdict }: { verdict: Verdict }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="rounded-xl border border-slate-300 bg-white p-4 text-ink shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-ink px-2 py-0.5 text-xs font-semibold text-white">
              {verdict.vendor}
            </span>
            <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
              {verdict.model}
            </span>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
              v{verdict.version}
            </span>
          </div>
        </div>

        <div>
          {verdict.state === "waiting" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Waiting</span>
            </span>
          )}
          {verdict.state === "sealed" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-dark">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sealed · {shortHash(verdict.commitment, 6, 4)}</span>
            </span>
          )}
          {verdict.state === "no_reveal" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Did not reveal (excluded)</span>
            </span>
          )}
          {verdict.state === "revealed" && verdict.outcome && (
            <OutcomeBadge outcome={verdict.outcome} />
          )}
        </div>
      </div>

      {verdict.state === "sealed" && (
        <p className="mt-3 text-xs text-slate-600">
          Commitment hash locked on-chain ({shortHash(verdict.commitment, 10, 8)}). Vote remains
          hidden until all jurors commit.
        </p>
      )}

      {verdict.state === "no_reveal" && (
        <p className="mt-3 text-xs text-rose-800">
          Juror failed to reveal its vote before the reveal deadline and was excluded from the
          tally.
        </p>
      )}

      {verdict.state === "revealed" && (
        <div className="mt-3 space-y-2.5">
          {/* Confidence meter */}
          {typeof verdict.confidence === "number" && (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                <span>Confidence</span>
                <span className="font-mono font-semibold">
                  {Math.round(verdict.confidence * 100)}%
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
                role="progressbar"
                aria-valuenow={Math.round(verdict.confidence * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${verdict.vendor} confidence`}
              >
                <div
                  className="h-full rounded-full bg-teal-dark"
                  style={{ width: `${Math.round(verdict.confidence * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Cited clauses */}
          {verdict.citedClauses && verdict.citedClauses.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-600">Cited clauses:</span>
              {verdict.citedClauses.map((c) => (
                <span
                  key={c}
                  className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink"
                >
                  #{c}
                </span>
              ))}
            </div>
          )}

          {/* Expandable rationale */}
          {verdict.rationale && (
            <div>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
              >
                <span>{expanded ? "Hide rationale" : "Read rationale"}</span>
                {expanded ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              {expanded && (
                <p className="mt-2 rounded-lg border border-slate-200 bg-paper p-3 text-xs leading-relaxed text-slate-800">
                  {verdict.rationale}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
