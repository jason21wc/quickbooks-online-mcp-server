import { getQuickbooksTerm } from "../handlers/get-quickbooks-term.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_term";
const toolDescription = "Retrieve a specific payment term from QuickBooks Online by ID.";
const toolSchema = z.object({
  id: z.string().min(1).describe("Term ID"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksTerm(params.id);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const GetTermTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
