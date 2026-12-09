import React from "react";

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      className="animate-pulse rounded-xl border border-slate-200 bg-paper p-6 text-ink"
      aria-busy="true"
      aria-label="Loading content"
    >
      <div className="h-5 w-1/3 rounded bg-slate-300/70" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-4 w-full rounded bg-slate-300/60" />
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton() {
  return (
    <div
      className="animate-pulse space-y-3 rounded-xl border border-slate-200 bg-paper p-6"
      aria-busy="true"
      aria-label="Loading jobs table"
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3"
        >
          <div className="h-4 w-2/5 rounded bg-slate-300/70" />
          <div className="h-4 w-1/5 rounded bg-slate-300/60" />
          <div className="h-6 w-24 rounded-full bg-slate-300/70" />
        </div>
      ))}
    </div>
  );
}
