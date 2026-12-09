import { createHash } from "node:crypto";

/**
 * Computes SHA-256 commitment over a fixed 64-element binary vector (0 or 1 per sample)
 * plus a 32-byte salt, matching Noir's std::hash::sha256 byte layout:
 *   input = [64 bytes of 0x00/0x01] || [32-byte salt] (96 bytes total)
 */
export function commitBinaryVectorSha256(
  bits: readonly number[],
  saltBytes: Uint8Array
): `0x${string}` {
  if (bits.length !== 64) {
    throw new Error(`Expected 64 samples, got ${bits.length}`);
  }
  if (saltBytes.length !== 32) {
    throw new Error(`Expected 32-byte salt, got ${saltBytes.length}`);
  }
  const buf = new Uint8Array(96);
  for (let i = 0; i < 64; i++) {
    const v = bits[i];
    if (v !== 0 && v !== 1) {
      throw new Error(`Sample ${i} must be 0 or 1, got ${v}`);
    }
    buf[i] = v;
  }
  buf.set(saltBytes, 64);
  const digest = createHash("sha256").update(buf).digest("hex");
  return `0x${digest}`;
}

export function sha256Hex(input: string | Uint8Array): `0x${string}` {
  const digest = createHash("sha256").update(input).digest("hex");
  return `0x${digest}`;
}
