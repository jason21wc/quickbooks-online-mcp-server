import { deleteQuickbooksTransfer } from "../handlers/delete-quickbooks-transfer.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_transfer";
const toolDescription = "Delete a transfer in QuickBooks Online.";
const toolSchema = z.object({ idOrEntity: z.any() }).strict();

const toolHandler = async (args: any) => {
  const response = await deleteQuickbooksTransfer(args.params.idOrEntity);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Transfer deleted:` }, { type: "text" as const, text: JSON.stringify(response.result) }] };
};

export const DeleteTransferTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
