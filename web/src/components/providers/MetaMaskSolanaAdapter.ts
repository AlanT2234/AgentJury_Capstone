import {
  BaseMessageSignerWalletAdapter,
  scopePollingDetectionStrategy,
  WalletConnectionError,
  WalletDisconnectedError,
  WalletNotConnectedError,
  WalletNotReadyError,
  WalletReadyState,
  WalletSignMessageError,
  WalletSignTransactionError,
  type SupportedTransactionVersions,
  type TransactionOrVersionedTransaction,
  type WalletName,
} from "@solana/wallet-adapter-base";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";

export const MetaMaskWalletName = "MetaMask" as WalletName<"MetaMask">;

// Compact inline SVG data URI for the MetaMask fox mark
const METAMASK_ICON =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1F2937"/><path fill="#E2761B" d="M51 14L34 26l3-8z"/><path fill="#E4761B" d="M13 14l16.8 12.1L27 18z"/><path fill="#D7C1B3" d="M44 43l-4.5 7 9.6 2.6 2.8-9.4zm-31.9.2l2.8 9.4 9.6-2.6-4.5-7z"/><path fill="#E4761B" d="M24 29l-2.7 4 9.6.4-.3-10.3zm16 0l-6.7-6-.2 10.4 9.6-.4z"/><path fill="#233447" d="M24.5 50l5.8-2.8-5-3.9zm9.2-2.8l5.8 2.8-.8-6.7z"/></svg>`
  );

interface InjectedSolanaProvider {
  isConnected?: boolean;
  publicKey?: { toBytes?: () => Uint8Array; toBase58?: () => string };
  connect?: () => Promise<{ publicKey?: { toBytes?: () => Uint8Array; toBase58?: () => string } }>;
  disconnect?: () => Promise<void>;
  signTransaction?: <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>;
  signAllTransactions?: <T extends Transaction | VersionedTransaction>(txs: T[]) => Promise<T[]>;
  signMessage?: (msg: Uint8Array) => Promise<{ signature: Uint8Array } | Uint8Array>;
  on?: (event: string, fn: (...args: unknown[]) => void) => void;
  off?: (event: string, fn: (...args: unknown[]) => void) => void;
}

function getInjectedMetaMaskSolana(): InjectedSolanaProvider | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    metamask?: { solana?: InjectedSolanaProvider };
    solana?: InjectedSolanaProvider & { isMetaMask?: boolean };
  };
  if (win.metamask?.solana) return win.metamask.solana;
  if (win.solana?.isMetaMask) return win.solana;
  return null;
}

function hasInjectedMetaMask(): boolean {
  if (typeof window === "undefined") return false;
  if (getInjectedMetaMaskSolana()) return true;
  const eth = (window as unknown as { ethereum?: { isMetaMask?: boolean; providers?: { isMetaMask?: boolean }[] } }).ethereum;
  if (!eth) return false;
  if (Array.isArray(eth.providers)) return eth.providers.some((p) => Boolean(p.isMetaMask));
  return Boolean(eth.isMetaMask);
}

/**
 * Fallback Solana wallet adapter for MetaMask when MetaMask has not registered
 * automatically via the Wallet Standard registry (deduplicated automatically
 * by `@solana/wallet-adapter-react` whenever Standard Wallet "MetaMask" exists).
 */
export class MetaMaskSolanaAdapter extends BaseMessageSignerWalletAdapter<"MetaMask"> {
  name = MetaMaskWalletName;
  url = "https://metamask.io/download/";
  icon = METAMASK_ICON;
  supportedTransactionVersions: SupportedTransactionVersions = new Set(["legacy", 0]);

  private _connecting = false;
  private _publicKey: PublicKey | null = null;
  private _wallet: InjectedSolanaProvider | null = null;
  private _readyState: WalletReadyState =
    typeof window === "undefined" || typeof document === "undefined"
      ? WalletReadyState.Unsupported
      : WalletReadyState.NotDetected;

  constructor() {
    super();
    if (this._readyState !== WalletReadyState.Unsupported) {
      scopePollingDetectionStrategy(() => {
        if (hasInjectedMetaMask()) {
          this._readyState = WalletReadyState.Installed;
          this.emit("readyStateChange", this._readyState);
          return true;
        }
        return false;
      });
    }
  }

  get publicKey(): PublicKey | null {
    return this._publicKey;
  }

  get connecting(): boolean {
    return this._connecting;
  }

  get readyState(): WalletReadyState {
    return this._readyState;
  }

  private _onDisconnect = () => {
    this._wallet = null;
    this._publicKey = null;
    this.emit("error", new WalletDisconnectedError());
    this.emit("disconnect");
  };

  async connect(): Promise<void> {
    if (this.connected || this.connecting) return;
    if (this._readyState !== WalletReadyState.Installed) {
      throw new WalletNotReadyError();
    }

    this._connecting = true;
    try {
      const provider = getInjectedMetaMaskSolana();
      if (!provider?.connect) {
        throw new WalletConnectionError(
          "MetaMask detected, but Solana support is not enabled in your MetaMask extension yet. Update MetaMask or enable Solana in MetaMask settings."
        );
      }
      const res = await provider.connect();
      const rawPk = res?.publicKey ?? provider.publicKey;
      const pk =
        rawPk?.toBytes
          ? new PublicKey(rawPk.toBytes())
          : rawPk?.toBase58
            ? new PublicKey(rawPk.toBase58())
            : null;
      if (!pk) {
        throw new WalletConnectionError("MetaMask did not return a Solana public key.");
      }
      this._wallet = provider;
      this._publicKey = pk;
      provider.on?.("disconnect", this._onDisconnect);
      this.emit("connect", pk);
    } catch (err) {
      const walletErr =
        err instanceof WalletConnectionError
          ? err
          : new WalletConnectionError(
              err instanceof Error ? err.message : "Failed to connect MetaMask on Solana.",
              err
            );
      this.emit("error", walletErr);
      throw walletErr;
    } finally {
      this._connecting = false;
    }
  }

  async disconnect(): Promise<void> {
    const wallet = this._wallet;
    if (wallet) {
      wallet.off?.("disconnect", this._onDisconnect);
      this._wallet = null;
      this._publicKey = null;
      try {
        await wallet.disconnect?.();
      } catch {
        // Ignore extension disconnect errors
      }
    }
    this.emit("disconnect");
  }

  async signTransaction<
    T extends TransactionOrVersionedTransaction<this["supportedTransactionVersions"]>,
  >(transaction: T): Promise<T> {
    if (!this._wallet?.signTransaction) throw new WalletNotConnectedError();
    try {
      return await this._wallet.signTransaction(transaction as Transaction | VersionedTransaction) as T;
    } catch (err) {
      const error = new WalletSignTransactionError(
        err instanceof Error ? err.message : "MetaMask failed to sign transaction.",
        err
      );
      this.emit("error", error);
      throw error;
    }
  }

  async signAllTransactions<
    T extends TransactionOrVersionedTransaction<this["supportedTransactionVersions"]>,
  >(transactions: T[]): Promise<T[]> {
    if (!this._wallet) throw new WalletNotConnectedError();
    if (this._wallet.signAllTransactions) {
      return (await this._wallet.signAllTransactions(
        transactions as (Transaction | VersionedTransaction)[]
      )) as T[];
    }
    const out: T[] = [];
    for (const tx of transactions) {
      out.push(await this.signTransaction(tx));
    }
    return out;
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    if (!this._wallet?.signMessage) throw new WalletNotConnectedError();
    try {
      const res = await this._wallet.signMessage(message);
      return res instanceof Uint8Array ? res : res.signature;
    } catch (err) {
      const error = new WalletSignMessageError(
        err instanceof Error ? err.message : "MetaMask failed to sign message.",
        err
      );
      this.emit("error", error);
      throw error;
    }
  }
}
