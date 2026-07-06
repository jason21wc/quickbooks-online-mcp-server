import { deleteQuickbooksEmployee } from "../handlers/delete-quickbooks-employee.handler.js";
import { toolError } from "../helpers/tool-result.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { z } from "zod";

const toolName = "delete_employee";
const toolDescription = "Delete (make inactive) an employee in QuickBooks Online.";
const toolSchema = z.object({ idOrEntity: z.any() }).strict();

const toolHandler = async (args: any) => {
  const response = await deleteQuickbooksEmployee(args.params.idOrEntity);

  if (response.isError) {
    return toolError(`Error deleting employee: ${response.error}`);
  }

  return {
    content: [
      { type: "text" as const, text: `Employee deleted (made inactive):` },
      { type: "text" as const, text: JSON.stringify(response.result) },
    ],
  };
};

export const DeleteEmployeeTool: ToolDefinition<typeof toolSchema> = {
  name: toolName,
  description: toolDescription,
  schema: toolSchema,
  handler: toolHandler,
};
