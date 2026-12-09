import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditEvent, JobEvidence, ProofResult, Verdict } from "@/services/types";

export interface StoredJobMetadata {
  key: string;
  title?: string;
  description?: string;
  clauses?: string[];
  clientName?: string;
  providerName?: string;
  evidence?: Partial<JobEvidence>;
  appealReason?: string;
  appealSupplementalOutput?: string;
  appealPostedBy?: "client" | "provider";
  rulingReason?: string;
  proofResult?: ProofResult;
  verdicts?: Verdict[];
  extraEvents?: AuditEvent[];
  updatedAt: number;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "evidence-store.json");

type StoreShape = Record<string, StoredJobMetadata>;

let writeQueue = Promise.resolve();

async function readStore(): Promise<StoreShape> {
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as StoreShape) : {};
  } catch {
    return {};
  }
}

async function writeStore(store: StoreShape): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

export async function getJobMetadata(key: string): Promise<StoredJobMetadata | null> {
  const store = await readStore();
  return store[key] ?? null;
}

export async function listJobMetadata(prefix?: string): Promise<StoreShape> {
  const store = await readStore();
  if (!prefix) return store;
  const filtered: StoreShape = {};
  for (const [k, v] of Object.entries(store)) {
    if (k.startsWith(prefix)) filtered[k] = v;
  }
  return filtered;
}

export async function upsertJobMetadata(
  key: string,
  patch: Partial<Omit<StoredJobMetadata, "key">>
): Promise<StoredJobMetadata> {
  let result!: StoredJobMetadata;
  writeQueue = writeQueue.then(async () => {
    const store = await readStore();
    const prev = store[key] ?? { key, updatedAt: Date.now() };
    const mergedEvidence =
      patch.evidence || prev.evidence
        ? { ...(prev.evidence ?? {}), ...(patch.evidence ?? {}) }
        : undefined;
    const mergedVerdicts =
      patch.verdicts !== undefined ? patch.verdicts : prev.verdicts;
    const mergedEvents =
      patch.extraEvents !== undefined
        ? [...(prev.extraEvents ?? []), ...patch.extraEvents].slice(-40)
        : prev.extraEvents;

    const next: StoredJobMetadata = {
      ...prev,
      ...patch,
      key,
      evidence: mergedEvidence,
      verdicts: mergedVerdicts,
      extraEvents: mergedEvents,
      updatedAt: Date.now(),
    };
    store[key] = next;
    await writeStore(store);
    result = next;
  });
  await writeQueue;
  return result;
}
