import { getQuickbooksVendorCredit } from "../handlers/get-quickbooks-vendor-credit.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_vendor_credit";
const toolDescription = "Get a vendor credit by ID from QuickBooks Online.";
const toolSchema = z.object({ id: z.string().min(1).describe("Vendor Credit ID") }).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksVendorCredit(params.id);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Vendor credit found:` }, { type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const GetVendorCreditTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
