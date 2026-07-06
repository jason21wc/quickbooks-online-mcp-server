import { deleteQuickbooksSalesReceipt } from "../handlers/delete-quickbooks-sales-receipt.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_sales_receipt";
const toolDescription = "Delete (void) a sales receipt in QuickBooks Online.";
const toolSchema = z.object({ idOrEntity: z.any() }).strict();

const toolHandler = async (args: any) => {
  const response = await deleteQuickbooksSalesReceipt(args.params.idOrEntity);
  if (response.isError) {
    return toolError(`Error deleting sales receipt: ${response.error}`);
  }
  return {
    content: [
      { type: "text" as const, text: `Sales receipt deleted:` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const DeleteSalesReceiptTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
