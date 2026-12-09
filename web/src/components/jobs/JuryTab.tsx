"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Gavel, HelpCircle, Play, Scale } from "lucide-react";
import type { Job, Outcome } from "@/services/types";
import { JurorCard } from "@/components/jobs/JurorCard";
import { OutcomeBadge } from "@/components/ui/Badges";
import { GlossaryTooltip } from "@/components/ui/GlossaryTooltip";

interface JuryTabProps {
  job: Job;
  onRunJuryCommit: () => Promise<void>;
  onRunJuryReveal: () => Promise<void>;
  onRunJury: () => Promise<void>;
  busy: boolean;
}

export function JuryTab({ job, onRunJuryCommit, onRunJuryReveal, onRunJury, busy }: JuryTabProps) {
  const initialRound = job.round >= 3 ? 3 : job.round === 2 ? 2 : 1;
  const [selectedRound, setSelectedRound] = useState<1 | 2 | 3>(initialRound);
  const [trustPopoverOpen, setTrustPopoverOpen] = useState(false);

  const roundVerdicts = job.verdicts.filter((v) => v.round === selectedRound);
  const revealed = roundVerdicts.filter((v) => v.state === "revealed" && v.outcome);
  const sealedCount = roundVerdicts.filter((v) => v.state === "sealed").length;

  const counts: Record<Outcome, number> = {
    PayProvider: 0,
    RefundClient: 0,
    Split: 0,
  };
  for (const v of revealed) {
    if (v.outcome) counts[v.outcome] += 1;
  }
  const totalRevealed = revealed.length;

  const hasWaitingInActiveRound =
    job.round <= 2 &&
    job.verdicts.some((v) => v.round === Math.max(1, job.round) && v.state === "waiting");
  const hasSealedInActiveRound =
    job.round <= 2 &&
    job.verdicts.some((v) => v.round === Math.max(1, job.round) && v.state === "sealed");

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Scale className="h-5 w-5 text-amber-dark" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-ink">
                Lane B · AI Jury (<GlossaryTooltip term="sealed-votes" label="sealed votes" />)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-700">
              Tie rule: no strict majority escalates to the next round; a final round with no
              majority pays <strong>Split (50 / 50)</strong>.
            </p>
          </div>

          {/* Info popover */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={trustPopoverOpen}
              onClick={() => setTrustPopoverOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-100"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-dark" aria-hidden="true" />
              <span>Orchestrator trust assumption</span>
            </button>
            {trustPopoverOpen && (
              <div
                role="dialog"
                aria-label="Orchestrator trust note"
                className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-slate-700 bg-navy p-3.5 text-xs leading-relaxed text-slate-100 shadow-xl"
              >
                MVP: one orchestrator runs all jurors. This is a trust assumption.
              </div>
            )}
          </div>
        </div>

        {/* Round tabs */}
        <div
          role="tablist"
          aria-label="Dispute resolution rounds"
          className="mt-4 flex flex-wrap gap-2 border-b border-slate-300 pb-3"
        >
          {[
            { round: 1 as const, label: "Round 1: 3 jurors" },
            { round: 2 as const, label: "Round 2: 5 jurors" },
            { round: 3 as const, label: "Arbiter" },
          ].map((tab) => {
            const active = selectedRound === tab.round;
            return (
              <button
                key={tab.round}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSelectedRound(tab.round)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-ink text-white"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Round content */}
        {selectedRound === 3 ? (
          <div className="mt-4 rounded-xl border border-slate-300 bg-white p-5">
            <div className="flex items-center gap-2">
              <Gavel className="h-5 w-5 text-amber-dark" aria-hidden="true" />
              <h3 className="font-heading text-base font-bold text-ink">
                Human Arbiter: {job.arbiterName}
              </h3>
            </div>
            {job.status === "Settled" && job.round === 3 && job.ruling ? (
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700">Final ruling:</span>
                  <OutcomeBadge outcome={job.ruling} />
                </div>
                <p className="text-xs leading-relaxed text-slate-700">{job.rulingReason}</p>
              </div>
            ) : job.status === "Revealing" && job.round === 3 ? (
              <div className="mt-3 space-y-3 text-sm text-slate-700">
                <p>
                  This dispute has escalated to the named human arbiter. Review both jury rounds in
                  the Arbiter Console to issue a final ruling.
                </p>
                <Link
                  href="/arbiter"
                  className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-navy"
                >
                  Open Arbiter Console
                </Link>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-600">
                Arbiter round has not been reached. Escalates here only if Round 2 is appealed or
                ends without a strict majority.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Vote tally bar */}
            <div className="rounded-xl border border-slate-300 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                <span>Round {selectedRound} vote tally</span>
                <span>
                  {totalRevealed} revealed · {sealedCount} sealed
                </span>
              </div>

              {totalRevealed > 0 ? (
                <>
                  <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-slate-200">
                    {counts.PayProvider > 0 && (
                      <div
                        className="bg-teal-dark"
                        style={{ width: `${(counts.PayProvider / totalRevealed) * 100}%` }}
                        title={`PayProvider: ${counts.PayProvider}`}
                      />
                    )}
                    {counts.Split > 0 && (
                      <div
                        className="bg-amber"
                        style={{ width: `${(counts.Split / totalRevealed) * 100}%` }}
                        title={`Split: ${counts.Split}`}
                      />
                    )}
                    {counts.RefundClient > 0 && (
                      <div
                        className="bg-rose-600"
                        style={{ width: `${(counts.RefundClient / totalRevealed) * 100}%` }}
                        title={`RefundClient: ${counts.RefundClient}`}
                      />
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-700">
                    <span>
                      <strong className="text-teal-dark">PayProvider:</strong> {counts.PayProvider}
                    </span>
                    <span>
                      <strong className="text-amber-dark">Split:</strong> {counts.Split}
                    </span>
                    <span>
                      <strong className="text-rose-800">RefundClient:</strong> {counts.RefundClient}
                    </span>
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs text-slate-600">
                  No revealed votes in Round {selectedRound} yet.
                </p>
              )}
            </div>

            {/* Orchestrator controls */}
            {(job.status === "Disputed" || hasWaitingInActiveRound || hasSealedInActiveRound) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5">
                <div>
                  <p className="text-xs font-bold text-amber-dark">
                    Orchestrator action (CLI later)
                  </p>
                  <p className="text-xs text-slate-700">
                    {hasSealedInActiveRound
                      ? "All commitments are sealed. Reveal juror votes to tally this round."
                      : "Run the multi-vendor AI jury commit-reveal sequence for the active round."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {hasSealedInActiveRound ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRunJuryReveal()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5 text-amber" aria-hidden="true" />
                      Reveal votes
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onRunJuryCommit()}
                        className="rounded-xl border border-slate-400 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100 disabled:opacity-50"
                      >
                        Commit sealed only
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onRunJury()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5 text-amber" aria-hidden="true" />
                        Run jury (commit + reveal)
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Juror cards */}
            {roundVerdicts.length > 0 ? (
              <div className="grid gap-3">
                {roundVerdicts.map((v) => (
                  <JurorCard key={`${v.round}-${v.jurorId}`} verdict={v} />
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-slate-200 bg-white/70 p-5 text-center text-xs text-slate-600">
                Round {selectedRound} has not started yet.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
