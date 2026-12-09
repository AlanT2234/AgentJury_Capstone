export type Lane = "A_OBJECTIVE" | "B_SUBJECTIVE";

export type Status = "Created" | "Funded" | "Delivered" | "Disputed" | "Revealing" | "Settled";

export type Outcome = "PayProvider" | "RefundClient" | "Split";

export type PartyKind = "human" | "company" | "agent";

export type DemoRole = "client" | "provider" | "arbiter" | "observer";

export type ProofStatus = "none" | "submitted" | "verified";

export type ProofResult = "Passed" | "Failed";

export type VerdictState = "waiting" | "sealed" | "revealed" | "no_reveal";

export type AuditEventType =
  | "JobCreated"
  | "Funded"
  | "Delivered"
  | "Approved"
  | "Disputed"
  | "VoteCommitted"
  | "VoteRevealed"
  | "JurorVerdictLogged"
  | "RoundFinalized"
  | "Appealed"
  | "ArbiterRuled"
  | "Settled";

export interface Party {
  name: string;
  kind: PartyKind;
  address: string;
}

export interface AppealBondInfo {
  amount: bigint;
  postedBy: "client" | "provider";
  round: number;
  status: "locked" | "refunded" | "forfeited";
  reason?: string;
  supplementalTestOutput?: string;
  baselineRuling?: Outcome;
}

export interface JobEvidence {
  deliverableSummary: string;
  deliverableContent?: string;
  artifactUri?: string;
  testOutput: string;
  clientStatement: string;
  providerStatement: string;
}

export interface Job {
  id: string;
  title: string;
  description: string;
  lane: Lane;
  status: Status;
  /**
   * 0 = pre-dispute, 1 = Round 1 (3 jurors), 2 = Round 2 (5 jurors), 3 = Human Arbiter
   */
  round: number;
  client: Party;
  provider: Party;
  arbiterAddress: string;
  arbiterName: string;
  /** USDC amount in base units (6 decimals, e.g. 1_000_000n = 1.00 USDC) */
  amount: bigint;
  clauses: string[];
  createdAt: number;
  updatedAt: number;
  deliverBy: number;
  reviewWindowSeconds: number;
  reviewWindowEnds: number;
  proofWindowEnds?: number;
  appealWindowEnds?: number;
  deliverableHash?: string;
  /** Lane A fields */
  labelsCommitment?: string;
  predictionsCommitment?: string;
  thresholdBps?: number;
  testSetSize?: number;
  proofStatus: ProofStatus;
  proofResult?: ProofResult;
  /** Outcome / appeal */
  ruling?: Outcome;
  rulingReason?: string;
  appealBond?: AppealBondInfo;
  evidence: JobEvidence;
  /** Verdicts for Lane B rounds */
  verdicts: Verdict[];
}

export interface Verdict {
  jurorId: string;
  vendor: string;
  model: string;
  version: string;
  round: number;
  state: VerdictState;
  commitment?: string;
  outcome?: Outcome;
  confidence?: number;
  citedClauses?: number[];
  rationale?: string;
  promptHash?: string;
  outputHash?: string;
}

export interface AuditEvent {
  id: string;
  jobId: string;
  type: AuditEventType;
  timestamp: number;
  txHash: string;
  actor?: string;
  details: string;
}

export interface CreateJobInput {
  title: string;
  description: string;
  lane: Lane;
  client: Party;
  provider: Party;
  amount: bigint;
  deliverBy: number;
  reviewWindowSeconds: number;
  clauses: string[];
  thresholdBps?: number;
  labelsCommitment?: string;
}

export interface SubmitProofInput {
  predictionsCommitment: string;
  passed: boolean;
  proofHex?: string;
  publicInputs?: string[];
}

export interface DeliverInput {
  deliverableHash: string;
  deliverableSummary: string;
  deliverableContent?: string;
  artifactUri?: string;
  testOutput?: string;
  providerStatement?: string;
}
