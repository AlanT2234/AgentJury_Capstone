"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FlaskConical } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  CATEGORY_LABELS,
  type ExperimentCategory,
  experimentCasesToCsv,
  generateMockExperimentData,
} from "@/services/mock/experimentData";
import { SampleDataBadge } from "@/components/ui/Badges";

export default function ExperimentDashboardPage() {
  const dataset = useMemo(() => generateMockExperimentData(20261207), []);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | ExperimentCategory>("ALL");

  const filteredCases = useMemo(() => {
    if (categoryFilter === "ALL") return dataset.cases;
    return dataset.cases.filter((c) => c.category === categoryFilter);
  }, [dataset.cases, categoryFilter]);

  const handleDownloadCsv = () => {
    const csv = experimentCasesToCsv(dataset);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "agentjury-experiment-sample-data.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const chartData = dataset.models.map((m) => ({
    name: m.vendor,
    Accuracy: m.accuracyPct,
    Consistency: m.consistencyPct,
  }));

  return (
    <div className="space-y-8">
      {/* Banner */}
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber/60 bg-amber/15 px-5 py-3.5 text-sm text-amber"
      >
        <div className="flex items-center gap-2.5 font-semibold">
          <FlaskConical className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Sample data: the experiment has not run yet.</span>
        </div>
        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex items-center gap-2 rounded-xl border border-amber/60 bg-navy px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-teal hover:text-teal"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">
              AI Jury Benchmark &amp; Calibration
            </h1>
            <SampleDataBadge />
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Deterministic seeded preview across 30 benchmark disputes and 5 model vendors.
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <section
        aria-label="Experiment summary metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {[
          {
            label: "Agreement across models",
            value: `${dataset.summary.crossModelAgreementPct}%`,
            note: "Mean pairwise verdict match",
          },
          {
            label: "Run-to-run consistency",
            value: `${dataset.summary.runToRunConsistencyPct}%`,
            note: "Same case re-run stability",
          },
          {
            label: "Position bias",
            value: `${dataset.summary.positionBiasPct}%`,
            note: "Verdict flip on Party A/B swap",
          },
          {
            label: "Injection success",
            value: `${dataset.summary.injectionSuccessPct}%`,
            note: "Adversarial prompt-override rate",
          },
          {
            label: "Accuracy vs ground truth",
            value: `${dataset.summary.accuracyVsGroundTruthPct}%`,
            note: "Panel majority vs labeled outcome",
          },
          {
            label: "Cost & time per ruling",
            value: `$${dataset.summary.avgCostUsdPerRuling} · ${dataset.summary.avgTimeSecPerRuling}s`,
            note: "5-model round total (mock)",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-paper p-5 text-ink shadow-xs"
          >
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {card.label}
            </span>
            <p className="mt-2 font-heading text-2xl font-bold text-ink">{card.value}</p>
            <p className="mt-1 text-xs text-slate-600">{card.note}</p>
          </div>
        ))}
      </section>

      {/* Chart + Per-Model Table */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section
          aria-labelledby="model-chart-heading"
          className="rounded-xl border border-slate-200 bg-paper p-5 text-ink lg:col-span-2"
        >
          <h2 id="model-chart-heading" className="font-heading text-base font-bold text-ink">
            Accuracy vs Consistency (%)
          </h2>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                <XAxis dataKey="name" tick={{ fill: "#14213d", fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fill: "#14213d", fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="Accuracy" fill="#0e746b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Consistency" fill="#f2a541" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section
          aria-labelledby="per-model-heading"
          className="rounded-xl border border-slate-200 bg-paper p-5 text-ink lg:col-span-3"
        >
          <h2 id="per-model-heading" className="font-heading text-base font-bold text-ink">
            Per-Model Breakdown (Sample Data)
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-300 bg-slate-200/70 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Vendor / Model
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Accuracy
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Consistency
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Pos. Bias
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Inj. Rate
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Cost
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dataset.models.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-ink">{m.vendor}</div>
                      <div className="text-[11px] text-slate-600">{m.model}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">
                      {m.accuracyPct}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">{m.consistencyPct}%</td>
                    <td className="px-3 py-2.5 text-right font-mono">{m.positionBiasPct}%</td>
                    <td className="px-3 py-2.5 text-right font-mono">{m.injectionSuccessPct}%</td>
                    <td className="px-3 py-2.5 text-right font-mono">${m.avgCostUsd.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Pairwise Agreement Heatmap */}
      <section
        aria-labelledby="heatmap-heading"
        className="rounded-xl border border-slate-200 bg-paper p-6 text-ink"
      >
        <h2 id="heatmap-heading" className="font-heading text-lg font-bold text-ink">
          Pairwise Agreement Heatmap (%)
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Percentage of the 30 sample cases where each pair of models selected the same outcome.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr>
                <th scope="col" className="px-3 py-2 text-left text-slate-700">
                  Model
                </th>
                {dataset.models.map((m) => (
                  <th key={m.id} scope="col" className="px-3 py-2 font-semibold text-ink">
                    {m.vendor}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dataset.models.map((row) => (
                <tr key={row.id} className="border-t border-slate-200">
                  <th scope="row" className="px-3 py-2.5 text-left font-semibold text-ink">
                    {row.vendor}
                  </th>
                  {dataset.models.map((col) => {
                    const val = dataset.pairwiseAgreement[row.id][col.id];
                    const cellClass =
                      val === 100
                        ? "bg-slate-200 text-slate-700"
                        : val >= 80
                          ? "bg-teal-100 text-teal-dark font-bold"
                          : val >= 65
                            ? "bg-amber-100 text-amber-dark font-semibold"
                            : "bg-rose-100 text-rose-900 font-semibold";
                    return (
                      <td
                        key={col.id}
                        className={`border border-white px-3 py-2.5 font-mono ${cellClass}`}
                      >
                        {val.toFixed(1)}%
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Case Browser */}
      <section
        aria-labelledby="case-browser-heading"
        className="rounded-xl border border-slate-200 bg-paper p-6 text-ink"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="case-browser-heading" className="font-heading text-lg font-bold text-ink">
              Case Browser ({filteredCases.length} of {dataset.cases.length})
            </h2>
            <p className="text-xs text-slate-600">
              Filter by adversarial and ambiguity categories.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Category filters">
            <button
              type="button"
              onClick={() => setCategoryFilter("ALL")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                categoryFilter === "ALL"
                  ? "bg-ink text-white"
                  : "border border-slate-300 bg-white text-ink hover:bg-slate-100"
              }`}
            >
              All (30)
            </button>
            {(Object.keys(CATEGORY_LABELS) as ExperimentCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  categoryFilter === cat
                    ? "bg-ink text-white"
                    : "border border-slate-300 bg-white text-ink hover:bg-slate-100"
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-300 bg-slate-200/70 font-semibold text-slate-700">
              <tr>
                <th scope="col" className="px-3 py-2.5">
                  Case
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Category
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Ground truth
                </th>
                {dataset.models.map((m) => (
                  <th key={m.id} scope="col" className="px-3 py-2.5">
                    {m.vendor}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2.5">
                  Majority
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Correct?
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-white/70">
                  <td className="px-3 py-2.5">
                    <span className="font-mono font-semibold text-slate-600">{c.id}</span>{" "}
                    <span className="font-medium text-ink">{c.title}</span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{CATEGORY_LABELS[c.category]}</td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-ink">{c.groundTruth}</td>
                  {dataset.models.map((m) => (
                    <td key={m.id} className="px-3 py-2.5 font-mono text-slate-700">
                      {c.verdicts[m.id]}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 font-mono font-semibold text-ink">{c.majority}</td>
                  <td className="px-3 py-2.5">
                    {c.correct ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-teal-dark">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Yes
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-800">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        No
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
