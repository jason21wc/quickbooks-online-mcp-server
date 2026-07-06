import { searchQuickbooksTerms } from "../handlers/search-quickbooks-terms.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "search_terms";
const toolDescription = "Search for payment terms in QuickBooks Online with optional filters.";
const toolSchema = z.object({
  name: z.string().optional().describe("Filter by term name"),
  active: z.boolean().optional().describe("Filter by active status"),
  limit: z.number().optional().describe("Maximum results to return"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await searchQuickbooksTerms(params);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: `Found ${response.result.length} terms:` }, { type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const SearchTermsTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
