import { appendFileSync, mkdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Append-only local write audit log. For an LLM-driven accounting system, every
 * write is recorded — tool, outcome, resulting QBO Id/SyncToken, a content hash,
 * and any error — so the action is reconstructable and reversible (find the Id,
 * then void it). This is the durable record that the in-memory idempotency guard
 * is not.
 *
 * SCOPE CONTRACT: this log records writes made THROUGH THIS SERVER, nothing else.
 * The books have other legitimate writers — the operator in the QBO web UI, the
 * official Intuit connector, QBO bank feeds — whose entries are correctly absent
 * here. A QBO object with no entry in this log means "created out-of-band", not
 * "audit failure". QBO's own Audit Log is the source of truth for ALL changes;
 * this file is the accountability record for the AI-driven path only.
 *
 * The file is gitignored: it holds real financial data and `origin` is a public
 * repo. Override the path with QBO_WRITE_AUDIT_PATH.
 *
 * Best-effort by design: an audit failure must NEVER break the actual write path
 * (QBO is the system of record), so write errors are logged to stderr and
 * swallowed rather than thrown.
 */

export type WriteOutcome =
  | "created"
  | "updated"
  | "voided"
  | "deleted"
  | "error"
  | "dry_run";

export interface WriteAuditEntry {
  tool: string;
  outcome: WriteOutcome;
  entityType?: string;
  /** node-quickbooks method that executed (middleware-recorded entries). */
  method?: string;
  entityId?: string | null;
  syncToken?: string | null;
  idempotencyKey?: string;
  payloadHash?: string;
  amount?: number | null;
  /** Safety-relevant fields the caller did NOT supply (QBO applied its own default). */
  omittedSafetyFields?: string[];
  /** Entity state fetched immediately before an update/void/delete (LE2 reconstructability). */
  before?: unknown;
  /** QBO's response after the mutation. */
  after?: unknown;
  error?: string | null;
}

// Injectable clock so tests get deterministic timestamps.
let clock: () => string = () => new Date().toISOString();

// Exported for unit testing the env-override / default-path resolution without
// writing to the real production log file.
export function resolveLogPath(): string {
  return (
    process.env.QBO_WRITE_AUDIT_PATH ||
    path.join(__dirname, "..", "..", "logs", "qbo-writes.jsonl")
  );
}

export function recordWrite(entry: WriteAuditEntry): void {
  const logPath = resolveLogPath();
  try {
    mkdirSync(path.dirname(logPath), { recursive: true });
    appendFileSync(logPath, JSON.stringify({ ts: clock(), ...entry }) + "\n", "utf-8");
  } catch (err) {
    console.error("[qbo-write-audit] failed to record write:", err);
  }
}

// ---- test-only hook ----
export function __setAuditClock(fn: () => string): void {
  clock = fn;
}
