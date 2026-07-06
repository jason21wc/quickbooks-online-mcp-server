import { quickbooksClient } from "../clients/quickbooks-client.js";
import { ToolResponse } from "../types/tool-response.js";
import { formatError } from "../helpers/format-error.js";

/**
 * "Delete" a payment in QuickBooks Online.
 *
 * Per governance LE2 (audit-trail immutability), the default is to **void**, not
 * hard-delete, preserving the transaction record. node-quickbooks `voidPayment`
 * performs a sparse update (void=true) and needs the current SyncToken, so we
 * fetch the payment first to avoid stale-token failures. A true permanent delete
 * is only performed when explicitly requested via options.hardDelete.
 */
export async function deleteQuickbooksPayment(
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
        (quickbooks as any).deletePayment(idOrEntity, done);
        return;
      }

      // Void: fetch the current payment for a fresh SyncToken, then void it.
      const id = typeof idOrEntity === "object" ? idOrEntity?.Id : idOrEntity;
      (quickbooks as any).getPayment(id, (_e: any, pmt: any) => {
        if (!pmt?.Id) {
          resolve({
            result: null,
            isError: true,
            error: formatError("Unable to retrieve payment to void"),
          });
          return;
        }
        (quickbooks as any).voidPayment({ Id: pmt.Id, SyncToken: pmt.SyncToken }, done);
      });
    });
  } catch (error) {
    return { result: null, isError: true, error: formatError(error) };
  }
}
