import { updateQuickbooksCustomer } from "../handlers/update-quickbooks-customer.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "update_customer";
const toolDescription = "Update an existing customer in QuickBooks Online.";
const toolSchema = z.object({ customer: z.any() }).strict();

type ToolParams = z.infer<typeof toolSchema>;

const toolHandler = async (args: any) => {
  const response = await updateQuickbooksCustomer(args.params.customer);

  if (response.isError) {
    return toolError(`Error updating customer: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Customer updated:` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const UpdateCustomerTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
}; 