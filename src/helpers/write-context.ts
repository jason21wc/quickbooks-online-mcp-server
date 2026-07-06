import { AsyncLocalStorage } from "async_hooks";

/**
 * Per-tool-call context carried from the MCP tool layer down to the
 * node-quickbooks client middleware via AsyncLocalStorage, so write-safety
 * behavior (dry_run interception, audit attribution) works for every tool
 * without threading parameters through 140 handler signatures.
 *
 * `preview` is written by the client middleware when it intercepts a mutating
 * call in dry-run mode; the tool wrapper reads it back to build the response.
 */
export interface WriteContext {
  toolName: string;
  dryRun?: boolean;
  idempotencyKey?: string;
  preview?: {
    method: string;
    entityType: string;
    wouldSend: unknown;
    omittedSafetyFields: string[];
  };
}

const storage = new AsyncLocalStorage<WriteContext>();

export function runWithWriteContext<T>(ctx: WriteContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function getWriteContext(): WriteContext | undefined {
  return storage.getStore();
}
