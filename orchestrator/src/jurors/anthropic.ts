import { BaseVendorJuror, type RetryableCompletionResult } from "./base.js";

export class AnthropicJuror extends BaseVendorJuror {
  readonly id = "juror-anthropic";
  readonly vendor = "Anthropic";
  readonly model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5-20250929";
  readonly version = "2025-09-29";

  private readonly apiKey: string;

  constructor(apiKey = process.env.ANTHROPIC_API_KEY ?? "") {
    super({ maxRetries: 2, temperature: 0.1 });
    if (!apiKey) {
      throw new Error("ANTHROPIC_API_KEY is required for AnthropicJuror.");
    }
    this.apiKey = apiKey;
  }

  protected async complete(
    systemPrompt: string,
    userPrompt: string
  ): Promise<RetryableCompletionResult> {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 600,
        temperature: this.temperature,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!resp.ok) {
      throw new Error(`Anthropic API error (${resp.status}): ${await resp.text()}`);
    }
    const json = (await resp.json()) as {
      content?: Array<{ type: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const rawText = json.content?.find((c) => c.type === "text")?.text ?? "";
    const inTok = json.usage?.input_tokens ?? 500;
    const outTok = json.usage?.output_tokens ?? 150;
    const estimatedCostUsd = Number(((inTok * 3 + outTok * 15) / 1_000_000).toFixed(6));
    return { rawText, estimatedCostUsd };
  }
}
