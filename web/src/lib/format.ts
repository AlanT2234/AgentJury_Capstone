import type { Lane, Outcome, PartyKind, Status } from "@/services/types";

const USDC_DECIMALS = 6;
const USDC_FACTOR = 1_000_000n;

/**
 * Formats USDC base units (6 decimals) into a human-readable string.
 * Example: 2500_000_000n -> "2,500.00 USDC"
 */
export function formatUsdc(units: bigint, includeSymbol = true): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / USDC_FACTOR;
  const frac = abs % USDC_FACTOR;

  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fracPadded = frac.toString().padStart(USDC_DECIMALS, "0");
  // Trim trailing zeros beyond 2 decimal places so whole amounts read cleanly as 2,500.00
  const fracTwo = fracPadded.slice(0, 2);
  const fracRest = fracPadded.slice(2).replace(/0+$/, "");
  const formatted = `${negative ? "-" : ""}${wholeFormatted}.${fracTwo}${fracRest}`;
  return includeSymbol ? `${formatted} USDC` : formatted;
}

/**
 * Parses a decimal USDC string (e.g., "1500.50") into 6-decimal bigint base units.
 */
export function parseUsdc(input: string): bigint | null {
  const trimmed = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) return null;
  const [wholeStr, fracStr = ""] = trimmed.split(".");
  const whole = BigInt(wholeStr) * USDC_FACTOR;
  const frac = BigInt(fracStr.padEnd(USDC_DECIMALS, "0"));
  return whole + frac;
}

/**
 * Shortens a hex hash or address: 0x1234...abcd
 */
export function shortHash(hash?: string, head = 6, tail = 4): string {
  if (!hash) return "—";
  if (hash.length <= head + tail + 3) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

/**
 * Formats a unix timestamp (ms) into a concise relative time string.
 */
export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.round((timestampMs - nowMs) / 1000);
  const absSec = Math.abs(diffSec);

  if (absSec < 60) {
    return diffSec >= 0 ? `in ${absSec}s` : `${absSec}s ago`;
  }
  const absMin = Math.round(absSec / 60);
  if (absMin < 60) {
    return diffSec >= 0 ? `in ${absMin}m` : `${absMin}m ago`;
  }
  const absHr = Math.round(absMin / 60);
  if (absHr < 48) {
    return diffSec >= 0 ? `in ${absHr}h` : `${absHr}h ago`;
  }
  const absDays = Math.round(absHr / 24);
  return diffSec >= 0 ? `in ${absDays}d` : `${absDays}d ago`;
}

/**
 * Formats a remaining countdown in ms into DDd HHh MMm or HH:MM:SS.
 */
export function formatCountdown(
  targetMs: number,
  nowMs = Date.now()
): {
  expired: boolean;
  label: string;
} {
  const remaining = targetMs - nowMs;
  if (remaining <= 0) {
    return { expired: true, label: "Window ended" };
  }
  const totalSec = Math.floor(remaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days > 0) {
    return { expired: false, label: `${days}d ${hours}h ${minutes}m` };
  }
  if (hours > 0) {
    return { expired: false, label: `${hours}h ${minutes}m ${seconds}s` };
  }
  return {
    expired: false,
    label: `${minutes.toString().padStart(2, "0")}m ${seconds.toString().padStart(2, "0")}s`,
  };
}

export function formatDateShort(timestampMs: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(timestampMs));
}

export function formatDateTime(timestampMs: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestampMs));
}

export function formatLaneLabel(lane: Lane): string {
  return lane === "A_OBJECTIVE" ? "Lane A · Objective ZK" : "Lane B · Subjective AI Jury";
}

export function formatOutcomeLabel(outcome: Outcome): string {
  switch (outcome) {
    case "PayProvider":
      return "Pay Provider (100%)";
    case "RefundClient":
      return "Refund Client (100%)";
    case "Split":
      return "Split (50 / 50)";
  }
}

export function formatPartyKind(kind: PartyKind): string {
  switch (kind) {
    case "human":
      return "Human";
    case "company":
      return "Company";
    case "agent":
      return "AI Agent";
  }
}

export function formatStatusLabel(status: Status): string {
  switch (status) {
    case "Created":
      return "Created";
    case "Funded":
      return "Funded";
    case "Delivered":
      return "In Review";
    case "Disputed":
      return "Disputed";
    case "Revealing":
      return "Ruling / Appeal";
    case "Settled":
      return "Settled";
  }
}

/** Deterministic placeholder 32-byte hex hash from a string seed */
export function deterministicHex(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const part = (n: number) => n.toString(16).padStart(8, "0");
  return `0x${part(h1)}${part(h2)}${part(h1 ^ 0xdeadbeef)}${part(h2 ^ 0xcafebabe)}${part(
    (h1 + h2) >>> 0
  )}${part((h1 ^ (h2 << 3)) >>> 0)}${part((h2 ^ (h1 >> 2)) >>> 0)}${part((h1 * 31 + h2) >>> 0)}`;
}
