import type { Address } from "viem";

export interface Eip1193Provider {
  isMetaMask?: boolean;
  providers?: Eip1193Provider[];
  request: (args: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

export interface EvmWalletSigner {
  address: Address;
  chainId: number | null;
  provider: Eip1193Provider;
}

let currentEvmSigner: EvmWalletSigner | null = null;

export function getEvmWalletSigner(): EvmWalletSigner | null {
  return currentEvmSigner;
}

export function setEvmWalletSigner(signer: EvmWalletSigner | null): void {
  currentEvmSigner = signer;
}
