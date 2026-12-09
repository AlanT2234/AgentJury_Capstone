import { BaseVendorJuror, type RetryableCompletionResult } from "./base.js";

export class OpenAIJuror extends BaseVendorJuror {
  readonly id = "juror-openai";
  readonly vendor = "OpenAI";
  readonly model = process.env.OPENAI_MODEL || "gpt-4o-2024-11-20";
  readonly version = "2024-11-20";

  private readonly apiKey: string;

  constructor(apiKey = process.env.OPENAI_API_KEY ?? "") {
    super({ maxRetries: 2, temperature: 0.1 });
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required for OpenAIJuror.");
    }
    this.apiKey = apiKey;
  }

  protected async complete(
    systemPrompt: string,
    userPrompt: string
  ): Promise<RetryableCompletionResult> {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: this.temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!resp.ok) {
      throw new Error(`OpenAI API error (${resp.status}): ${await resp.text()}`);
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const rawText = json.choices?.[0]?.message?.content ?? "";
    const inTok = json.usage?.prompt_tokens ?? 500;
    const outTok = json.usage?.completion_tokens ?? 150;
    const estimatedCostUsd = Number(((inTok * 2.5 + outTok * 10) / 1_000_000).toFixed(6));
    return { rawText, estimatedCostUsd };
  }
}
