/**
 * Formats an error into a standardized, LLM-legible message.
 *
 * QuickBooks surfaces API failures as a structured `Fault` object (node-quickbooks
 * calls back with the parsed body — see index.js:254 `data[0].Fault`). Flattening
 * that to `.message` or a raw JSON dump throws away the QBO error `code`, which is
 * exactly what a caller needs to tell a retryable failure (e.g. 5010 stale object /
 * optimistic-lock) from a fatal one (e.g. 6240 duplicate name, 610 not found).
 * We extract code + message + detail so the signal survives.
 */

interface QboFaultDetail {
  code?: string | number;
  Message?: string;
  Detail?: string;
  element?: string;
}

function extractQboFault(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const fault = (error as any).Fault ?? (error as any).fault;
  if (!fault) return null;

  const rawErrors = fault.Error ?? fault.error;
  const errors: QboFaultDetail[] = Array.isArray(rawErrors)
    ? rawErrors
    : rawErrors
      ? [rawErrors]
      : [];
  const type = fault.type ? ` type=${fault.type}` : "";

  if (errors.length === 0) return `QBO Fault${type}`;

  const parts = errors.map((e) => {
    const code = e.code != null ? `code ${e.code}` : "";
    const head = [code, e.Message].filter(Boolean).join(": ");
    const detail = e.Detail ? ` — ${e.Detail}` : "";
    return `${head}${detail}`;
  });

  return `QBO Fault${type}: ${parts.join("; ")}`;
}

/**
 * True when an error carries a QuickBooks `Fault` — i.e. the request reached QBO
 * and QBO rejected it (bad ref, duplicate name, validation, not found). This is
 * the signal that the write definitively did NOT happen, as opposed to a
 * transport error (timeout / dropped connection) where the outcome is unknown.
 * The idempotency guard uses this to decide whether a retry is safe (Fault →
 * nothing was created → clear the reservation) or ambiguous (keep it).
 */
export function hasQboFault(error: unknown): boolean {
  return extractQboFault(error) !== null;
}

/**
 * Formats an error into a standardized error message
 * @param error Any error object to format
 * @returns A formatted error message as a string
 */
export function formatError(error: unknown): string {
  const fault = extractQboFault(error);
  if (fault) return fault;

  if (error instanceof Error) {
    return `Error: ${error.message}`;
  } else if (typeof error === "string") {
    return `Error: ${error}`;
  } else {
    return `Unknown error: ${JSON.stringify(error)}`;
  }
}
