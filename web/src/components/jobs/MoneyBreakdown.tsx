import React from "react";
import type { Job } from "@/services/types";
import { formatUsdc } from "@/lib/format";
import { GlossaryTooltip } from "@/components/ui/GlossaryTooltip";

export function MoneyBreakdown({ job }: { job: Job }) {
  const half = job.amount / 2n;
  const bondTenPct = job.amount / 10n;

  return (
    <section
      aria-labelledby="money-breakdown-heading"
      className="rounded-xl border border-slate-200 bg-paper p-5 text-ink"
    >
      <h2 id="money-breakdown-heading" className="font-heading text-base font-bold text-ink">
        Escrow &amp; Payout Preview
      </h2>

      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <dt className="text-slate-700">Locked escrow</dt>
          <dd className="font-mono font-bold text-ink">{formatUsdc(job.amount)}</dd>
        </div>

        <div className="flex items-center justify-between text-xs">
          <dt className="text-slate-600">
            <GlossaryTooltip term="appeal-bond" label="Appeal bond (10%)" />
          </dt>
          <dd className="font-mono font-semibold text-slate-800">
            {job.appealBond
              ? `${formatUsdc(job.appealBond.amount)} (${job.appealBond.status})`
              : formatUsdc(bondTenPct)}
          </dd>
        </div>
      </dl>

      <div className="mt-4 border-t border-slate-300 pt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Fixed outcome payouts
        </p>
        <ul className="mt-2 space-y-1.5 text-xs">
          <li
            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
              job.ruling === "PayProvider"
                ? "bg-teal-100 font-semibold text-teal-dark ring-1 ring-teal-400"
                : "bg-white/70 text-slate-700"
            }`}
          >
            <span>PayProvider</span>
            <span className="font-mono">{formatUsdc(job.amount)} → Provider</span>
          </li>
          <li
            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
              job.ruling === "RefundClient"
                ? "bg-rose-100 font-semibold text-rose-900 ring-1 ring-rose-300"
                : "bg-white/70 text-slate-700"
            }`}
          >
            <span>RefundClient</span>
            <span className="font-mono">{formatUsdc(job.amount)} → Client</span>
          </li>
          <li
            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
              job.ruling === "Split"
                ? "bg-amber-100 font-semibold text-amber-dark ring-1 ring-amber-400"
                : "bg-white/70 text-slate-700"
            }`}
          >
            <span>Split (50 / 50)</span>
            <span className="font-mono">{formatUsdc(half)} each</span>
          </li>
        </ul>
      </div>
    </section>
  );
}
