import { type JobService } from "@/services/JobService";
import { mockJobService } from "@/services/mock/MockJobService";
import { SolanaJobService } from "@/services/solana/SolanaJobService";
import { getChainMode, getSolanaWalletSigner } from "@/services/solana/solanaRuntime";
import {
  arcLocalChain,
  arcTestnetChain,
  EvmJobService,
} from "@/services/evm/EvmJobService";
import { getEvmWalletSigner } from "@/services/evm/evmRuntime";

const solanaDevnetService = new SolanaJobService({
  rpcUrl: process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com",
  clusterTag: "solana-devnet",
  getWallet: getSolanaWalletSigner,
});

const solanaTestnetService = new SolanaJobService({
  rpcUrl: process.env.NEXT_PUBLIC_SOLANA_TESTNET_URL || "https://api.testnet.solana.com",
  clusterTag: "solana-testnet",
  getWallet: getSolanaWalletSigner,
});

const solanaLocalnetService = new SolanaJobService({
  rpcUrl: process.env.NEXT_PUBLIC_SOLANA_LOCALNET_URL || "http://127.0.0.1:8899",
  clusterTag: "solana-localnet",
  getWallet: getSolanaWalletSigner,
});

const arcTestnetService = new EvmJobService({
  chain: arcTestnetChain,
  getWallet: getEvmWalletSigner,
});

const arcLocalService = new EvmJobService({
  chain: arcLocalChain,
  getWallet: getEvmWalletSigner,
});

export function getActiveSolanaService(): SolanaJobService | null {
  const mode = getChainMode();
  if (mode === "solana-devnet") return solanaDevnetService;
  if (mode === "solana-testnet") return solanaTestnetService;
  if (mode === "solana-localnet") return solanaLocalnetService;
  return null;
}

function getActiveService(): JobService {
  const mode = getChainMode();
  if (mode === "solana-devnet") return solanaDevnetService;
  if (mode === "solana-testnet") return solanaTestnetService;
  if (mode === "solana-localnet") return solanaLocalnetService;
  if (mode === "arc-testnet") return arcTestnetService;
  if (mode === "arc-local") return arcLocalService;
  return mockJobService;
}

export const jobService: JobService = {
  listJobs: () => getActiveService().listJobs(),
  getJob: (jobId) => getActiveService().getJob(jobId),
  createJob: (input) => getActiveService().createJob(input),
  fund: (jobId) => getActiveService().fund(jobId),
  deliver: (jobId, input) => getActiveService().deliver(jobId, input),
  submitStatement: (jobId, side, statement, testOutput) =>
    getActiveService().submitStatement(jobId, side, statement, testOutput),
  approve: (jobId) => getActiveService().approve(jobId),
  dispute: (jobId, reason) => getActiveService().dispute(jobId, reason),
  submitProof: (jobId, input) => getActiveService().submitProof(jobId, input),
  expireProofWindow: (jobId) => getActiveService().expireProofWindow(jobId),
  autoRelease: (jobId) => getActiveService().autoRelease(jobId),
  runJuryCommit: (jobId) => getActiveService().runJuryCommit(jobId),
  runJuryReveal: (jobId) => getActiveService().runJuryReveal(jobId),
  runJury: (jobId) => getActiveService().runJury(jobId),
  finalizeRound: (jobId) => getActiveService().finalizeRound(jobId),
  appeal: (jobId, by, reason, supplemental) =>
    getActiveService().appeal(jobId, by, reason, supplemental),
  arbiterRule: (jobId, outcome, reason) => getActiveService().arbiterRule(jobId, outcome, reason),
  getAudit: (jobId) => getActiveService().getAudit(jobId),
  subscribe: (jobId, cb) => getActiveService().subscribe(jobId, cb),
  resetDemoData: () => getActiveService().resetDemoData(),
};

export type { JobService };
export * from "@/services/types";
