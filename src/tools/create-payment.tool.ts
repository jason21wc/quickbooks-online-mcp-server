import { createQuickbooksPayment } from "../handlers/create-quickbooks-payment.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { writeSafetyFields, extractCreateOptions } from "../helpers/write-safety-fields.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "create_payment";
const toolDescription =
  "Create a payment (receive money from customer) in QuickBooks Online. Supports idempotency_key (safe retry), dry_run (preview), and allow_duplicate.";

const linkedTxnSchema = z.object({
  txn_id: z.string().describe("Transaction ID to apply payment to"),
  txn_type: z.string().describe("Transaction type (e.g., Invoice)"),
});

const lineSchema = z.object({
  amount: z.number().describe("Amount to apply to this transaction"),
  linked_txn: z.array(linkedTxnSchema).describe("Linked transactions"),
});

const toolSchema = z.object({
  customer_ref: z.string().min(1).describe("Customer ID"),
  total_amt: z.number().positive().describe("Total payment amount"),
  payment_method_ref: z.string().optional().describe("Payment method ID"),
  deposit_to_account_ref: z.string().optional().describe("Account to deposit to"),
  txn_date: z.string().optional().describe("Transaction date (YYYY-MM-DD)"),
  private_note: z.string().optional().describe("Private note"),
  payment_ref_num: z
    .string()
    .max(21)
    .optional()
    .describe("Reference number for the payment, e.g. a check number (max 21 chars)"),
  line: z.array(lineSchema).optional().describe("Line items linking to invoices"),
  ...writeSafetyFields,
}).strict();

const toolHandler = async ({ params }: any) => {
  const { data, options } = extractCreateOptions(params);
  const response = await createQuickbooksPayment(data as any, options);
  if (response.isError) {
    return toolError(`Error creating payment: ${response.error}`);
  }
  const heading = options.dryRun
    ? "DRY RUN — no payment was created. Payload that would be sent to QuickBooks:"
    : "Payment created successfully:";
  return {
    content: [
      { type: "text" as const, text: heading },
      { type: "text" as const, text: JSON.stringify(response.result, null, 2) },
    ],
  };
};

export const CreatePaymentTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
