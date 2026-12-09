"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { setEvmWalletSigner, type Eip1193Provider } from "@/services/evm/evmRuntime";

interface Eip6963AnnounceDetail {
  info: { rdns?: string; name?: string };
  provider: Eip1193Provider;
}

interface MetaMaskContextValue {
  hasMetaMask: boolean;
  address: Address | null;
  chainId: number | null;
  isConnecting: boolean;
  error: string | null;
  connect: (targetChainId?: number) => Promise<Address>;
  disconnect: () => Promise<void>;
  switchOrAddChain: (targetChainId: number) => Promise<void>;
}

const MetaMaskContext = createContext<MetaMaskContextValue | null>(null);

const CHAIN_PARAMS: Record<
  number,
  {
    chainId: string;
    chainName: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
    rpcUrls: string[];
    blockExplorerUrls?: string[];
  }
> = {
  5042002: {
    chainId: "0x4cef52",
    chainName: "Arc Testnet",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    rpcUrls: [process.env.NEXT_PUBLIC_ARC_RPC_URL || "https://rpc.testnet.arc.io"],
    blockExplorerUrls: ["https://testnet.arcscan.app"],
  },
  31337: {
    chainId: "0x7a69",
    chainName: "Arc Local (Anvil)",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    rpcUrls: [process.env.NEXT_PUBLIC_ARC_LOCAL_RPC_URL || "http://127.0.0.1:8545"],
  },
};

function findInjectedMetaMask(eip6963Provider: Eip1193Provider | null): Eip1193Provider | null {
  if (eip6963Provider) return eip6963Provider;
  if (typeof window === "undefined") return null;
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  if (!eth) return null;
  if (Array.isArray(eth.providers) && eth.providers.length > 0) {
    return eth.providers.find((p) => p.isMetaMask) ?? eth.providers[0] ?? null;
  }
  return eth;
}

export function MetaMaskProvider({ children }: { children: React.ReactNode }) {
  const eip6963Ref = useRef<Eip1193Provider | null>(null);
  const [hasMetaMask, setHasMetaMask] = useState(false);
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncProviderState = useCallback((addr: Address | null, cid: number | null) => {
    const provider = findInjectedMetaMask(eip6963Ref.current);
    if (addr && provider) {
      setEvmWalletSigner({ address: addr, chainId: cid, provider });
    } else {
      setEvmWalletSigner(null);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<Eip6963AnnounceDetail>).detail;
      if (!detail?.provider) return;
      const isMm =
        detail.info?.rdns === "io.metamask" ||
        detail.info?.name?.toLowerCase().includes("metamask") ||
        detail.provider.isMetaMask;
      if (isMm) {
        eip6963Ref.current = detail.provider;
        setHasMetaMask(true);
      }
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    const provider = findInjectedMetaMask(eip6963Ref.current);
    if (provider) {
      setHasMetaMask(true);
      void (async () => {
        try {
          const accounts = (await provider.request({ method: "eth_accounts" })) as string[];
          const hexChain = (await provider.request({ method: "eth_chainId" })) as string;
          const cid = hexChain ? Number.parseInt(hexChain, 16) : null;
          const addr = accounts?.[0] ? (accounts[0] as Address) : null;
          setAddress(addr);
          setChainId(cid);
          syncProviderState(addr, cid);
        } catch {
          // Ignore silent pre-check errors before user clicks Connect
        }
      })();
    }

    const handleAccountsChanged = (accountsRaw: unknown) => {
      const accounts = Array.isArray(accountsRaw) ? (accountsRaw as string[]) : [];
      const nextAddr = accounts[0] ? (accounts[0] as Address) : null;
      setAddress(nextAddr);
      setChainId((currCid) => {
        syncProviderState(nextAddr, currCid);
        return currCid;
      });
    };

    const handleChainChanged = (hexChainRaw: unknown) => {
      const cid =
        typeof hexChainRaw === "string" ? Number.parseInt(hexChainRaw, 16) : null;
      setChainId(cid);
      setAddress((currAddr) => {
        syncProviderState(currAddr, cid);
        return currAddr;
      });
    };

    provider?.on?.("accountsChanged", handleAccountsChanged);
    provider?.on?.("chainChanged", handleChainChanged);

    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      provider?.removeListener?.("accountsChanged", handleAccountsChanged);
      provider?.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [syncProviderState]);

  const switchOrAddChain = useCallback(async (targetChainId: number) => {
    const provider = findInjectedMetaMask(eip6963Ref.current);
    if (!provider) {
      throw new Error("MetaMask extension was not detected in this browser.");
    }
    const cfg = CHAIN_PARAMS[targetChainId];
    const hexId = cfg?.chainId ?? `0x${targetChainId.toString(16)}`;
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: hexId }],
      });
      setChainId(targetChainId);
    } catch (err) {
      const code = (err as { code?: number })?.code;
      if (code === 4902 && cfg) {
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [cfg],
        });
        setChainId(targetChainId);
        return;
      }
      throw err;
    }
  }, []);

  const connect = useCallback(
    async (targetChainId?: number): Promise<Address> => {
      const provider = findInjectedMetaMask(eip6963Ref.current);
      if (!provider) {
        const msg =
          "MetaMask not detected. Install the MetaMask browser extension or unlock your wallet.";
        setError(msg);
        throw new Error(msg);
      }

      setIsConnecting(true);
      setError(null);
      try {
        const accounts = (await provider.request({
          method: "eth_requestAccounts",
        })) as string[];
        if (!accounts?.[0]) {
          throw new Error("No MetaMask account returned.");
        }
        const addr = accounts[0] as Address;
        if (targetChainId) {
          await switchOrAddChain(targetChainId);
        }
        const hexChain = (await provider.request({ method: "eth_chainId" })) as string;
        const cid = hexChain ? Number.parseInt(hexChain, 16) : null;
        setAddress(addr);
        setChainId(cid);
        syncProviderState(addr, cid);
        return addr;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to connect MetaMask.";
        setError(msg);
        throw err;
      } finally {
        setIsConnecting(false);
      }
    },
    [switchOrAddChain, syncProviderState]
  );

  const disconnect = useCallback(async () => {
    const provider = findInjectedMetaMask(eip6963Ref.current);
    try {
      await provider?.request({
        method: "wallet_revokePermissions",
        params: [{ eth_accounts: {} }],
      });
    } catch {
      // Older wallet versions may not implement EIP-2255 revokePermissions
    }
    setAddress(null);
    setError(null);
    syncProviderState(null, chainId);
  }, [chainId, syncProviderState]);

  return (
    <MetaMaskContext.Provider
      value={{
        hasMetaMask,
        address,
        chainId,
        isConnecting,
        error,
        connect,
        disconnect,
        switchOrAddChain,
      }}
    >
      {children}
    </MetaMaskContext.Provider>
  );
}

export function useMetaMask(): MetaMaskContextValue {
  const ctx = useContext(MetaMaskContext);
  if (!ctx) {
    throw new Error("useMetaMask must be used inside MetaMaskProvider.");
  }
  return ctx;
}
