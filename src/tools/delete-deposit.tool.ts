import { deleteQuickbooksDeposit } from "../handlers/delete-quickbooks-deposit.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_deposit";
const toolDescription = "Delete a deposit in QuickBooks Online.";
const toolSchema = z.object({ idOrEntity: z.any() }).strict();

const toolHandler = async (args: any) => {
  const response = await deleteQuickbooksDeposit(args.params.idOrEntity);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Deposit deleted:` }, { type: "text" as const, text: JSON.stringify(response.result) }] };
};

export const DeleteDepositTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
