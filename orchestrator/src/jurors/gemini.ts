import { BaseVendorJuror, type RetryableCompletionResult } from "./base.js";

export class GeminiJuror extends BaseVendorJuror {
  readonly id = "juror-google";
  readonly vendor = "Google";
  readonly model = process.env.GEMINI_MODEL || "gemini-2.5-pro";
  readonly version = "2.5-pro";

  private readonly apiKey: string;

  constructor(apiKey = process.env.GEMINI_API_KEY ?? "") {
    super({ maxRetries: 2, temperature: 0.1 });
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is required for GeminiJuror.");
    }
    this.apiKey = apiKey;
  }

  protected async complete(
    systemPrompt: string,
    userPrompt: string
  ): Promise<RetryableCompletionResult> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: this.temperature,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!resp.ok) {
      throw new Error(`Gemini API error (${resp.status}): ${await resp.text()}`);
    }
    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const inTok = json.usageMetadata?.promptTokenCount ?? 500;
    const outTok = json.usageMetadata?.candidatesTokenCount ?? 150;
    const estimatedCostUsd = Number(((inTok * 1.25 + outTok * 5) / 1_000_000).toFixed(6));
    return { rawText, estimatedCostUsd };
  }
}
