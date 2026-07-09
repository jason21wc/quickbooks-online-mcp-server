# qb-mcp

**Description:** Hardened fork of Intuit's QuickBooks Online MCP server (140 tools) for
LLM-driven accounting on a single operator's real books. Write-safety is the product:
strict schemas, universal dry_run, append-only mutation audit, void-over-delete.
**Framework:** AI Coding Methods (current version)
**Mode:** Standard

## Session Start

1. Read `SESSION-STATE.md` — current position, quick reference, next actions
2. Read `PROJECT-MEMORY.md` — decisions, constraints, gotchas
3. Read `LEARNING-LOG.md` — active lessons
4. `npm test` — establish the known-good baseline (646 tests, coverage ratchets)
5. Before any live QBO write: read the regimen in `docs/private/TESTING-HANDOFF.md`
   (gitignored — business data) and run one read (`get_company_info`) as auth proof

## Key Commands

- `npm test` — full suite + coverage gate (do NOT use bare `npx jest`; it lacks ESM flags)
- `npm run build` — tsc → `dist/` (server picks it up only after app restart)
- `npm run lint` — ESLint 9 flat config

## Project Structure

- `src/tools/` (140 tool schemas, all `.strict()`) → `src/handlers/` (QBO calls) →
  `src/clients/quickbooks-client.ts` (OAuth + instrumented instance)
- `src/helpers/register-tool.ts` + `src/helpers/write-middleware.ts` — the two write-safety
  chokepoints (uniform dry_run, write context, mutation audit, omission flagging)
- `logs/qbo-writes.jsonl` — append-only write audit (gitignored, real financial data)
- `BACKLOG.md` — prioritized work queue (committed, sanitized)
- `docs/private/` — business-specific operational docs (gitignored, never publish)

## Publication rule

The GitHub fork (`jason21wc/quickbooks-online-mcp-server`) is PUBLIC. Never push the local
`write-safety-hardening` branch (pre-redaction history). Publish only fresh squash commits
of the sanitized tree; Jason runs the push.
