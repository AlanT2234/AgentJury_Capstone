"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false }
);
import { Menu, Scale, SlidersHorizontal, Wallet, X } from "lucide-react";
import type { DemoRole } from "@/services/types";
import { useDemoStore } from "@/store/useDemoStore";
import { formatUsdc, shortHash } from "@/lib/format";
import {
  setSolanaWalletSigner,
  type ChainMode,
} from "@/services/solana/solanaRuntime";
import { SolanaJobService } from "@/services/solana/SolanaJobService";
import {
  arcLocalChain,
  arcTestnetChain,
  EvmJobService,
} from "@/services/evm/EvmJobService";
import { useMetaMask } from "@/components/providers/MetaMaskProvider";
import { DemoDrawer } from "@/components/layout/DemoDrawer";
import { ToastRegion } from "@/components/ui/ToastRegion";

const NAV_ITEMS = [
  { href: "/jobs", label: "Jobs" },
  { href: "/jobs/new", label: "Create job" },
  { href: "/arbiter", label: "Arbiter" },
  { href: "/experiment", label: "Experiment" },
  { href: "/agents", label: "Agents" },
  { href: "/about", label: "About" },
];

const ROLE_OPTIONS: { value: DemoRole; label: string }[] = [
  { value: "client", label: "Client" },
  { value: "provider", label: "Provider" },
  { value: "arbiter", label: "Arbiter" },
  { value: "observer", label: "Observer" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [solBalance, setSolBalance] = useState<string | null>(null);
  const [solUsdcBalance, setSolUsdcBalance] = useState<string | null>(null);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [evmUsdcBalance, setEvmUsdcBalance] = useState<string | null>(null);

  const chainMode = useDemoStore((s) => s.chainMode);
  const setChainMode = useDemoStore((s) => s.setChainMode);
  const role = useDemoStore((s) => s.role);
  const setRole = useDemoStore((s) => s.setRole);
  const walletConnected = useDemoStore((s) => s.walletConnected);
  const walletAddress = useDemoStore((s) => s.walletAddress);
  const walletBalance = useDemoStore((s) => s.walletBalance);
  const toggleWallet = useDemoStore((s) => s.toggleWallet);
  const addToast = useDemoStore((s) => s.addToast);
  const setDemoDrawerOpen = useDemoStore((s) => s.setDemoDrawerOpen);
  const liveAnnouncement = useDemoStore((s) => s.liveAnnouncement);

  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const mm = useMetaMask();

  const isSolanaMode =
    chainMode === "solana-devnet" ||
    chainMode === "solana-testnet" ||
    chainMode === "solana-localnet";
  const isEvmMode = chainMode === "arc-testnet" || chainMode === "arc-local";
  const targetEvmChainId = chainMode === "arc-local" ? 31337 : 5042002;

  // Keep Solana wallet signer synced into runtime service
  useEffect(() => {
    if (publicKey) {
      setSolanaWalletSigner({ publicKey, sendTransaction });
    } else {
      setSolanaWalletSigner(null);
    }
  }, [publicKey, sendTransaction]);

  // Fetch live SOL + SPL USDC balances when connected in Solana mode
  useEffect(() => {
    if (!isSolanaMode || !publicKey) {
      setSolBalance(null);
      setSolUsdcBalance(null);
      return;
    }
    let cancelled = false;
    const fetchBalances = async () => {
      try {
        const lamports = await connection.getBalance(publicKey);
        const solSvc = new SolanaJobService({
          rpcUrl: connection.rpcEndpoint,
          clusterTag: chainMode,
          getWallet: () => null,
        });
        const usdc = await solSvc.getUsdcBalance(publicKey);
        if (!cancelled) {
          setSolBalance((lamports / LAMPORTS_PER_SOL).toFixed(3));
          setSolUsdcBalance(formatUsdc(usdc));
        }
      } catch {
        if (!cancelled) {
          setSolBalance(null);
          setSolUsdcBalance(null);
        }
      }
    };
    void fetchBalances();
    const timer = window.setInterval(() => void fetchBalances(), 15_000);
    const onFocus = () => void fetchBalances();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [isSolanaMode, chainMode, publicKey, connection]);

  // Fetch live EVM USDC balance when connected in Arc EVM mode
  useEffect(() => {
    if (!isEvmMode || !mm.address) {
      setEvmUsdcBalance(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const svc = new EvmJobService({
          chain: chainMode === "arc-local" ? arcLocalChain : arcTestnetChain,
          getWallet: () => null,
        });
        const usdc = await svc.getUsdcBalance(mm.address!);
        if (!cancelled) setEvmUsdcBalance(formatUsdc(usdc));
      } catch {
        if (!cancelled) setEvmUsdcBalance(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEvmMode, chainMode, mm.address]);

  const handleLocalnetFaucet = async () => {
    if (!publicKey) return;
    setFaucetBusy(true);
    try {
      const res = await fetch("/api/localnet/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pubkey: publicKey.toBase58() }),
      });
      const data = (await res.json()) as { error?: string; fundedUsdc?: string };
      if (!res.ok) throw new Error(data.error || "Faucet failed.");
      const lamports = await connection.getBalance(publicKey);
      const solSvc = new SolanaJobService({
        rpcUrl: connection.rpcEndpoint,
        clusterTag: chainMode,
        getWallet: () => null,
      });
      const usdc = await solSvc.getUsdcBalance(publicKey);
      setSolBalance((lamports / LAMPORTS_PER_SOL).toFixed(3));
      setSolUsdcBalance(formatUsdc(usdc));
      addToast({
        kind: "success",
        title: "Localnet wallet funded",
        message: "Added SOL + 5,000 test USDC on Solana Localnet.",
      });
    } catch (err) {
      addToast({
        kind: "error",
        title: "Localnet faucet failed",
        message: err instanceof Error ? err.message : "Could not fund Localnet wallet.",
      });
    } finally {
      setFaucetBusy(false);
    }
  };

  const handleMetaMaskClick = async () => {
    if (mm.address) {
      await mm.disconnect();
      addToast({ kind: "info", title: "MetaMask disconnected" });
      return;
    }
    try {
      const addr = await mm.connect(isEvmMode ? targetEvmChainId : undefined);
      addToast({
        kind: "success",
        title: "MetaMask connected",
        message: shortHash(addr, 6, 4),
      });
    } catch (err) {
      addToast({
        kind: "error",
        title: "MetaMask connection failed",
        message: err instanceof Error ? err.message : "Could not connect MetaMask.",
      });
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-navy text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-teal focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-800 bg-navy/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 rounded-lg py-1 text-white transition hover:text-teal"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-panel ring-1 ring-teal/40">
                <Scale className="h-4 w-4 text-teal" aria-hidden="true" />
              </span>
              <span className="font-heading text-lg font-bold tracking-tight">AgentJury</span>
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/jobs"
                    ? pathname === "/jobs" ||
                      (pathname.startsWith("/jobs/") && pathname !== "/jobs/new")
                    : pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-panel text-teal ring-1 ring-teal/30"
                        : "text-slate-200 hover:bg-panel/70 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Chain / Data source switcher */}
            <div className="flex items-center gap-1.5 rounded-full border border-slate-700 bg-panel px-2.5 py-1 text-xs font-medium text-slate-200">
              <span
                className={`h-2 w-2 rounded-full ${
                  isSolanaMode ? "bg-amber" : isEvmMode ? "bg-teal" : "bg-slate-400"
                }`}
                aria-hidden="true"
              />
              <label htmlFor="chain-mode-select" className="sr-only">
                Network
              </label>
              <select
                id="chain-mode-select"
                value={chainMode}
                onChange={(e) => setChainMode(e.target.value as ChainMode)}
                className="bg-transparent text-xs font-semibold text-white focus:outline-none"
              >
                <option value="mock" className="bg-navy text-white">
                  Arc Demo (Mock)
                </option>
                <option value="arc-testnet" className="bg-navy text-white">
                  Arc Testnet (MetaMask)
                </option>
                <option value="arc-local" className="bg-navy text-white">
                  Arc Anvil Local (MetaMask)
                </option>
                <option value="solana-devnet" className="bg-navy text-white">
                  Solana Devnet
                </option>
                <option value="solana-testnet" className="bg-navy text-white">
                  Solana Testnet
                </option>
                <option value="solana-localnet" className="bg-navy text-white">
                  Solana Localnet
                </option>
              </select>
            </div>

            {/* Demo role switcher */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-panel px-2.5 py-1">
              <label htmlFor="demo-role-select" className="text-xs font-medium text-slate-300">
                Demo view:
              </label>
              <select
                id="demo-role-select"
                value={role}
                onChange={(e) => setRole(e.target.value as DemoRole)}
                className="bg-transparent text-xs font-semibold text-amber focus:outline-none"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-navy text-white">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Demo stepper drawer trigger */}
            {chainMode === "mock" && (
              <button
                key="step-demo-btn"
                type="button"
                onClick={() => setDemoDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber/40 bg-panel px-3 py-1.5 text-xs font-semibold text-amber transition hover:bg-amber/10"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Step demo</span>
              </button>
            )}

            {/* Wallet connection: Solana Adapter in Solana mode, MetaMask (+ Demo fallback in Mock) */}
            {isSolanaMode ? (
              <div key="solana-wallet-controls" className="flex items-center gap-2">
                {publicKey && solBalance !== null && (
                  <span className="hidden rounded-lg border border-slate-700 bg-panel px-2.5 py-1 font-mono text-[11px] text-teal sm:inline-block">
                    {solBalance} SOL · {solUsdcBalance ?? "0.00 USDC"}
                  </span>
                )}
                {chainMode === "solana-localnet" && publicKey && (
                  <button
                    type="button"
                    disabled={faucetBusy}
                    onClick={() => void handleLocalnetFaucet()}
                    className="rounded-xl border border-teal/50 bg-panel px-2.5 py-1.5 text-xs font-semibold text-teal transition hover:bg-teal/10 disabled:opacity-60"
                  >
                    {faucetBusy ? "Funding…" : "+5k USDC"}
                  </button>
                )}
                <div
                  title={
                    chainMode === "solana-localnet"
                      ? "Solana Localnet uses Phantom or Solflare pointed at http://127.0.0.1:8899 (MetaMask Solana supports Devnet/Testnet)."
                      : "Connect Phantom, Solflare, or MetaMask (with Solana enabled) for Devnet/Testnet."
                  }
                >
                  <WalletMultiButton
                    style={{
                      height: "32px",
                      fontSize: "12px",
                      borderRadius: "12px",
                      backgroundColor: "#17283f",
                      border: "1px solid #475569",
                      padding: "0 12px",
                    }}
                  />
                </div>
              </div>
            ) : (
              <div key="evm-wallet-controls" className="flex items-center gap-2">
                {isEvmMode && mm.address && mm.chainId !== targetEvmChainId && (
                  <button
                    type="button"
                    onClick={() => void mm.switchOrAddChain(targetEvmChainId)}
                    className="rounded-xl border border-amber/50 bg-panel px-2.5 py-1.5 text-xs font-semibold text-amber transition hover:bg-amber/10"
                  >
                    Switch to Arc
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleMetaMaskClick()}
                  disabled={mm.isConnecting}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    mm.address
                      ? "border-teal/50 bg-panel text-teal"
                      : "border-amber/50 bg-panel text-amber hover:border-amber"
                  } disabled:opacity-60`}
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  {mm.isConnecting ? (
                    <span>Connecting…</span>
                  ) : mm.address ? (
                    <span>
                      MetaMask · {shortHash(mm.address, 6, 4)}
                      {isEvmMode && evmUsdcBalance ? ` · ${evmUsdcBalance}` : ""}
                    </span>
                  ) : (
                    <span>{mm.hasMetaMask ? "Connect MetaMask" : "MetaMask"}</span>
                  )}
                </button>
                {chainMode === "mock" && !mm.address && (
                  <button
                    type="button"
                    onClick={toggleWallet}
                    title="Toggle built-in demo wallet without a browser extension"
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                      walletConnected
                        ? "border-teal/50 bg-panel text-teal"
                        : "border-slate-600 bg-panel text-slate-200 hover:border-teal"
                    }`}
                  >
                    {walletConnected ? (
                      <span>
                        Demo · {shortHash(walletAddress, 6, 4)} · {walletBalance}
                      </span>
                    ) : (
                      <span>Demo Wallet</span>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-panel p-2 text-slate-200 lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-slate-800 bg-panel px-4 py-3 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${
                      active ? "bg-navy text-teal" : "text-slate-200 hover:bg-navy/60"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-slate-700 pt-2.5 text-xs text-slate-300">
              <span className="h-2 w-2 rounded-full bg-teal" aria-hidden="true" />
              <span>Arc Testnet (5042002) &amp; Solana Devnet/Testnet/Localnet</span>
            </div>
          </nav>
        )}

        {isSolanaMode && !publicKey && (
          <div className="border-t border-slate-800 bg-panel/80 px-4 py-1.5 text-center text-[11px] text-slate-300">
            {chainMode === "solana-localnet" ? (
              <span>
                Solana Localnet (`127.0.0.1:8899`): connect{" "}
                <strong className="text-amber">Phantom</strong> or{" "}
                <strong className="text-amber">Solflare</strong> pointed at Localhost (MetaMask
                Solana supports Devnet &amp; Testnet).
              </span>
            ) : (
              <span>
                {chainMode === "solana-testnet" ? "Solana Testnet" : "Solana Devnet"}: connect{" "}
                <strong className="text-amber">Phantom</strong>,{" "}
                <strong className="text-amber">Solflare</strong>, or{" "}
                <strong className="text-amber">MetaMask</strong> (with Solana enabled) to sign
                transactions.
              </span>
            )}
          </div>
        )}
      </header>

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-slate-800 bg-panel/60">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-slate-300 sm:flex-row sm:items-center sm:px-6">
          <p>
            Prototype on Arc testnet &amp; Solana. Not legal advice. No legal force unless both
            parties opt in.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/about" className="hover:text-teal">
              Honest limits
            </Link>
            <Link href="/experiment" className="hover:text-teal">
              Experiment data
            </Link>
            <Link href="/jobs" className="hover:text-teal">
              Browse escrow jobs
            </Link>
          </div>
        </div>
      </footer>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <DemoDrawer />
      <ToastRegion />
    </div>
  );
}
