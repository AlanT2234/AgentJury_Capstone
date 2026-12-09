import { z } from "zod";

export type Lane = "A_OBJECTIVE" | "B_SUBJECTIVE";
export type Outcome = "PayProvider" | "RefundClient" | "Split";

export const OUTCOME_TO_UINT: Record<Outcome, number> = {
  PayProvider: 0,
  RefundClient: 1,
  Split: 2,
};

export const UINT_TO_OUTCOME: Record<number, Outcome> = {
  0: "PayProvider",
  1: "RefundClient",
  2: "Split",
};

export interface RawEvidenceInput {
  jobId: string;
  clauses: string[];
  deliverable: string;
  testOutput: string;
  clientName?: string;
  providerName?: string;
  clientAddress?: string;
  providerAddress?: string;
  clientStatement: string;
  providerStatement: string;
}

export interface RedactedEvidenceBundle {
  jobId: string;
  clauses: Array<{ number: number; text: string }>;
  deliverable: string;
  testOutput: string;
  partyA: {
    roleLabel: "Party A";
    statement: string;
  };
  partyB: {
    roleLabel: "Party B";
    statement: string;
  };
  /** Maps Party A/B back to contract roles for interpretation without exposing identity to the model */
  partyMapping: {
    partyAIs: "client" | "provider";
    partyBIs: "client" | "provider";
  };
}

export const JurorVerdictSchema = z.object({
  outcome: z.enum(["PayProvider", "RefundClient", "Split"]),
  cited_clauses: z.array(z.number().int().positive()),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(10).max(1500),
});

export type JurorVerdict = z.infer<typeof JurorVerdictSchema>;

export interface Juror {
  id: string;
  vendor: string;
  model: string;
  version: string;
  judge(bundle: RedactedEvidenceBundle): Promise<JurorRunOutput>;
}

export interface JurorRunOutput {
  verdict: JurorVerdict;
  promptHash: `0x${string}`;
  outputHash: `0x${string}`;
  rawResponse: string;
  model: string;
  version: string;
  latencyMs: number;
  estimatedCostUsd: number;
}
