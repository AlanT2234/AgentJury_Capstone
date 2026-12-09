"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import type { Job } from "@/services/types";
import { formatCountdown, formatDateTime } from "@/lib/format";

export function CountdownPanel({ job }: { job: Job }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const items: { label: string; target?: number; active: boolean }[] = [
    {
      label: "Review window",
      target: job.reviewWindowEnds,
      active: job.status === "Delivered",
    },
    {
      label: "ZK proof window",
      target: job.proofWindowEnds,
      active: job.lane === "A_OBJECTIVE" && job.status === "Disputed",
    },
    {
      label: "Appeal window",
      target: job.appealWindowEnds,
      active: job.lane === "B_SUBJECTIVE" && job.status === "Revealing" && Boolean(job.ruling),
    },
  ];

  return (
    <section
      aria-labelledby="timers-heading"
      className="rounded-xl border border-slate-700 bg-panel p-5 text-slate-100"
    >
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-teal" aria-hidden="true" />
        <h2 id="timers-heading" className="font-heading text-base font-bold text-white">
          Deadlines &amp; Timers
        </h2>
      </div>

      <dl className="mt-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between rounded-lg bg-navy/70 px-3 py-2">
          <dt className="text-slate-300">Deliver by</dt>
          <dd className="font-mono text-slate-100">{formatDateTime(job.deliverBy)}</dd>
        </div>

        {items.map((item) => {
          if (!item.target) {
            return (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg bg-navy/40 px-3 py-2 text-slate-400"
              >
                <dt>{item.label}</dt>
                <dd>Not active</dd>
              </div>
            );
          }
          const cd = formatCountdown(item.target, now);
          return (
            <div
              key={item.label}
              className={`flex items-center justify-between rounded-lg px-3 py-2 ${
                item.active ? "bg-navy ring-1 ring-amber/40" : "bg-navy/50"
              }`}
            >
              <dt className="text-slate-300">{item.label}</dt>
              <dd
                className={`font-mono font-semibold ${
                  item.active ? (cd.expired ? "text-rose-300" : "text-amber") : "text-slate-400"
                }`}
              >
                {cd.label}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
