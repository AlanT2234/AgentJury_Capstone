"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useDemoStore } from "@/store/useDemoStore";
import type { Lane, PartyKind, Status } from "@/services/types";
import { formatDateShort, formatRelativeTime, formatUsdc } from "@/lib/format";
import { LaneBadge, PartyBadge, SampleDataBadge, StatusChip } from "@/components/ui/Badges";
import { TableSkeleton } from "@/components/ui/Skeleton";

export default function JobsDashboardPage() {
  const jobs = useDemoStore((s) => s.jobs);
  const jobsLoading = useDemoStore((s) => s.jobsLoading);
  const jobsError = useDemoStore((s) => s.jobsError);
  const loadJobs = useDemoStore((s) => s.loadJobs);

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | PartyKind>("ALL");
  const [laneFilter, setLaneFilter] = useState<"ALL" | Lane>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | Status>("ALL");

  useEffect(() => {
    if (jobs.length === 0) {
      void loadJobs();
    }
  }, [jobs.length, loadJobs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (laneFilter !== "ALL" && job.lane !== laneFilter) return false;
      if (statusFilter !== "ALL" && job.status !== statusFilter) return false;
      if (
        roleFilter !== "ALL" &&
        job.client.kind !== roleFilter &&
        job.provider.kind !== roleFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [job.id, job.title, job.client.name, job.provider.name, job.description]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, query, roleFilter, laneFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">Escrow Jobs</h1>
            <SampleDataBadge />
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Inspect active escrows across Lane A (ZK verification) and Lane B (AI jury + human
            arbiter).
          </p>
        </div>

        <Link
          href="/jobs/new"
          className="inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-navy transition hover:bg-teal/90"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Create a job</span>
        </Link>
      </div>

      {/* Filters */}
      <section
        aria-label="Job filters"
        className="grid gap-3 rounded-xl border border-slate-700/80 bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label htmlFor="jobs-search" className="mb-1 block text-xs font-medium text-slate-300">
            Search
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="jobs-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Title, party, or job ID…"
              className="w-full rounded-xl border border-slate-600 bg-navy py-2 pr-3 pl-9 text-sm text-white placeholder:text-slate-400"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="jobs-role-filter"
            className="mb-1 block text-xs font-medium text-slate-300"
          >
            Party kind (role)
          </label>
          <select
            id="jobs-role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as "ALL" | PartyKind)}
            className="w-full rounded-xl border border-slate-600 bg-navy px-3 py-2 text-sm text-white"
          >
            <option value="ALL">All party kinds</option>
            <option value="human">Includes Human</option>
            <option value="company">Includes Company</option>
            <option value="agent">Includes AI Agent</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="jobs-lane-filter"
            className="mb-1 block text-xs font-medium text-slate-300"
          >
            Dispute lane
          </label>
          <select
            id="jobs-lane-filter"
            value={laneFilter}
            onChange={(e) => setLaneFilter(e.target.value as "ALL" | Lane)}
            className="w-full rounded-xl border border-slate-600 bg-navy px-3 py-2 text-sm text-white"
          >
            <option value="ALL">All lanes</option>
            <option value="A_OBJECTIVE">Lane A · Objective ZK</option>
            <option value="B_SUBJECTIVE">Lane B · AI Jury</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="jobs-status-filter"
            className="mb-1 block text-xs font-medium text-slate-300"
          >
            Status
          </label>
          <select
            id="jobs-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | Status)}
            className="w-full rounded-xl border border-slate-600 bg-navy px-3 py-2 text-sm text-white"
          >
            <option value="ALL">All statuses</option>
            <option value="Created">Created</option>
            <option value="Funded">Funded</option>
            <option value="Delivered">In Review</option>
            <option value="Disputed">Disputed</option>
            <option value="Revealing">Ruling / Appeal</option>
            <option value="Settled">Settled</option>
          </select>
        </div>
      </section>

      {/* Content */}
      {jobsLoading && jobs.length === 0 ? (
        <TableSkeleton />
      ) : jobsError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/50 bg-panel p-6 text-sm text-rose-100"
        >
          <p className="font-semibold">Unable to load jobs</p>
          <p className="mt-1 text-slate-300">{jobsError}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-paper p-8 text-center text-ink">
          <h2 className="font-heading text-lg font-bold">No matching jobs</h2>
          <p className="mt-1 text-sm text-slate-700">
            Try clearing one of your filters or create a new mock escrow job.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setRoleFilter("ALL");
              setLaneFilter("ALL");
              setStatusFilter("ALL");
            }}
            className="mt-4 rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-navy"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-paper text-ink shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-300 bg-slate-200/70 text-xs font-semibold uppercase tracking-wide text-slate-700">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      Job
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Parties
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Lane
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Amount
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      Updated
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((job) => (
                    <tr key={job.id} className="transition hover:bg-white/70">
                      <td className="px-5 py-4 align-top">
                        <Link
                          href={`/jobs/${job.id}`}
                          className="font-heading font-semibold text-ink hover:text-teal-dark hover:underline"
                        >
                          {job.title}
                        </Link>
                        <div className="mt-0.5 text-xs text-slate-600">
                          {job.id} · Deliver by {formatDateShort(job.deliverBy)}
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-col gap-1 text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-700">Client:</span>
                            <span>{job.client.name}</span>
                            <PartyBadge kind={job.client.kind} />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-700">Provider:</span>
                            <span>{job.provider.name}</span>
                            <PartyBadge kind={job.provider.kind} />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <LaneBadge lane={job.lane} />
                      </td>
                      <td className="px-4 py-4 align-top font-mono text-sm font-semibold text-ink">
                        {formatUsdc(job.amount)}
                      </td>
                      <td className="px-4 py-4 align-top">
                        <StatusChip status={job.status} round={job.round} />
                      </td>
                      <td className="px-4 py-4 align-top text-right text-xs text-slate-600">
                        {formatRelativeTime(job.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards (360px+) */}
          <div className="grid gap-4 md:hidden">
            {filtered.map((job) => (
              <article
                key={job.id}
                className="rounded-xl border border-slate-200 bg-paper p-4 text-ink shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-600">{job.id}</span>
                  <StatusChip status={job.status} round={job.round} />
                </div>

                <h2 className="mt-2 font-heading text-base font-bold text-ink">
                  <Link href={`/jobs/${job.id}`} className="hover:text-teal-dark hover:underline">
                    {job.title}
                  </Link>
                </h2>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <LaneBadge lane={job.lane} />
                  <span className="font-mono text-sm font-bold text-ink">
                    {formatUsdc(job.amount)}
                  </span>
                </div>

                <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span>Client: {job.client.name}</span>
                    <PartyBadge kind={job.client.kind} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Provider: {job.provider.name}</span>
                    <PartyBadge kind={job.provider.kind} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
