import type { ChainMode } from "@/services/solana/solanaRuntime";
import type { DemoRole, Job } from "@/services/types";

export interface ResolvedWalletRole {
  effectiveRole: DemoRole;
  isLiveChain: boolean;
  connectedAddress: string | null;
}

function sameAddress(chainMode: ChainMode, a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  if (chainMode.startsWith("arc-")) {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

export function resolveEffectiveRole(params: {
  chainMode: ChainMode;
  demoRole: DemoRole;
  job: Job | null;
  solanaAddress: string | null;
  evmAddress: string | null;
}): ResolvedWalletRole {
  const { chainMode, demoRole, job, solanaAddress, evmAddress } = params;
  if (chainMode === "mock") {
    return {
      effectiveRole: demoRole,
      isLiveChain: false,
      connectedAddress: null,
    };
  }

  const connectedAddress = chainMode.startsWith("arc-") ? evmAddress : solanaAddress;
  if (!job || !connectedAddress) {
    return {
      effectiveRole: "observer",
      isLiveChain: true,
      connectedAddress,
    };
  }

  if (sameAddress(chainMode, connectedAddress, job.client.address)) {
    return { effectiveRole: "client", isLiveChain: true, connectedAddress };
  }
  if (sameAddress(chainMode, connectedAddress, job.provider.address)) {
    return { effectiveRole: "provider", isLiveChain: true, connectedAddress };
  }
  if (sameAddress(chainMode, connectedAddress, job.arbiterAddress)) {
    return { effectiveRole: "arbiter", isLiveChain: true, connectedAddress };
  }

  // Fallback to observer on live chains (unless arbiter address isn't resolved yet and user picked arbiter for admin tests)
  return {
    effectiveRole: "observer",
    isLiveChain: true,
    connectedAddress,
  };
}
