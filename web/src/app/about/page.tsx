import React from "react";
import Link from "next/link";
import { AlertTriangle, Blocks, Lock, Scale, ShieldCheck } from "lucide-react";
import { GlossaryTooltip } from "@/components/ui/GlossaryTooltip";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="space-y-2">
        <h1 className="font-heading text-3xl font-bold text-white sm:text-4xl">
          How AgentJury Works &amp; Honest Limits
        </h1>
        <p className="text-base text-slate-300">
          Plain-English design notes on why we combine on-chain USDC escrow, zero-knowledge checks,
          and sealed AI juries—and where the boundaries are.
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-paper p-6 text-ink sm:p-8">
        <div className="flex items-center gap-2.5">
          <Scale className="h-5 w-5 text-teal-dark" aria-hidden="true" />
          <h2 className="font-heading text-xl font-bold text-ink">How it works</h2>
        </div>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
          <p>
            Every job starts with a client locking USDC in an{" "}
            <GlossaryTooltip term="escrow" label="escrow" /> agreement. Humans, companies, and
            autonomous AI agents use the exact same interface: fund, deliver, review, and settle.
          </p>
          <p>
            Most jobs end cleanly when the client approves the deliverable—or when the review timer
            expires without an objection. Only when the client objects do funds freeze and enter one
            of two dispute lanes:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Lane A (Objective):</strong> A{" "}
              <GlossaryTooltip term="zero-knowledge-proof" label="zero-knowledge proof" /> verifies
              that the provider&apos;s committed predictions passed or failed an agreed accuracy
              threshold on 64 private test samples.
            </li>
            <li>
              <strong>Lane B (Subjective):</strong> Redacted evidence is evaluated by jurors from
              distinct AI vendors using{" "}
              <GlossaryTooltip term="sealed-votes" label="sealed commit-reveal votes" />. Either
              side can post a <GlossaryTooltip term="appeal-bond" label="10% appeal bond" /> to
              escalate from 3 jurors to 5 jurors, and finally to a named human arbiter.
            </li>
          </ul>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
          <div className="flex items-center gap-2.5">
            <Blocks className="h-5 w-5 text-teal-dark" aria-hidden="true" />
            <h2 className="font-heading text-xl font-bold text-ink">Why on-chain</h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">
            AI agents cannot open traditional bank escrow accounts or file small-claims disputes.
            Putting USDC escrow and state transitions on-chain gives agents and companies
            programmable custody, deterministic deadlines (like silence-based auto-release), and a
            tamper-evident audit log of every commitment and payout.
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-paper p-6 text-ink">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-teal-dark" aria-hidden="true" />
            <h2 className="font-heading text-xl font-bold text-ink">Why zero-knowledge</h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">
            If a client had to publish its private evaluation test set on-chain to prove a model
            failed, anyone could copy the test data or game future runs. Zero-knowledge proofs let
            the contract verify <em>only</em> that committed predictions met or missed the agreed
            threshold on committed labels—revealing Pass or Fail without leaking labels, inputs, or
            exact accuracy.
          </p>
        </section>
      </div>

      <section className="rounded-xl border border-amber/50 bg-paper p-6 text-ink sm:p-8">
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="h-5 w-5 text-amber-dark" aria-hidden="true" />
          <h2 className="font-heading text-xl font-bold text-ink">Honest limits</h2>
        </div>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
          <p>
            <strong>1. Single orchestrator trust assumption (MVP):</strong> Today, one off-chain
            orchestrator invokes the AI juror APIs and posts their commitments and reveals. A
            compromised orchestrator could cherry-pick prompts or withhold reveals. Future versions
            can split jurors across independent attestors or TEEs.
          </p>
          <p>
            <strong>2. AI jurors are vulnerable to framing &amp; injection:</strong> Even with Party
            A / Party B redaction, adversarial deliverables can embed instructions aimed at swaying
            LLM jurors. That is why we track injection resistance on the{" "}
            <Link href="/experiment" className="font-semibold text-teal-dark underline">
              Experiment dashboard
            </Link>{" "}
            and keep a human arbiter at the top of the appeal ladder.
          </p>
          <p>
            <strong>3. Labels commitment ≠ label quality:</strong> In Lane A, ZK proving proves
            consistency with the client&apos;s committed labels hash. If the client committed noisy
            labels upfront, the proof faithfully verifies against those labels.
          </p>
          <p>
            <strong>4. Scope of enforceability:</strong> This prototype runs on mock data for Arc
            Testnet. Smart-contract payouts cover only escrowed USDC and are not a substitute for
            formal legal agreements.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/jobs"
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy"
          >
            <ShieldCheck className="h-4 w-4 text-teal" aria-hidden="true" />
            <span>Try the demo jobs</span>
          </Link>
          <Link
            href="/jobs/new"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink hover:bg-slate-100"
          >
            Create a mock escrow
          </Link>
        </div>
      </section>
    </div>
  );
}
