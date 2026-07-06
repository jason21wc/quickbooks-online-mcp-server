import { getQuickbooksAccount } from "../handlers/get-quickbooks-account.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_account";
const toolDescription = "Get a single account by ID from QuickBooks Online.";
const toolSchema = z.object({
  id: z.string().min(1).describe("The QuickBooks Account ID"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksAccount(params.id);

  if (response.isError) {
    return toolError(`Error getting account: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Account found:` },
      { type: "text" as const, text: JSON.stringify(response.result, null, 2) },
    ],
  };
};

export const GetAccountTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
