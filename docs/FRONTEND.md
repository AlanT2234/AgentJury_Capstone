# AgentJury Frontend — Contract & Service Mapping

This document maps every UI action in `web/` to the `JobService` interface (`web/src/services/JobService.ts`) and its future smart-contract / off-chain orchestrator call.

## Data Source Seam

- `web/src/services/index.ts` reads `NEXT_PUBLIC_DATA_SOURCE`:
  - `"mock"` (default): uses `MockJobService` with 8 seeded scenarios and in-memory state transitions.
  - `"chain"`: stubbed (`NotImplementedServiceError`) until wallet/RPC integration is wired.
- UI components and pages call `jobService` exclusively—never raw RPC, ABI, or LLM APIs.

## UI Action → Future Contract / Orchestrator Mapping

| UI Action | Page / Component | `JobService` Method | Future Contract Function | Who Calls It |
| --- | --- | --- | --- | --- |
| Create escrow job | `/jobs/new` | `createJob(input)` | `EscrowVault.createJob(provider, amount, lane, paramsHash, deliverBy, reviewWindow)` | Client wallet |
| Fund escrow | `/jobs/[id]` (`ActionsPanel`) | `fund(jobId)` | `USDC.approve(...)` + `EscrowVault.fund(jobId)` | Client wallet |
| Deliver work | `/jobs/[id]` (`ActionsPanel`) | `deliver(jobId, input)` | `EscrowVault.deliver(jobId, deliverableHash, predictionsCommitment)` | Provider wallet |
| Approve deliverable | `/jobs/[id]` (`ActionsPanel`) | `approve(jobId)` | `EscrowVault.approve(jobId)` | Client wallet |
| Auto-release (silence) | `/jobs/[id]` (`ActionsPanel`) | `autoRelease(jobId)` | `EscrowVault.autoRelease(jobId)` | Anyone (after `reviewWindowEnds`) |
| Object / Freeze escrow | `/jobs/[id]` (`ActionsPanel`) | `dispute(jobId, reason)` | `EscrowVault.dispute(jobId, statementHash)` | Client wallet |
| Submit ZK proof (Lane A) | `/jobs/[id]` (`ProofTab`, `ActionsPanel`) | `submitProof(jobId, input)` | `EscrowVault.submitProof(jobId, proof, publicInputs)` → `ZKVerifier.verify(...)` | Client wallet |
| Expire proof window (Lane A) | `/jobs/[id]` (`ProofTab`) | `expireProofWindow(jobId)` | `EscrowVault.claimProofTimeout(jobId)` | Provider or Anyone (after `proofWindowEnds`) |
| Commit sealed votes (Lane B) | `/jobs/[id]` (`JuryTab`, `DemoDrawer`) | `runJuryCommit(jobId)` | `JuryCoordinator.commitVote(jobId, round, jurorId, commitment, promptHash)` | **Orchestrator (not users)** |
| Reveal juror votes (Lane B) | `/jobs/[id]` (`JuryTab`, `DemoDrawer`) | `runJuryReveal(jobId)` | `JuryCoordinator.revealVote(jobId, round, jurorId, outcome, salt, outputHash)` | **Orchestrator (not users)** |
| Finalize round | `/jobs/[id]` (`ActionsPanel`) | `finalizeRound(jobId)` | `EscrowVault.finalizeRound(jobId)` | Anyone (after `appealWindowEnds`) |
| Appeal ruling (10% bond) | `/jobs/[id]` (`AppealDialog`) | `appeal(jobId, by)` | `USDC.approve(10%)` + `EscrowVault.appeal(jobId)` | Client or Provider wallet |
| Arbiter ruling (Round 3) | `/arbiter`, `/jobs/[id]` | `arbiterRule(jobId, outcome, reason)` | `EscrowVault.arbiterRule(jobId, outcome, reasonHash)` | Named Human Arbiter wallet |

## Trust & Privacy Notes

1. **Orchestrator (`commitVote` & `revealVote`):** In the MVP, one off-chain orchestrator prompts all multi-vendor AI jurors and submits both `commitVote` and `revealVote` transactions on-chain. Users never call `commitVote` or `revealVote`.
2. **Lane A Privacy:** `ZKVerifier` checks `labelsCommitment`, `predictionsCommitment`, and `thresholdBps` on a fixed 64-sample holdout and emits only `Passed` or `Failed`. The frontend never displays a raw achieved accuracy score.
3. **Lane B Evidence Redaction:** Before sending evidence to AI jurors, the orchestrator strips party names, addresses, and entity kinds (`human` / `company` / `agent`) and relabels them `Party A` and `Party B`.
