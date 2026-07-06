import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { z } from 'zod';

const { RegisterTool } = await import('../../../src/helpers/register-tool');
const { getWriteContext } = await import('../../../src/helpers/write-context');

function makeServer() {
  return { tool: jest.fn() } as any;
}

function registeredArgs(server: any) {
  const [name, description, schemaWrap, annotations, handler] = server.tool.mock.calls[0];
  return { name, description, schema: schemaWrap.params as z.ZodObject<any>, annotations, handler };
}

describe('RegisterTool write middleware (tool layer)', () => {
  let server: any;

  beforeEach(() => {
    server = makeServer();
  });

  it('leaves read-only tools untouched (no dry_run, original handler)', () => {
    const schema = z.object({ id: z.string() }).strict();
    const handler = jest.fn();
    RegisterTool(server, { name: 'get_payment', description: 'd', schema, handler } as any);

    const reg = registeredArgs(server);
    expect(reg.annotations.readOnlyHint).toBe(true);
    expect(reg.schema).toBe(schema);
    expect(reg.handler).toBe(handler);
  });

  it('extends mutating tool schemas with dry_run and stays strict', () => {
    const schema = z.object({ id: z.string(), sync_token: z.string() }).strict();
    RegisterTool(server, { name: 'update_payment', description: 'd', schema, handler: jest.fn() } as any);

    const reg = registeredArgs(server);
    expect('dry_run' in reg.schema.shape).toBe(true);
    expect(reg.schema.safeParse({ id: '1', sync_token: '0', dry_run: true }).success).toBe(true);
    // Still strict: unknown keys must be rejected, not stripped.
    const bad = reg.schema.safeParse({ id: '1', sync_token: '0', bogus: 1 });
    expect(bad.success).toBe(false);
  });

  it('keeps the original schema when the tool already declares dry_run', () => {
    const schema = z.object({ total: z.number(), dry_run: z.boolean().optional() }).strict();
    RegisterTool(server, { name: 'create_payment', description: 'd', schema, handler: jest.fn() } as any);
    expect(registeredArgs(server).schema).toBe(schema);
  });

  it('runs mutating handlers inside a write context carrying dryRun and idempotencyKey', async () => {
    let seen: any;
    const handler = jest.fn(async () => {
      seen = getWriteContext();
      return { content: [{ type: 'text', text: 'ok' }] };
    });
    RegisterTool(server, {
      name: 'update_payment',
      description: 'd',
      schema: z.object({}).strict(),
      handler,
    } as any);

    const reg = registeredArgs(server);
    await reg.handler({ params: { dry_run: true, idempotency_key: 'k9' } }, {});
    expect(seen).toMatchObject({ toolName: 'update_payment', dryRun: true, idempotencyKey: 'k9' });

    await reg.handler({ params: {} }, {});
    expect(seen).toMatchObject({ dryRun: false, idempotencyKey: undefined });

    await reg.handler(undefined, {});
    expect(seen).toMatchObject({ toolName: 'update_payment', dryRun: false });
  });

  it('passes the handler result through when no preview was intercepted', async () => {
    const result = { content: [{ type: 'text', text: 'Payment updated successfully:' }] };
    RegisterTool(server, {
      name: 'update_payment',
      description: 'd',
      schema: z.object({}).strict(),
      handler: jest.fn(async () => result),
    } as any);

    const out = await registeredArgs(server).handler({ params: {} }, {});
    expect(out).toBe(result);
  });

  it('REPLACES the handler response with a preview when the middleware intercepted a dry run', async () => {
    const handler = jest.fn(async () => {
      const ctx = getWriteContext()!;
      ctx.preview = {
        method: 'updatePayment',
        entityType: 'Payment',
        wouldSend: { Id: '77' },
        omittedSafetyFields: ['DepositToAccountRef'],
      };
      return { content: [{ type: 'text', text: 'Payment updated successfully:' }] };
    });
    RegisterTool(server, {
      name: 'update_payment',
      description: 'd',
      schema: z.object({}).strict(),
      handler,
    } as any);

    const out: any = await registeredArgs(server).handler({ params: { dry_run: true } }, {});
    const text = out.content.map((c: any) => c.text).join('\n');
    expect(text).toContain('DRY RUN — no write was executed');
    expect(text).toContain('QuickBooks was NOT called');
    expect(text).toContain('DepositToAccountRef');
    expect(text).toContain('would_send');
    expect(text).not.toContain('updated successfully');
  });

  it('renders previews without a warning when no safety fields were omitted', async () => {
    const handler = jest.fn(async () => {
      getWriteContext()!.preview = {
        method: 'voidPayment',
        entityType: 'Payment',
        wouldSend: { Id: '77' },
        omittedSafetyFields: [],
      };
      return {};
    });
    RegisterTool(server, {
      name: 'delete_payment',
      description: 'd',
      schema: z.object({}).strict(),
      handler,
    } as any);

    const out: any = await registeredArgs(server).handler({ params: { dry_run: true } }, {});
    const text = out.content.map((c: any) => c.text).join('\n');
    expect(text).toContain('DRY RUN');
    expect(text).not.toContain('WARNING');
  });
});
