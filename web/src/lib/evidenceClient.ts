import type { StoredJobMetadata } from "@/lib/evidenceStore";
import type { Job } from "@/services/types";

export async function fetchJobMetadata(key: string): Promise<StoredJobMetadata | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch(`/api/evidence?key=${encodeURIComponent(key)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { metadata?: StoredJobMetadata | null };
    return data.metadata ?? null;
  } catch {
    return null;
  }
}

export async function fetchJobMetadataPrefix(
  prefix: string
): Promise<Record<string, StoredJobMetadata>> {
  if (typeof window === "undefined") return {};
  try {
    const res = await fetch(`/api/evidence?prefix=${encodeURIComponent(prefix)}`);
    if (!res.ok) return {};
    const data = (await res.json()) as { items?: Record<string, StoredJobMetadata> };
    return data.items ?? {};
  } catch {
    return {};
  }
}

export async function saveJobMetadata(
  key: string,
  patch: Partial<Omit<StoredJobMetadata, "key">>
): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await fetch("/api/evidence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, patch }),
    });
  } catch {
    // Best-effort off-chain metadata persistence; on-chain tx remains source of truth
  }
}

export async function triggerJuryApi(params: {
  jobId: string;
  cluster: string;
  action: "commit" | "reveal" | "run";
  metaKey: string;
}): Promise<void> {
  const res = await fetch("/api/jury", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Jury execution failed.");
  }
}

export async function generateProofApi(params: {
  passed: boolean;
  thresholdBps?: number;
}): Promise<{
  mode: string;
  proofHex: string;
  publicInputs: string[];
  labelsCommitment: string;
  predictionsCommitment: string;
} | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/api/prove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      mode: string;
      proofHex: string;
      publicInputs: string[];
      labelsCommitment: string;
      predictionsCommitment: string;
    };
  } catch {
    return null;
  }
}

export function hydrateJobWithMetadata(
  job: Job,
  meta: StoredJobMetadata | null | undefined
): Job {
  if (!meta) return job;
  return {
    ...job,
    title: meta.title ?? job.title,
    description: meta.description ?? job.description,
    clauses: meta.clauses && meta.clauses.length > 0 ? meta.clauses : job.clauses,
    client: meta.clientName ? { ...job.client, name: meta.clientName } : job.client,
    provider: meta.providerName ? { ...job.provider, name: meta.providerName } : job.provider,
    evidence: {
      ...job.evidence,
      ...(meta.evidence ?? {}),
    },
    appealBond: job.appealBond
      ? {
          ...job.appealBond,
          reason: meta.appealReason ?? job.appealBond.reason,
          supplementalTestOutput:
            meta.appealSupplementalOutput ?? job.appealBond.supplementalTestOutput,
          postedBy: meta.appealPostedBy ?? job.appealBond.postedBy,
        }
      : undefined,
    rulingReason: meta.rulingReason ?? job.rulingReason,
    proofResult: meta.proofResult ?? job.proofResult,
    verdicts: meta.verdicts && meta.verdicts.length > 0 ? meta.verdicts : job.verdicts,
    updatedAt: Math.max(job.updatedAt, meta.updatedAt || 0),
  };
}
