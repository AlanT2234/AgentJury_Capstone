"use client";

import React, { useId, useState } from "react";
import { HelpCircle } from "lucide-react";

export type GlossaryTerm = "escrow" | "zero-knowledge-proof" | "sealed-votes" | "appeal-bond";

const DEFINITIONS: Record<GlossaryTerm, { title: string; body: string }> = {
  escrow: {
    title: "Escrow",
    body: "USDC locked in a smart contract while work is done. Neither party can take the money unilaterally until delivery is approved, the review timer runs out, or a dispute settles.",
  },
  "zero-knowledge-proof": {
    title: "Zero-knowledge proof (ZK)",
    body: "A cryptographic proof that checks whether predictions met the agreed accuracy threshold on a private test set—revealing only Passed or Failed without exposing private labels or exact scores.",
  },
  "sealed-votes": {
    title: "Sealed votes (commit-reveal)",
    body: "Each AI juror first submits a hidden cryptographic commitment of its vote so jurors cannot copy each other. Once all commitments are locked, votes are revealed together.",
  },
  "appeal-bond": {
    title: "Appeal bond (10%)",
    body: "A 10% USDC deposit posted to challenge a jury ruling. Refunded if the new round changes the ruling; forfeited to the other side if the ruling stands.",
  },
};

interface GlossaryTooltipProps {
  term: GlossaryTerm;
  label?: string;
  tone?: "light" | "dark";
}

export function GlossaryTooltip({ term, label, tone = "light" }: GlossaryTooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const def = DEFINITIONS[term];
  const display = label ?? def.title;

  return (
    <span className="relative inline-flex items-center gap-1" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-left underline decoration-dotted underline-offset-4 transition-colors ${
          tone === "dark" ? "text-teal hover:text-white" : "text-teal-dark hover:text-ink"
        }`}
      >
        <span>{display}</span>
        <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-50 mb-2 w-72 -translate-x-1/2 rounded-xl border border-slate-700 bg-navy p-3 text-left text-xs leading-relaxed text-slate-100 shadow-xl"
        >
          <span className="mb-1 block font-heading font-semibold text-teal">{def.title}</span>
          <span>{def.body}</span>
        </span>
      )}
    </span>
  );
}
