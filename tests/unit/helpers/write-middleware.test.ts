import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';

const recordWriteMock = jest.fn();
jest.unstable_mockModule('../../../src/helpers/write-audit', () => ({
  recordWrite: recordWriteMock,
}));

const { instrumentQuickbooks } = await import('../../../src/helpers/write-middleware');
const { runWithWriteContext, getWriteContext } = await import(
  '../../../src/helpers/write-context'
);

type Cb = (err: unknown, result?: unknown) => void;

function makeQb() {
  return {
    // reads — must pass through untouched
    getPayment: jest.fn((_id: unknown, cb: Cb) => cb(null, { Id: '77', SyncToken: '3' })),
    findPayments: jest.fn((_c: unknown, cb: Cb) => cb(null, [])),
    // mutations
    createBill: jest.fn((_p: unknown, cb: Cb) => cb(null, { Id: '9', SyncToken: '0' })),
    createPayment: jest.fn((_p: unknown, cb: Cb) => cb(null, { Id: '10', SyncToken: '0' })),
    updatePayment: jest.fn((_p: unknown, cb: Cb) => cb(null, { Id: '77', SyncToken: '4' })),
    voidPayment: jest.fn((_p: unknown, cb: Cb) => cb(null, { Id: '77', SyncToken: '5' })),
    deleteTransfer: jest.fn((_p: unknown, cb: Cb) => cb(null, { Id: '5' })),
    updateBill: jest.fn((_p: unknown, cb: Cb) => cb(null, { Id: '9', SyncToken: '1' })),
    notAFunction: 42,
  };
}

let qb: ReturnType<typeof makeQb>;
let wrapped: any;

beforeEach(() => {
  recordWriteMock.mockReset();
  qb = makeQb();
  wrapped = instrumentQuickbooks(qb as any);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('read passthrough', () => {
  it('does not wrap read methods or non-functions', async () => {
    const result = await new Promise((res) => wrapped.getPayment('77', (_e: any, r: any) => res(r)));
    expect(result).toEqual({ Id: '77', SyncToken: '3' });
    expect(wrapped.notAFunction).toBe(42);
    expect(recordWriteMock).not.toHaveBeenCalled();
  });

  it('does not interfere when the last argument is not a callback', () => {
    (qb as any).updatePayment = jest.fn(() => 'raw');
    expect(wrapped.updatePayment({ Id: '1' })).toBe('raw');
    expect(recordWriteMock).not.toHaveBeenCalled();
  });
});

describe('dry_run interception', () => {
  it('intercepts a mutating call, stores the preview, logs, and never calls QBO', async () => {
    const ctx = { toolName: 'update_payment', dryRun: true, idempotencyKey: 'k1' };
    const result: any = await runWithWriteContext(ctx as any, () =>
      new Promise((res) =>
        wrapped.updatePayment({ Id: '77', SyncToken: '3' }, (_e: any, r: any) => res(r))
      )
    );

    expect(qb.updatePayment).not.toHaveBeenCalled();
    expect(result.__dry_run).toBe(true);
    expect(result.method).toBe('updatePayment');
    expect(result.would_send).toEqual({ Id: '77', SyncToken: '3' });
    // Payment update omitting DepositToAccountRef/PaymentMethodRef → flagged
    expect(result.omitted_safety_fields).toEqual(['DepositToAccountRef', 'PaymentMethodRef']);
    expect((ctx as any).preview).toMatchObject({ method: 'updatePayment', entityType: 'Payment' });
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: 'update_payment',
        outcome: 'dry_run',
        entityType: 'Payment',
        method: 'updatePayment',
        idempotencyKey: 'k1',
        omittedSafetyFields: ['DepositToAccountRef', 'PaymentMethodRef'],
      })
    );
  });

  it('omits the omitted-fields key when all safety fields are supplied', async () => {
    const ctx = { toolName: 'update_payment', dryRun: true };
    const result: any = await runWithWriteContext(ctx as any, () =>
      new Promise((res) =>
        wrapped.updatePayment(
          { Id: '77', DepositToAccountRef: { value: '30' }, PaymentMethodRef: { value: '2' } },
          (_e: any, r: any) => res(r)
        )
      )
    );
    expect(result.omitted_safety_fields).toEqual([]);
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.not.objectContaining({ omittedSafetyFields: expect.anything() })
    );
  });
});

describe('live mutation audit', () => {
  it('updates: fetches a before-snapshot, executes, and logs before/after', async () => {
    const ctx = { toolName: 'update_payment', dryRun: false };
    const result: any = await runWithWriteContext(ctx as any, () =>
      new Promise((res) =>
        wrapped.updatePayment({ Id: '77', SyncToken: '3' }, (_e: any, r: any) => res(r))
      )
    );

    expect(result).toEqual({ Id: '77', SyncToken: '4' });
    expect(qb.getPayment).toHaveBeenCalledWith('77', expect.any(Function));
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: 'update_payment',
        outcome: 'updated',
        entityType: 'Payment',
        method: 'updatePayment',
        entityId: '77',
        syncToken: '4',
        before: { Id: '77', SyncToken: '3' },
        after: { Id: '77', SyncToken: '4' },
        error: null,
      })
    );
  });

  it('voids: outcome "voided" with the original entity as before-snapshot', async () => {
    await runWithWriteContext({ toolName: 'delete_payment' } as any, () =>
      new Promise((res) => wrapped.voidPayment({ Id: '77', SyncToken: '3' }, () => res(null)))
    );
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'voided', entityId: '77', before: { Id: '77', SyncToken: '3' } })
    );
  });

  it('deletes without a matching getter: executes with before undefined', async () => {
    await runWithWriteContext({ toolName: 'delete_transfer' } as any, () =>
      new Promise((res) => wrapped.deleteTransfer('5', () => res(null)))
    );
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'deleted', entityType: 'Transfer', entityId: '5' })
    );
    // undefined is stripped by JSON serialization — no snapshot lands in the log
    expect((recordWriteMock.mock.calls[0][0] as any).before).toBeUndefined();
  });

  it('degrades gracefully when the before-snapshot getter throws', async () => {
    (qb.getPayment as any).mockImplementation(() => {
      throw new Error('boom');
    });
    const result: any = await runWithWriteContext({ toolName: 'update_payment' } as any, () =>
      new Promise((res) => wrapped.updatePayment({ Id: '77' }, (_e: any, r: any) => res(r)))
    );
    expect(result).toEqual({ Id: '77', SyncToken: '4' });
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'updated' })
    );
  });

  it('skips the before-snapshot when the payload has no Id', async () => {
    await runWithWriteContext({ toolName: 'update_bill' } as any, () =>
      new Promise((res) => wrapped.updateBill({ SyncToken: '0' }, () => res(null)))
    );
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'updated', entityType: 'Bill', entityId: '9' })
    );
  });

  it('logs errors with outcome "error" and preserves the callback contract', async () => {
    (qb.updateBill as any).mockImplementation((_p: unknown, cb: Cb) => cb({ Fault: { type: 'ValidationFault' } }));
    const err: any = await runWithWriteContext({ toolName: 'update_bill' } as any, () =>
      new Promise((res) => wrapped.updateBill({ Id: '9' }, (e: any) => res(e)))
    );
    expect(err).toEqual({ Fault: { type: 'ValidationFault' } });
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'error',
        error: expect.stringContaining('ValidationFault'),
      })
    );
  });

  it('stringifies non-Fault errors', async () => {
    (qb.deleteTransfer as any).mockImplementation((_p: unknown, cb: Cb) => cb(new Error('socket hang up')));
    await runWithWriteContext({ toolName: 'delete_transfer' } as any, () =>
      new Promise((res) => wrapped.deleteTransfer('5', () => res(null)))
    );
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'error', error: expect.stringContaining('socket hang up') })
    );
  });

  it('creates: logs with the create outcome and no before-snapshot fetch', async () => {
    await runWithWriteContext({ toolName: 'create-bill', idempotencyKey: 'bk' } as any, () =>
      new Promise((res) => wrapped.createBill({ VendorRef: { value: '1' } }, () => res(null)))
    );
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'created', entityType: 'Bill', entityId: '9', idempotencyKey: 'bk' })
    );
  });

  it('skips audit for handler-audited creates (createPayment) to avoid double logging', async () => {
    await runWithWriteContext({ toolName: 'create_payment' } as any, () =>
      new Promise((res) => wrapped.createPayment({ TotalAmt: 1 }, () => res(null)))
    );
    expect(qb.createPayment).toHaveBeenCalled();
    expect(recordWriteMock).not.toHaveBeenCalled();
  });

  it('attributes to the method name when no write context is active', async () => {
    await new Promise((res) => wrapped.updateBill({ Id: '9' }, () => res(null)));
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ tool: 'updateBill', outcome: 'updated' })
    );
  });

  it('falls back to null entityId when neither result nor payload carries an Id', async () => {
    (qb.deleteTransfer as any).mockImplementation((_p: unknown, cb: Cb) => cb(null, {}));
    await runWithWriteContext({ toolName: 'delete_transfer' } as any, () =>
      new Promise((res) => wrapped.deleteTransfer({ SyncToken: '0' }, () => res(null)))
    );
    expect(recordWriteMock).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'deleted', entityId: null })
    );
  });
});

describe('write context propagation', () => {
  it('getWriteContext returns undefined outside a run', () => {
    expect(getWriteContext()).toBeUndefined();
  });

  it('propagates the context through async boundaries', async () => {
    const ctx = { toolName: 't' };
    const seen = await runWithWriteContext(ctx as any, async () => {
      await new Promise((r) => setTimeout(r, 1));
      return getWriteContext();
    });
    expect(seen).toBe(ctx);
  });
});
