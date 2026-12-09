import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MetaMaskProvider, useMetaMask } from "../MetaMaskProvider";
import { MetaMaskSolanaAdapter } from "../MetaMaskSolanaAdapter";
import { getSolanaEndpoint } from "../SolanaWalletProvider";
import { getEvmWalletSigner, setEvmWalletSigner } from "@/services/evm/evmRuntime";
import { arcTestnetChain, EvmJobService } from "@/services/evm/EvmJobService";

function Probe() {
  const { hasMetaMask, address, chainId, connect, disconnect } = useMetaMask();
  return (
    <div>
      <span data-testid="has-mm">{String(hasMetaMask)}</span>
      <span data-testid="addr">{address ?? "none"}</span>
      <span data-testid="chain">{chainId ?? "none"}</span>
      <button type="button" onClick={() => void connect(5042002)}>
        Connect Arc
      </button>
      <button type="button" onClick={() => void disconnect()}>
        Disconnect
      </button>
    </div>
  );
}

describe("MetaMaskProvider & EvmJobService", () => {
  afterEach(() => {
    cleanup();
    setEvmWalletSigner(null);
    delete (window as unknown as { ethereum?: unknown }).ethereum;
  });

  it("connects via window.ethereum, adds Arc Testnet on 4902, syncs signer, and disconnects", async () => {
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "eth_accounts") return [];
      if (method === "eth_chainId") return "0x4cef52";
      if (method === "eth_requestAccounts") {
        return ["0x1111111111111111111111111111111111111111"];
      }
      if (method === "wallet_switchEthereumChain") {
        const err = new Error("Chain missing") as Error & { code: number };
        err.code = 4902;
        throw err;
      }
      if (method === "wallet_addEthereumChain") return null;
      if (method === "wallet_revokePermissions") return null;
      return null;
    });

    (window as unknown as { ethereum?: unknown }).ethereum = {
      isMetaMask: true,
      request,
    };

    render(
      <MetaMaskProvider>
        <Probe />
      </MetaMaskProvider>
    );

    expect(screen.getByTestId("has-mm").textContent).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Connect Arc" }));

    await waitFor(() => {
      expect(screen.getByTestId("addr").textContent).toBe(
        "0x1111111111111111111111111111111111111111"
      );
    });
    expect(screen.getByTestId("chain").textContent).toBe("5042002");
    expect(getEvmWalletSigner()?.address).toBe("0x1111111111111111111111111111111111111111");
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ method: "wallet_addEthereumChain" })
    );

    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => {
      expect(screen.getByTestId("addr").textContent).toBe("none");
    });
    expect(getEvmWalletSigner()).toBeNull();
  });

  it("requires MetaMask and configured escrow address on EvmJobService", async () => {
    const svc = new EvmJobService({
      chain: arcTestnetChain,
      escrowAddress: "0x2222222222222222222222222222222222222222",
      getWallet: () => null,
    });
    await expect(svc.approve("arc-1")).rejects.toThrow("Connect MetaMask");
  });

  it("exposes MetaMaskSolanaAdapter alongside Phantom and Solflare", () => {
    const adapter = new MetaMaskSolanaAdapter();
    expect(adapter.name).toBe("MetaMask");
    expect(adapter.url).toContain("metamask.io");
    expect(adapter.icon).toContain("data:image/svg+xml");
    expect(getSolanaEndpoint("devnet")).toContain("devnet.solana.com");
    expect(getSolanaEndpoint("testnet")).toContain("testnet.solana.com");
  });
});
