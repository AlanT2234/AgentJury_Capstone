import type { SolanaWalletSigner } from "@/services/solana/SolanaJobService";

export type ChainMode =
  | "mock"
  | "arc-testnet"
  | "arc-local"
  | "solana-devnet"
  | "solana-testnet"
  | "solana-localnet";

let currentChainMode: ChainMode =
  process.env.NEXT_PUBLIC_DATA_SOURCE === "solana"
    ? "solana-devnet"
    : process.env.NEXT_PUBLIC_DATA_SOURCE === "chain"
      ? "arc-testnet"
      : "mock";
let currentWalletSigner: SolanaWalletSigner | null = null;

export function getChainMode(): ChainMode {
  return currentChainMode;
}

export function setChainModeRuntime(mode: ChainMode): void {
  currentChainMode = mode;
}

export function getSolanaWalletSigner(): SolanaWalletSigner | null {
  return currentWalletSigner;
}

export function setSolanaWalletSigner(signer: SolanaWalletSigner | null): void {
  currentWalletSigner = signer;
}
