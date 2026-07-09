# qb-mcp — Review Backlog

Findings from the multi-agent review (2026-07-02), **recalibrated to the actual use profile**:
single-operator tool for **the operator's own company books**, git used only as
personal backup, **not published** to others, and **about to begin real WRITE operations**.

That profile sets the priority rule for everything below:

> **Nothing may silently corrupt a write or silently return a wrong number.**
> Erroring loudly is safe. Lying quietly is not.

Because the tool is single-user and unpublished, the whole class of packaging / multi-tenant /
publishing / LAN-attack / docs-for-others findings is deliberately deprioritized (see P3).

Severity: **P0** blocks/accompanies real writes · **P1** correctness bug · **P2** reliability & quality ·
**P3** deprioritized for this profile · **S** strategic/structural.
Status: `[x]` done this session · `[ ]` open · `[?]` needs your decision.

---

## ✅ Done this session (verified: build clean, 405 tests pass, 100% coverage gate green, lint runs)

- [x] **P1 — Search filters silently dropped when mixed with pagination keys.**
  `src/helpers/build-quickbooks-search-criteria.ts`. `{ CustomerRef:"123", limit:10 }` used to drop
  `CustomerRef` and return all customers' records as if filtered. Now carries plain field filters
  through. Regression tests added.
- [x] **P1 — `delete_vendor` failed on every call** (called a nonexistent `deleteVendor`).
  `src/handlers/delete-quickbooks-vendor.handler.ts` now mirrors the customer handler:
  guard + deactivate via `updateVendor({Active:false})`. Removed the fabricated
  `deleteVendor`/`deleteCustomer` decls from `src/types/node-quickbooks.d.ts` (they were how a call
  to a nonexistent method passed the compiler). Tests rewritten to exercise the real deactivation path.
- [x] **P0 — `delete_invoice` silently voided on transient delete error.**
  `src/handlers/delete-quickbooks-invoice.handler.ts` — removed the silent void-substitution; a failed
  hard-delete now returns the error. **See `[?]` decision below on delete-vs-void policy.**
- [x] **P2 — `get_balance_sheet` advertised a `start_date` the handler ignores.**
  `src/tools/get-balance-sheet.tool.ts` — removed; a balance sheet is an as-of snapshot.
- [x] **P2 — `npm run lint` was completely broken** (no ESLint 9 flat config). Added `eslint.config.js`.
  Now runs: 0 errors, 23 warnings (unused `ToolParams` type aliases + one unused import).
- [x] **P2 — 100% coverage gate was failing** (`npm test` exited 1 from two recent merges).
  Added tests for `create-quickbooks-bill.handler.ts` (lines 19/28) and
  `update-quickbooks-time-activity.handler.ts` (line 24, the `item_ref` branch). Gate green again.

---

## ✅ Done in the P0 write-safety batch (2026-07-03 — verified: build clean, 423 tests pass, 100% gate green, lint clean)

- [x] **`isError: true` on all 140 tools.** Shared `toolError()` helper (`src/helpers/tool-result.ts`)
  applied via a deterministic codemod (140/140, 0 outliers). A failed create/update/delete is now a
  detectable failure, not prose an LLM reads as success. First-ever tool-layer smoke test added.
- [x] **LE2 void-default for `delete_invoice` + `delete_payment`.** Both now VOID by default (audit trail
  preserved); `hard_delete: true` is the explicit permanent-delete escape. Scoped to these two because
  they are the ONLY entities with a real node-quickbooks `void*` method — see the remaining item below.
- [x] **MCP annotations (EC7).** `readOnlyHint`/`destructiveHint`/`idempotentHint` derived centrally from
  the tool-name verb (`src/helpers/tool-annotations.ts`) — one place, all 140 tools. Deletes are now
  flagged destructive so your client can gate them; creates are `idempotentHint:false` (retry-duplicates
  signal).
- [x] **`formatError` passes through the QBO `Fault` code/type** (`src/helpers/format-error.ts`) instead
  of flattening/JSON-dumping — the model can now distinguish retryable (e.g. 5010 stale object) from
  fatal (e.g. 6240 duplicate) errors.

## ✅ Done in the create-idempotency + write-audit batch (2026-07-03 — v1, OFFLINE-verified: build clean, 470 tests, 100% gate green, lint clean; QBO-side NOT yet verified live)

Scoped to `create_invoice` + `create_payment` (the two named double-billing entities); built on a shared
helper so extending to the other creates is mechanical. Design chosen by dogfooding ai-governance
(`acct-method-draft-first-write-pattern`, `coding-method-atomic-operations-over-check-then-act`,
`meta-quality-verification-validation`, LE2/EC7).

- [x] **In-process duplicate guard** (`src/helpers/idempotency.ts`). A byte-identical create within a
  5-min TTL returns a LOUD error instead of silently creating a second record. Reservation is taken
  SYNCHRONOUSLY before the first `await` → race-free in Node (atomic-over-check-then-act). `settle()`
  keeps the slot on success/transport-error (retry = likely dup) but frees it on a QBO `Fault` or
  auth failure (nothing was created → safe retry) — uses the new `hasQboFault()` predicate.
- [x] **Explicit `idempotency_key` → QBO `requestid` passthrough.** Forwarded as the entity `requestId`,
  which node-quickbooks lifts into `?requestid=` (`node_modules/node-quickbooks/index.js:2355`) for
  server-side, cross-process dedup. Validated (≤50 chars, `[A-Za-z0-9._-]`).
- [x] **`dry_run` preview** — build and return the exact QBO payload without writing (draft-first step 1).
- [x] **Append-only write audit log** (`src/helpers/write-audit.ts`). Every create records tool /
  outcome / resulting Id+SyncToken / payload hash / amount to a gitignored JSONL (`logs/qbo-writes.jsonl`,
  override `QBO_WRITE_AUDIT_PATH`). Best-effort — never breaks the write path. This is the durable
  reconstruction/undo record and the safety substrate for careful live testing.
- [x] New tool fields (`idempotency_key`, `allow_duplicate`, `dry_run`) defined once in
  `src/helpers/write-safety-fields.ts` and spread into both create tools.

**Remaining before this is fully trusted / complete:**
- [ ] **Live verification (Draft-First experiment).** `.env` is production and there is NO sandbox, so the
  one thing mocks can't prove — that QBO actually dedups on `requestid` — must be confirmed with a single
  controlled live write on a `ZZ-TEST` customer ($1, `DocNumber: TEST-…`, voided after). Until then treat
  the `requestid` passthrough as unverified.
- [ ] **v2: auto cross-process backstop.** For key-less retries, derive a *time-bucketed* content-hash
  `requestid` (`hash(payload + coarse-time-window)`) so retries survive a process restart without QBO
  silently suppressing a legitimately-repeated invoice. Deferred until the live experiment confirms QBO
  `requestid` behavior.
- [ ] **Extend to the other 12 create tools** (bill, bill-payment, sales-receipt, credit-memo, etc.) via
  the shared helper once the pattern is live-verified.

## ⚠️ Testing blind spot (found 2026-07-03 — CLOSED 2026-07-05)

The `collectCoverageFrom: src/**` 100% gate was **misleading under ts-jest ESM: files no test imports are
invisible (omitted from the report), not counted as 0%.** The "100% green" gate only ever proved the
*tested subset* was 100%. **Closed as a side effect of the schema-strictness test**, which imports all
140 tool files (and transitively the handlers/client), making the full src tree visible: true coverage is
tools 55% lines / 2% functions, handlers 74% / 69%, client 16% lines. `jest.config.js` now carries
path-scoped **ratchet floors** at those measured levels (raise as tests are added, never lower) with the
100% global gate kept for everything else. Untested write paths can no longer hide.

## 📡 Live-testing results (2026-07-05 — first real writes, real books)

Full narrative in `docs/TESTING-HANDOFF.md`; server-rule requirements from the Cowork incident in
`docs/COWORK-HARDENING-RULES.md` (adopted with adjustments — see the P0 items below).

- **PROVEN LIVE:** create_payment end-to-end on two surfaces (Claude Code payment 3236; Cowork payments
  3237/3238) — dry_run fidelity (payloadHash match), audit log, void-and-recreate reversal
  (3237 voided → 3238 correct). Invoice #1976 reopened and re-closed cleanly.
- **ROOT CAUSE FOUND (new P0 below):** all ~140 tool schemas use Zod default `z.object()`, which
  **silently strips unknown keys**. Consequences observed live: `update_payment` ignored `dry_run:true`
  and executed a live write; it silently dropped `deposit_to_account_ref` (unmapped) while reporting
  success. Entire silent-divergence class = one Zod mode, 140 files.
- **Also observed live:** create_payment with deposit account omitted → QBO silently defaulted to
  Undeposited Funds (caller got no signal); date-range search fault confirmed live
  (ValidationFault 4000); audit log has NO coverage for updates/voids/deletes (creates only).

## 🔴 P0 — Write-safety (still open)

- [x] **`.strict()` on every tool schema** — DONE 2026-07-05 (codemod, 140/140). Unknown/unhonored
  params (including `dry_run` on tools without preview support) now error loudly instead of being
  silently stripped and executing. Regression test `tests/unit/tools/schema-strictness.test.ts`
  asserts all 140 schemas reject unknown keys (612 tests green).

- [x] **Shared write-middleware** — DONE 2026-07-05 (646 tests green). Two chokepoints instead of 280
  file edits: `register-tool.ts` (uniform `dry_run` on every mutating tool schema + AsyncLocalStorage
  write-context + preview responses that REPLACE handler success prose) and `write-middleware.ts`
  (Proxy over node-quickbooks: dry_run interception returns the fully-resolved payload without calling
  QBO; omitted safety-field flagging via `SAFETY_FIELDS`; complete audit records). New tools inherit
  all of it by construction. Step one toward the S-series codegen consolidation.

- [x] **Audit-log completeness** — DONE 2026-07-05 via the middleware: update/void/delete now logged
  with best-effort before-snapshot + after-state (LE2 reconstructable; a void records the original it
  offsets). Creates keep their richer handler-level records (middleware skips those two to avoid
  double logging). NOT yet live-verified — first real update/void after restart should be checked
  against `logs/qbo-writes.jsonl`.

- [ ] **`update_payment` field parity or explicit unsupported-field errors** (R3): support
  `deposit_to_account_ref`, `payment_ref_num`, `txn_date` or error when supplied — never silently
  no-op. Mind `sparse:true` semantics; verify field updatability against QBO docs/live.

- [ ] **Extend void-default (LE2) to the other transactional deletes.** node-quickbooks only exposes
  `voidInvoice`/`voidPayment`; sales-receipt, credit-memo, refund-receipt, bill, bill-payment,
  journal-entry, deposit, transfer, purchase, purchase-order, vendor-credit have no void method. True
  LE2 compliance for these means either calling QBO's raw `?operation=void` where the entity supports it,
  or reversing/correcting entries where it doesn't. Needs sandbox verification per entity. Until then
  those `delete_*` tools still hard-delete (now correctly flagged destructive via annotations).

- [~] **Create idempotency & write audit log** — v1 shipped for `create_invoice`/`create_payment`, see the
  create-idempotency + write-audit batch above. Remaining: live-verify the `requestid` passthrough, the v2
  time-bucketed auto-backstop, and extension to the other creates. Audit log still pairs with EC7's
  unbuilt tiered-approval/materiality-threshold routing (only the destructive *hint* ships today).

## 🟠 P1 — Correctness bugs (wrong data / broken features)

- [~] **Date-range search broken in 8 handlers** — the 2026-07-05 helper fix (`c640de3`) was DEAD
  CODE: `build-quickbooks-search-criteria.ts` translated `$gte/$lte/$gt/$lt/$ne` correctly, but none
  of the 8 handlers called it — live re-test post-restart reproduced ValidationFault 4000 unchanged.
  ACTUALLY FIXED in `bfadffd` (2026-07-05 eve): all 8 handlers
  (`search-quickbooks-{payments,time-activities,refund-receipts,credit-memos,purchase-orders,transfers,deposits,sales-receipts}.handler.ts`)
  now route through the helper; 16 handler-level regression tests assert the translated array form is
  what reaches the `find*` call (662 tests green).
  **Remaining: live-verify** with one date-filtered `search_payments` after the NEXT restart (running
  server still loads pre-bfadffd dist). The mock suite cannot validate QBO query semantics — a
  silently-wrong search is worse than an erroring one.
- [ ] **`count:true` builds an invalid query** (`where count = true`).
  `build-quickbooks-search-criteria.ts:102`. And a test asserts the broken shape. Fix: return
  object-form criteria or a dedicated count path; verify against sandbox.
- [ ] **`search_invoices` validation is dead code AND its type check is broken.**
  `src/tools/search-invoices.tool.ts` — Zod `union` with `z.record(z.any())` first shadows the strict
  schema; and `isValidInvoiceValueType` uses `typeof value === "date"` (never true). Decide whether to
  enforce validation; if so, reorder the union and fix the date check.
- [ ] **`update_account` corrupts `ParentRef`** → `"[object Object]"`; re-parenting an account is broken.
  `src/handlers/update-quickbooks-account.handler.ts:19`. Treat `ParentRef` as a ReferenceType.
- [ ] **Inconsistent update contracts.** Some update handlers fetch-and-merge `SyncToken` (invoice/item/
  account); others pass raw payload that throws *synchronously* inside the Promise executor, bypassing
  the error path (customer/bill/vendor/estimate/journal-entry/purchase/bill-payment/employee). Enforce
  `Id`/`SyncToken` in schemas or adopt fetch-and-merge consistently.
- [ ] **`deposit` line `Entity` shape may be wrong** (`{Type, EntityRef:{value}}` vs QBO's ReferenceType).
  `create-quickbooks-deposit.handler.ts:31`. *Suspected* — verify against QBO docs/sandbox.

## 🟡 P2 — Reliability & quality

- [ ] **Dry-run duplicate context for creates (anticipatory, 2026-07-08).** The books have
  out-of-band writers (operator in the QBO web UI, bank feeds); idempotency keys only dedupe the
  AI retrying *itself*, and SyncToken only protects updates — nothing code-level catches an
  AI-vs-human duplicate **create**. Idea: `create_payment` dry_run surfaces the linked invoice's
  current open balance + existing payments so the duplicate is visible at approval time. Process
  mitigation shipped first (fresh-read gate, TESTING-HANDOFF §6 step 5 + audit-log scope contract
  in `write-audit.ts`); build this only if real work shows near-misses.
- [ ] **Add a CI workflow that runs build + test (coverage gate) + lint** on push/PR. There is none today;
  that's how coverage silently regressed and lint silently broke. The repo already has GitHub Actions
  wired, so the hook point exists.
- [ ] **OAuth hardening** (`src/clients/quickbooks-client.ts`): bind callback to `127.0.0.1` (not `::`);
  random `state` (`crypto.randomUUID()`) + verify on callback; idle timeout that closes the server;
  `server.close()` in the error path (currently leaks port 8000 → `EADDRINUSE`); stop `console.log`-ing
  the callback URL (leaks the auth code and corrupts stdio JSON-RPC). Low exploit risk for single-user,
  but cheap and correct.
- [ ] **OAuth first-run concurrency race** (`:75-81`): store the in-flight OAuth promise and return it to
  all callers (same pattern already used for `refreshInFlight`).
- [ ] **Token-expiry buffer** (`:312`): refresh when within ~5 min of expiry, not only after it passes.
- [ ] **Crash instead of swallow.** Module-level `process.on('uncaughtException')` logs and continues,
  keeping a wedged server "alive" to the MCP host. `process.exit(1)` and let the host restart.
- [ ] **Dependencies: 15 vulns (3 critical/6 high).** Do this deliberately with a test afterward (you're
  about to rely on it for writes): `npm audit fix` + `package.json` `overrides` for `axios`/
  `fast-xml-parser`; bump `@modelcontextprotocol/sdk` 1.20 → latest 1.x (in-range, security-relevant).
  Note: stdio transport already neutralizes the scariest SDK advisories (cross-client leak, DNS-rebind).
- [ ] **Doc metrics are wrong** (README/ARCHITECTURE/CHANGELOG): true numbers are **140 tools, 30
  entities, 11 reports, 140 handler files, ~405 tests**. README documents nonexistent tools
  (`get_invoice`/`get_item` are actually `read_invoice`/`read_item`; `get_aged_receivables_detail`
  doesn't exist — the real 11th report is `get_vendor_balance`). ARCHITECTURE.md code samples don't
  match the code. Low urgency for a single-user tool, but the phantom names will mislead you (or your
  agent) later. Best fix: a `docs:metrics` script that generates the counts.
- [ ] **Clean up lint warnings** (23): unused `ToolParams` aliases in ~8 tool files + unused `beforeAll`
  import in `payment.handlers.test.ts`. Trivial; or leave as warnings.
- [ ] **Version identity**: `package.json` 0.0.1 vs server self-report 1.0.0. Derive the server version
  from `package.json`. (Cosmetic for personal use.)

## ⚪ P3 — Deprioritized for this profile (single-user, unpublished, git-backup)

- [ ] `CONTRIBUTING.md` is an unadapted Intuit **Java** template (`pom.xml`, "≥80% coverage"). Irrelevant
  with no external contributors — delete or rewrite whenever.
- [ ] Token-store-vs-npm-packaging contradiction / `bin` publishing story — moot; you run from a git clone.
- [ ] OAuth LAN confused-deputy attack — low risk on your own machine.
- [ ] README quick-start placeholder URL, "based on Intuit's..." framing — nobody else reads it.
- [ ] `src/clients/GETTING_STARTED.md` redundant/stale — fold into README or delete.
- [ ] `docs/plans/2026-01-13-full-api-coverage-design.md` — mark superseded (it's the source of the
  phantom `get_aged_receivables_detail` report name).

## 🧭 S — Strategic / structural (the root causes — decide before adding more entities)

- [ ] **S1 — Codegen vs 280 hand-written files.** Handlers/tools are near-identical boilerplate; git
  history is a stream of one-field, one-entity fixes. Collapse to a generic CRUD/search engine (~5
  files) + per-entity config (ideally generated from Intuit's schemas). This **gates the cost** of every
  P0 above: `isError`, annotations, idempotency, and audit logging become one-place changes instead of
  140. Do this decision *before* the isError sweep if you're inclined to it.
- [ ] **S2 — Contract tests against the QBO sandbox.** The mock-only suite validates field-mapping against
  a mock, not QBO's real contract — which is exactly how `deleteVendor` (nonexistent method) and `$gte`
  (unparseable query) passed "100% coverage." A handful of create/read/update/void-per-entity contract
  tests (recorded as fixtures) de-risk more than the 405 mock tests. Prerequisite for trusting the P1
  query fixes.

---

## Governance / tooling note (dogfooding finding)

The ai-governance MCP server's **S-series safety check is lexical, not semantic**: describing an action
that *protects* secrets ("must not echo secret values") force-triggered `ESCALATE` with an empty
triggered-principles list — a false positive that trains operators to rubber-stamp escalations. Trigger
on planned *handling verbs* (write/transmit/expose a secret), not on the token "secret" appearing in text.
Audit refs: `gov-d3fb66e27c73` (review), `gov-9dec8f2bc98d` (fixes; LE2 correctly caught the
delete-vs-void issue here — the domain layer worked well).
