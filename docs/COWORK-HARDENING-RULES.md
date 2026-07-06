# quickbooks-mcp — Server-Layer Write-Safety Rules (handoff for Claude Code)

**For:** the `intuit/quickbooks-online-mcp-server` `write-safety-hardening` fork
**From:** Cowork (the operator's accounting agent), 2026-07-05
**Provenance:** live incident on a real customer payment that posted with a silently-defaulted deposit account and had to be corrected via void-and-recreate. Governance audit gov-a401cb241e93.
**Scope of this doc:** rules that belong in the SERVER, enforced structurally, so no calling agent can bypass them. Agent-side conventions (e.g. "copy prior transactions") are explicitly out of scope (see §6).

---

## 1. The one rule (root cause)

Everything below is a corollary of a single invariant:

> **A write tool must never silently do anything other than exactly what the caller requested. If it cannot honor the request as written, it must fail loudly, not proceed.**

Today produced three instances of the same failure class, **silent divergence between requested and executed action**:

1. `create_payment` omitted the deposit account and QBO silently applied a default (Undeposited Funds) with financial-statement impact. No signal to the caller.
2. `update_payment` received `dry_run: true` and **ignored it, executing a live write** (SyncToken 1 to 2). A safety control silently became a no-op.
3. `update_payment` received `deposit_to_account_ref` and **silently dropped it** (unmapped param). The field simply did not apply, with no error.

Symptom-patching each of these separately misses the point. The structural fix is one enforcement layer that makes divergence impossible-to-be-silent (§3), plus the specific rules below.

---

## 2. Rules

Each rule: what to enforce, the failure it prevents, acceptance test, governing principle.

### R1 — Uniform, fail-closed `dry_run` on every mutating tool
Every create/update/void/delete tool accepts `dry_run` and, when true, returns the fully resolved payload **without** calling the QBO write API. If a tool cannot preview, it returns an error, never a live write. `dry_run` support is not per-tool discretion; it is a contract.
- **Prevents:** #2 above (the ignored-preview live write).
- **Acceptance:** for every mutating tool, calling with `dry_run:true` leaves entity state unchanged (SyncToken identical before/after) and returns a response clearly marked as a preview. A tool lacking a real preview path must throw at registration/startup, not at call time.
- **Principle:** meta-quality-verification-validation; coding-method-mcp-compliance-enforcement-patterns.

### R2 — Strict parameter handling; no silent drops
Reject unknown or unhonored parameters with an explicit error naming them. Remove blanket `additionalProperties: true` from write-tool schemas, or pair it with a runtime allowlist so an unmapped field cannot pass through unnoticed.
- **Prevents:** #3 above (silently dropped `deposit_to_account_ref`).
- **Acceptance:** passing a param a tool does not map returns `error: unhonored parameter(s): [...]`. No mutating call ever ignores a supplied field without surfacing it.
- **Principle:** meta-safety-transparent-limitations; coding-method-tool-integrity-monitoring.

### R3 — create/update capability parity, or an explicit unsupported-field error
For a given entity, `update_*` should support the same economically meaningful fields as `create_*` (payments: at least `deposit_to_account_ref`, `payment_method_ref`, `payment_ref_num`, line linkage). Where a field genuinely cannot be updated via the API, the tool must error when it is supplied and the schema must document the limitation and point to the void+recreate path.
- **Prevents:** the design smell that forced a $37k void+recreate to change one reference field, pushing the user toward a riskier operation for a trivial correction.
- **Acceptance:** field-support matrix documented per entity; update either applies the field or errors, never silently no-ops.
- **Principle:** meta-core-systemic-thinking; coding-method-mcp-architecture-constraints.

### R4 — Surface effective values and flag applied defaults
Create/update responses and `dry_run` previews must echo the **effective** value of safety-relevant fields, and explicitly flag any value the server or QBO defaulted rather than the caller supplying it. Minimum flagged set for payments/deposits: deposit account, payment method, A/R or A/P account, class/location. Example preview annotation: `deposit_to_account_ref: "38" (DEFAULTED — caller did not supply)`.
- **Prevents:** #1 above. The human reviewing the dry-run would have caught the Undeposited Funds default against convention if the preview had flagged it as defaulted.
- **Acceptance:** any field not explicitly supplied but populated by the server/QBO is marked `DEFAULTED` in both the preview and the write response.
- **Principle:** LE2 (audit trail / traceability, no silent edit); RC11 (prevent discrepancies that only surface at reconciliation); meta-quality-visible-reasoning-traceability.

### R5 — Read-side guardrails: response-size caps and correct query translation
Two read failures also bit us and belong to the same "fail loud, stay usable" family.
- `search_invoices` (and siblings) can return multi-MB payloads that blow token limits. Enforce a default `limit`, support pagination, and offer a projection mode returning only key fields (Id, DocNumber, TxnDate, Total, Balance, CustomerRef).
- Date-range filters (`txn_date_from` / `txn_date_to`) currently pass through malformed operator syntax and yield QBO `ValidationFault 4000`. Either translate them into valid QBO query syntax server-side, or reject with a clear error plus the documented workaround (fetch unfiltered, filter client-side). Do not pass through a query the server knows is malformed.
- **Acceptance:** no read returns an unbounded payload by default; a date-filtered search either works or returns an actionable error, never a raw 4000.
- **Principle:** coding-method-mcp-architecture-constraints; meta-safety-transparent-limitations.

### R6 — Audit-log completeness for every mutation
The append-only log (`logs/qbo-writes.jsonl`) must capture **every** mutating call, not just creates: create, update, void, delete. Each record: tool, timestamp, `dry_run` flag, idempotency key, `payloadHash`, entity id, before-snapshot and after-snapshot (or the void offset), and any `DEFAULTED` fields (R4). A void must be logged as an offsetting event referencing the original, consistent with treating voids as offsets, not deletions.
- **Prevents:** blind spots for cross-surface verification, which is what caught today's issue. The failed update and the void must each be independently reconstructable.
- **Acceptance:** for any entity, the log alone reconstructs full mutation history including previews suppressed and fields defaulted.
- **Principle:** LE2 (append-only, void-as-offset, reconstructable history); RC12 (record retention / audit readiness).

### R7 — Consistent idempotency and duplicate-guard across all writes
Extend the idempotency key and duplicate-guard behavior proven on `create_payment` to every create tool (bills, invoices, deposits, journal entries, etc.), with the same `allow_duplicate` escape hatch and window semantics. Uniform behavior means the agent can trust one mental model instead of testing each tool.
- **Acceptance:** identical retry with the same idempotency key never double-posts on any create tool; `allow_duplicate:true` is the only documented bypass.
- **Principle:** meta-quality-verification-validation; LE1-adjacent (prevent duplicate/unbalanced state).

---

## 3. Cross-cutting fix (the structural one)

Do not implement R1, R2, R4, R6 tool-by-tool. That reproduces the original failure: any single tool can forget. Route every mutating tool through **one shared write-middleware / decorator** that, in order:

1. Validates params against the tool's allowlist (R2).
2. Resolves the full payload and computes `DEFAULTED` annotations (R4).
3. If `dry_run`, returns the annotated preview and stops (R1).
4. Executes the write, then writes the audit record with before/after + payloadHash (R6).

With this in place, a new tool is safe by construction: it declares its schema and mapping, and inherits dry_run, strict-params, default-surfacing, and audit logging automatically. This directly targets the root cause in §1 rather than the three symptoms.

---

## 4. Acceptance test matrix (minimum)

- For **each** mutating tool: `dry_run:true` changes no state (SyncToken stable) and returns a marked preview. [R1]
- For **each** mutating tool: an unknown/unhonored param returns an explicit error. [R2]
- Payment update: supplying `deposit_to_account_ref` either changes it or errors; it never silently no-ops. [R3]
- Create with a safety-relevant field omitted: response and preview flag it `DEFAULTED`. [R4]
- `search_invoices` default call is bounded; a date-filtered search returns a clean result or actionable error. [R5]
- After a create, an update, and a void: `qbo-writes.jsonl` reconstructs the full history including the void offset. [R6]
- Same idempotency key twice on any create tool: single record. [R7]

---

## 5. Governance mapping (traceability)

| Rule | Governing principle(s) |
|---|---|
| §1 root invariant | meta-core-systemic-thinking, meta-quality-verification-validation, meta-safety-transparent-limitations |
| R1 dry_run fail-closed | meta-quality-verification-validation; coding-method-mcp-compliance-enforcement-patterns |
| R2 no silent param drops | meta-safety-transparent-limitations; coding-method-tool-integrity-monitoring |
| R3 create/update parity | meta-core-systemic-thinking; coding-method-mcp-architecture-constraints |
| R4 visible defaults | acct-ledger-integrity-le2; acct-reconciliation-controls-rc11; meta-quality-visible-reasoning-traceability |
| R5 read guardrails | coding-method-mcp-architecture-constraints; meta-safety-transparent-limitations |
| R6 audit completeness | acct-ledger-integrity-le2; acct-reconciliation-controls-rc12 |
| R7 idempotency parity | meta-quality-verification-validation |

---

## 6. Explicitly out of scope for the server

The server should **not** try to know the operator's business conventions (e.g. "customer X's receipts deposit directly to the operating bank account with method Check"). That is an agent-layer discipline: read 2 to 3 prior similar transactions and mirror their reference fields, and cite them in the dry-run for human confirmation. The server's job is narrower and more durable: make the resolved payload and every applied default **visible**, and **fail closed** when it cannot do what was asked. Keep that boundary. A server that hard-codes one customer's convention becomes wrong the moment the convention changes; a server that surfaces defaults and refuses silent divergence stays correct for every customer.
