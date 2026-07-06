import { createQuickbooksInvoice } from "../handlers/create-quickbooks-invoice.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { writeSafetyFields, extractCreateOptions } from "../helpers/write-safety-fields.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "create_invoice";
const toolDescription =
  "Create an invoice in QuickBooks Online. Supports idempotency_key (safe retry), dry_run (preview), and allow_duplicate.";

const lineItemSchema = z.object({
  item_ref: z.string().min(1),
  qty: z.number().positive(),
  unit_price: z.number().nonnegative(),
  description: z.string().optional(),
});

const toolSchema = z.object({
  customer_ref: z.string().min(1),
  line_items: z.array(lineItemSchema).min(1),
  doc_number: z.string().optional(),
  txn_date: z.string().optional(),
  ...writeSafetyFields,
}).strict();

const toolHandler = async ({ params }: any) => {
  const { data, options } = extractCreateOptions(params);
  const response = await createQuickbooksInvoice(data as any, options);
  if (response.isError) {
    return toolError(`Error creating invoice: ${response.error}`);
  }
  const heading = options.dryRun
    ? "DRY RUN — no invoice was created. Payload that would be sent to QuickBooks:"
    : "Invoice created successfully:";
  return {
    content: [
      { type: "text" as const, text: heading },
      { type: "text" as const, text: JSON.stringify(response.result, null, 2) },
    ],
  };
};

export const CreateInvoiceTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
}; 