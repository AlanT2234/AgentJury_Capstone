"use client";

import { create } from "zustand";
import { jobService } from "@/services";
import type { DemoRole, Job } from "@/services/types";
import {
  getChainMode,
  setChainModeRuntime,
  type ChainMode,
} from "@/services/solana/solanaRuntime";

export interface ToastItem {
  id: string;
  kind: "success" | "error" | "info";
  title: string;
  message?: string;
}

interface DemoState {
  chainMode: ChainMode;
  role: DemoRole;
  walletConnected: boolean;
  walletAddress: string;
  walletBalance: string;
  demoDrawerOpen: boolean;
  jobs: Job[];
  jobsLoading: boolean;
  jobsError: string | null;
  toasts: ToastItem[];
  liveAnnouncement: string;

  setChainMode: (mode: ChainMode) => void;
  setRole: (role: DemoRole) => void;
  toggleWallet: () => void;
  setDemoDrawerOpen: (open: boolean) => void;
  loadJobs: () => Promise<void>;
  upsertJob: (job: Job) => void;
  resetDemo: () => Promise<void>;
  addToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
  announce: (msg: string) => void;
}

export const useDemoStore = create<DemoState>((set, get) => ({
  chainMode: getChainMode(),
  role: "client",
  walletConnected: false,
  walletAddress: "0x71C95911E9a5D330f4D621842EC243EE1343292e",
  walletBalance: "12,450.00 USDC",
  demoDrawerOpen: false,
  jobs: [],
  jobsLoading: false,
  jobsError: null,
  toasts: [],
  liveAnnouncement: "",

  setChainMode: (mode) => {
    setChainModeRuntime(mode);
    set({ chainMode: mode, jobs: [], jobsError: null });
    const labels: Record<ChainMode, string> = {
      mock: "Demo Mock",
      "arc-testnet": "Arc Testnet (5042002)",
      "arc-local": "Arc Anvil (Local)",
      "solana-devnet": "Solana Devnet",
      "solana-testnet": "Solana Testnet",
      "solana-localnet": "Solana Localnet",
    };
    get().addToast({
      kind: "info",
      title: `Switched data source to ${labels[mode]}`,
    });
    void get().loadJobs();
  },

  setRole: (role) => {
    set({ role });
    get().announce(`Demo view switched to ${role}.`);
  },

  toggleWallet: () => {
    const next = !get().walletConnected;
    set({ walletConnected: next });
    get().addToast({
      kind: "info",
      title: next ? "Mock wallet connected" : "Mock wallet disconnected",
      message: next ? "Arc Testnet (5042002) · 12,450.00 USDC" : undefined,
    });
  },

  setDemoDrawerOpen: (open) => set({ demoDrawerOpen: open }),

  loadJobs: async () => {
    set({ jobsLoading: true, jobsError: null });
    try {
      const jobs = await jobService.listJobs();
      set({ jobs, jobsLoading: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load jobs.";
      set({ jobsError: msg, jobsLoading: false });
    }
  },

  upsertJob: (job) => {
    set((state) => {
      const exists = state.jobs.some((j) => j.id === job.id);
      const next = exists
        ? state.jobs.map((j) => (j.id === job.id ? job : j))
        : [job, ...state.jobs];
      return { jobs: next.sort((a, b) => b.updatedAt - a.updatedAt) };
    });
  },

  resetDemo: async () => {
    await jobService.resetDemoData();
    const jobs = await jobService.listJobs();
    set({ jobs });
    get().addToast({
      kind: "info",
      title: "Demo data reset",
      message: "Restored all 8 seeded scenarios.",
    });
    get().announce("Demo data reset to initial 8 scenarios.");
  },

  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 4500);
    }
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  announce: (msg) => set({ liveAnnouncement: msg }),
}));
