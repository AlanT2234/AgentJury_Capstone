import React from "react";
import { ExternalLink, History } from "lucide-react";
import type { AuditEvent, Job } from "@/services/types";
import { formatDateTime, shortHash } from "@/lib/format";

export function AuditTab({ job, events }: { job: Job; events: AuditEvent[] }) {
  const jurorLogs = job.verdicts.filter((v) => v.promptHash || v.outputHash || v.commitment);

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="audit-events-heading"
        className="rounded-xl border border-slate-200 bg-paper p-6 text-ink"
      >
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-teal-dark" aria-hidden="true" />
          <h2 id="audit-events-heading" className="font-heading text-lg font-bold text-ink">
            On-Chain Event Log (Mock)
          </h2>
        </div>

        {events.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No events recorded yet.</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {events.map((evt) => (
              <li
                key={evt.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-slate-300 bg-white/80 p-3.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-ink px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                      {evt.type}
                    </span>
                    {evt.actor && (
                      <span className="text-xs font-semibold text-slate-700">{evt.actor}</span>
                    )}
                    <span className="text-xs text-slate-600">{formatDateTime(evt.timestamp)}</span>
                  </div>
                  <p className="mt-1 text-sm text-ink">{evt.details}</p>
                </div>

                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-1 font-mono text-[11px] text-slate-700"
                  title={`Placeholder Arc Testnet tx: ${evt.txHash}`}
                >
                  <span>{shortHash(evt.txHash)}</span>
                  <ExternalLink className="h-3 w-3 text-slate-500" aria-hidden="true" />
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {jurorLogs.length > 0 && (
        <section
          aria-labelledby="juror-logs-heading"
          className="rounded-xl border border-slate-200 bg-paper p-6 text-ink"
        >
          <h2 id="juror-logs-heading" className="font-heading text-lg font-bold text-ink">
            Juror Run Logs
          </h2>
          <p className="mt-1 text-xs text-slate-700">
            Prompt and output hashes logged by the orchestrator for reproducibility.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-300 bg-slate-200/70 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Round
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Vendor / Model
                  </th>
                  <th scope="col" className="px-3 py-2">
                    State
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Prompt Hash
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Output Hash
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {jurorLogs.map((v) => (
                  <tr key={`${v.round}-${v.jurorId}`}>
                    <td className="px-3 py-2 font-mono">R{v.round}</td>
                    <td className="px-3 py-2">
                      {v.vendor} · {v.model} ({v.version})
                    </td>
                    <td className="px-3 py-2">{v.state}</td>
                    <td className="px-3 py-2 font-mono text-slate-700">
                      {shortHash(v.promptHash)}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-700">
                      {shortHash(v.outputHash)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
