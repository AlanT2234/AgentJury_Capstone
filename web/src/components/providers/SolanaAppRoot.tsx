"use client";

import React from "react";
import { useDemoStore } from "@/store/useDemoStore";
import { SolanaWalletProvider } from "@/components/providers/SolanaWalletProvider";
import { MetaMaskProvider } from "@/components/providers/MetaMaskProvider";

export function SolanaAppRoot({ children }: { children: React.ReactNode }) {
  const chainMode = useDemoStore((s) => s.chainMode);
  const cluster =
    chainMode === "solana-localnet"
      ? "localnet"
      : chainMode === "solana-testnet"
        ? "testnet"
        : "devnet";

  return (
    <MetaMaskProvider>
      <SolanaWalletProvider cluster={cluster}>{children}</SolanaWalletProvider>
    </MetaMaskProvider>
  );
}
