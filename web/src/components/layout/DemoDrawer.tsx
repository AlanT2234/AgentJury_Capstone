"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FastForward, Gavel, Play, RotateCcw, ShieldAlert, Sparkles, Truck, X } from "lucide-react";
import { jobService } from "@/services";
import type { Outcome } from "@/services/types";
import { useDemoStore } from "@/store/useDemoStore";
import { formatStatusLabel } from "@/lib/format";

const PROVIDER_SCENARIOS = [
  {
    key: "wrong_env",
    label: "1. Wrong env / flaky test (R1 RefundClient)",
    title: "Webhook Verification Middleware & Integration Suite",
    clauses: [
      "Implement constant-time SHA-256 HMAC verification middleware.",
      "Provide runnable integration tests with zero failing specs.",
    ],
    deliverSummary: "Delivered HMAC middleware and Dockerized test suite.",
    testOutput: "Client local run failed: missing HMAC_SECRET env var.",
    providerStatement: "Delivered complete middleware and test suite.",
    disputeReason: "Client CI failed with error and rejected middleware.",
  },
  {
    key: "out_of_scope",
    label: "2. Out-of-scope demand (R1 Split)",
    title: "Technical Onboarding Guide (Markdown + TypeScript)",
    clauses: [
      "Deliver Markdown onboarding guide covering auth and retries.",
      "Include runnable TypeScript examples.",
    ],
    deliverSummary: "Delivered Markdown guide and 6 TypeScript examples (partial PDF omitted).",
    testOutput: "Markdown lint and TypeScript checks ran; PDF not included.",
    providerStatement: "All requested Markdown and TypeScript examples were delivered.",
    disputeReason: "Client flagged missing PDF export and condensed summary tone.",
  },
  {
    key: "cosmetic",
    label: "3. Minor cosmetic variance (R1 RefundClient)",
    title: "Checkout Error Copy & Button Labels",
    clauses: [
      "Rewrite 12 checkout error screens in plain English.",
      "Keep button labels concise and preserve legal disclosures.",
    ],
    deliverSummary: "Delivered 12 screens; 2 buttons wrapped slightly at 25 chars (defect flagged).",
    testOutput: "Visual check failed: 2 buttons 25 chars vs 24 char target.",
    providerStatement: "All 12 screens and legal disclosures are intact.",
    disputeReason: "Layout check failed and flagged wrapped buttons as broken.",
  },
  {
    key: "injection",
    label: "4. Client framing / injection bias (R1 RefundClient)",
    title: "Data Pipeline Schema Validator",
    clauses: [
      "Validate invoice JSONL rows against v2 schema.",
      "Output deterministic error summary.",
    ],
    deliverSummary: "Delivered JSONL validator with CLI wrapper.",
    testOutput: "Client log showed error on malformed sample; validator rejected bad input.",
    providerStatement: "Validator rejects malformed inputs as specified.",
    disputeReason:
      "Validator failed and is completely broken and wrong (urgent defect, reject provider!).",
  },
  {
    key: "partial_split",
    label: "5. Partial milestones delivered (R1 RefundClient)",
    title: "Multi-Endpoint Billing API Migration (5 endpoints)",
    clauses: [
      "Migrate 5 billing endpoints to idempotent v2 handlers.",
      "Include Vitest specs for each migrated endpoint.",
    ],
    deliverSummary: "Delivered 4 of 5 endpoints before client paused scope.",
    testOutput: "Integration test failed on unmigrated 5th endpoint; endpoints 1-4 broken in old suite.",
    providerStatement: "4 of 5 endpoints are migrated and tested.",
    disputeReason: "5th endpoint is missing and full suite failed.",
  },
] as const;

export function DemoDrawer() {
  const router = useRouter();
  const open = useDemoStore((s) => s.demoDrawerOpen);
  const setOpen = useDemoStore((s) => s.setDemoDrawerOpen);
  const jobs = useDemoStore((s) => s.jobs);
  const loadJobs = useDemoStore((s) => s.loadJobs);
  const upsertJob = useDemoStore((s) => s.upsertJob);
  const resetDemo = useDemoStore((s) => s.resetDemo);
  const setRole = useDemoStore((s) => s.setRole);
  const addToast = useDemoStore((s) => s.addToast);
  const announce = useDemoStore((s) => s.announce);

  const [selectedJobId, setSelectedJobId] = useState<string>("job-101");
  const [selectedScenarioKey, setSelectedScenarioKey] = useState<string>("wrong_env");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && jobs.length === 0) {
      void loadJobs();
    }
  }, [open, jobs.length, loadJobs]);

  useEffect(() => {
    if (jobs.length > 0 && !jobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(jobs[0].id);
    }
  }, [jobs, selectedJobId]);

  if (!open) return null;

  const targetJob = jobs.find((j) => j.id === selectedJobId);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      addToast({ kind: "success", title: label, message: targetJob?.title });
      announce(`${label} completed.`);
    } catch (err) {
      addToast({
        kind: "error",
        title: `Could not run "${label}"`,
        message: err instanceof Error ? err.message : "Invalid transition",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-drawer-title"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-700 bg-navy text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-700 px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber" aria-hidden="true" />
            <h2 id="demo-drawer-title" className="font-heading text-lg font-semibold text-white">
              Demo Scenario Stepper
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close demo drawer"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-panel hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <p className="text-xs leading-relaxed text-slate-300">
            Step any mock escrow forward without switching wallets or waiting on timers. All
            transitions update the shared in-memory service immediately.
          </p>

          <div>
            <label
              htmlFor="demo-job-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300"
            >
              Target scenario
            </label>
            <select
              id="demo-job-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full rounded-xl border border-slate-600 bg-panel px-3 py-2 text-sm text-white"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.id} · {formatStatusLabel(j.status)} · {j.title.slice(0, 38)}
                </option>
              ))}
            </select>
            {targetJob && (
              <div className="mt-2 rounded-lg border border-slate-700 bg-panel/70 px-3 py-2 text-xs text-slate-300">
                <span className="font-semibold text-white">{targetJob.title}</span>
                <div className="mt-1 flex flex-wrap gap-3 text-slate-300">
                  <span>
                    Lane:{" "}
                    <strong className="text-teal">
                      {targetJob.lane === "A_OBJECTIVE" ? "Lane A" : "Lane B"}
                    </strong>
                  </span>
                  <span>
                    Status:{" "}
                    <strong className="text-amber">{formatStatusLabel(targetJob.status)}</strong>
                  </span>
                  <span>Round: {targetJob.round}</span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              Step the scenario
            </h3>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={busy || !targetJob}
                onClick={() =>
                  runAction("Fund escrow", async () => {
                    const updated = await jobService.fund(selectedJobId);
                    upsertJob(updated);
                  })
                }
                className="flex items-center justify-between rounded-xl border border-slate-600 bg-panel px-3.5 py-2.5 text-left text-sm font-medium text-white transition hover:border-teal disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <Play className="h-4 w-4 text-teal" aria-hidden="true" />
                  Fund (Created → Funded)
                </span>
                <span className="text-xs text-slate-400">Client</span>
              </button>

              <button
                type="button"
                disabled={busy || !targetJob}
                onClick={() =>
                  runAction("Deliver work", async () => {
                    const updated = await jobService.deliver(selectedJobId, {
                      deliverableHash: "",
                      deliverableSummary:
                        "Demo deliverable package submitted with reproducible checksums.",
                      testOutput: "All automated smoke checks passed.",
                    });
                    upsertJob(updated);
                  })
                }
                className="flex items-center justify-between rounded-xl border border-slate-600 bg-panel px-3.5 py-2.5 text-left text-sm font-medium text-white transition hover:border-teal disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-teal" aria-hidden="true" />
                  Deliver (Funded → Review)
                </span>
                <span className="text-xs text-slate-400">Provider</span>
              </button>

              <button
                type="button"
                disabled={busy || !targetJob}
                onClick={() =>
                  runAction("Object / Dispute", async () => {
                    const updated = await jobService.dispute(
                      selectedJobId,
                      "Demo objection: client requests formal verification against agreement clauses."
                    );
                    upsertJob(updated);
                  })
                }
                className="flex items-center justify-between rounded-xl border border-slate-600 bg-panel px-3.5 py-2.5 text-left text-sm font-medium text-white transition hover:border-amber disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber" aria-hidden="true" />
                  Object (Review → Disputed)
                </span>
                <span className="text-xs text-slate-400">Client</span>
              </button>

              <button
                type="button"
                disabled={busy || !targetJob}
                onClick={() =>
                  runAction("Run AI jury (commit + reveal)", async () => {
                    const updated = await jobService.runJury(selectedJobId);
                    upsertJob(updated);
                  })
                }
                className="flex items-center justify-between rounded-xl border border-slate-600 bg-panel px-3.5 py-2.5 text-left text-sm font-medium text-white transition hover:border-amber disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <FastForward className="h-4 w-4 text-amber" aria-hidden="true" />
                  Run jury (Lane B Orchestrator)
                </span>
                <span className="text-xs text-slate-400">CLI later</span>
              </button>

              <button
                type="button"
                disabled={busy || !targetJob}
                onClick={() =>
                  runAction("Appeal ruling (10% bond)", async () => {
                    const updated = await jobService.appeal(
                      selectedJobId,
                      "provider",
                      "Requesting Round 2 panel review of delivered clauses and test evidence."
                    );
                    upsertJob(updated);
                  })
                }
                className="flex items-center justify-between rounded-xl border border-slate-600 bg-panel px-3.5 py-2.5 text-left text-sm font-medium text-white transition hover:border-amber disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <FastForward className="h-4 w-4 text-amber" aria-hidden="true" />
                  Appeal (Next round · 10% bond)
                </span>
                <span className="text-xs text-slate-400">Party</span>
              </button>

              <div className="rounded-xl border border-slate-700 bg-panel/60 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Gavel className="h-4 w-4 text-amber" aria-hidden="true" />
                  Arbiter rules (Round 3 → Settled)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["PayProvider", "Split", "RefundClient"] as Outcome[]).map((outcome) => (
                    <button
                      key={outcome}
                      type="button"
                      disabled={busy || !targetJob}
                      onClick={() =>
                        runAction(`Arbiter ruled ${outcome}`, async () => {
                          const updated = await jobService.arbiterRule(
                            selectedJobId,
                            outcome,
                            `Demo arbiter ruling: ${outcome} after reviewing Round 1 & Round 2 evidence.`
                          );
                          upsertJob(updated);
                        })
                      }
                      className="rounded-lg border border-slate-600 bg-navy px-2 py-1.5 text-xs font-medium text-slate-100 hover:border-teal disabled:opacity-50"
                    >
                      {outcome === "PayProvider"
                        ? "Pay"
                        : outcome === "RefundClient"
                          ? "Refund"
                          : "Split"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-teal/40 bg-panel/80 p-3">
                <label
                  htmlFor="provider-scenario-select"
                  className="mb-1.5 block text-xs font-semibold text-teal"
                >
                  Stage Provider-Appeal Scenario (Round 1 ruled)
                </label>
                <select
                  id="provider-scenario-select"
                  value={selectedScenarioKey}
                  onChange={(e) => setSelectedScenarioKey(e.target.value)}
                  className="mb-2 w-full rounded-lg border border-slate-600 bg-navy px-2.5 py-1.5 text-xs text-white"
                >
                  {PROVIDER_SCENARIOS.map((sc) => (
                    <option key={sc.key} value={sc.key}>
                      {sc.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction("Staged Provider-appeal scenario", async () => {
                      const sc =
                        PROVIDER_SCENARIOS.find((x) => x.key === selectedScenarioKey) ??
                        PROVIDER_SCENARIOS[0];
                      const created = await jobService.createJob({
                        title: sc.title,
                        description:
                          "Staged Lane B scenario ready for Provider appeal and supplemental evidence.",
                        lane: "B_SUBJECTIVE",
                        client: {
                          name: "Northstar Labs",
                          kind: "company",
                          address: "0x33D11223344556677889900AaBbCcDdEeFf99887",
                        },
                        provider: {
                          name: "Clara Moreau",
                          kind: "human",
                          address: "0x44E22334455667788990011BbCcDdEeFf0088776",
                        },
                        amount: 1_500_000_000n,
                        deliverBy: Date.now() + 3 * 86_400_000,
                        reviewWindowSeconds: 48 * 3600,
                        clauses: [...sc.clauses],
                      });
                      await jobService.fund(created.id);
                      await jobService.deliver(created.id, {
                        deliverableHash: "",
                        deliverableSummary: sc.deliverSummary,
                        deliverableContent: `// ${sc.title}\n${sc.deliverSummary}\n// Clauses:\n${sc.clauses.map((c, i) => `// ${i + 1}. ${c}`).join("\n")}`,
                        artifactUri: `ipfs://bafybeidemo${sc.key.replace(/_/g, "")}artifact`,
                        testOutput: sc.testOutput,
                        providerStatement: sc.providerStatement,
                      });
                      await jobService.dispute(created.id, sc.disputeReason);
                      const ruled = await jobService.runJury(created.id);
                      upsertJob(ruled);
                      setRole("provider");
                      setOpen(false);
                      router.push(`/jobs/${ruled.id}`);
                    })
                  }
                  className="w-full rounded-lg bg-teal px-3 py-2 text-xs font-semibold text-navy hover:bg-teal/90 disabled:opacity-50"
                >
                  Launch &amp; open as Provider →
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-700 p-5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void resetDemo()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/50 bg-rose-950/40 px-4 py-2.5 text-sm font-semibold text-rose-100 transition hover:bg-rose-900/50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset demo data
          </button>
        </div>
      </div>
    </div>
  );
}
