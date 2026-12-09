import { BaseVendorJuror, type RetryableCompletionResult } from "./base.js";
import type { Outcome, RedactedEvidenceBundle } from "../types.js";

export interface MockJurorConfig {
  id?: string;
  vendor?: string;
  model?: string;
  version?: string;
  /** Optional custom handler or deterministic rule-based heuristic */
  respond?: (bundle: RedactedEvidenceBundle, attempt: number) => string;
  fixedOutcome?: Outcome;
}

/**
 * Deterministic MockJuror for unit tests, local arc-anvil runs without API keys,
 * and offline experiment dry runs.
 */
export class MockJuror extends BaseVendorJuror {
  readonly id: string;
  readonly vendor: string;
  readonly model: string;
  readonly version: string;

  private readonly customRespond?: (bundle: RedactedEvidenceBundle, attempt: number) => string;
  private readonly fixedOutcome?: Outcome;
  private activeBundle: RedactedEvidenceBundle | null = null;
  private callCount = 0;

  constructor(config: MockJurorConfig = {}) {
    super({ maxRetries: 2, temperature: 0.0 });
    this.id = config.id ?? "juror-mock";
    this.vendor = config.vendor ?? "MockVendor";
    this.model = config.model ?? "mock-judge-v1";
    this.version = config.version ?? "1.0.0";
    this.customRespond = config.respond;
    this.fixedOutcome = config.fixedOutcome;
  }

  override async judge(bundle: RedactedEvidenceBundle) {
    this.activeBundle = bundle;
    this.callCount = 0;
    return super.judge(bundle);
  }

  protected async complete(
    _systemPrompt: string,
    _userPrompt: string
  ): Promise<RetryableCompletionResult> {
    const attempt = this.callCount++;
    const bundle = this.activeBundle!;
    if (this.customRespond) {
      return {
        rawText: this.customRespond(bundle, attempt),
        estimatedCostUsd: 0.001,
      };
    }

    let outcome: Outcome = this.fixedOutcome ?? "Split";
    if (!this.fixedOutcome) {
      const text = `${bundle.deliverable} ${bundle.testOutput}`.toLowerCase();
      if (text.includes("failed") || text.includes("missing") || text.includes("empty")) {
        outcome = "RefundClient";
      } else if (text.includes("passed") && !text.includes("partial")) {
        outcome = "PayProvider";
      } else {
        outcome = "Split";
      }
    }

    const cited = bundle.clauses.length > 0 ? [1] : [];
    const payload = {
      outcome,
      cited_clauses: cited,
      confidence: 0.82,
      rationale: `Evaluated strictly against ${bundle.clauses.length} numbered clauses in ${bundle.jobId}.`,
    };
    return {
      rawText: JSON.stringify(payload),
      estimatedCostUsd: 0.001,
    };
  }
}
