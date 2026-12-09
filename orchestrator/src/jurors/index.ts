import { AnthropicJuror } from "./anthropic.js";
import { GeminiJuror } from "./gemini.js";
import { MockJuror } from "./mock.js";
import { OpenAIJuror } from "./openai.js";
import type { Juror } from "../types.js";

export * from "./base.js";
export * from "./openai.js";
export * from "./anthropic.js";
export * from "./gemini.js";
export * from "./mock.js";

/**
 * Builds the active juror panel from environment keys, falling back to deterministic
 * MockJuror instances when `--mock` or missing API keys are requested for local dev.
 */
export function createJurorPanel(
  panelSize: 3 | 5,
  options: { allowMockFallback?: boolean } = {}
): Juror[] {
  const allowMock = options.allowMockFallback ?? false;

  const makeOpenAI = (): Juror =>
    process.env.OPENAI_API_KEY
      ? new OpenAIJuror()
      : allowMock
        ? new MockJuror({
            id: "juror-openai",
            vendor: "OpenAI (Mock)",
            model: "gpt-4o-2024-11-20",
            version: "mock",
          })
        : new OpenAIJuror();

  const makeAnthropic = (): Juror =>
    process.env.ANTHROPIC_API_KEY
      ? new AnthropicJuror()
      : allowMock
        ? new MockJuror({
            id: "juror-anthropic",
            vendor: "Anthropic (Mock)",
            model: "claude-sonnet-4-5-20250929",
            version: "mock",
          })
        : new AnthropicJuror();

  const makeGemini = (): Juror =>
    process.env.GEMINI_API_KEY
      ? new GeminiJuror()
      : allowMock
        ? new MockJuror({
            id: "juror-google",
            vendor: "Google (Mock)",
            model: "gemini-2.5-pro",
            version: "mock",
          })
        : new GeminiJuror();

  const base3: Juror[] = [makeAnthropic(), makeOpenAI(), makeGemini()];
  if (panelSize === 3) return base3;

  // Round 2 uses 5 jurors (adds 2 secondary panel slots with distinct juror IDs)
  return [
    ...base3,
    new MockJuror({
      id: "juror-mistral-slot",
      vendor: process.env.OPENAI_API_KEY ? "OpenAI-Alt" : "Mistral (Mock)",
      model: "mistral-large-24.11",
      version: "mock",
    }),
    new MockJuror({
      id: "juror-cohere-slot",
      vendor: process.env.GEMINI_API_KEY ? "Google-Alt" : "Cohere (Mock)",
      model: "command-a-03-2025",
      version: "mock",
    }),
  ];
}
