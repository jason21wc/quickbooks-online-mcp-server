/**
 * Standard MCP tool result builders.
 *
 * Handlers return a ToolResponse; each tool's thin wrapper maps that into MCP
 * content. Error results MUST set `isError: true` — per the MCP spec that is how
 * a client (and an LLM driving it) detects that a tool call failed. Without it, a
 * failed create/update/delete is indistinguishable from success and an agent will
 * happily chain the next step (send the invoice, record the payment) against a
 * result that never happened.
 */
export function toolError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}
