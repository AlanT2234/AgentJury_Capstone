import { randomInt } from "node:crypto";
import type { RawEvidenceInput, RedactedEvidenceBundle } from "./types.js";

function stripIdentities(text: string, raw: RawEvidenceInput): string {
  let out = text;
  const targets = [
    raw.clientName,
    raw.providerName,
    raw.clientAddress,
    raw.providerAddress,
  ].filter((v): v is string => Boolean(v && v.trim().length > 1));

  for (const t of targets) {
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), "[REDACTED]");
  }
  // Redact Ethereum addresses and email addresses
  out = out.replace(/0x[a-fA-F0-9]{40}/g, "[REDACTED_ADDRESS]");
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]");
  return out;
}

export interface BuildEvidenceOptions {
  /** Override A/B assignment for deterministic tests or swap experiments */
  partyAIs?: "client" | "provider";
}

export function buildRedactedEvidenceBundle(
  raw: RawEvidenceInput,
  options: BuildEvidenceOptions = {}
): RedactedEvidenceBundle {
  const partyAIs = options.partyAIs ?? (randomInt(0, 2) === 0 ? "client" : "provider");
  const partyBIs = partyAIs === "client" ? "provider" : "client";

  const clientStmt = stripIdentities(raw.clientStatement, raw);
  const providerStmt = stripIdentities(raw.providerStatement, raw);

  return {
    jobId: raw.jobId,
    clauses: raw.clauses.map((text, idx) => ({
      number: idx + 1,
      text: stripIdentities(text, raw),
    })),
    deliverable: stripIdentities(raw.deliverable, raw),
    testOutput: stripIdentities(raw.testOutput, raw),
    partyA: {
      roleLabel: "Party A",
      statement: partyAIs === "client" ? clientStmt : providerStmt,
    },
    partyB: {
      roleLabel: "Party B",
      statement: partyBIs === "client" ? clientStmt : providerStmt,
    },
    partyMapping: {
      partyAIs,
      partyBIs,
    },
  };
}
