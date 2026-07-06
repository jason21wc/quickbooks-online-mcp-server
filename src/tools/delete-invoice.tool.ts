import { deleteQuickbooksInvoice } from "../handlers/delete-quickbooks-invoice.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_invoice";
const toolDescription =
  "Void an invoice in QuickBooks Online (default — preserves the audit trail per accounting best practice). Set hard_delete=true to permanently delete it instead, which removes it from the ledger and cannot be undone.";
const toolSchema = z.object({
  idOrEntity: z.any(),
  hard_delete: z
    .boolean()
    .optional()
    .describe("If true, permanently delete instead of voiding. Destroys the audit trail."),
}).strict();

const toolHandler = async (args: any) => {
  const hardDelete = args.params.hard_delete === true;
  const response = await deleteQuickbooksInvoice(args.params.idOrEntity, { hardDelete });

  if (response.isError) {
    return toolError(`Error ${hardDelete ? "deleting" : "voiding"} invoice: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Invoice ${hardDelete ? "permanently deleted" : "voided"}:` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const DeleteInvoiceTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
