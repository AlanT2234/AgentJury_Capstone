"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Gavel, Scale, Settings, Sparkles } from "lucide-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { getActiveSolanaService, jobService } from "@/services";
import type { Job, Outcome } from "@/services/types";
import { formatUsdc } from "@/lib/format";
import { useDemoStore } from "@/store/useDemoStore";
import { OutcomeBadge, SampleDataBadge, StatusChip } from "@/components/ui/Badges";
import { JurorCard } from "@/components/jobs/JurorCard";
import { CardSkeleton } from "@/components/ui/Skeleton";

export default function ArbiterConsolePage() {
  const chainMode = useDemoStore((s) => s.chainMode);
  const { publicKey } = useWallet();
  const jobs = useDemoStore((s) => s.jobs);
  const jobsLoading = useDemoStore((s) => s.jobsLoading);
  const loadJobs = useDemoStore((s) => s.loadJobs);
  const upsertJob = useDemoStore((s) => s.upsertJob);
  const addToast = useDemoStore((s) => s.addToast);
  const announce = useDemoStore((s) => s.announce);

  const [rationales, setRationales] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [solConfig, setSolConfig] = useState<{
    configPda: string;
    owner: string;
    usdcMint: string;
    arbiter: string;
    jurors: string[];
    nextJobId: bigint;
  } | null>(null);
  const [arbiterInput, setArbiterInput] = useState("");
  const [jurorsInput, setJurorsInput] = useState("");
  const [configBusy, setConfigBusy] = useState(false);

  const isSolanaMode =
    chainMode === "solana-devnet" ||
    chainMode === "solana-testnet" ||
    chainMode === "solana-localnet";

  useEffect(() => {
    if (jobs.length === 0) {
      void loadJobs();
    }
  }, [jobs.length, loadJobs]);

  useEffect(() => {
    if (!isSolanaMode) {
      setSolConfig(null);
      return;
    }
    let cancelled = false;
    const svc = getActiveSolanaService();
    if (!svc) return;
    void svc
      .readConfigDetails()
      .then((cfg) => {
        if (cancelled) return;
        setSolConfig(cfg);
        if (cfg) {
          setArbiterInput(cfg.arbiter);
          setJurorsInput(cfg.jurors.join("\n"));
        }
      })
      .catch(() => {
        if (!cancelled) setSolConfig(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isSolanaMode, chainMode]);

  const handleUpdateSolanaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const svc = getActiveSolanaService();
    if (!svc || !solConfig) return;
    setConfigBusy(true);
    try {
      const parsedJurors = jurorsInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (parsedJurors.length !== 5) {
        throw new Error("Provide exactly 5 juror Solana addresses (one per line or comma-separated).");
      }
      const sig = await svc.updateConfig({
        arbiter: arbiterInput.trim(),
        jurors: parsedJurors,
      });
      const fresh = await svc.readConfigDetails();
      if (fresh) {
        setSolConfig(fresh);
        setArbiterInput(fresh.arbiter);
        setJurorsInput(fresh.jurors.join("\n"));
      }
      addToast({
        kind: "success",
        title: "Solana EscrowConfig updated",
        message: `Tx ${sig.slice(0, 12)}… confirmed.`,
      });
    } catch (err) {
      addToast({
        kind: "error",
        title: "Could not update EscrowConfig",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setConfigBusy(false);
    }
  };

  const awaitingArbiter = jobs.filter(
    (j) => j.lane === "B_SUBJECTIVE" && j.status === "Revealing" && j.round === 3
  );
  const settledArbiter = jobs.filter(
    (j) => j.lane === "B_SUBJECTIVE" && j.status === "Settled" && j.round === 3
  );

  const handleRule = async (job: Job, outcome: Outcome) => {
    setBusyId(job.id);
    const reason =
      rationales[job.id]?.trim() ||
      `Arbiter ${job.arbiterName} ruled ${outcome} after reviewing Round 1 and Round 2 evidence.`;
    try {
      const updated = await jobService.arbiterRule(job.id, outcome, reason);
      upsertJob(updated);
      addToast({
        kind: "success",
        title: `Arbiter ruled ${outcome}`,
        message: updated.title,
      });
      announce(`Arbiter ruled ${outcome} on ${updated.title}.`);
    } catch (err) {
      addToast({
        kind: "error",
        title: "Arbiter ruling failed",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyId(null);
    }
  };

  const stageArbiterCase = async () => {
    setBusyId("stage");
    try {
      const created = await jobService.createJob({
        title: "API SDK Error Handling & Retry Specification",
        description:
          "Deliver a TypeScript SDK retry specification with exponential backoff, jitter, and idempotency-key guidance.",
        lane: "B_SUBJECTIVE",
        client: {
          name: "Vanguard Pay",
          kind: "company",
          address: "0x1111222233334444555566667777888899990000",
        },
        provider: {
          name: "SDKCraft AI",
          kind: "agent",
          address: "0xAAAABBBBCCCCDDDDEEEEFFFF0000111122223333",
        },
        amount: 3_000_000_000n,
        deliverBy: Date.now() + 3 * 86_400_000,
        reviewWindowSeconds: 48 * 3600,
        clauses: [
          "Include deterministic jitter formula and max-retry cap.",
          "Document idempotency header handling for POST /transfers.",
          "Provide runnable Vitest unit tests.",
        ],
      });
      await jobService.fund(created.id);
      await jobService.deliver(created.id, {
        deliverableHash: "",
        deliverableSummary:
          "Submitted TypeScript spec and 8 Vitest cases; jitter documented as pseudo-code.",
        testOutput: "7/8 tests passed; 1 timing mock skipped.",
      });
      await jobService.dispute(
        created.id,
        "Clause 1 jitter formula was pseudo-code and 1 Vitest timing test was skipped."
      );
      await jobService.runJury(created.id); // Round 1 -> Split
      await jobService.appeal(
        created.id,
        "provider",
        "Requesting Round 2 panel review of jitter specification and Vitest coverage."
      ); // Appeal to Round 2 -> escalates to Round 3 Arbiter!
      const ready = await jobService.runJury(created.id); // Round 2 -> 2-2 tie -> escalates to Round 3 Arbiter!
      upsertJob(ready);
      addToast({
        kind: "info",
        title: "Staged case for Arbiter review",
        message: `${ready.id} escalated from Round 1 & Round 2 into your queue.`,
      });
    } catch (err) {
      addToast({
        kind: "error",
        title: "Could not stage demo case",
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">
              Human Arbiter Console
            </h1>
            <SampleDataBadge />
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Final escalation tier for Lane B disputes. Compare Round 1 (3 jurors) and Round 2 (5
            jurors) side by side before ruling.
          </p>
        </div>

        <button
          type="button"
          disabled={busyId === "stage"}
          onClick={() => void stageArbiterCase()}
          className="inline-flex items-center gap-2 rounded-xl border border-amber/50 bg-panel px-4 py-2 text-xs font-semibold text-amber hover:bg-amber/10 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{busyId === "stage" ? "Staging…" : "Stage demo case to Arbiter queue"}</span>
        </button>
      </div>

      {/* Pending queue */}
      <section aria-labelledby="pending-arbiter-heading" className="space-y-4">
        <h2 id="pending-arbiter-heading" className="font-heading text-xl font-bold text-white">
          Awaiting Human Ruling ({awaitingArbiter.length})
        </h2>

        {jobsLoading && jobs.length === 0 ? (
          <CardSkeleton rows={4} />
        ) : awaitingArbiter.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
            <p className="text-sm font-semibold">No cases are currently awaiting a human ruling.</p>
            <p className="mt-1 text-xs text-slate-700">
              Use &ldquo;Stage demo case to Arbiter queue&rdquo; above, or appeal a Round 2 dispute
              from any Lane B job detail page.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {awaitingArbiter.map((job) => {
              const r1 = job.verdicts.filter((v) => v.round === 1);
              const r2 = job.verdicts.filter((v) => v.round === 2);

              return (
                <article
                  key={job.id}
                  className="space-y-5 rounded-xl border border-amber/60 bg-paper p-6 text-ink shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-600">{job.id}</span>
                        <StatusChip status={job.status} round={job.round} />
                      </div>
                      <h3 className="mt-1 font-heading text-xl font-bold text-ink">
                        <Link
                          href={`/jobs/${job.id}`}
                          className="hover:text-teal-dark hover:underline"
                        >
                          {job.title}
                        </Link>
                      </h3>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-lg font-bold text-ink">
                        {formatUsdc(job.amount)}
                      </span>
                      {job.appealBond && (
                        <p className="text-xs text-amber-dark">
                          Appeal bond locked: {formatUsdc(job.appealBond.amount)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Redacted Evidence Summary */}
                  <div className="grid gap-4 rounded-xl border border-slate-300 bg-white/80 p-4 sm:grid-cols-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                        Deliverable &amp; Test Output
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-800">
                        {job.evidence.deliverableSummary}
                      </p>
                      <p className="mt-2 font-mono text-[11px] text-slate-700">
                        {job.evidence.testOutput}
                      </p>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div>
                        <strong className="text-amber-dark">Party A (Client):</strong>{" "}
                        {job.evidence.clientStatement}
                      </div>
                      <div>
                        <strong className="text-teal-dark">Party B (Provider):</strong>{" "}
                        {job.evidence.providerStatement}
                      </div>
                    </div>
                  </div>

                  {/* Two Jury Rounds Side by Side */}
                  <div className="grid gap-5 lg:grid-cols-2">
                    <div className="space-y-2.5">
                      <h4 className="flex items-center gap-1.5 font-heading text-sm font-bold text-ink">
                        <Scale className="h-4 w-4 text-amber-dark" aria-hidden="true" />
                        Round 1 (3 jurors)
                      </h4>
                      {r1.map((v) => (
                        <JurorCard key={`r1-${v.jurorId}`} verdict={v} />
                      ))}
                    </div>
                    <div className="space-y-2.5">
                      <h4 className="flex items-center gap-1.5 font-heading text-sm font-bold text-ink">
                        <Scale className="h-4 w-4 text-amber-dark" aria-hidden="true" />
                        Round 2 (5 jurors)
                      </h4>
                      {r2.map((v) => (
                        <JurorCard key={`r2-${v.jurorId}`} verdict={v} />
                      ))}
                    </div>
                  </div>

                  {/* Rule controls */}
                  <div className="rounded-xl border border-slate-300 bg-white p-4">
                    <label
                      htmlFor={`rationale-${job.id}`}
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink"
                    >
                      <Gavel className="h-4 w-4 text-amber-dark" aria-hidden="true" />
                      Arbiter final ruling &amp; rationale
                    </label>
                    <textarea
                      id={`rationale-${job.id}`}
                      rows={2}
                      value={rationales[job.id] ?? ""}
                      onChange={(e) =>
                        setRationales((prev) => ({ ...prev, [job.id]: e.target.value }))
                      }
                      placeholder="Write a brief plain-English rationale for the final settlement..."
                      className="w-full rounded-lg border border-slate-300 bg-paper px-3 py-2 text-xs text-ink"
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === job.id}
                        onClick={() => void handleRule(job, "PayProvider")}
                        className="rounded-xl bg-teal-dark px-4 py-2 text-xs font-semibold text-white hover:bg-teal-dark/90 disabled:opacity-50"
                      >
                        Rule: PayProvider
                      </button>
                      <button
                        type="button"
                        disabled={busyId === job.id}
                        onClick={() => void handleRule(job, "Split")}
                        className="rounded-xl bg-amber-dark px-4 py-2 text-xs font-semibold text-white hover:bg-amber-dark/90 disabled:opacity-50"
                      >
                        Rule: Split (50 / 50)
                      </button>
                      <button
                        type="button"
                        disabled={busyId === job.id}
                        onClick={() => void handleRule(job, "RefundClient")}
                        className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                      >
                        Rule: RefundClient
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Settled reference */}
      {settledArbiter.length > 0 && (
        <section aria-labelledby="settled-arbiter-heading" className="space-y-4">
          <h2 id="settled-arbiter-heading" className="font-heading text-xl font-bold text-white">
            Completed Arbiter Rulings ({settledArbiter.length})
          </h2>
          {settledArbiter.map((job) => {
            const r1 = job.verdicts.filter((v) => v.round === 1);
            const r2 = job.verdicts.filter((v) => v.round === 2);
            return (
              <article
                key={job.id}
                className="space-y-4 rounded-xl border border-slate-200 bg-paper p-6 text-ink"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      href={`/jobs/${job.id}`}
                      className="font-heading text-lg font-bold text-ink hover:text-teal-dark hover:underline"
                    >
                      {job.title}
                    </Link>
                    <p className="mt-1 text-xs text-slate-700">{job.rulingReason}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {job.ruling && <OutcomeBadge outcome={job.ruling} />}
                    <span className="font-mono text-sm font-bold">{formatUsdc(job.amount)}</span>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Round 1 (3 jurors)
                    </h3>
                    {r1.map((v) => (
                      <JurorCard key={`settled-r1-${v.jurorId}`} verdict={v} />
                    ))}
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Round 2 (5 jurors)
                    </h3>
                    {r2.map((v) => (
                      <JurorCard key={`settled-r2-${v.jurorId}`} verdict={v} />
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
      {/* Solana Owner Governance (update_config) */}
      {isSolanaMode && (
        <section aria-labelledby="solana-config-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-amber" aria-hidden="true" />
            <h2 id="solana-config-heading" className="font-heading text-xl font-bold text-white">
              Solana EscrowConfig Governance
            </h2>
          </div>

          {!solConfig ? (
            <div className="rounded-xl border border-slate-200 bg-paper p-5 text-xs text-slate-700">
              EscrowConfig PDA is not initialized on this Solana cluster yet. Deploy `solana.so`
              and run `solana/scripts/init_escrow.mjs` first.
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleUpdateSolanaConfig(e)}
              className="space-y-4 rounded-xl border border-slate-200 bg-paper p-6 text-ink"
            >
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-slate-600">Config PDA:</span>{" "}
                  <code className="font-mono text-ink">{solConfig.configPda}</code>
                </div>
                <div>
                  <span className="font-semibold text-slate-600">Owner:</span>{" "}
                  <code className="font-mono text-ink">{solConfig.owner}</code>
                </div>
                <div>
                  <span className="font-semibold text-slate-600">Active USDC Mint:</span>{" "}
                  <code className="font-mono text-ink">{solConfig.usdcMint}</code>
                </div>
                <div>
                  <span className="font-semibold text-slate-600">Next Job ID:</span>{" "}
                  <code className="font-mono text-ink">{solConfig.nextJobId.toString()}</code>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sol-arbiter-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Arbiter Pubkey
                </label>
                <input
                  id="sol-arbiter-input"
                  type="text"
                  value={arbiterInput}
                  onChange={(e) => setArbiterInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="sol-jurors-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  5 Juror Pubkeys (one per line)
                </label>
                <textarea
                  id="sol-jurors-input"
                  rows={5}
                  value={jurorsInput}
                  onChange={(e) => setJurorsInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-ink"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  {publicKey?.toBase58() === solConfig.owner
                    ? "Connected wallet matches config owner — ready to sign update_config."
                    : `Owner signature required (${solConfig.owner.slice(0, 8)}…${solConfig.owner.slice(-6)}).`}
                </p>
                <button
                  type="submit"
                  disabled={configBusy || publicKey?.toBase58() !== solConfig.owner}
                  className="rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
                >
                  {configBusy ? "Updating…" : "Update EscrowConfig"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
