import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ToolDefinition } from "../types/tool-definition.js";
import { annotationsFor } from "./tool-annotations.js";
import { runWithWriteContext, WriteContext } from "./write-context.js";
import { writeSafetyFields } from "./write-safety-fields.js";
import { z } from "zod";

/**
 * Registration is the tool-layer half of the write middleware
 * (docs/COWORK-HARDENING-RULES.md §3). For every mutating tool (identified by
 * the same central verb classification that drives MCP annotations):
 *
 * - The schema is extended with a uniform `dry_run` field, so previewing is a
 *   contract, not per-tool discretion (R1). Tools that already declare
 *   dry_run (the creates) keep their own definition. Schemas stay strict.
 * - The handler runs inside a write context carrying {toolName, dryRun,
 *   idempotencyKey} down to the client middleware via AsyncLocalStorage.
 * - If the client middleware intercepted a dry run, the handler's normal
 *   success prose ("updated successfully") is REPLACED with an unambiguous
 *   preview response — an LLM must never read a preview as a completed write.
 */
export function RegisterTool<T extends z.ZodType<any, any>>(
  server: McpServer,
  toolDefinition: ToolDefinition<T>
) {
  const annotations = annotationsFor(toolDefinition.name);

  let schema: z.ZodType<any, any> = toolDefinition.schema;
  let handler: any = toolDefinition.handler;

  if (annotations.readOnlyHint !== true) {
    const base = toolDefinition.schema as unknown as z.ZodObject<z.ZodRawShape>;
    schema =
      "dry_run" in base.shape ? base : base.extend({ dry_run: writeSafetyFields.dry_run });

    handler = async (args: any, extra: any) => {
      const params = args?.params ?? {};
      const ctx: WriteContext = {
        toolName: toolDefinition.name,
        dryRun: params.dry_run === true,
        idempotencyKey:
          typeof params.idempotency_key === "string" ? params.idempotency_key : undefined,
      };
      return runWithWriteContext(ctx, async () => {
        const result = await toolDefinition.handler(args, extra);
        if (!ctx.preview) {
          return result;
        }
        const { method, entityType, wouldSend, omittedSafetyFields } = ctx.preview;
        const warning = omittedSafetyFields.length
          ? ` WARNING: safety-relevant field(s) NOT supplied — QuickBooks would apply its own default: ${omittedSafetyFields.join(", ")}.`
          : "";
        return {
          content: [
            {
              type: "text" as const,
              text: `DRY RUN — no write was executed by ${toolDefinition.name}. QuickBooks was NOT called.${warning}`,
            },
            {
              type: "text" as const,
              text: JSON.stringify(
                { method, entity_type: entityType, would_send: wouldSend },
                null,
                2
              ),
            },
          ],
        };
      });
    };
  }

  server.tool(
    toolDefinition.name,
    toolDefinition.description,
    { params: schema },
    annotations,
    handler
  );
}
