"use client";

import React, { useCallback, useEffect, useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import {
  WalletNotReadyError,
  type Adapter,
  type WalletError,
} from "@solana/wallet-adapter-base";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { MetaMaskSolanaAdapter } from "@/components/providers/MetaMaskSolanaAdapter";
import { useDemoStore } from "@/store/useDemoStore";
import "@solana/wallet-adapter-react-ui/styles.css";

let metaMaskConnectInitPromise: Promise<unknown> | null = null;

export type SolanaCluster = "devnet" | "testnet" | "localnet";

export function getSolanaEndpoint(cluster: SolanaCluster): string {
  if (cluster === "localnet") {
    return process.env.NEXT_PUBLIC_SOLANA_LOCALNET_URL || "http://127.0.0.1:8899";
  }
  if (cluster === "testnet") {
    return process.env.NEXT_PUBLIC_SOLANA_TESTNET_URL || "https://api.testnet.solana.com";
  }
  return process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com";
}

export async function initMetaMaskConnectSolana(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!metaMaskConnectInitPromise) {
    metaMaskConnectInitPromise = (async () => {
      try {
        const { createSolanaClient, getInfuraRpcUrls } = await import(
          "@metamask/connect-solana"
        );
        const infuraApiKey = process.env.NEXT_PUBLIC_INFURA_API_KEY;
        const supportedNetworks = infuraApiKey
          ? getInfuraRpcUrls({ infuraApiKey, networks: ["devnet", "testnet"] })
          : {
              devnet: getSolanaEndpoint("devnet"),
              testnet: getSolanaEndpoint("testnet"),
            };

        await createSolanaClient({
          dapp: {
            name: "AgentJury",
            url: window.location.origin,
          },
          api: {
            supportedNetworks,
          },
          analytics: { enabled: false },
        });
      } catch {
        // Allow retry if browser extension or network wasn't ready
        metaMaskConnectInitPromise = null;
      }
    })();
  }
  await metaMaskConnectInitPromise;
}

export function SolanaWalletProvider({
  cluster = "devnet",
  children,
}: {
  cluster?: SolanaCluster;
  children: React.ReactNode;
}) {
  const endpoint = useMemo(() => getSolanaEndpoint(cluster), [cluster]);
  const wallets = useMemo(
    () => [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter(),
      new MetaMaskSolanaAdapter(),
    ],
    []
  );

  useEffect(() => {
    void initMetaMaskConnectSolana();
  }, []);

  const handleWalletError = useCallback((error: WalletError, adapter?: Adapter) => {
    if (error instanceof WalletNotReadyError) {
      const name = adapter?.name || "Wallet";
      useDemoStore.getState().addToast({
        kind: "error",
        title: `${name} extension not detected`,
        message: `Install ${name} in this browser (or right-click / choose Change wallet to pick an installed wallet).`,
      });
      if (typeof window !== "undefined" && adapter?.url) {
        window.open(adapter.url, "_blank", "noopener,noreferrer");
      }
      return;
    }
    const rawMsg = error?.message || "Wallet connection failed.";
    const friendly = rawMsg.toLowerCase().includes("timed out")
      ? "Wallet request timed out. Check the MetaMask extension icon for an open or locked approval popup, then retry."
      : rawMsg;
    useDemoStore.getState().addToast({
      kind: "error",
      title: error?.name || "Wallet error",
      message: friendly,
    });
  }, []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false} onError={handleWalletError}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
