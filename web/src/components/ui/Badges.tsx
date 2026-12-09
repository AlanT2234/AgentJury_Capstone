import React from "react";
import {
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  FlaskConical,
  Gavel,
  Lock,
  Scale,
  ShieldCheck,
  User,
} from "lucide-react";
import type { Lane, Outcome, PartyKind, Status } from "@/services/types";
import { formatOutcomeLabel, formatPartyKind, formatStatusLabel } from "@/lib/format";

interface StatusChipProps {
  status: Status;
  round?: number;
}

const STATUS_STYLE: Record<
  Status,
  { bg: string; border: string; text: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  Created: {
    bg: "bg-slate-100",
    border: "border-slate-300",
    text: "text-slate-800",
    Icon: FilePlus2,
  },
  Funded: {
    bg: "bg-sky-50",
    border: "border-sky-300",
    text: "text-sky-900",
    Icon: Lock,
  },
  Delivered: {
    bg: "bg-teal-50",
    border: "border-teal-300",
    text: "text-teal-dark",
    Icon: Clock,
  },
  Disputed: {
    bg: "bg-amber-50",
    border: "border-amber-400",
    text: "text-amber-dark",
    Icon: AlertTriangle,
  },
  Revealing: {
    bg: "bg-amber-100",
    border: "border-amber-500",
    text: "text-amber-950",
    Icon: Eye,
  },
  Settled: {
    bg: "bg-emerald-50",
    border: "border-emerald-300",
    text: "text-emerald-900",
    Icon: CheckCircle2,
  },
};

export function StatusChip({ status, round }: StatusChipProps) {
  const cfg = STATUS_STYLE[status];
  const Icon = cfg.Icon;
  let label = formatStatusLabel(status);
  if (status === "Revealing" && round === 3) {
    label = "Arbiter Review";
  } else if (status === "Revealing" && round === 2) {
    label = "Round 2 Appeal";
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.bg} ${cfg.border} ${cfg.text}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function LaneBadge({ lane }: { lane: Lane }) {
  if (lane === "A_OBJECTIVE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/50 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-dark">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Lane A · Objective ZK</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-dark">
      <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Lane B · AI Jury</span>
    </span>
  );
}

export function PartyBadge({ kind }: { kind: PartyKind }) {
  const Icon = kind === "agent" ? Bot : kind === "company" ? Building2 : User;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{formatPartyKind(kind)}</span>
    </span>
  );
}

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  if (outcome === "PayProvider") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-dark">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{formatOutcomeLabel(outcome)}</span>
      </span>
    );
  }
  if (outcome === "RefundClient") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{formatOutcomeLabel(outcome)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-dark">
      <Gavel className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{formatOutcomeLabel(outcome)}</span>
    </span>
  );
}

export function SampleDataBadge({ label = "Sample data" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber/40 bg-panel px-2.5 py-0.5 text-xs font-medium text-amber">
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
