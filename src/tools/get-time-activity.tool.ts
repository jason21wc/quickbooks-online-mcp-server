import { getQuickbooksTimeActivity } from "../handlers/get-quickbooks-time-activity.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_time_activity";
const toolDescription = "Get a time activity by ID from QuickBooks Online.";
const toolSchema = z.object({ id: z.string().min(1).describe("Time Activity ID") }).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksTimeActivity(params.id);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Time activity found:` }, { type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const GetTimeActivityTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
