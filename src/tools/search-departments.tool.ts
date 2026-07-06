import { searchQuickbooksDepartments } from "../handlers/search-quickbooks-departments.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "search_departments";
const toolDescription = "Search for departments in QuickBooks Online with optional filters.";
const toolSchema = z.object({
  name: z.string().optional().describe("Filter by department name"),
  active: z.boolean().optional().describe("Filter by active status"),
  limit: z.number().optional().describe("Maximum results to return"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await searchQuickbooksDepartments(params);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Found ${response.result.length} departments:` }, { type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const SearchDepartmentsTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
