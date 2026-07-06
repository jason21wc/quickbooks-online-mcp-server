import { getWriteContext } from "./write-context.js";
import { recordWrite, WriteOutcome } from "./write-audit.js";
import { hashPayload } from "./idempotency.js";
import { omittedSafetyFields } from "./write-safety-fields.js";

/**
 * Write middleware: a Proxy over the node-quickbooks instance — the single
 * chokepoint every handler's QBO call goes through. Enforced here so no tool
 * or handler can forget (docs/COWORK-HARDENING-RULES.md §3):
 *
 * 1. DRY RUN (R1): when the current tool call carries dry_run, a mutating
 *    method returns the fully resolved payload as a preview WITHOUT calling
 *    the QBO API, and stores it on the write context for the tool wrapper.
 * 2. AUDIT (R6, LE2): every executed mutation is appended to the write log —
 *    update/void/delete now included, with a best-effort before-snapshot so
 *    history is reconstructable. A void records the original entity it offsets.
 * 3. OMISSION FLAGGING (R4, adjusted): safety-relevant fields the caller did
 *    not supply are named in previews and audit records; the server does not
 *    predict what QBO will default them to.
 *
 * create_invoice/create_payment keep their richer handler-level audit
 * (idempotency detail) — the middleware skips duplicate logging for those.
 */

const MUTATING_RE = /^(create|update|delete|void)([A-Z]\w*)$/;

/** Methods whose handler already writes the audit record (creates v1). */
const HANDLER_AUDITED = new Set(["createInvoice", "createPayment"]);

const OUTCOME_BY_VERB: Record<string, WriteOutcome> = {
  create: "created",
  update: "updated",
  delete: "deleted",
  void: "voided",
};

function entityIdFrom(firstArg: unknown): string | undefined {
  if (firstArg === null || firstArg === undefined) return undefined;
  if (typeof firstArg === "object") {
    const id = (firstArg as Record<string, unknown>).Id;
    return id === undefined || id === null ? undefined : String(id);
  }
  return String(firstArg);
}

function wrapMutatingMethod(
  target: Record<string, any>,
  method: string,
  verb: string,
  entityType: string
) {
  return function (this: unknown, ...args: unknown[]) {
    const cb = args[args.length - 1];
    if (typeof cb !== "function") {
      // Not the (payload, callback) shape we know — do not interfere.
      return target[method](...args);
    }
    const callback = cb as (err: unknown, result?: unknown) => void;
    const payload = args[0];
    const ctx = getWriteContext();
    const toolName = ctx?.toolName ?? method;
    const payloadHash = hashPayload(payload);
    // Omission flagging is meaningful where the caller supplies entity content.
    const omitted =
      verb === "create" || verb === "update" ? omittedSafetyFields(entityType, payload) : [];

    if (ctx?.dryRun) {
      ctx.preview = {
        method,
        entityType,
        wouldSend: payload,
        omittedSafetyFields: omitted,
      };
      recordWrite({
        tool: toolName,
        outcome: "dry_run",
        entityType,
        method,
        payloadHash,
        idempotencyKey: ctx.idempotencyKey,
        omittedSafetyFields: omitted.length ? omitted : undefined,
      });
      queueMicrotask(() =>
        callback(null, {
          __dry_run: true,
          method,
          entity_type: entityType,
          would_send: payload,
          omitted_safety_fields: omitted,
        })
      );
      return;
    }

    const execute = (before: unknown) => {
      args[args.length - 1] = (err: unknown, result?: unknown) => {
        if (!HANDLER_AUDITED.has(method)) {
          recordWrite({
            tool: toolName,
            outcome: err ? "error" : OUTCOME_BY_VERB[verb],
            entityType,
            method,
            entityId:
              (result as Record<string, any>)?.Id ?? entityIdFrom(payload) ?? null,
            syncToken: (result as Record<string, any>)?.SyncToken ?? null,
            payloadHash,
            idempotencyKey: ctx?.idempotencyKey,
            omittedSafetyFields: omitted.length ? omitted : undefined,
            before: before ?? undefined,
            after: err ? undefined : result,
            error: err ? String((err as any)?.Fault ? JSON.stringify(err) : err) : null,
          });
        }
        callback(err, result);
      };
      target[method](...args);
    };

    // Best-effort before-snapshot so update/void/delete history is
    // reconstructable (LE2). Never blocks the write: any snapshot failure
    // degrades to before:undefined.
    if (verb !== "create" && !HANDLER_AUDITED.has(method)) {
      const getter = target[`get${entityType}`];
      const id = entityIdFrom(payload);
      if (typeof getter === "function" && id !== undefined) {
        try {
          getter.call(target, id, (_err: unknown, current: unknown) =>
            execute(current ?? undefined)
          );
          return;
        } catch {
          // fall through to execute without a snapshot
        }
      }
    }
    execute(undefined);
  };
}

/**
 * Wrap a node-quickbooks instance so all mutating methods pass through the
 * write middleware. Reads are untouched.
 */
export function instrumentQuickbooks<T extends object>(qb: T): T {
  return new Proxy(qb, {
    get(target: Record<string, any>, prop: string | symbol, receiver: unknown) {
      if (typeof prop === "string" && typeof target[prop] === "function") {
        const match = MUTATING_RE.exec(prop);
        if (match) {
          return wrapMutatingMethod(target, prop, match[1], match[2]);
        }
      }
      return Reflect.get(target, prop, receiver);
    },
  }) as T;
}
