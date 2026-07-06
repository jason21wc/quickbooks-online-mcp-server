import { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/**
 * Derive MCP behaviour hints from the tool name so a safety-conscious client can
 * distinguish a read from a write from a destructive op — e.g. prompt for
 * confirmation before a delete (governance EC7: voids/deletes are human-review
 * operations). Centralised so every tool is annotated consistently rather than
 * relying on 140 hand-authored annotation blocks.
 *
 * QBO uses a full-POST update model, so updates are idempotent (re-sending the
 * same payload yields the same state); creates are NOT (a retry duplicates the
 * record — the double-billing risk), so idempotentHint:false is a real signal.
 */
export function annotationsFor(name: string): ToolAnnotations {
  const verb = name.split(/[_-]/)[0];
  switch (verb) {
    case "get":
    case "search":
    case "read":
      return { readOnlyHint: true };
    case "delete":
      return { readOnlyHint: false, destructiveHint: true, idempotentHint: true };
    case "update":
      return { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
    case "create":
    default:
      return { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
  }
}
