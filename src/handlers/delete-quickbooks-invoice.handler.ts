import { quickbooksClient } from "../clients/quickbooks-client.js";
import { ToolResponse } from "../types/tool-response.js";
import { formatError } from "../helpers/format-error.js";

/**
 * "Delete" an invoice in QuickBooks Online.
 *
 * Per governance LE2 (audit-trail immutability), the default is to **void**, not
 * hard-delete: QBO retains the invoice, zeroes it, and marks it Voided, so the
 * transaction history stays reconstructable. A true permanent delete destroys that
 * trail and is only performed when explicitly requested via options.hardDelete.
 */
export async function deleteQuickbooksInvoice(
  idOrEntity: any,
  options?: { hardDelete?: boolean }
): Promise<ToolResponse<any>> {
  try {
    await quickbooksClient.authenticate();
    const quickbooks = quickbooksClient.getQuickbooks();

    return new Promise((resolve) => {
      const done = (err: any, result: any) =>
        err
          ? resolve({ result: null, isError: true, error: formatError(err) })
          : resolve({ result, isError: false, error: null });

      if (options?.hardDelete) {
        // Permanent delete — destroys the audit trail. Only on explicit request.
        (quickbooks as any).deleteInvoice(idOrEntity, done);
      } else {
        // Void preserves the audit trail (node-quickbooks voidInvoice → QBO void op).
        (quickbooks as any).voidInvoice(idOrEntity, done);
      }
    });
  } catch (error) {
    return { result: null, isError: true, error: formatError(error) };
  }
}
