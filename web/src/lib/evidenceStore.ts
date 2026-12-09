import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditEvent, JobEvidence, ProofResult, Verdict } from "@/services/types";

export interface StoredJobMetadata {
  key: string;
  bundleHash?: string;
  ipfsCid?: string;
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

export function computeBundleSha256(meta: Omit<StoredJobMetadata, "bundleHash" | "ipfsCid">): string {
  const canonical = JSON.stringify({
    title: meta.title ?? "",
    description: meta.description ?? "",
    clauses: meta.clauses ?? [],
    evidence: meta.evidence ?? {},
    appealReason: meta.appealReason ?? "",
    appealSupplementalOutput: meta.appealSupplementalOutput ?? "",
    appealPostedBy: meta.appealPostedBy ?? "",
  });
  return "0x" + createHash("sha256").update(canonical).digest("hex");
}

async function pinMetadataToIpfs(meta: StoredJobMetadata): Promise<string | undefined> {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) return undefined;
  try {
    const res = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        pinataMetadata: { name: `agentjury-${meta.key}` },
        pinataContent: meta,
      }),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { IpfsHash?: string };
    return data.IpfsHash;
  } catch {
    return undefined;
  }
}

export async function fetchMetadataFromIpfs(cid: string): Promise<StoredJobMetadata | null> {
  if (!/^[a-zA-Z0-9]+$/.test(cid)) return null;
  const gateway = (process.env.IPFS_GATEWAY_URL || "https://gateway.pinata.cloud/ipfs").replace(
    /\/+$/,
    ""
  );
  try {
    const res = await fetch(`${gateway}/${cid}`);
    if (!res.ok) return null;
    return (await res.json()) as StoredJobMetadata;
  } catch {
    return null;
  }
}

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

export async function getJobMetadataByHash(hash: string): Promise<StoredJobMetadata | null> {
  const store = await readStore();
  const target = hash.toLowerCase();
  for (const v of Object.values(store)) {
    if (v.bundleHash?.toLowerCase() === target) return v;
  }
  return null;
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

    const draft: StoredJobMetadata = {
      ...prev,
      ...patch,
      key,
      evidence: mergedEvidence,
      verdicts: mergedVerdicts,
      extraEvents: mergedEvents,
      updatedAt: Date.now(),
    };
    draft.bundleHash = computeBundleSha256(draft);
    const cid = await pinMetadataToIpfs(draft);
    if (cid) {
      draft.ipfsCid = cid;
    }

    store[key] = draft;
    await writeStore(store);
    result = draft;
  });
  await writeQueue;
  return result;
}
