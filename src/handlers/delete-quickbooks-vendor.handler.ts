import { quickbooksClient } from "../clients/quickbooks-client.js";
import { ToolResponse } from "../types/tool-response.js";
import { formatError } from "../helpers/format-error.js";

/**
 * Delete a vendor (makes them inactive) in QuickBooks Online.
 *
 * QuickBooks does not support hard-deleting a vendor, and node-quickbooks exposes
 * no `deleteVendor` method — the previous implementation called a nonexistent
 * function and failed on every invocation. Mirrors the customer handler: use
 * deleteVendor only if a build actually provides it, otherwise deactivate via a
 * sparse update (Active: false) with the vendor's current SyncToken.
 *
 * Accepts either a vendor id or a full vendor entity.
 */
export async function deleteQuickbooksVendor(idOrEntity: any): Promise<ToolResponse<any>> {
  try {
    await quickbooksClient.authenticate();
    const quickbooks = quickbooksClient.getQuickbooks();

    const hasDelete = typeof (quickbooks as any).deleteVendor === "function";

    return new Promise((resolve) => {
      if (hasDelete) {
        (quickbooks as any).deleteVendor(idOrEntity, (err: any, response: any) => {
          if (err) {
            fallbackInactive(err);
          } else {
            resolve({ result: response, isError: false, error: null });
          }
        });
      } else {
        fallbackInactive();
      }

      /**
       * Marks the vendor as inactive via updateVendor.
       */
      function fallbackInactive(originalError?: any) {
        const getEntity = (cb: (vendor: any) => void) => {
          if (typeof idOrEntity === "object" && idOrEntity?.Id) {
            cb(idOrEntity);
          } else {
            (quickbooks as any).getVendor(idOrEntity, (_e: any, vendor: any) => cb(vendor));
          }
        };

        getEntity((vendorEntity) => {
          if (!vendorEntity || !vendorEntity.Id) {
            resolve({
              result: null,
              isError: true,
              error: formatError(originalError || "Unable to retrieve vendor for inactive update"),
            });
            return;
          }

          const inactiveEntity = {
            Id: vendorEntity.Id,
            SyncToken: vendorEntity.SyncToken,
            Active: false,
          };
          (quickbooks as any).updateVendor(inactiveEntity, (err: any, resp: any) => {
            if (err) {
              resolve({ result: null, isError: true, error: formatError(err) });
            } else {
              resolve({ result: resp, isError: false, error: null });
            }
          });
        });
      }
    });
  } catch (error) {
    return {
      result: null,
      isError: true,
      error: formatError(error),
    };
  }
} 