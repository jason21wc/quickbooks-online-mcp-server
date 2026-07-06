import { deleteQuickbooksVendorCredit } from "../handlers/delete-quickbooks-vendor-credit.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_vendor_credit";
const toolDescription = "Delete a vendor credit in QuickBooks Online.";
const toolSchema = z.object({ idOrEntity: z.any() }).strict();

const toolHandler = async (args: any) => {
  const response = await deleteQuickbooksVendorCredit(args.params.idOrEntity);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Vendor credit deleted:` }, { type: "text" as const, text: JSON.stringify(response.result) }] };
};

export const DeleteVendorCreditTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
