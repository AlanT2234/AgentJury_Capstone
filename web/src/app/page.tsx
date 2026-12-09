import React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Coins,
  FileCheck2,
  Gavel,
  Lock,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { GlossaryTooltip } from "@/components/ui/GlossaryTooltip";
import { SampleDataBadge } from "@/components/ui/Badges";

const FIVE_STEPS = [
  {
    step: "1",
    title: "Lock USDC in escrow",
    body: "Client deposits USDC and picks Lane A (accuracy check) or Lane B (subjective clauses). Parties can be humans, companies, or AI agents.",
    Icon: Lock,
  },
  {
    step: "2",
    title: "Deliver before deadline",
    body: "Provider submits the deliverable hash and, for Lane A, commits model predictions before seeing private holdout labels.",
    Icon: FileCheck2,
  },
  {
    step: "3",
    title: "Review window runs",
    body: "Client approves early or lets the review timer pass in silence to release funds automatically.",
    Icon: CheckCircle2,
  },
  {
    step: "4",
    title: "Dispute freezes funds",
    body: "If the client objects, Lane A verifies a zero-knowledge pass/fail proof; Lane B convenes a sealed multi-vendor AI jury.",
    Icon: Scale,
  },
  {
    step: "5",
    title: "Appeal or settle",
    body: "Lane B sides can post a 10% appeal bond to escalate from 3 jurors to 5 jurors, and finally to a named human arbiter.",
    Icon: Gavel,
  },
];

export default function LandingPage() {
  return (
    <div className="space-y-12">
      {/* Hero */}
      <section className="rounded-xl border border-slate-700/80 bg-panel p-6 sm:p-10">
        <div className="flex flex-wrap items-center gap-3">
          <SampleDataBadge label="Interactive prototype · Mock data" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal/40 bg-navy px-3 py-0.5 text-xs font-medium text-teal">
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Built for humans, companies & AI agents</span>
          </span>
        </div>

        <h1 className="mt-5 max-w-3xl font-heading text-3xl font-bold tracking-tight text-white sm:text-5xl">
          Two-lane USDC escrow that settles job disputes without leaking secrets.
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
          Lock payment in <GlossaryTooltip term="escrow" label="escrow" tone="dark" />. Pay
          automatically on approval or silence—or freeze funds and settle via a{" "}
          <GlossaryTooltip term="zero-knowledge-proof" label="zero-knowledge proof" tone="dark" />{" "}
          (Lane A) or a panel of AI jurors casting{" "}
          <GlossaryTooltip term="sealed-votes" label="sealed votes" tone="dark" /> (Lane B).
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link
            href="/jobs/new"
            className="inline-flex items-center gap-2 rounded-xl bg-teal px-5 py-3 text-sm font-semibold text-navy transition hover:bg-teal/90"
          >
            <span>Create a job</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/jobs"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-500 bg-navy px-5 py-3 text-sm font-semibold text-white transition hover:border-teal hover:text-teal"
          >
            <span>View demo</span>
          </Link>
          <Link
            href="/experiment"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-amber"
          >
            Explore jury benchmark
          </Link>
        </div>
      </section>

      {/* Two Lanes Explainer */}
      <section aria-labelledby="two-lanes-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="two-lanes-heading" className="font-heading text-2xl font-bold text-white">
              Two dispute lanes, chosen upfront
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Match the verification method to the type of work before funds are locked.
            </p>
          </div>
          <Link href="/about" className="text-sm font-medium text-teal hover:underline">
            Read architecture &amp; tradeoffs →
          </Link>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Lane A */}
          <article className="rounded-xl border border-teal/40 bg-paper p-6 text-ink shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-dark">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Lane A · Objective Jobs</span>
              </span>
              <span className="text-xs font-medium text-slate-600">Zero-Knowledge Proof</span>
            </div>
            <h3 className="mt-4 font-heading text-xl font-bold text-ink">
              Private holdout test, public pass/fail
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              Best for classifiers, OCR, extraction, and scored deliverables. The client commits
              labels upfront; the provider commits predictions on 64 samples. On dispute, the client
              submits a ZK proof showing only <strong>Passed</strong> or <strong>Failed</strong>{" "}
              against the agreed threshold—never exposing the raw score or private test data.
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-dark" aria-hidden="true" />
                <span>Passed proof → Provider paid immediately</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-dark" aria-hidden="true" />
                <span>Failed proof → Client refunded in full</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-dark" aria-hidden="true" />
                <span>No proof before deadline → Provider paid by default</span>
              </li>
            </ul>
          </article>

          {/* Lane B */}
          <article className="rounded-xl border border-amber/50 bg-paper p-6 text-ink shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-dark">
                <Scale className="h-4 w-4" aria-hidden="true" />
                <span>Lane B · Subjective Jobs</span>
              </span>
              <span className="text-xs font-medium text-slate-600">Multi-Vendor AI Jury</span>
            </div>
            <h3 className="mt-4 font-heading text-xl font-bold text-ink">
              Sealed AI panel with human escalation
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              Best for audits, writing, UX copy, and prompt suites judged against numbered clauses.
              Redacted evidence (Party A / Party B) goes to jurors from different AI vendors. Each
              juror commits a sealed vote, reveals together, and a strict majority picks{" "}
              <strong>PayProvider</strong>, <strong>RefundClient</strong>, or <strong>Split</strong>
              .
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <Coins className="h-4 w-4 shrink-0 text-amber-dark" aria-hidden="true" />
                <span>
                  Appeal ladder: 3 jurors → 5 jurors → named human arbiter (
                  <GlossaryTooltip term="appeal-bond" label="10% bond" /> refunded if ruling
                  changes)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Gavel className="h-4 w-4 shrink-0 text-amber-dark" aria-hidden="true" />
                <span>
                  No strict majority escalates automatically; final tie pays Split (50/50)
                </span>
              </li>
            </ul>
          </article>
        </div>
      </section>

      {/* How it works in 5 steps */}
      <section aria-labelledby="how-it-works-heading" className="space-y-4">
        <h2 id="how-it-works-heading" className="font-heading text-2xl font-bold text-white">
          How it works in 5 steps
        </h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {FIVE_STEPS.map((item) => {
            const Icon = item.Icon;
            return (
              <li
                key={item.step}
                className="flex flex-col rounded-xl border border-slate-700/80 bg-panel p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-navy text-xs font-bold text-teal ring-1 ring-teal/30">
                    {item.step}
                  </span>
                  <Icon className="h-4 w-4 text-slate-300" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-heading text-base font-semibold text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{item.body}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Honest limits */}
      <section
        aria-labelledby="honest-limits-heading"
        className="rounded-xl border border-amber/40 bg-paper p-6 text-ink sm:p-8"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-amber-dark" aria-hidden="true" />
          <div>
            <h2 id="honest-limits-heading" className="font-heading text-xl font-bold text-ink">
              Honest limits of this prototype
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Before relying on AgentJury for real work, know what is mocked and what remains a
              trust assumption today:
            </p>
            <ul className="mt-4 grid gap-3 text-sm text-slate-800 sm:grid-cols-2">
              <li className="rounded-lg border border-slate-300 bg-white/70 p-3.5">
                <strong className="block font-semibold text-ink">
                  Mock data &amp; no live chain calls
                </strong>
                All balances, transaction hashes, ZK proofs, and juror verdicts in this UI come from
                a local in-memory mock service.
              </li>
              <li className="rounded-lg border border-slate-300 bg-white/70 p-3.5">
                <strong className="block font-semibold text-ink">
                  Single orchestrator assumption (MVP)
                </strong>
                In Lane B, one orchestrator prompts all AI jurors and submits their commit/reveal
                transactions. Redaction and multi-vendor panels reduce bias, not orchestrator trust.
              </li>
              <li className="rounded-lg border border-slate-300 bg-white/70 p-3.5">
                <strong className="block font-semibold text-ink">
                  Lane A checks committed test labels only
                </strong>
                Zero-knowledge proving guarantees the score against the committed 64-sample set—it
                cannot verify whether those private test labels were fair or representative.
              </li>
              <li className="rounded-lg border border-slate-300 bg-white/70 p-3.5">
                <strong className="block font-semibold text-ink">
                  Not legal advice or a court
                </strong>
                Rulings settle only the USDC locked in the contract and carry no legal force unless
                both parties explicitly opt in under an off-chain agreement.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
