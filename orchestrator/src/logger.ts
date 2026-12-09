import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { JurorRunOutput } from "./types.js";

export interface JurorRunLogRecord {
  jobId: string;
  round: number;
  jurorId: string;
  vendor: string;
  model: string;
  version: string;
  promptHash: `0x${string}`;
  outputHash: `0x${string}`;
  latencyMs: number;
  estimatedCostUsd: number;
  verdict: JurorRunOutput["verdict"];
  loggedAt: string;
}

export async function writeJurorRunLog(
  baseDir: string,
  jobId: string,
  round: number,
  jurorId: string,
  vendor: string,
  output: JurorRunOutput
): Promise<string> {
  const dir = path.join(baseDir, String(jobId), String(round));
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `${jurorId}.json`);
  const record: JurorRunLogRecord = {
    jobId,
    round,
    jurorId,
    vendor,
    model: output.model,
    version: output.version,
    promptHash: output.promptHash,
    outputHash: output.outputHash,
    latencyMs: output.latencyMs,
    estimatedCostUsd: output.estimatedCostUsd,
    verdict: output.verdict,
    loggedAt: new Date().toISOString(),
  };
  await writeFile(filePath, JSON.stringify(record, null, 2), "utf8");
  return filePath;
}
