import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  arcLocalChain,
  arcTestnetChain,
  getArcEscrowAddress,
} from "@/services/evm/EvmJobService";
import type { Outcome } from "@/services/types";

// Default Foundry/Anvil accounts #1..#5 (ONLY used for local arc-local chain when EVM_JUROR_PRIVATE_KEYS is unset)
const ANVIL_DEFAULT_JUROR_KEYS: Hex[] = [
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
];

export const EVM_JURY_ESCROW_ABI = parseAbi([
  "function jurors(uint256 index) view returns (address)",
  "function getJob(uint256 jobId) view returns ((address client, address provider, uint256 amount, bytes32 specHash, uint64 deliverBy, uint64 reviewWindow, uint64 deliveredAt, uint64 proofWindow, bytes32 deliverableHash, bytes32 labelsCommitment, bytes32 predictionsCommitment, uint16 thresholdBps, uint8 lane, uint8 status, uint8 round, bytes32 evidenceRoot, uint8 ruling, bool hasRuling, uint64 roundFinalizedAt, uint256 appealBondAmount, address appealBondPayer, uint8 appealBaselineRuling))",
  "function getRoundState(uint256 jobId, uint8 round) view returns ((uint64 commitDeadline, uint64 revealDeadline, uint8 commitCount, uint8 revealCount, uint8[3] votes))",
  "function voteCommitments(uint256 jobId, uint8 round, address juror) view returns (bytes32)",
  "function hasRevealed(uint256 jobId, uint8 round, address juror) view returns (bool)",
  "function commitVote(uint256 jobId, uint8 round, bytes32 commitment)",
  "function revealVote(uint256 jobId, uint8 round, uint8 outcome, bytes32 salt, bytes32 outputHash)",
  "function finalizeRound(uint256 jobId)",
]);

const OUTCOME_UINT: Record<Outcome, number> = {
  PayProvider: 0,
  RefundClient: 1,
  Split: 2,
};

export function computeEvmVoteCommitment(params: {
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
    [params.jobId, params.round, params.juror, OUTCOME_UINT[params.outcome], params.salt]
  );
  return keccak256(encoded);
}

export function deriveEvmDeterministicSalt(privKey: Hex, jobId: bigint, round: number): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "uint256" }, { type: "uint8" }],
      [privKey, jobId, round]
    )
  );
}

export function getEvmClusterClients(cluster: string) {
  const isLocal = cluster === "arc-local";
  const chain = isLocal ? arcLocalChain : arcTestnetChain;
  const escrowAddress = getArcEscrowAddress(chain.id);
  if (escrowAddress === "0x0000000000000000000000000000000000000000") {
    throw new Error(`Arc JuryEscrow address is not configured for ${cluster}.`);
  }

  let keys: Hex[] | null = null;
  if (process.env.EVM_JUROR_PRIVATE_KEYS) {
    keys = JSON.parse(process.env.EVM_JUROR_PRIVATE_KEYS) as Hex[];
  } else if (isLocal) {
    keys = ANVIL_DEFAULT_JUROR_KEYS;
  }
  if (!keys || keys.length < 5) {
    throw new Error(
      `Set EVM_JUROR_PRIVATE_KEYS (JSON array of 5 private keys) for ${cluster} jury execution.`
    );
  }

  const transport = http(chain.rpcUrls.default.http[0]);
  const publicClient = createPublicClient({ chain, transport });
  const jurors = keys.slice(0, 5).map((pk) => {
    const account = privateKeyToAccount(pk);
    return {
      privateKey: pk,
      account,
      walletClient: createWalletClient({ account, chain, transport }),
    };
  });

  return { chain, escrowAddress, publicClient, jurors };
}
