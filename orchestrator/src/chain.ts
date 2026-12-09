import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeAbiParameters,
  http,
  keccak256,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { OUTCOME_TO_UINT, type Outcome } from "./types.js";

export const arcTestnet = defineChain({
  id: 5042002,
  name: "Arc Testnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc.testnet.arc.io"] },
  },
});

export const arcAnvil = defineChain({
  id: 31337,
  name: "Arc Anvil",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: {
    default: { http: ["http://127.0.0.1:8545"] },
  },
});

export const JURY_ESCROW_ABI = parseAbi([
  "function jurors(uint256 index) view returns (address)",
  "function getJurors() view returns (address[5])",
  "function nextJobId() view returns (uint256)",
  "function createJob(address provider, uint256 amount, bytes32 specHash, uint64 deliverBy, uint64 reviewWindow, uint64 proofWindow, uint8 lane, bytes32 labelsCommitment, uint16 thresholdBps) returns (uint256)",
  "function fund(uint256 jobId)",
  "function deliver(uint256 jobId, bytes32 deliverableHash, bytes32 predictionsCommitment)",
  "function approve(uint256 jobId)",
  "function autoRelease(uint256 jobId)",
  "function dispute(uint256 jobId, bytes32 evidenceRoot)",
  "function submitCheckProof(uint256 jobId, bytes proof, bytes32[] publicInputs)",
  "function commitVote(uint256 jobId, uint8 round, bytes32 commitment)",
  "function revealVote(uint256 jobId, uint8 round, uint8 outcome, bytes32 salt, bytes32 outputHash)",
  "function finalizeRound(uint256 jobId)",
  "function appeal(uint256 jobId)",
  "function arbiterRule(uint256 jobId, uint8 outcome)",
  "event JobCreated(uint256 indexed jobId, address indexed client, address indexed provider, uint8 lane, uint256 amount)",
]);

export const ERC20_ABI = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
]);

/**
 * Matches Solidity: keccak256(abi.encode(jobId, round, juror, outcome, salt))
 */
export function computeVoteCommitment(params: {
  jobId: bigint;
  round: number;
  juror: Address;
  outcome: Outcome;
  salt: Hex;
}): Hex {
  const encoded = encodeAbiParameters(
    [
      { type: "uint256" },
      { type: "uint8" },
      { type: "address" },
      { type: "uint8" },
      { type: "bytes32" },
    ],
    [params.jobId, params.round, params.juror, OUTCOME_TO_UINT[params.outcome], params.salt]
  );
  return keccak256(encoded);
}

export function createClients(rpcUrl: string, chainId: number, privateKey: Hex) {
  const chain = chainId === 5042002 ? arcTestnet : { ...arcAnvil, id: chainId };
  const account = privateKeyToAccount(privateKey);
  const transport = http(rpcUrl);
  const publicClient = createPublicClient({ chain, transport });
  const walletClient = createWalletClient({ account, chain, transport });
  return { account, publicClient, walletClient };
}
