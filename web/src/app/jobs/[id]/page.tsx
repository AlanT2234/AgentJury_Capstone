"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useMetaMask } from "@/components/providers/MetaMaskProvider";
import { resolveEffectiveRole } from "@/lib/walletRole";
import { jobService } from "@/services";
import type { AuditEvent, Job, Outcome } from "@/services/types";
import { formatUsdc } from "@/lib/format";
import { useDemoStore } from "@/store/useDemoStore";
import {
  LaneBadge,
  OutcomeBadge,
  PartyBadge,
  SampleDataBadge,
  StatusChip,
} from "@/components/ui/Badges";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { StateStepper } from "@/components/jobs/StateStepper";
import { OverviewTab } from "@/components/jobs/OverviewTab";
import { EvidenceTab } from "@/components/jobs/EvidenceTab";
import { ProofTab } from "@/components/jobs/ProofTab";
import { JuryTab } from "@/components/jobs/JuryTab";
import { AuditTab } from "@/components/jobs/AuditTab";
import { MoneyBreakdown } from "@/components/jobs/MoneyBreakdown";
import { CountdownPanel } from "@/components/jobs/CountdownPanel";
import { ActionsPanel } from "@/components/jobs/ActionsPanel";

type TabKey = "overview" | "evidence" | "resolution" | "audit";

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;

  const role = useDemoStore((s) => s.role);
  const chainMode = useDemoStore((s) => s.chainMode);
  const upsertJob = useDemoStore((s) => s.upsertJob);
  const addToast = useDemoStore((s) => s.addToast);
  const announce = useDemoStore((s) => s.announce);
  const { publicKey } = useWallet();
  const mm = useMetaMask();

  const [job, setJob] = useState<Job | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [foundJob, foundAudit] = await Promise.all([
        jobService.getJob(jobId),
        jobService.getAudit(jobId),
      ]);
      setJob(foundJob);
      setEvents(foundAudit);
      if (foundJob) upsertJob(foundJob);
    } catch (err) {
      addToast({
        kind: "error",
        title: "Failed to load job",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [jobId, upsertJob, addToast]);

  useEffect(() => {
    void load();
    const unsub = jobService.subscribe(jobId, (updatedJob, updatedEvents) => {
      setJob(updatedJob);
      setEvents(updatedEvents);
      upsertJob(updatedJob);
    });
    return unsub;
  }, [jobId, load, upsertJob]);

  const run = async (label: string, action: () => Promise<Job>) => {
    setBusy(true);
    try {
      const updated = await action();
      setJob(updated);
      upsertJob(updated);
      const updatedAudit = await jobService.getAudit(updated.id);
      setEvents(updatedAudit);
      addToast({ kind: "success", title: label });
      announce(`${label}. Status is now ${updated.status}.`);
    } catch (err) {
      addToast({
        kind: "error",
        title: `Action failed: ${label}`,
        message: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton rows={2} />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <CardSkeleton rows={6} />
          </div>
          <CardSkeleton rows={4} />
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="rounded-xl border border-slate-200 bg-paper p-8 text-center text-ink">
        <h1 className="font-heading text-2xl font-bold">Job not found</h1>
        <p className="mt-2 text-sm text-slate-700">
          No escrow found with ID <span className="font-mono">{jobId}</span>.
        </p>
        <Link
          href="/jobs"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to jobs
        </Link>
      </div>
    );
  }

  const { effectiveRole, isLiveChain, connectedAddress } = resolveEffectiveRole({
    chainMode,
    demoRole: role,
    job,
    solanaAddress: publicKey?.toBase58() ?? null,
    evmAddress: mm.address ?? null,
  });

  const resolutionTabLabel = job.lane === "A_OBJECTIVE" ? "Proof" : "Jury";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-teal"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>All escrow jobs</span>
        </Link>
        <SampleDataBadge />
      </div>

      {/* Header card */}
      <header className="rounded-xl border border-slate-700/80 bg-panel p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-300">{job.id}</span>
              <LaneBadge lane={job.lane} />
              <StatusChip status={job.status} round={job.round} />
              {job.ruling && <OutcomeBadge outcome={job.ruling} />}
            </div>
            <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">{job.title}</h1>
          </div>

          <div className="rounded-xl border border-slate-600 bg-navy px-4 py-2.5 text-right">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-300">
              Escrow Amount
            </span>
            <span className="font-mono text-xl font-bold text-teal">{formatUsdc(job.amount)}</span>
          </div>
        </div>

        <div className="mt-5 grid gap-3 border-t border-slate-700 pt-4 text-sm sm:grid-cols-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Client:
            </span>
            <span className="font-semibold text-white">{job.client.name}</span>
            <PartyBadge kind={job.client.kind} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Provider:
            </span>
            <span className="font-semibold text-white">{job.provider.name}</span>
            <PartyBadge kind={job.provider.kind} />
          </div>
        </div>
      </header>

      {/* Stepper */}
      <StateStepper job={job} />

      {/* Main layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Job detail sections"
            className="flex flex-wrap gap-2 rounded-xl border border-slate-700/80 bg-panel p-2"
          >
            {(
              [
                { key: "overview", label: "Overview" },
                { key: "evidence", label: "Evidence" },
                { key: "resolution", label: resolutionTabLabel },
                { key: "audit", label: `Audit (${events.length})` },
              ] as { key: TabKey; label: string }[]
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-teal text-navy"
                      : "text-slate-200 hover:bg-navy/70 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div role="tabpanel">
            {activeTab === "overview" && <OverviewTab job={job} />}
            {activeTab === "evidence" && (
              <EvidenceTab
                job={job}
                role={effectiveRole}
                busy={busy}
                onSubmitStatement={(side, statement, testOutput) =>
                  run(
                    `Updated ${side === "provider" ? "Party B (Provider)" : "Party A (Client)"} evidence`,
                    () => jobService.submitStatement(job.id, side, statement, testOutput)
                  )
                }
              />
            )}
            {activeTab === "resolution" &&
              (job.lane === "A_OBJECTIVE" ? (
                <ProofTab
                  job={job}
                  canSubmitProof={effectiveRole === "client"}
                  busy={busy}
                  onSubmitProof={(passed) =>
                    run(`Submitted ZK proof (${passed ? "Passed" : "Failed"})`, () =>
                      jobService.submitProof(job.id, {
                        predictionsCommitment: job.predictionsCommitment ?? "",
                        passed,
                      })
                    )
                  }
                  onExpireProofWindow={() =>
                    run("Expired proof window (Provider paid by default)", () =>
                      jobService.expireProofWindow(job.id)
                    )
                  }
                />
              ) : (
                <JuryTab
                  job={job}
                  busy={busy}
                  onRunJuryCommit={() =>
                    run("Committed sealed juror votes", () => jobService.runJuryCommit(job.id))
                  }
                  onRunJuryReveal={() =>
                    run("Revealed juror votes", () => jobService.runJuryReveal(job.id))
                  }
                  onRunJury={() => run("Ran AI jury round", () => jobService.runJury(job.id))}
                />
              ))}
            {activeTab === "audit" && <AuditTab job={job} events={events} />}
          </div>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <ActionsPanel
            job={job}
            role={effectiveRole}
            isLiveChain={isLiveChain}
            connectedAddress={connectedAddress}
            busy={busy}
            onFund={() => run("Escrow funded", () => jobService.fund(job.id))}
            onDeliver={(input) =>
              run("Deliverable submitted", () => jobService.deliver(job.id, input))
            }
            onSubmitStatement={(side, statement, testOutput) =>
              run(
                `Updated ${side === "provider" ? "Party B (Provider)" : "Party A (Client)"} evidence`,
                () => jobService.submitStatement(job.id, side, statement, testOutput)
              )
            }
            onApprove={() => run("Approved & settled", () => jobService.approve(job.id))}
            onDispute={(reason) =>
              run("Escrow frozen & disputed", () => jobService.dispute(job.id, reason))
            }
            onAutoRelease={(bypassWindow) =>
              run("Auto-released funds", () =>
                // MockJobService supports optional bypassWindowCheck for demo speed
                (
                  jobService as unknown as {
                    autoRelease: (
                      id: string,
                      opts?: { bypassWindowCheck?: boolean }
                    ) => Promise<Job>;
                  }
                ).autoRelease(job.id, { bypassWindowCheck: bypassWindow })
              )
            }
            onSubmitProof={(passed) =>
              run(`Submitted ZK proof (${passed ? "Passed" : "Failed"})`, () =>
                jobService.submitProof(job.id, {
                  predictionsCommitment: job.predictionsCommitment ?? "",
                  passed,
                })
              )
            }
            onRunJury={() => run("Ran AI jury round", () => jobService.runJury(job.id))}
            onFinalizeRound={() =>
              run("Settled job from jury ruling", () => jobService.finalizeRound(job.id))
            }
            onAppeal={(by, reason, supplementalTestOutput) =>
              run("Appealed ruling with 10% bond", () =>
                jobService.appeal(job.id, by, reason, supplementalTestOutput)
              )
            }
            onArbiterRule={(outcome: Outcome, reason: string) =>
              run(`Arbiter ruled ${outcome}`, () => jobService.arbiterRule(job.id, outcome, reason))
            }
          />
          <MoneyBreakdown job={job} />
          <CountdownPanel job={job} />
        </aside>
      </div>
    </div>
  );
}
