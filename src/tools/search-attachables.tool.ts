import { searchQuickbooksAttachables } from "../handlers/search-quickbooks-attachables.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "search_attachables";
const toolDescription = "Search for attachables in QuickBooks Online with optional filters.";
const toolSchema = z.object({
  file_name: z.string().optional().describe("Filter by file name"),
  content_type: z.string().optional().describe("Filter by content type"),
  limit: z.number().optional().describe("Maximum results to return"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await searchQuickbooksAttachables(params);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Found ${response.result.length} attachables:` }, { type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const SearchAttachablesTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
