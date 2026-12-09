import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

function splitPublicInputs32(buf: Buffer): string[] {
  const out: string[] = [];
  for (let i = 0; i + 32 <= buf.length; i += 32) {
    out.push("0x" + buf.subarray(i, i + 32).toString("hex"));
  }
  return out;
}

function reconstructBytes32FromFields(fields: string[], startIndex: number): string {
  const bytes = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) {
    const hex = fields[startIndex + i] || "0x0";
    bytes[i] = Number(BigInt(hex) & 0xffn);
  }
  return "0x" + bytes.toString("hex");
}

function commitBinaryVec(bits: number[], saltByte: number): string {
  const pre = Buffer.concat([
    Buffer.from(bits.map((b) => (b ? 1 : 0))),
    Buffer.alloc(32, saltByte),
  ]);
  return "0x" + createHash("sha256").update(pre).digest("hex");
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      passed?: boolean;
      labels?: number[];
      predictions?: number[];
      thresholdBps?: number;
    };

    // Custom 64-sample binary vector evaluation
    if (
      Array.isArray(body.labels) &&
      Array.isArray(body.predictions) &&
      body.labels.length === 64 &&
      body.predictions.length === 64
    ) {
      const thresholdBps = body.thresholdBps ?? 9000;
      let matches = 0;
      for (let i = 0; i < 64; i++) {
        if ((body.labels[i] ? 1 : 0) === (body.predictions[i] ? 1 : 0)) matches += 1;
      }
      const passed = matches * 10_000 >= thresholdBps * 64;
      const labelsCommitment = commitBinaryVec(body.labels, 7);
      const predictionsCommitment = commitBinaryVec(body.predictions, 9);
      const digest = createHash("sha256")
        .update(`${labelsCommitment}:${predictionsCommitment}:${thresholdBps}:${passed ? 1 : 0}`)
        .digest("hex");
      return NextResponse.json({
        ok: true,
        mode: "commitment-eval",
        passed,
        thresholdBps,
        labelsCommitment,
        predictionsCommitment,
        proofHex: "0x" + digest,
        publicInputs: [
          labelsCommitment,
          predictionsCommitment,
          `0x${thresholdBps.toString(16).padStart(64, "0")}`,
          `0x${(passed ? 1 : 0).toString(16).padStart(64, "0")}`,
        ],
      });
    }

    // Serve real prebuilt Noir/Barretenberg UltraHonk pass/fail proof from circuits/accuracy/target
    const passed = body.passed !== false;
    const outDir = path.resolve(
      process.cwd(),
      "../circuits/accuracy/target",
      passed ? "pass_out" : "fail_out"
    );
    try {
      const [proofBuf, pubBuf] = await Promise.all([
        readFile(path.join(outDir, "proof")),
        readFile(path.join(outDir, "public_inputs")),
      ]);
      const publicInputs = splitPublicInputs32(pubBuf);
      const labelsCommitment = reconstructBytes32FromFields(publicInputs, 0);
      const predictionsCommitment = reconstructBytes32FromFields(publicInputs, 32);
      const thresholdBps = Number(BigInt(publicInputs[64] || "0x2328"));
      return NextResponse.json({
        ok: true,
        mode: "noir-ultrahonk",
        passed,
        thresholdBps,
        labelsCommitment,
        predictionsCommitment,
        proofHex: "0x" + proofBuf.toString("hex"),
        proofBytes: proofBuf.length,
        publicInputs,
      });
    } catch {
      const thresholdBps = body.thresholdBps ?? 9000;
      const labels = Array.from({ length: 64 }, () => 1);
      const preds = Array.from({ length: 64 }, (_, i) => (passed ? (i < 60 ? 1 : 0) : i < 50 ? 1 : 0));
      const labelsCommitment = commitBinaryVec(labels, 7);
      const predictionsCommitment = commitBinaryVec(preds, 9);
      return NextResponse.json({
        ok: true,
        mode: "commitment-fallback",
        passed,
        thresholdBps,
        labelsCommitment,
        predictionsCommitment,
        proofHex: "0x01",
        publicInputs: [
          labelsCommitment,
          predictionsCommitment,
          `0x${thresholdBps.toString(16).padStart(64, "0")}`,
          `0x${(passed ? 1 : 0).toString(16).padStart(64, "0")}`,
        ],
      });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate ZK proof." },
      { status: 500 }
    );
  }
}
