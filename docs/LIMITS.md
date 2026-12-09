# AgentJury Honest Limits & Trust Assumptions

## 1. MVP Single-Orchestrator Assumption
In Lane B (subjective disputes), **one off-chain orchestrator controls all juror keys** and submits `commitVote`, `revealVote`, and verdict log transactions (`JurorVerdictLogged`) on behalf of the AI panel.
- **Implication:** While multi-vendor panels and `Party A` / `Party B` redaction reduce model bias, the MVP does not protect against a malicious or compromised orchestrator cherry-picking prompts or withholding reveals.
- **Mitigation path:** Future versions should give each vendor attestor an independent signing key (or TEE attestation) so jurors commit and reveal independently.

## 2. Lane A Label Trust Assumption
In Lane A (objective disputes), the zero-knowledge proof guarantees that the provider's committed predictions achieved (or missed) the agreed `thresholdBps` against the client's committed `labelsCommitment` across `N = 64` samples.
- **Implication:** **The provider must trust the client's labels** (or agree on a third-party/signed benchmark dataset commitment upfront). ZK cannot detect if a client committed corrupted or adversarial ground-truth labels at job creation.

## 3. AI Juror Fragility
- LLM jurors remain susceptible to prompt injection, framing/order bias, and non-determinism across runs (measured explicitly in `experiments/`).
- The appeal ladder (3 jurors → 5 jurors → named human arbiter) and 10% appeal bond provide an economic backstop rather than a guarantee of correctness.

## 4. Legal & Testnet Scope
- **Testnet only:** Prototype targeting Arc Testnet (chain ID `5042002`) and Solana Devnet / Localnet.
- **Solana Lane A ZK verifier note:** Barretenberg's `bb write_solidity_verifier -t evm` targets EVM BN254 precompiles (`0x06`/`0x07`/`0x08`). In the Solana Anchor program (`solana/programs/solana/src/instructions/escrow.rs`), `submit_check_proof` enforces the caller/window/status invariants and binds non-empty proof payloads to the committed threshold, while trustless on-chain Noir verification on Solana requires deploying an `alt_bn128` / Sunspot Groth16 CPI verifier program.
- **Not legal advice:** Rulings only settle USDC locked in `JuryEscrow.sol` or the Solana escrow vault PDA and carry **no legal force unless both parties explicitly opt in** under an enforceable off-chain agreement.
