import { createQuickbooksPurchase } from "../handlers/create-quickbooks-purchase.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

// Define the tool metadata
const toolName = "create_purchase";
const toolDescription = "Create a purchase in QuickBooks Online.";

// Define the expected input schema for creating a purchase
const toolSchema = z.object({
  purchase: z.any(),
}).strict();

type ToolParams = z.infer<typeof toolSchema>;

// Define the tool handler
const toolHandler = async (args: any) => {
  const response = await createQuickbooksPurchase(args.params.purchase);

  if (response.isError) {
    return toolError(`Error creating purchase: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Purchase created:` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const CreatePurchaseTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
}; 