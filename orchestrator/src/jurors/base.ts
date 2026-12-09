import {
  buildUserPrompt,
  computeOutputHash,
  computePromptHash,
  parseAndValidateVerdict,
  SYSTEM_RUBRIC_PROMPT,
} from "../rubric.js";
import type { Juror, JurorRunOutput, RedactedEvidenceBundle } from "../types.js";

export interface RetryableCompletionResult {
  rawText: string;
  estimatedCostUsd: number;
}

export abstract class BaseVendorJuror implements Juror {
  abstract readonly id: string;
  abstract readonly vendor: string;
  abstract readonly model: string;
  abstract readonly version: string;

  protected readonly maxRetries: number;
  protected readonly temperature: number;

  constructor(options: { maxRetries?: number; temperature?: number } = {}) {
    this.maxRetries = options.maxRetries ?? 2;
    this.temperature = options.temperature ?? 0.1;
  }

  protected abstract complete(
    systemPrompt: string,
    userPrompt: string
  ): Promise<RetryableCompletionResult>;

  async judge(bundle: RedactedEvidenceBundle): Promise<JurorRunOutput> {
    const userPrompt = buildUserPrompt(bundle);
    const promptHash = computePromptHash(SYSTEM_RUBRIC_PROMPT, userPrompt);

    let lastError: unknown;
    const start = Date.now();

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const attemptPrompt =
        attempt === 0
          ? userPrompt
          : `${userPrompt}\n\nPrevious attempt failed JSON validation (${
              lastError instanceof Error ? lastError.message : "invalid schema"
            }). Output ONLY valid JSON matching the exact schema.`;

      try {
        const res = await this.complete(SYSTEM_RUBRIC_PROMPT, attemptPrompt);
        const verdict = parseAndValidateVerdict(res.rawText);
        return {
          verdict,
          promptHash,
          outputHash: computeOutputHash(res.rawText),
          rawResponse: res.rawText,
          model: this.model,
          version: this.version,
          latencyMs: Date.now() - start,
          estimatedCostUsd: res.estimatedCostUsd,
        };
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error(
      `Juror ${this.id} (${this.vendor}/${this.model}) failed after ${
        this.maxRetries + 1
      } attempts: ${lastError instanceof Error ? lastError.message : String(lastError)}`
    );
  }
}
