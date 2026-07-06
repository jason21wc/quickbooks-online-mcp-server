import { deleteQuickbooksPayment } from "../handlers/delete-quickbooks-payment.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_payment";
const toolDescription =
  "Void a payment in QuickBooks Online (default — preserves the audit trail per accounting best practice). Set hard_delete=true to permanently delete it instead, which cannot be undone.";
const toolSchema = z.object({
  idOrEntity: z.any(),
  hard_delete: z
    .boolean()
    .optional()
    .describe("If true, permanently delete instead of voiding. Destroys the audit trail."),
}).strict();

const toolHandler = async (args: any) => {
  const hardDelete = args.params.hard_delete === true;
  const response = await deleteQuickbooksPayment(args.params.idOrEntity, { hardDelete });

  if (response.isError) {
    return toolError(`Error ${hardDelete ? "deleting" : "voiding"} payment: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Payment ${hardDelete ? "permanently deleted" : "voided"}:` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const DeletePaymentTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
