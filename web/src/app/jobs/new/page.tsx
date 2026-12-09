"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Info,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { jobService } from "@/services";
import type { Lane, PartyKind } from "@/services/types";
import { deterministicHex, formatUsdc, parseUsdc } from "@/lib/format";
import { useDemoStore } from "@/store/useDemoStore";
import { SampleDataBadge } from "@/components/ui/Badges";
import { GlossaryTooltip } from "@/components/ui/GlossaryTooltip";

const REVIEW_OPTIONS = [
  { label: "24 hours", seconds: 24 * 3600 },
  { label: "48 hours", seconds: 48 * 3600 },
  { label: "72 hours", seconds: 72 * 3600 },
  { label: "7 days", seconds: 7 * 24 * 3600 },
];

export default function CreateJobPage() {
  const router = useRouter();
  const upsertJob = useDemoStore((s) => s.upsertJob);
  const addToast = useDemoStore((s) => s.addToast);
  const announce = useDemoStore((s) => s.announce);

  const defaultDeliverDate = useMemo(() => {
    const d = new Date(Date.now() + 5 * 86_400_000);
    return d.toISOString().slice(0, 10);
  }, []);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [lane, setLane] = useState<Lane>("A_OBJECTIVE");

  const [clientName, setClientName] = useState("Meridian Risk");
  const [clientKind, setClientKind] = useState<PartyKind>("company");
  const [clientAddress, setClientAddress] = useState("0x71C95911E9a5D330f4D621842EC243EE1343292e");

  const [providerName, setProviderName] = useState("Sentinel-ML");
  const [providerKind, setProviderKind] = useState<PartyKind>("agent");
  const [providerAddress, setProviderAddress] = useState(
    "0x3B9c4F2A8E11D0b27fA44C889120e45D19C7e311"
  );

  const [amountInput, setAmountInput] = useState("1500.00");
  const [deliverByDate, setDeliverByDate] = useState(defaultDeliverDate);
  const [reviewWindowSeconds, setReviewWindowSeconds] = useState(48 * 3600);

  // Lane A fields
  const [accuracyPct, setAccuracyPct] = useState("92");
  const [labelsSeed, setLabelsSeed] = useState(1);
  const labelsCommitment = useMemo(
    () => deterministicHex(`new-job-labels-${title}-${labelsSeed}`),
    [title, labelsSeed]
  );

  // Lane B fields
  const [clauses, setClauses] = useState<string[]>([
    "Deliver source artifact and plain-English verification notes.",
    "Include reproducible test or benchmark commands.",
    "Meet agreed formatting and safety guardrails.",
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsedAmount = useMemo(() => parseUsdc(amountInput), [amountInput]);
  const appealBondPreview = parsedAmount ? parsedAmount / 10n : 0n;
  const splitPreview = parsedAmount ? parsedAmount / 2n : 0n;

  const moveClause = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= clauses.length) return;
    const copy = [...clauses];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setClauses(copy);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError("Please enter a job title.");
      return;
    }
    if (!parsedAmount || parsedAmount <= 0n) {
      setFormError("Enter a valid USDC amount greater than 0 (up to 6 decimals).");
      return;
    }
    const deliverByMs = new Date(`${deliverByDate}T18:00:00Z`).getTime();
    if (Number.isNaN(deliverByMs)) {
      setFormError("Please select a valid deliver-by date.");
      return;
    }

    const thresholdNum = Number(accuracyPct);
    if (
      lane === "A_OBJECTIVE" &&
      (Number.isNaN(thresholdNum) || thresholdNum < 50 || thresholdNum > 100)
    ) {
      setFormError("Accuracy threshold must be between 50% and 100%.");
      return;
    }

    const cleanClauses = clauses.map((c) => c.trim()).filter(Boolean);
    if (lane === "B_SUBJECTIVE" && cleanClauses.length === 0) {
      setFormError("Add at least one numbered requirement clause for Lane B.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await jobService.createJob({
        title,
        description,
        lane,
        client: { name: clientName.trim() || "Client", kind: clientKind, address: clientAddress },
        provider: {
          name: providerName.trim() || "Provider",
          kind: providerKind,
          address: providerAddress,
        },
        amount: parsedAmount,
        deliverBy: deliverByMs,
        reviewWindowSeconds,
        clauses:
          lane === "A_OBJECTIVE"
            ? [
                `Achieve at least ${thresholdNum.toFixed(1)}% accuracy on the 64-sample private holdout set.`,
                "Submit predictions commitment prior to holdout proof evaluation.",
              ]
            : cleanClauses,
        thresholdBps: lane === "A_OBJECTIVE" ? Math.round(thresholdNum * 100) : undefined,
        labelsCommitment: lane === "A_OBJECTIVE" ? labelsCommitment : undefined,
      });

      upsertJob(created);
      addToast({
        kind: "success",
        title: "Escrow job created",
        message: `${created.id} · Next step: Fund ${formatUsdc(created.amount)}`,
      });
      announce(`Job ${created.title} created.`);
      router.push(`/jobs/${created.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create job.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">
              Create Escrow Job
            </h1>
            <SampleDataBadge />
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Configure parties, USDC escrow amount, review window, and dispute lane upfront.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-3" noValidate>
        {/* Main form */}
        <div className="space-y-6 rounded-xl border border-slate-200 bg-paper p-6 text-ink lg:col-span-2">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm font-medium text-rose-900"
            >
              {formError}
            </div>
          )}

          {/* Basics */}
          <div className="space-y-4">
            <h2 className="font-heading text-lg font-bold text-ink">1. Job details</h2>
            <div>
              <label
                htmlFor="job-title"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Job title *
              </label>
              <input
                id="job-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Invoice Classifier Evaluation or UX Copy Audit"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="job-desc" className="mb-1 block text-xs font-semibold text-slate-700">
                Short summary
              </label>
              <textarea
                id="job-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what the provider must deliver..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="job-amount"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Amount (USDC) *
                </label>
                <input
                  id="job-amount"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="job-deliver-by"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Deliver-by date *
                </label>
                <input
                  id="job-deliver-by"
                  type="date"
                  value={deliverByDate}
                  onChange={(e) => setDeliverByDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="job-review-window"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Review window
                </label>
                <select
                  id="job-review-window"
                  value={reviewWindowSeconds}
                  onChange={(e) => setReviewWindowSeconds(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-ink"
                >
                  {REVIEW_OPTIONS.map((opt) => (
                    <option key={opt.seconds} value={opt.seconds}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Parties */}
          <div className="space-y-4 border-t border-slate-300 pt-5">
            <h2 className="font-heading text-lg font-bold text-ink">2. Parties</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset className="space-y-2.5 rounded-xl border border-slate-300 bg-white/70 p-4">
                <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                  Client (funds escrow)
                </legend>
                <div>
                  <label
                    htmlFor="client-name"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Name
                  </label>
                  <input
                    id="client-name"
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="client-kind"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Kind
                  </label>
                  <select
                    id="client-kind"
                    value={clientKind}
                    onChange={(e) => setClientKind(e.target.value as PartyKind)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink"
                  >
                    <option value="human">Human</option>
                    <option value="company">Company</option>
                    <option value="agent">AI Agent</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="client-addr"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Address (placeholder)
                  </label>
                  <input
                    id="client-addr"
                    type="text"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-ink"
                  />
                </div>
              </fieldset>

              <fieldset className="space-y-2.5 rounded-xl border border-slate-300 bg-white/70 p-4">
                <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                  Provider (delivers work)
                </legend>
                <div>
                  <label
                    htmlFor="provider-name"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Name
                  </label>
                  <input
                    id="provider-name"
                    type="text"
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="provider-kind"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Kind
                  </label>
                  <select
                    id="provider-kind"
                    value={providerKind}
                    onChange={(e) => setProviderKind(e.target.value as PartyKind)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink"
                  >
                    <option value="human">Human</option>
                    <option value="company">Company</option>
                    <option value="agent">AI Agent</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="provider-addr"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Address (placeholder)
                  </label>
                  <input
                    id="provider-addr"
                    type="text"
                    value={providerAddress}
                    onChange={(e) => setProviderAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-ink"
                  />
                </div>
              </fieldset>
            </div>
          </div>

          {/* Lane selector */}
          <div className="space-y-4 border-t border-slate-300 pt-5">
            <h2 className="font-heading text-lg font-bold text-ink">3. Dispute lane</h2>
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Dispute lane">
              <button
                type="button"
                role="radio"
                aria-checked={lane === "A_OBJECTIVE"}
                onClick={() => setLane("A_OBJECTIVE")}
                className={`flex flex-col rounded-xl border p-4 text-left transition ${
                  lane === "A_OBJECTIVE"
                    ? "border-teal-dark bg-teal-50 ring-2 ring-teal-dark/30"
                    : "border-slate-300 bg-white hover:border-slate-400"
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-bold text-teal-dark">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Lane A · Objective ZK
                </span>
                <span className="mt-1 text-xs text-slate-700">
                  Private 64-sample holdout check. Proof reveals Passed or Failed only.
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={lane === "B_SUBJECTIVE"}
                onClick={() => setLane("B_SUBJECTIVE")}
                className={`flex flex-col rounded-xl border p-4 text-left transition ${
                  lane === "B_SUBJECTIVE"
                    ? "border-amber-dark bg-amber-50 ring-2 ring-amber-dark/30"
                    : "border-slate-300 bg-white hover:border-slate-400"
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-bold text-amber-dark">
                  <Scale className="h-4 w-4" aria-hidden="true" />
                  Lane B · Subjective AI Jury
                </span>
                <span className="mt-1 text-xs text-slate-700">
                  Numbered clauses judged by multi-vendor AI jurors + human appeal ladder.
                </span>
              </button>
            </div>

            {lane === "A_OBJECTIVE" ? (
              <div className="space-y-4 rounded-xl border border-teal-300 bg-white/80 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="lane-a-threshold"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Accuracy threshold (%)
                    </label>
                    <input
                      id="lane-a-threshold"
                      type="number"
                      min={50}
                      max={100}
                      step="0.5"
                      value={accuracyPct}
                      onChange={(e) => setAccuracyPct(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lane-a-size"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Test-set size (fixed)
                    </label>
                    <input
                      id="lane-a-size"
                      type="text"
                      readOnly
                      value="64 samples"
                      className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-sm text-slate-700"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="lane-a-labels-commit"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Labels commitment (placeholder hash)
                    </label>
                    <button
                      type="button"
                      onClick={() => setLabelsSeed((s) => s + 1)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Regenerate
                    </button>
                  </div>
                  <input
                    id="lane-a-labels-commit"
                    type="text"
                    readOnly
                    value={labelsCommitment}
                    className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-amber-300 bg-white/80 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Numbered requirement clauses
                  </span>
                  <button
                    type="button"
                    onClick={() => setClauses((prev) => [...prev, ""])}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add clause
                  </button>
                </div>

                <ol className="space-y-2.5">
                  {clauses.map((clause, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-2 w-5 shrink-0 text-right font-mono text-xs font-bold text-slate-600">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        aria-label={`Clause ${idx + 1}`}
                        value={clause}
                        onChange={(e) => {
                          const next = [...clauses];
                          next[idx] = e.target.value;
                          setClauses(next);
                        }}
                        placeholder={`Requirement clause #${idx + 1}`}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink"
                      />
                      <div className="flex items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => moveClause(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move clause ${idx + 1} up`}
                          className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveClause(idx, 1)}
                          disabled={idx === clauses.length - 1}
                          aria-label={`Move clause ${idx + 1} down`}
                          className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setClauses((prev) => prev.filter((_, i) => i !== idx))}
                          disabled={clauses.length <= 1}
                          aria-label={`Remove clause ${idx + 1}`}
                          className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-300 pt-5">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy disabled:opacity-50"
            >
              {submitting ? "Creating escrow…" : "Create escrow job"}
            </button>
          </div>
        </div>

        {/* Always-shown right summary sidebar */}
        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-700 bg-panel p-5 text-slate-100">
            <h2 className="font-heading text-base font-bold text-white">Fixed dispute outcomes</h2>
            <p className="mt-1 text-xs text-slate-300">
              Every settlement picks strictly one of these three payouts—no arbitrary numbers:
            </p>
            <ul className="mt-3 space-y-2 text-xs">
              <li className="flex items-center justify-between rounded-lg bg-navy/70 px-3 py-2">
                <span className="font-semibold text-teal">PayProvider</span>
                <span className="font-mono text-slate-200">
                  {parsedAmount ? formatUsdc(parsedAmount) : "100%"}
                </span>
              </li>
              <li className="flex items-center justify-between rounded-lg bg-navy/70 px-3 py-2">
                <span className="font-semibold text-rose-300">RefundClient</span>
                <span className="font-mono text-slate-200">
                  {parsedAmount ? formatUsdc(parsedAmount) : "100%"}
                </span>
              </li>
              <li className="flex items-center justify-between rounded-lg bg-navy/70 px-3 py-2">
                <span className="font-semibold text-amber">Split (50 / 50)</span>
                <span className="font-mono text-slate-200">
                  {parsedAmount ? `${formatUsdc(splitPreview)} each` : "50% / 50%"}
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-700 bg-panel p-5 text-slate-100">
            <h2 className="font-heading text-base font-bold text-white">
              Cost &amp; <GlossaryTooltip term="appeal-bond" label="10% appeal bond" tone="dark" />
            </h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-300">Escrow lock</dt>
                <dd className="font-mono font-semibold text-white">
                  {parsedAmount ? formatUsdc(parsedAmount) : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-300">Protocol fee (prototype)</dt>
                <dd className="font-mono text-slate-200">0.00 USDC (0%)</dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-700 pt-2">
                <dt className="text-slate-300">Appeal bond (10%)</dt>
                <dd className="font-mono font-semibold text-amber">
                  {parsedAmount ? formatUsdc(appealBondPreview) : "—"}
                </dd>
              </div>
            </dl>
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-navy/70 p-2.5 text-[11px] leading-relaxed text-slate-300">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" aria-hidden="true" />
              <span>
                The 10% appeal bond is refunded if the appeal changes the ruling; otherwise it is
                forfeited to the other side.
              </span>
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
}
