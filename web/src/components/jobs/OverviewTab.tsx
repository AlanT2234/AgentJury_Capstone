import React from "react";
import type { Job } from "@/services/types";
import { formatDateTime, shortHash } from "@/lib/format";

export function OverviewTab({ job }: { job: Job }) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
        <h2 className="font-heading text-lg font-bold text-ink">Agreement Overview</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">{job.description}</p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-300 bg-white/80 p-3.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Deliverable hash
            </span>
            <p className="mt-1 break-all font-mono text-xs text-ink">
              {job.deliverableHash ? job.deliverableHash : "Not delivered yet"}
            </p>
          </div>
          <div className="rounded-lg border border-slate-300 bg-white/80 p-3.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Named human arbiter
            </span>
            <p className="mt-1 text-sm font-medium text-ink">{job.arbiterName}</p>
            <p className="font-mono text-xs text-slate-600">{shortHash(job.arbiterAddress)}</p>
          </div>
        </div>

        <dl className="mt-4 grid gap-3 border-t border-slate-300 pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="font-semibold text-slate-600">Created</dt>
            <dd className="mt-0.5 text-ink">{formatDateTime(job.createdAt)}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">Deliver by</dt>
            <dd className="mt-0.5 text-ink">{formatDateTime(job.deliverBy)}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">Review window</dt>
            <dd className="mt-0.5 text-ink">{Math.round(job.reviewWindowSeconds / 3600)} hours</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
        <h3 className="font-heading text-base font-bold text-ink">
          Requirement Clauses ({job.clauses.length})
        </h3>
        <ol className="mt-3 space-y-2.5">
          {job.clauses.map((clause, idx) => (
            <li
              key={idx}
              className="flex items-start gap-3 rounded-lg border border-slate-300 bg-white/80 p-3 text-sm text-slate-800"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-ink font-mono text-xs font-bold text-white">
                {idx + 1}
              </span>
              <span>{clause}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
