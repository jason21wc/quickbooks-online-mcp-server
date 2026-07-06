import { z } from "zod";
import { CreateOptions } from "../types/create-options.js";

/**
 * Zod fields every create tool exposes for write-safety, defined once so all
 * create tools stay consistent. Spread into a tool's `z.object({...})` schema.
 */
export const writeSafetyFields = {
  idempotency_key: z
    .string()
    .optional()
    .describe(
      "Stable key making this create idempotent: a retry with the same key will not create a duplicate (forwarded to QuickBooks as requestid). Recommended when retrying after a timeout."
    ),
  allow_duplicate: z
    .boolean()
    .optional()
    .describe(
      "Set true to intentionally create another record with identical content within the duplicate-guard window (bypasses the duplicate check)."
    ),
  dry_run: z
    .boolean()
    .optional()
    .describe(
      "Set true to preview the exact payload that would be sent to QuickBooks WITHOUT creating anything."
    ),
};

/**
 * Safety-relevant reference fields per QBO entity type. When a caller omits one
 * of these on a write, QBO silently applies its own default with real
 * financial-statement impact (e.g. an omitted DepositToAccountRef on a Payment
 * lands in Undeposited Funds — the 2026-07-05 payment-3237 incident). The
 * server cannot know what QBO will pick, so it flags the OMISSION in previews,
 * responses, and audit records rather than predicting the default.
 */
export const SAFETY_FIELDS: Record<string, string[]> = {
  Payment: ["DepositToAccountRef", "PaymentMethodRef"],
  SalesReceipt: ["DepositToAccountRef", "PaymentMethodRef"],
  RefundReceipt: ["DepositToAccountRef", "PaymentMethodRef"],
  Deposit: ["DepositToAccountRef"],
  Purchase: ["AccountRef", "PaymentType"],
};

/**
 * Which safety-relevant fields are missing from an outgoing payload for the
 * given entity type. Empty array when the entity has no safety fields or the
 * payload supplies them all.
 */
export function omittedSafetyFields(entityType: string, payload: unknown): string[] {
  const fields = SAFETY_FIELDS[entityType];
  if (!fields || payload === null || typeof payload !== "object") {
    return [];
  }
  const p = payload as Record<string, unknown>;
  return fields.filter((f) => p[f] === undefined || p[f] === null);
}

/**
 * Split a tool's validated params into the entity data and the CreateOptions,
 * stripping the write-safety control fields from the payload.
 */
export function extractCreateOptions<T extends Record<string, unknown>>(
  params: T
): { data: Omit<T, "idempotency_key" | "allow_duplicate" | "dry_run">; options: CreateOptions } {
  const { idempotency_key, allow_duplicate, dry_run, ...data } = params as Record<string, unknown>;
  return {
    data: data as Omit<T, "idempotency_key" | "allow_duplicate" | "dry_run">,
    options: {
      idempotencyKey: idempotency_key as string | undefined,
      allowDuplicate: allow_duplicate as boolean | undefined,
      dryRun: dry_run as boolean | undefined,
    },
  };
}
