import { createHash } from "crypto";

/**
 * Create-idempotency guard — prevents an LLM/agent from double-creating a record
 * when it retries a create whose response was lost (timeout, dropped connection,
 * server restart). Two layers, weakest-to-strongest:
 *
 *   1. In-process reservation (this module). Keyed by the normalized payload (or
 *      an explicit key), held for a short TTL. A byte-identical create within the
 *      window returns a LOUD duplicate error instead of silently creating a
 *      second record. Race-free within a process because the reservation is taken
 *      SYNCHRONOUSLY, before the caller's first `await` (governance:
 *      atomic-operations-over-check-then-act — no window between check and act in
 *      Node's single thread).
 *
 *   2. QBO-native `requestid` (via `Reservation.requestId`). When the caller
 *      supplies an explicit `idempotency_key`, it is forwarded to QuickBooks,
 *      which deduplicates server-side — the only layer that survives a process
 *      restart. Its cross-process behavior is verified against live QBO, not
 *      mocks, before it is relied upon (governance: verification-validation).
 *
 * State is intentionally in-memory only: it is a retry guard, not a durable
 * ledger — the write audit log is the durable record.
 */

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes — spans a timeout-and-retry
// QBO's requestid is a short token; keep keys conservative and URL-safe.
const KEY_PATTERN = /^[A-Za-z0-9._-]{1,50}$/;

// guardKey -> expiry (epoch ms)
const reservations = new Map<string, number>();

// Injectable clock so tests never depend on real wall-clock time.
let clock: () => number = () => Date.now();

export type CreateOutcome = "created" | "rejected" | "ambiguous";

export interface ReserveArgs {
  toolName: string;
  payload: unknown;
  idempotencyKey?: string;
  allowDuplicate?: boolean;
  ttlMs?: number;
}

export interface Reservation {
  /** When true the caller must abort and return `message` — a likely duplicate. */
  blocked: boolean;
  message?: string;
  /** Forward to QBO as the entity `requestId` (set only for explicit keys). */
  requestId?: string;
  /**
   * Report how the create finished so the guard can keep or release the slot:
   *   - "created"   → keep for the full TTL (a retry would duplicate)
   *   - "ambiguous" → keep (transport error; QBO may or may not have created it)
   *   - "rejected"  → release (QBO refused it, or it was never sent → safe retry)
   */
  settle(outcome: CreateOutcome): void;
}

/** Recursively sort object keys so logically-equal payloads hash identically. */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = canonicalize((value as Record<string, unknown>)[key]);
        return acc;
      }, {});
  }
  return value;
}

/** Stable content hash of a create payload (truncated — collisions are benign). */
export function hashPayload(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(payload)))
    .digest("hex")
    .slice(0, 32);
}

function purgeExpired(nowMs: number): void {
  for (const [key, expiry] of reservations) {
    if (expiry <= nowMs) {
      reservations.delete(key);
    }
  }
}

const noop: Reservation["settle"] = () => {};

export function reserveCreate(args: ReserveArgs): Reservation {
  const ttl = args.ttlMs ?? DEFAULT_TTL_MS;

  if (args.idempotencyKey !== undefined && !KEY_PATTERN.test(args.idempotencyKey)) {
    return {
      blocked: true,
      message:
        "Invalid idempotency_key: must be 1-50 characters of letters, digits, '.', '_' or '-'.",
      settle: noop,
    };
  }

  const nowMs = clock();
  purgeExpired(nowMs);

  const guardKey = `${args.toolName}:${args.idempotencyKey ?? hashPayload(args.payload)}`;

  if (reservations.has(guardKey) && !args.allowDuplicate) {
    const mins = Math.round(ttl / 60000);
    return {
      blocked: true,
      message:
        `Possible duplicate: an identical ${args.toolName} was submitted within the last ${mins} min. ` +
        `If the earlier attempt failed you can retry safely — but it may have succeeded, so check QuickBooks first. ` +
        `To intentionally create another record, pass allow_duplicate:true (or use a distinct doc_number / idempotency_key).`,
      settle: noop,
    };
  }

  // Reserve synchronously — this is the atomic point, before any await.
  reservations.set(guardKey, nowMs + ttl);

  return {
    blocked: false,
    requestId: args.idempotencyKey,
    settle(outcome: CreateOutcome) {
      if (outcome === "rejected") {
        reservations.delete(guardKey);
      }
      // "created" / "ambiguous": leave the reservation to expire at its TTL.
    },
  };
}

// ---- test-only hooks ----
export function __setIdempotencyClock(fn: () => number): void {
  clock = fn;
}
export function __resetIdempotency(): void {
  reservations.clear();
  clock = () => Date.now();
}
