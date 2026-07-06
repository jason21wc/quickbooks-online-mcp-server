import { updateQuickbooksCreditMemo } from "../handlers/update-quickbooks-credit-memo.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "update_credit_memo";
const toolDescription = "Update an existing credit memo in QuickBooks Online.";

const toolSchema = z.object({
  id: z.string().min(1).describe("Credit Memo ID"),
  sync_token: z.string().min(1).describe("Sync token for optimistic locking"),
  customer_ref: z.string().optional().describe("Customer ID"),
  private_note: z.string().optional().describe("Private note"),
  doc_number: z.string().optional().describe("Document number"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await updateQuickbooksCreditMemo(params);
  if (response.isError) {
    return toolError(`Error updating credit memo: ${response.error}`);
  }
  return {
    content: [
      { type: "text" as const, text: `Credit memo updated successfully:` },
      { type: "text" as const, text: JSON.stringify(response.result, null, 2) },
    ],
  };
};

export const UpdateCreditMemoTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
