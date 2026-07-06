import { updateQuickbooksPurchase } from "../handlers/update-quickbooks-purchase.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

// Define the tool metadata
const toolName = "update_purchase";
const toolDescription = "Update a purchase in QuickBooks Online.";

// Define the expected input schema for updating a purchase
const toolSchema = z.object({
  purchase: z.any(),
}).strict();

type ToolParams = z.infer<typeof toolSchema>;

// Define the tool handler
const toolHandler = async (args: any) => {
  const response = await updateQuickbooksPurchase(args.params.purchase);

  if (response.isError) {
    return toolError(`Error updating purchase: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Purchase updated:` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const UpdatePurchaseTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
}; 