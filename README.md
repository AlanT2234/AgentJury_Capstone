# AgentJury

A hackathon prototype on **Arc Testnet** (`chainId: 5042002`) and **Solana** (`Devnet` / `Localnet`): a two-lane USDC escrow smart contract that settles job disputes for humans, companies, and AI agents.

- **Lane A (Objective jobs):** Client proves with a Noir/Barretenberg zero-knowledge proof whether the provider's committed predictions passed or failed an agreed accuracy threshold on `N = 64` private test samples, without revealing private labels or raw scores.
- **Lane B (Subjective jobs):** A multi-vendor AI jury votes via on-chain commit-reveal (`keccak256(abi.encode(jobId, round, juror, outcome, salt))`) on redacted evidence (`Party A` / `Party B`), with 10% appeal bonds escalating from 3 jurors → 5 jurors → a named human arbiter.

> **Disclaimer:** Testnet prototype only. Not legal advice. No legal force unless both parties opt in. Never commit private keys or API keys; keep secrets in `.env` (see `.env.example`).

---

## Repository Layout

- `contracts/` — Solidity (`JuryEscrow.sol`, `AccuracyVerifier.sol`, `SpikeVerifier.sol`), Arc Foundry (`arc-forge`), unit/fuzz/invariant/ZK-integration tests, and deploy/E2E scripts.
- `solana/` — Anchor (`anchor-lang` / `anchor-spl`) SPL USDC escrow program (`3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW`) with SHA-256 commit-reveal voting, 10% appeal bonds, and `LiteSVM` tests.
- `circuits/spike/` — Phase 0 trivial Noir risk-spike circuit.
- `circuits/accuracy/` — Phase 3 `N = 64` SHA-256 accuracy circuit (`nargo test`, `bb` UltraHonk Solidity verifier).
- `orchestrator/` — TypeScript (`viem`, `zod`, `vitest`) off-chain AI jury orchestrator, vendor adapters (`OpenAI`, `Anthropic`, `Gemini`, `MockJuror`), run logger (`logs/<jobId>/<round>/<juror>.json`), experiment runner, and CLI.
- `experiments/` — 30 synthetic dispute cases (`cases.json`), `results.csv`, and `report.md`.
- `web/` — Next.js App Router frontend prototype (`http://localhost:3000`).
- `docs/` — [DECISIONS.md](docs/DECISIONS.md), [LIMITS.md](docs/LIMITS.md), and [FRONTEND.md](docs/FRONTEND.md).

---

## Pinned Toolchain

- **Arc Foundry (`arc-forge`, `arc-cast`, `arc-anvil`):** `1.7.1-dev`
- **Noir (`nargo`):** `1.0.0`
- **Barretenberg (`bb`):** `6.0.0` (`-t evm`)
- **Solana CLI (`solana`):** `3.1.10` (`Agave`) & **Anchor (`anchor`):** `1.1.2`
- **Node.js:** `v22+`

---

## Setup

1. Copy `.env.example` to `.env` and populate testnet private key / arbiter / optional LLM vendor API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`).
2. Install JS dependencies:
   ```bash
   cd orchestrator && npm install
   cd ../web && npm install
   ```

---

## Running Tests

### 1. Smart Contracts (Arc Foundry)
Run from `contracts/` (in WSL Ubuntu where `arc-forge` is installed):
```bash
cd contracts
arc-forge test -vv
```
Covers unit tests, 256-run fuzzing, 128,000-call stateful invariant (`USDC balance == sum(open jobs)`), and real Noir `N=64` pass/fail proof verification inside `JuryEscrow.submitCheckProof`.

### 2. Noir ZK Circuits
```bash
cd circuits/accuracy
nargo test
bash build_and_prove.sh
```

### 3. Orchestrator (Vitest)
```bash
cd orchestrator
npm run typecheck
npm test
```

### 4. Frontend (`web/`)
```bash
cd web
npm run typecheck && npm run lint && npm test && npm run build
npm run dev
```

Use the header chain selector to switch dynamically between **Arc Demo (Mock)**, **Arc Testnet (MetaMask)**, **Arc Anvil Local (MetaMask)**, **Solana Devnet**, **Solana Testnet**, and **Solana Localnet**:
- Connect **MetaMask** (`window.ethereum` / EIP-6963) on EVM modes (auto-adds/switches to Arc Testnet `5042002` or Arc Anvil `31337`, or binds your address in Demo Mock mode alongside the Demo Wallet fallback).
- Connect **Phantom** or **Solflare** (`@solana/wallet-adapter-react`) on Solana modes.
- Live chain job pages auto-infer your connected wallet's active role (`Client`, `Provider`, `Arbiter`, or `Observer`) and subscribe to real-time account/chain updates.
- Server API routes:
  - `/api/prove` — serves `circuits/accuracy` Noir UltraHonk proof artifacts (and evaluates 64-sample label commitments).
  - `/api/jury` — evaluates redacted disputes using `OpenAI` / `Anthropic` / `Gemini` (with deterministic fallback) and submits commit-reveal transactions for both Solana and Arc EVM.
  - `/api/evidence` — indexes evidence bundles by SHA-256 `bundleHash` (`?hash=...`) and optionally pins/fetches bundles via Pinata IPFS (`PINATA_JWT`, `IPFS_GATEWAY_URL`).
See `web/.env.example` for Arc contract/RPC, EVM/Solana juror keys, Pinata IPFS, and LLM API key overrides.

### 5. Solana Anchor Program (`solana/`)
Run from `solana/` in WSL Ubuntu:
```bash
cd solana
anchor build
anchor test
```
Runs `LiteSVM` tests covering `initialize_config`, owner-gated `update_config`, happy-path SPL USDC release (`approve`), Lane B commit-reveal (`SHA-256`), and 10% appeal bond escalation & refund/settlement. See [LIMITS.md](docs/LIMITS.md) regarding Solana Lane A Groth16/Sunspot verifier status.

---

## End-to-End Flow on `arc-anvil`

Runs a live `arc-anvil --network arc` node, deploys `MockUSDC`, `AccuracyVerifier`, and `JuryEscrow`, and executes:
1. Happy path (`create-job` → `deliver` → `approve`)
2. Lane A pass (`submitCheckProof` with real Noir pass proof → `PayProvider`)
3. Lane A fail (`submitCheckProof` with real Noir fail proof → `RefundClient`)
4. Lane B jury ruling (`run-jury` commit + reveal + `finalizeRound`)
5. Lane B appeal (`appeal` 10% bond) → Round 2 (5 jurors) → appeal → `arbiterRule`

```bash
bash contracts/script/e2e_anvil.sh
```

---

## Reproducing the Experiment (`experiments/`)

Runs all 30 synthetic disputes (`clear_pass`, `clear_fail`, `ambiguous`, `injection_attempt`, `order_framing_swap`) × 3 jurors × 3 reruns (`270` evaluations), writing `experiments/results.csv` and `experiments/report.md`:

```bash
cd orchestrator
# Deterministic offline simulated panel (no API keys required):
npx tsx src/experiment.ts

# Live multi-vendor APIs (requires OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY in .env):
npx tsx src/experiment.ts --live
```

---

## Arc Testnet Deployment (Phase 0 Spike)

Fund your `.env` deployer with Arc Testnet USDC at `https://faucet.circle.com` and run:
```bash
bash contracts/script/spike_testnet.sh
```
