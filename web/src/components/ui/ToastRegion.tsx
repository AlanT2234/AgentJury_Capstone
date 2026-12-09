"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useDemoStore } from "@/store/useDemoStore";

export function ToastRegion() {
  const toasts = useDemoStore((s) => s.toasts);
  const dismissToast = useDemoStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.kind === "success" ? CheckCircle2 : toast.kind === "error" ? AlertCircle : Info;
        const borderClass =
          toast.kind === "success"
            ? "border-teal/50"
            : toast.kind === "error"
              ? "border-rose-400/60"
              : "border-slate-600";
        const iconClass =
          toast.kind === "success"
            ? "text-teal"
            : toast.kind === "error"
              ? "text-rose-300"
              : "text-amber";

        return (
          <div
            key={toast.id}
            role={toast.kind === "error" ? "alert" : "status"}
            className={`flex items-start gap-3 rounded-xl border ${borderClass} bg-panel p-3.5 text-slate-100 shadow-xl`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconClass}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{toast.title}</p>
              {toast.message && <p className="mt-0.5 text-xs text-slate-300">{toast.message}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-slate-300 hover:bg-navy hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
