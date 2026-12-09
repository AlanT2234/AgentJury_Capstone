import { NextResponse } from "next/server";
import {
  fetchMetadataFromIpfs,
  getJobMetadata,
  getJobMetadataByHash,
  listJobMetadata,
  upsertJobMetadata,
  type StoredJobMetadata,
} from "@/lib/evidenceStore";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key");
  const hash = searchParams.get("hash");
  const cid = searchParams.get("cid");
  const prefix = searchParams.get("prefix");

  if (key) {
    const metadata = await getJobMetadata(key);
    return NextResponse.json({ metadata });
  }
  if (hash) {
    const metadata = await getJobMetadataByHash(hash);
    return NextResponse.json({ metadata });
  }
  if (cid) {
    const metadata = await fetchMetadataFromIpfs(cid);
    return NextResponse.json({ metadata });
  }
  const items = await listJobMetadata(prefix || undefined);
  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      key?: string;
      patch?: Partial<Omit<StoredJobMetadata, "key">>;
    };
    if (!body?.key || typeof body.key !== "string") {
      return NextResponse.json({ error: "Missing metadata key." }, { status: 400 });
    }
    const metadata = await upsertJobMetadata(body.key, body.patch ?? {});
    return NextResponse.json({ metadata });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to persist metadata." },
      { status: 500 }
    );
  }
}
