import { quickbooksClient } from "../clients/quickbooks-client.js";
import { ToolResponse } from "../types/tool-response.js";
import { CreateOptions } from "../types/create-options.js";
import { formatError, hasQboFault } from "../helpers/format-error.js";
import { reserveCreate, hashPayload } from "../helpers/idempotency.js";
import { recordWrite } from "../helpers/write-audit.js";

export interface CreateInvoiceInput {
  customer_ref: string; // customer id
  line_items: Array<{
    item_ref: string; // item id
    qty: number;
    unit_price: number;
    description?: string;
  }>;
  doc_number?: string;
  txn_date?: string; // YYYY-MM-DD
}

// Primitive field type map (based on Quickbooks Invoice entity reference docs)
const invoiceFieldTypeMap: Record<string, "string" | "number" | "boolean"> = {
  DocNumber: "string",
  TxnDate: "string",
  PrivateNote: "string",
  GlobalTaxCalculation: "string",
  ApplyTaxAfterDiscount: "boolean",
  TotalAmt: "number",
};

/**
 * Coerce primitive invoice fields to the expected QuickBooks Online types.
 * Exported for direct unit testing of the coercion rules.
 */
export function normalizeInvoiceFields(obj: Record<string, any>): Record<string, any> {
  const normalized: Record<string, any> = { ...obj };
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    const expected = invoiceFieldTypeMap[key];
    if (!expected) continue; // skip if not a primitive field we validate

    switch (expected) {
      case "string":
        normalized[key] = String(value);
        break;
      case "number":
        normalized[key] = typeof value === "number" ? value : Number(value);
        break;
      case "boolean":
        normalized[key] = typeof value === "boolean" ? value : value === "true";
        break;
    }
  }
  return normalized;
}

export async function createQuickbooksInvoice(
  data: CreateInvoiceInput,
  options: CreateOptions = {}
): Promise<ToolResponse<any>> {
  const invoicePayload: any = {
    CustomerRef: { value: data.customer_ref },
    Line: data.line_items.map((l, idx) => ({
      Id: `${idx + 1}`,
      LineNum: idx + 1,
      Description: l.description || undefined,
      Amount: l.qty * l.unit_price,
      DetailType: "SalesItemLineDetail",
      SalesItemLineDetail: {
        ItemRef: { value: l.item_ref },
        Qty: l.qty,
        UnitPrice: l.unit_price,
      },
    })),
    DocNumber: data.doc_number,
    TxnDate: data.txn_date,
  };

  const normalizedPayload = normalizeInvoiceFields(invoicePayload);
  const payloadHash = hashPayload(normalizedPayload);
  const previewAmount = data.line_items.reduce((sum, l) => sum + l.qty * l.unit_price, 0);

  // Preview only — build the exact payload, write nothing (draft-first pattern).
  if (options.dryRun) {
    recordWrite({
      tool: "create_invoice",
      outcome: "dry_run",
      entityType: "Invoice",
      payloadHash,
      idempotencyKey: options.idempotencyKey,
      amount: previewAmount,
    });
    return { result: { dry_run: true, would_create: normalizedPayload }, isError: false, error: null };
  }

  // Reserve synchronously before any await so the duplicate guard is race-free.
  const reservation = reserveCreate({
    toolName: "create_invoice",
    payload: normalizedPayload,
    idempotencyKey: options.idempotencyKey,
    allowDuplicate: options.allowDuplicate,
    ttlMs: options.ttlMs,
  });
  if (reservation.blocked) {
    return { result: null, isError: true, error: reservation.message! };
  }
  if (reservation.requestId) {
    normalizedPayload.requestId = reservation.requestId;
  }

  try {
    await quickbooksClient.authenticate();
    const quickbooks = quickbooksClient.getQuickbooks();

    return await new Promise((resolve) => {
      (quickbooks as any).createInvoice(normalizedPayload, (err: any, created: any) => {
        if (err) {
          // QBO Fault → nothing was created → free the slot for a real retry.
          // Transport error → outcome unknown → keep the slot to block a retry.
          reservation.settle(hasQboFault(err) ? "rejected" : "ambiguous");
          recordWrite({
            tool: "create_invoice",
            outcome: "error",
            entityType: "Invoice",
            payloadHash,
            idempotencyKey: options.idempotencyKey,
            error: formatError(err),
          });
          resolve({ result: null, isError: true, error: formatError(err) });
        } else {
          reservation.settle("created");
          recordWrite({
            tool: "create_invoice",
            outcome: "created",
            entityType: "Invoice",
            entityId: created?.Id ?? null,
            syncToken: created?.SyncToken ?? null,
            payloadHash,
            idempotencyKey: options.idempotencyKey,
            amount: created?.TotalAmt ?? null,
          });
          resolve({ result: created, isError: false, error: null });
        }
      });
    });
  } catch (error) {
    // Failed before the request was sent (auth/setup) → nothing created.
    reservation.settle("rejected");
    recordWrite({
      tool: "create_invoice",
      outcome: "error",
      entityType: "Invoice",
      payloadHash,
      idempotencyKey: options.idempotencyKey,
      error: formatError(error),
    });
    return { result: null, isError: true, error: formatError(error) };
  }
}