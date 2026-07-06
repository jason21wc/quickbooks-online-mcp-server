import { getQuickbooksDepartment } from "../handlers/get-quickbooks-department.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "get_department";
const toolDescription = "Retrieve a specific department from QuickBooks Online by ID.";
const toolSchema = z.object({
  id: z.string().min(1).describe("Department ID"),
}).strict();

const toolHandler = async ({ params }: any) => {
  const response = await getQuickbooksDepartment(params.id);
  if (response.isError) return toolError(`Error: ${response.error}`);
  return { content: [{ type: "text" as const, text: JSON.stringify(response.result, null, 2) }] };
};

export const GetDepartmentTool: ToolDefinition<typeof toolSchema> = { name: toolName, description: toolDescription, schema: toolSchema, handler: toolHandler };
