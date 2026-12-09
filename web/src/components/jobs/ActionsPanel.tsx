"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Gavel,
  Lock,
  Play,
  ShieldCheck,
  Truck,
} from "lucide-react";
import type { DemoRole, Job, Outcome } from "@/services/types";
import { AppealDialog } from "@/components/jobs/AppealDialog";

interface ActionsPanelProps {
  job: Job;
  role: DemoRole;
  isLiveChain?: boolean;
  connectedAddress?: string | null;
  busy: boolean;
  onFund: () => Promise<void>;
  onDeliver: (input: {
    deliverableHash: string;
    deliverableSummary: string;
    deliverableContent: string;
    artifactUri: string;
    testOutput: string;
    providerStatement: string;
  }) => Promise<void>;
  onSubmitStatement: (
    side: "client" | "provider",
    statement: string,
    testOutput?: string
  ) => Promise<void>;
  onApprove: () => Promise<void>;
  onDispute: (reason: string) => Promise<void>;
  onAutoRelease: (bypassWindow?: boolean) => Promise<void>;
  onSubmitProof: (passed: boolean) => Promise<void>;
  onRunJury: () => Promise<void>;
  onFinalizeRound: () => Promise<void>;
  onAppeal: (
    by: "client" | "provider",
    reason?: string,
    supplementalTestOutput?: string
  ) => Promise<void>;
  onArbiterRule: (outcome: Outcome, reason: string) => Promise<void>;
}

export function ActionsPanel({
  job,
  role,
  isLiveChain = false,
  connectedAddress = null,
  busy,
  onFund,
  onDeliver,
  onSubmitStatement,
  onApprove,
  onDispute,
  onAutoRelease,
  onSubmitProof,
  onRunJury,
  onFinalizeRound,
  onAppeal,
  onArbiterRule,
}: ActionsPanelProps) {
  const [deliverSummary, setDeliverSummary] = useState("");
  const [deliverContent, setDeliverContent] = useState("");
  const [deliverArtifactUri, setDeliverArtifactUri] = useState("");
  const [deliverTestOutput, setDeliverTestOutput] = useState("");
  const [deliverHashInput, setDeliverHashInput] = useState("");
  const [deliverStatement, setDeliverStatement] = useState("");
  const [rebuttalText, setRebuttalText] = useState("");
  const [rebuttalTestOutput, setRebuttalTestOutput] = useState("");
  const [objectionOpen, setObjectionOpen] = useState(false);
  const [objectionReason, setObjectionReason] = useState("");
  const [appealDialogOpen, setAppealDialogOpen] = useState(false);
  const [arbiterReason, setArbiterReason] = useState(
    "Reviewed both jury rounds and redacted evidence."
  );

  const reviewExpired = Date.now() >= job.reviewWindowEnds;
  const canAppeal =
    job.lane === "B_SUBJECTIVE" &&
    job.status === "Revealing" &&
    Boolean(job.ruling) &&
    job.round < 3 &&
    (role === "client" || role === "provider");

  const needsJuryRun =
    job.lane === "B_SUBJECTIVE" &&
    (job.status === "Disputed" ||
      (job.status === "Revealing" &&
        job.round <= 2 &&
        job.verdicts.some(
          (v) => v.round === job.round && (v.state === "waiting" || v.state === "sealed")
        )));

  return (
    <section
      aria-labelledby="actions-panel-heading"
      className="rounded-xl border border-slate-200 bg-paper p-5 text-ink"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="actions-panel-heading" className="font-heading text-base font-bold text-ink">
          Actions
        </h2>
        <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
          {isLiveChain ? `Wallet role: ${role}` : `Viewing as: ${role}`}
        </span>
      </div>
      {isLiveChain && !connectedAddress && (
        <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-dark">
          Connect a wallet in the header to sign transactions as Client, Provider, or Arbiter.
        </p>
      )}

      <div className="mt-4 space-y-3">
        {/* Settled */}
        {job.status === "Settled" && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950">
            <p className="font-bold">Escrow settled</p>
            <p className="mt-1">{job.rulingReason ?? "All funds have been distributed."}</p>
          </div>
        )}

        {/* Client: Fund (Created) */}
        {job.status === "Created" && (
          <>
            {role === "client" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onFund()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy disabled:opacity-50"
              >
                <Lock className="h-4 w-4 text-teal" aria-hidden="true" />
                <span>Fund Escrow</span>
              </button>
            ) : (
              <p className="rounded-lg border border-slate-300 bg-white/80 p-3 text-xs text-slate-700">
                Waiting for <strong>Client</strong> to fund escrow.{" "}
                {isLiveChain
                  ? `Connect Client wallet (${job.client.address.slice(0, 6)}…${job.client.address.slice(-4)}) to fund.`
                  : "Switch Demo view to Client to fund."}
              </p>
            )}
          </>
        )}

        {/* Provider: Deliver (Funded) */}
        {job.status === "Funded" && (
          <>
            {role === "provider" ? (
              <div className="space-y-2.5 rounded-xl border border-slate-300 bg-white/80 p-3.5">
                <label
                  htmlFor="deliver-summary"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Deliverable summary *
                </label>
                <textarea
                  id="deliver-summary"
                  rows={2}
                  value={deliverSummary}
                  onChange={(e) => setDeliverSummary(e.target.value)}
                  placeholder="Describe what you delivered (clauses met, artifact details)..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <label
                  htmlFor="deliver-content"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Delivered work / artifact preview
                </label>
                <textarea
                  id="deliver-content"
                  rows={3}
                  value={deliverContent}
                  onChange={(e) => setDeliverContent(e.target.value)}
                  placeholder="Paste code, report excerpt, JSONL sample, or deliverable notes for the client to inspect..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-ink"
                />
                <label
                  htmlFor="deliver-uri"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Artifact link / IPFS URI (optional)
                </label>
                <input
                  id="deliver-uri"
                  type="text"
                  value={deliverArtifactUri}
                  onChange={(e) => setDeliverArtifactUri(e.target.value)}
                  placeholder="https://... or ipfs://..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-ink"
                />
                <label
                  htmlFor="deliver-test"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Test / benchmark output
                </label>
                <input
                  id="deliver-test"
                  type="text"
                  value={deliverTestOutput}
                  onChange={(e) => setDeliverTestOutput(e.target.value)}
                  placeholder="e.g. All 12 unit tests passed; gas reduced by 14%"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <label
                  htmlFor="deliver-stmt"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Provider statement (Party B evidence)
                </label>
                <textarea
                  id="deliver-stmt"
                  rows={2}
                  value={deliverStatement}
                  onChange={(e) => setDeliverStatement(e.target.value)}
                  placeholder="Note how each clause was satisfied..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <label
                  htmlFor="deliver-hash"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Deliverable hash (optional)
                </label>
                <input
                  id="deliver-hash"
                  type="text"
                  value={deliverHashInput}
                  onChange={(e) => setDeliverHashInput(e.target.value)}
                  placeholder="0x... (auto-hashed if empty)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-ink"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onDeliver({
                      deliverableHash: deliverHashInput,
                      deliverableSummary: deliverSummary.trim(),
                      deliverableContent: deliverContent.trim(),
                      artifactUri: deliverArtifactUri.trim(),
                      testOutput: deliverTestOutput.trim(),
                      providerStatement: deliverStatement.trim(),
                    })
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy disabled:opacity-50"
                >
                  <Truck className="h-4 w-4 text-teal" aria-hidden="true" />
                  <span>Deliver work</span>
                </button>
              </div>
            ) : (
              <p className="rounded-lg border border-slate-300 bg-white/80 p-3 text-xs text-slate-700">
                Waiting for <strong>Provider</strong> to submit deliverable &amp; evidence.{" "}
                {isLiveChain
                  ? `Connect Provider wallet (${job.provider.address.slice(0, 6)}…${job.provider.address.slice(-4)}) to deliver.`
                  : "Switch Demo view to Provider to deliver."}
              </p>
            )}
          </>
        )}

        {/* Delivered: Client Approve/Object + Anyone Auto-release */}
        {job.status === "Delivered" && (
          <div className="space-y-2.5">
            {role === "client" && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onApprove()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-dark px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark/90 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Approve &amp; Pay Provider</span>
                </button>

                {!objectionOpen ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setObjectionOpen(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-dark hover:bg-amber-100 disabled:opacity-50"
                  >
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <span>Object / Freeze Escrow</span>
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-amber-400 bg-amber-50 p-3">
                    <label
                      htmlFor="objection-reason"
                      className="block text-xs font-semibold text-amber-dark"
                    >
                      Objection statement (sent to evidence bundle)
                    </label>
                    <textarea
                      id="objection-reason"
                      rows={2}
                      value={objectionReason}
                      onChange={(e) => setObjectionReason(e.target.value)}
                      placeholder="Explain which clause or threshold failed..."
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDispute(objectionReason)}
                        className="flex-1 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
                      >
                        Freeze &amp; Dispute
                      </button>
                      <button
                        type="button"
                        onClick={() => setObjectionOpen(false)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Anyone: Auto-release after review window */}
            <div className="rounded-xl border border-slate-300 bg-white/80 p-3">
              <button
                type="button"
                disabled={busy || !reviewExpired}
                onClick={() => void onAutoRelease(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100 disabled:opacity-50"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Auto-release (after review window)</span>
              </button>
              {!reviewExpired && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onAutoRelease(true)}
                  className="mt-2 w-full text-center text-[11px] font-semibold text-teal-dark underline hover:text-ink"
                >
                  Demo: simulate review expiry &amp; auto-release
                </button>
              )}
            </div>
          </div>
        )}

        {/* Provider Rebuttal / Evidence update (Delivered or Disputed before ruling) */}
        {(job.status === "Delivered" || job.status === "Disputed") &&
          role === "provider" &&
          !job.ruling && (
            <div className="space-y-2 rounded-xl border border-teal-300 bg-teal-50/70 p-3.5">
              <label
                htmlFor="provider-rebuttal"
                className="block text-xs font-semibold text-teal-dark"
              >
                Provider statement / rebuttal (Party B)
              </label>
              <textarea
                id="provider-rebuttal"
                rows={2}
                value={rebuttalText}
                onChange={(e) => setRebuttalText(e.target.value)}
                placeholder="Add your response or defense for the jury evidence bundle..."
                className="w-full rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-ink"
              />
              <input
                type="text"
                aria-label="Updated test output (optional)"
                value={rebuttalTestOutput}
                onChange={(e) => setRebuttalTestOutput(e.target.value)}
                placeholder="Updated test output (optional)..."
                className="w-full rounded-lg border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-ink"
              />
              <button
                type="button"
                disabled={busy || !rebuttalText.trim()}
                onClick={() =>
                  void onSubmitStatement("provider", rebuttalText, rebuttalTestOutput)
                }
                className="w-full rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
              >
                Save Party B statement
              </button>
            </div>
          )}

        {/* Lane A Disputed: Client Submit proof */}
        {job.lane === "A_OBJECTIVE" && job.status === "Disputed" && (
          <div className="space-y-2">
            {role === "client" ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSubmitProof(true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-dark px-3 py-2.5 text-xs font-semibold text-white hover:bg-teal-dark/90 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Proof: Passed</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSubmitProof(false)}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>Proof: Failed</span>
                </button>
              </div>
            ) : (
              <p className="rounded-lg border border-slate-300 bg-white/80 p-3 text-xs text-slate-700">
                Awaiting <strong>Client</strong> ZK proof submission. Switch Demo view to Client to
                submit.
              </p>
            )}
          </div>
        )}

        {/* Lane B Demo admin: Run jury */}
        {needsJuryRun && (
          <div className="rounded-xl border border-amber-400 bg-amber-50 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-amber-dark">
              Orchestrator action (CLI later)
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRunJury()}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 text-amber" aria-hidden="true" />
              <span>Run jury (Round {Math.max(1, job.round)})</span>
            </button>
          </div>
        )}

        {/* Lane B Appeal or Finalize */}
        {job.lane === "B_SUBJECTIVE" &&
          job.status === "Revealing" &&
          Boolean(job.ruling) &&
          job.round < 3 && (
            <div className="space-y-2 rounded-xl border border-slate-300 bg-white/80 p-3.5">
              {canAppeal ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAppealDialogOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-dark hover:bg-amber-100 disabled:opacity-50"
                >
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>Appeal ruling (10% bond)</span>
                </button>
              ) : (
                <p className="text-xs text-slate-600">
                  {isLiveChain
                    ? "Connect the Client or Provider wallet for this job to appeal."
                    : "Switch Demo view to Client or Provider to appeal this ruling."}
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void onFinalizeRound()}
                className="w-full rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50"
              >
                Accept ruling &amp; settle
              </button>
            </div>
          )}

        {/* Arbiter Rule (Round 3) */}
        {job.lane === "B_SUBJECTIVE" && job.status === "Revealing" && job.round === 3 && (
          <div className="space-y-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-dark">
              <Gavel className="h-4 w-4" aria-hidden="true" />
              <span>Arbiter Ruling Required</span>
            </div>
            {role === "arbiter" ? (
              <>
                <textarea
                  aria-label="Arbiter ruling rationale"
                  rows={2}
                  value={arbiterReason}
                  onChange={(e) => setArbiterReason(e.target.value)}
                  className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {(["PayProvider", "Split", "RefundClient"] as Outcome[]).map((o) => (
                    <button
                      key={o}
                      type="button"
                      disabled={busy}
                      onClick={() => void onArbiterRule(o, arbiterReason)}
                      className="rounded-lg bg-ink px-2 py-2 text-[11px] font-semibold text-white hover:bg-navy disabled:opacity-50"
                    >
                      {o === "PayProvider" ? "Pay" : o === "RefundClient" ? "Refund" : "Split"}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-2 text-xs text-slate-700">
                <p>Switch Demo view to Arbiter to rule here, or open the Arbiter Console.</p>
                <Link
                  href="/arbiter"
                  className="inline-block font-semibold text-teal-dark underline"
                >
                  Go to Arbiter Console →
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      <AppealDialog
        open={appealDialogOpen}
        job={job}
        actorRole={role === "provider" ? "provider" : "client"}
        busy={busy}
        onClose={() => setAppealDialogOpen(false)}
        onConfirm={async (reason, supplementalTestOutput) => {
          await onAppeal(
            role === "provider" ? "provider" : "client",
            reason,
            supplementalTestOutput
          );
          setAppealDialogOpen(false);
        }}
      />
    </section>
  );
}
