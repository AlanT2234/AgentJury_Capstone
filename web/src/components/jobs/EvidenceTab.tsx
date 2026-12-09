"use client";

import React, { useState } from "react";
import { EyeOff, FileText, PackageCheck, Send } from "lucide-react";
import type { DemoRole, Job } from "@/services/types";
import { shortHash } from "@/lib/format";

function RedactedChip() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-400 bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
      <EyeOff className="h-3 w-3" aria-hidden="true" />
      <span>redacted</span>
    </span>
  );
}

interface EvidenceTabProps {
  job: Job;
  role?: DemoRole;
  busy?: boolean;
  onSubmitStatement?: (
    side: "client" | "provider",
    statement: string,
    testOutput?: string
  ) => Promise<void>;
}

export function EvidenceTab({
  job,
  role = "observer",
  busy = false,
  onSubmitStatement,
}: EvidenceTabProps) {
  const [providerStatement, setProviderStatement] = useState(job.evidence.providerStatement);
  const [providerTestOutput, setProviderTestOutput] = useState("");
  const [clientStatement, setClientStatement] = useState(job.evidence.clientStatement);

  const canEditEvidence =
    Boolean(onSubmitStatement) &&
    (job.status === "Delivered" || job.status === "Disputed" || job.status === "Revealing") &&
    !job.ruling;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-teal-dark" aria-hidden="true" />
            <h2 className="font-heading text-lg font-bold text-ink">
              Redacted Evidence Bundle
            </h2>
          </div>
          <RedactedChip />
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-700">
          To reduce vendor or brand bias, party names, wallet addresses, and entity kinds are
          stripped and relabeled as <strong>Party A</strong> (Client) and <strong>Party B</strong>{" "}
          (Provider) before jurors evaluate the dispute.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-white/80 px-3.5 py-2.5 text-sm">
            <div>
              <span className="font-bold text-ink">Party A</span>{" "}
              <span className="text-xs text-slate-600">(Claimant / Client)</span>
            </div>
            <RedactedChip />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-white/80 px-3.5 py-2.5 text-sm">
            <div>
              <span className="font-bold text-ink">Party B</span>{" "}
              <span className="text-xs text-slate-600">(Respondent / Provider)</span>
            </div>
            <RedactedChip />
          </div>
        </div>

        {/* Clauses */}
        <div className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Agreed clauses
          </h3>
          <ol className="mt-2 space-y-1.5 text-sm text-slate-800">
            {job.clauses.map((c, idx) => (
              <li key={idx} className="rounded-lg bg-white/80 px-3 py-2">
                <strong className="font-mono text-xs text-slate-600">Clause {idx + 1}:</strong> {c}
              </li>
            ))}
          </ol>
        </div>

        {/* Deliverable Work / Artifact (inspectable by Client & Jury) */}
        <div className="mt-5 rounded-xl border border-slate-300 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-teal-dark" aria-hidden="true" />
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Delivered Work / Artifact
              </h3>
            </div>
            {job.deliverableHash ? (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                Hash: {shortHash(job.deliverableHash, 8, 6)}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-slate-500">Not delivered yet</span>
            )}
          </div>

          {job.evidence.artifactUri && (
            <div className="mt-2.5 rounded-lg border border-slate-200 bg-paper px-3 py-2 text-xs">
              <span className="font-semibold text-slate-600">Artifact URI: </span>
              <span className="break-all font-mono text-teal-dark">{job.evidence.artifactUri}</span>
            </div>
          )}

          {job.evidence.deliverableContent ? (
            <pre className="mt-2.5 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-ink">
              {job.evidence.deliverableContent}
            </pre>
          ) : (
            <p className="mt-2 text-xs text-slate-600">
              {job.deliverableHash
                ? "Provider submitted a deliverable hash without an inline artifact preview."
                : "No work has been delivered by the provider yet."}
            </p>
          )}
        </div>

        {/* Deliverable summary & test output */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-300 bg-white/80 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Deliverable summary
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-800">
              {job.evidence.deliverableSummary}
            </p>
          </div>

          <div className="rounded-lg border border-slate-300 bg-white/80 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Test output
            </h3>
            <p className="mt-2 font-mono text-xs leading-relaxed text-slate-800">
              {job.evidence.testOutput}
            </p>
          </div>
        </div>

        {/* Statements */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-dark">
                Party A statement
              </h3>
              <RedactedChip />
            </div>
            <p className="mt-2 text-sm text-ink">{job.evidence.clientStatement}</p>

            {canEditEvidence && role === "client" && onSubmitStatement && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSubmitStatement("client", clientStatement);
                }}
                className="mt-3 space-y-2 border-t border-amber-200 pt-3"
              >
                <label
                  htmlFor="ev-client-stmt"
                  className="block text-xs font-semibold text-amber-dark"
                >
                  Update Party A (Client) statement
                </label>
                <textarea
                  id="ev-client-stmt"
                  rows={2}
                  value={clientStatement}
                  onChange={(e) => setClientStatement(e.target.value)}
                  className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
                >
                  <Send className="h-3 w-3" aria-hidden="true" />
                  Save Party A statement
                </button>
              </form>
            )}
          </div>

          <div className="rounded-lg border border-teal-300 bg-teal-50/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-teal-dark">
                Party B statement
              </h3>
              <RedactedChip />
            </div>
            <p className="mt-2 text-sm text-ink">{job.evidence.providerStatement}</p>

            {canEditEvidence && role === "provider" && onSubmitStatement && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onSubmitStatement("provider", providerStatement, providerTestOutput);
                }}
                className="mt-3 space-y-2 border-t border-teal-200 pt-3"
              >
                <label
                  htmlFor="ev-provider-stmt"
                  className="block text-xs font-semibold text-teal-dark"
                >
                  Provider rebuttal / response statement (Party B)
                </label>
                <textarea
                  id="ev-provider-stmt"
                  rows={2}
                  value={providerStatement}
                  onChange={(e) => setProviderStatement(e.target.value)}
                  placeholder="Respond to the client's objection and cite your deliverable/tests..."
                  className="w-full rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <label
                  htmlFor="ev-provider-test"
                  className="block text-xs font-semibold text-teal-dark"
                >
                  Supplemental test output (optional)
                </label>
                <input
                  id="ev-provider-test"
                  type="text"
                  value={providerTestOutput}
                  onChange={(e) => setProviderTestOutput(e.target.value)}
                  placeholder="Paste updated test/benchmark output if any..."
                  className="w-full rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
                >
                  <Send className="h-3 w-3" aria-hidden="true" />
                  Submit Party B evidence
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
