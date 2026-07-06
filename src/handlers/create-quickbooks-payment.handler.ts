import { quickbooksClient } from "../clients/quickbooks-client.js";
import { ToolResponse } from "../types/tool-response.js";
import { CreateOptions } from "../types/create-options.js";
import { formatError, hasQboFault } from "../helpers/format-error.js";
import { reserveCreate, hashPayload } from "../helpers/idempotency.js";
import { recordWrite } from "../helpers/write-audit.js";
import { omittedSafetyFields } from "../helpers/write-safety-fields.js";

export interface CreatePaymentInput {
  customer_ref: string;
  total_amt: number;
  payment_method_ref?: string;
  deposit_to_account_ref?: string;
  txn_date?: string;
  private_note?: string;
  payment_ref_num?: string; // e.g. a check number → QBO PaymentRefNum (max 21 chars)
  line?: Array<{
    amount: number;
    linked_txn: Array<{
      txn_id: string;
      txn_type: string;
    }>;
  }>;
}

export async function createQuickbooksPayment(
  data: CreatePaymentInput,
  options: CreateOptions = {}
): Promise<ToolResponse<any>> {
  const paymentPayload: any = {
    CustomerRef: { value: data.customer_ref },
    TotalAmt: data.total_amt,
  };

  if (data.payment_method_ref) {
    paymentPayload.PaymentMethodRef = { value: data.payment_method_ref };
  }
  if (data.deposit_to_account_ref) {
    paymentPayload.DepositToAccountRef = { value: data.deposit_to_account_ref };
  }
  if (data.txn_date) {
    paymentPayload.TxnDate = data.txn_date;
  }
  if (data.private_note) {
    paymentPayload.PrivateNote = data.private_note;
  }
  if (data.payment_ref_num) {
    paymentPayload.PaymentRefNum = data.payment_ref_num;
  }
  if (data.line) {
    paymentPayload.Line = data.line.map((l) => ({
      Amount: l.amount,
      LinkedTxn: l.linked_txn.map((lt) => ({
        TxnId: lt.txn_id,
        TxnType: lt.txn_type,
      })),
    }));
  }

  const payloadHash = hashPayload(paymentPayload);

  // Safety-relevant refs the caller left out: QBO will silently pick its own
  // default (omitted DepositToAccountRef → Undeposited Funds — the 2026-07-05
  // payment-3237 incident). Surface the omission; never guess the default.
  const omitted = omittedSafetyFields("Payment", paymentPayload);

  // Preview only — build the exact payload, write nothing (draft-first pattern).
  if (options.dryRun) {
    recordWrite({
      tool: "create_payment",
      outcome: "dry_run",
      entityType: "Payment",
      payloadHash,
      idempotencyKey: options.idempotencyKey,
      amount: data.total_amt,
      omittedSafetyFields: omitted.length ? omitted : undefined,
    });
    return {
      result: {
        dry_run: true,
        would_create: paymentPayload,
        ...(omitted.length
          ? {
              WARNING: `Safety-relevant field(s) NOT supplied — QuickBooks will apply its own default: ${omitted.join(", ")}`,
            }
          : {}),
      },
      isError: false,
      error: null,
    };
  }

  // Reserve synchronously before any await so the duplicate guard is race-free.
  const reservation = reserveCreate({
    toolName: "create_payment",
    payload: paymentPayload,
    idempotencyKey: options.idempotencyKey,
    allowDuplicate: options.allowDuplicate,
    ttlMs: options.ttlMs,
  });
  if (reservation.blocked) {
    return { result: null, isError: true, error: reservation.message! };
  }
  if (reservation.requestId) {
    paymentPayload.requestId = reservation.requestId;
  }

  try {
    await quickbooksClient.authenticate();
    const quickbooks = quickbooksClient.getQuickbooks();

    return await new Promise((resolve) => {
      (quickbooks as any).createPayment(paymentPayload, (err: any, created: any) => {
        if (err) {
          // QBO Fault → nothing was created → free the slot for a real retry.
          // Transport error → outcome unknown → keep the slot to block a retry.
          reservation.settle(hasQboFault(err) ? "rejected" : "ambiguous");
          recordWrite({
            tool: "create_payment",
            outcome: "error",
            entityType: "Payment",
            payloadHash,
            idempotencyKey: options.idempotencyKey,
            error: formatError(err),
          });
          resolve({ result: null, isError: true, error: formatError(err) });
        } else {
          reservation.settle("created");
          recordWrite({
            tool: "create_payment",
            outcome: "created",
            entityType: "Payment",
            entityId: created?.Id ?? null,
            syncToken: created?.SyncToken ?? null,
            payloadHash,
            idempotencyKey: options.idempotencyKey,
            amount: created?.TotalAmt ?? null,
            omittedSafetyFields: omitted.length ? omitted : undefined,
          });
          resolve({ result: created, isError: false, error: null });
        }
      });
    });
  } catch (error) {
    // Failed before the request was sent (auth/setup) → nothing created.
    reservation.settle("rejected");
    recordWrite({
      tool: "create_payment",
      outcome: "error",
      entityType: "Payment",
      payloadHash,
      idempotencyKey: options.idempotencyKey,
      error: formatError(error),
    });
    return { result: null, isError: true, error: formatError(error) };
  }
}
