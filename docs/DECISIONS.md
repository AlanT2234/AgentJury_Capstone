# AgentJury Architecture Decisions

## 1. Pinned Toolchain Versions
- **Arc Foundry (`arc-forge`, `arc-cast`, `arc-anvil`):** `1.7.1-dev` (commit `3e95efa`)
- **Noir (`nargo`):** `1.0.0` (`noirc 1.0.0+275d3ab`)
- **Barretenberg (`bb`):** `6.0.0` (UltraHonk, `-t evm`)
- **Solidity compiler:** `0.8.28` with optimizer enabled (`runs = 200`)

## 2. Verifier Sizing & Library Linking (Phase 0)
- `bb write_solidity_verifier -t evm` generates `HonkVerifier` with runtime size **17,853 bytes** (6,723 bytes below the 24,576-byte EIP-170 limit), linking `RelationsLib` (8,254 B) and `ZKTranscriptLib` (6,089 B).
- Deployment uses `arc-forge script` so Foundry deploys and links the verifier libraries automatically.
- `bb write_solidity_verifier --optimized` was tested and produced a 257 KB source file; standard `-t evm` was chosen for simplicity and ample size margin.

## 3. Commitment Hash Across Noir & TypeScript
- **Choice:** `SHA-256` (`std::hash::sha256` in Noir and `sha256` in TypeScript / `viem` / Node `crypto`), represented on-chain as `bytes32` (or split/masked into field inputs as required by the verifier ABI).
- **Rationale:** Built into Noir's standard library, Node/viem, and the EVM `0x02` precompile—eliminating cross-language constant/parameter drift vs. Poseidon2 while keeping `N=64` proof generation fast.

## 4. Arc Testnet USDC Precision
- Arc uses native USDC (18 decimals) for gas and exposes the USDC ERC-20 interface at `0x3600000000000000000000000000000000000000` (6 decimals) backed by the same balance.
- `JuryEscrow.sol` performs all escrow deposits, payouts, and 10% appeal bonds strictly through the non-payable ERC-20 interface (`SafeERC20`) to avoid 18-vs-6 decimal double-counting.

## 5. Solana Anchor Program (`solana/`)
- **Two-lane SPL USDC escrow:** `solana/` implements the same state machine (`Open`, `Funded`, `Delivered`, `Disputed`, `Revealing`, `Ruled`, `Appealed`, `Settled`) and 10% appeal bond escalation using Anchor (`anchor-lang` / `anchor-spl` `1.1.2` resolving `1.2.2` against Solana `3.1.10`) and SPL `transfer_checked` (6 decimals).
- **Vote commitments on Solana:** `commit_vote` and `reveal_vote` use SHA-256 (`sha2::Sha256`) over `job_id.to_le_bytes() || [round] || juror_pubkey || [outcome] || salt`, matched off-chain by `computeSolanaVoteCommitment` in `orchestrator/src/chain-solana.ts`.
- **Frontend multi-chain seam:** `web/` adds `@solana/wallet-adapter-react` (`Phantom`, `Solflare`) and `SolanaJobService`, switching dynamically between `Demo Mock`, `Solana Devnet`, and `Solana Localnet` via `useDemoStore.chainMode`.
