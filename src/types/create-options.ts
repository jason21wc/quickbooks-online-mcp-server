/**
 * Options that every create handler accepts for write-safety. Kept in the types
 * directory (excluded from coverage) so the shape is shared without duplication.
 */
export interface CreateOptions {
  /**
   * Caller-supplied idempotency key. Forwarded to QuickBooks as the entity
   * `requestId`, which node-quickbooks lifts into the `?requestid=` query param
   * so QBO deduplicates the create server-side (safe retry after a timeout).
   */
  idempotencyKey?: string;

  /**
   * Bypass the in-process duplicate guard to intentionally create another record
   * with identical content within the guard window.
   */
  allowDuplicate?: boolean;

  /**
   * Build and return the exact QBO payload WITHOUT writing anything (preview).
   */
  dryRun?: boolean;

  /** Override the duplicate-guard TTL in milliseconds (default 5 minutes). */
  ttlMs?: number;
}
