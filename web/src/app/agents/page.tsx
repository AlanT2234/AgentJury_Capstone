"use client";

import React, { useState } from "react";
import { Bot, ShieldCheck } from "lucide-react";
import { SampleDataBadge } from "@/components/ui/Badges";
import { useDemoStore } from "@/store/useDemoStore";
import { shortHash } from "@/lib/format";

interface AgentRecord {
  id: string;
  company: string;
  agentName: string;
  address: string;
  maxAmountUsdc: string;
  allowedJobTypes: string[];
  appealApprover: string;
}

const SAMPLE_AGENTS: AgentRecord[] = [
  {
    id: "ag-1",
    company: "LexFlow AI",
    agentName: "LexFlow-Procurement-v2",
    address: "0x71C95911E9a5D330f4D621842EC243EE1343292e",
    maxAmountUsdc: "5,000.00 USDC",
    allowedJobTypes: ["Lane A · Classifier", "Lane B · Clause Review"],
    appealApprover: "General Counsel Multisig",
  },
  {
    id: "ag-2",
    company: "ArcTreasury",
    agentName: "AuditBot-v4",
    address: "0x99dE1234FaBc5678DeF90123AbCd4567Ef890123",
    maxAmountUsdc: "10,000.00 USDC",
    allowedJobTypes: ["Lane B · Security Audit", "Lane B · Gas Patch"],
    appealApprover: "Treasury Ops (2-of-3)",
  },
  {
    id: "ag-3",
    company: "Meridian Risk",
    agentName: "Sentinel-ML",
    address: "0x77E99887766554433221100FeEdDcCbBaA123456",
    maxAmountUsdc: "4,000.00 USDC",
    allowedJobTypes: ["Lane A · Fraud Holdout"],
    appealApprover: "Risk Committee Lead",
  },
  {
    id: "ag-4",
    company: "Nimbus Cloud",
    agentName: "PromptSmith-9",
    address: "0x22B11223344556677889900BbCcDdEeFf1122334",
    maxAmountUsdc: "2,500.00 USDC",
    allowedJobTypes: ["Lane B · Support Policy"],
    appealApprover: "VP Support",
  },
];

export default function AgentsStretchPage() {
  const addToast = useDemoStore((s) => s.addToast);

  const [arbiter, setArbiter] = useState("Maya Lin (0xA1b2...5678)");
  const [feeSplit, setFeeSplit] = useState("50 / 50 (Client / Provider)");
  const [appealBondPct, setAppealBondPct] = useState("10");
  const [laneAThreshold, setLaneAThreshold] = useState("90.0% accuracy on 64 samples");
  const [autoAppealCap, setAutoAppealCap] = useState("500.00 USDC");
  const [excludedJuror, setExcludedJuror] = useState("None (all 5 vendors eligible)");

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    addToast({
      kind: "info",
      title: "Placeholder framework saved locally",
      message: "Agents & framework agreements are preview-only in this hackathon prototype.",
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">
              Agent Registry &amp; Framework Agreements
            </h1>
            <SampleDataBadge label="Stretch preview · Placeholders only" />
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Configure spending caps, allowed job types, appeal approvers, and standing arbitration
            rules for autonomous agents.
          </p>
        </div>
      </div>

      {/* Agent Registry Table */}
      <section
        aria-labelledby="agent-registry-heading"
        className="rounded-xl border border-slate-200 bg-paper p-6 text-ink"
      >
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-teal-dark" aria-hidden="true" />
          <h2 id="agent-registry-heading" className="font-heading text-lg font-bold text-ink">
            Registered Agents (Sample Data)
          </h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-300 bg-slate-200/70 text-xs font-semibold uppercase tracking-wide text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Company
                </th>
                <th scope="col" className="px-4 py-3">
                  Agent &amp; Address
                </th>
                <th scope="col" className="px-4 py-3">
                  Max Amount
                </th>
                <th scope="col" className="px-4 py-3">
                  Allowed Job Types
                </th>
                <th scope="col" className="px-4 py-3">
                  Appeal Approver
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {SAMPLE_AGENTS.map((ag) => (
                <tr key={ag.id} className="hover:bg-white/70">
                  <td className="px-4 py-3.5 font-semibold text-ink">{ag.company}</td>
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-ink">{ag.agentName}</div>
                    <div className="font-mono text-xs text-slate-600">
                      {shortHash(ag.address, 8, 6)}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono font-semibold text-ink">
                    {ag.maxAmountUsdc}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1.5">
                      {ag.allowedJobTypes.map((jt) => (
                        <span
                          key={jt}
                          className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-800"
                        >
                          {jt}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">{ag.appealApprover}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Framework-agreement form */}
      <section
        aria-labelledby="framework-form-heading"
        className="rounded-xl border border-slate-200 bg-paper p-6 text-ink"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-amber-dark" aria-hidden="true" />
          <h2 id="framework-form-heading" className="font-heading text-lg font-bold text-ink">
            Framework Agreement Defaults (Placeholder)
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-700">
          Standing policy template for recurring B2B and agent-to-agent escrows.
        </p>

        <form onSubmit={handleSave} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="fw-arbiter" className="mb-1 block text-xs font-semibold text-slate-700">
              Named human arbiter
            </label>
            <input
              id="fw-arbiter"
              type="text"
              value={arbiter}
              onChange={(e) => setArbiter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="fw-fee-split"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Escrow fee split
            </label>
            <select
              id="fw-fee-split"
              value={feeSplit}
              onChange={(e) => setFeeSplit(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink"
            >
              <option>50 / 50 (Client / Provider)</option>
              <option>100% Client</option>
              <option>100% Provider</option>
            </select>
          </div>

          <div>
            <label htmlFor="fw-bond" className="mb-1 block text-xs font-semibold text-slate-700">
              Appeal bond (%)
            </label>
            <input
              id="fw-bond"
              type="number"
              min={5}
              max={25}
              value={appealBondPct}
              onChange={(e) => setAppealBondPct(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-ink"
            />
          </div>

          <div>
            <label htmlFor="fw-routing" className="mb-1 block text-xs font-semibold text-slate-700">
              Routing thresholds (Lane A &amp; Appeal Cap)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="fw-routing"
                type="text"
                aria-label="Lane A threshold"
                value={laneAThreshold}
                onChange={(e) => setLaneAThreshold(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-ink"
              />
              <input
                type="text"
                aria-label="Autonomous appeal cap"
                value={autoAppealCap}
                onChange={(e) => setAutoAppealCap(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-ink"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="fw-exclusions"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Juror exclusions / vetoes
            </label>
            <input
              id="fw-exclusions"
              type="text"
              value={excludedJuror}
              onChange={(e) => setExcludedJuror(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-ink"
            />
          </div>

          <div className="flex justify-end sm:col-span-2">
            <button
              type="submit"
              className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy"
            >
              Save placeholder policy
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
