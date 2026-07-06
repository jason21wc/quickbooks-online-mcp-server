import { getQuickbooksTaxAgency } from "../handlers/get-quickbooks-tax-agency.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_tax_agency";
const toolDescription = "Retrieve a specific tax agency from QuickBooks Online by ID.";
const toolSchema = z.object({
  id: z.string().min(1).describe("Tax agency ID"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksTaxAgency(params.id);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const GetTaxAgencyTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
