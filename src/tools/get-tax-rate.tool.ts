import { getQuickbooksTaxRate } from "../handlers/get-quickbooks-tax-rate.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_tax_rate";
const toolDescription = "Retrieve a specific tax rate from QuickBooks Online by ID.";
const toolSchema = z.object({
  id: z.string().min(1).describe("Tax rate ID"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksTaxRate(params.id);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const GetTaxRateTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
