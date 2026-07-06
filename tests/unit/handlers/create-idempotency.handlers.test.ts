import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { mockQuickbooksClient, mockQuickBooksInstance, resetAllMocks } from '../../mocks/quickbooks.mock';

// ESM-compatible module mocking (matches the other handler tests).
jest.unstable_mockModule('../../../src/clients/quickbooks-client', () => ({
  quickbooksClient: mockQuickbooksClient,
}));

const { createQuickbooksInvoice, normalizeInvoiceFields } = await import(
  '../../../src/handlers/create-quickbooks-invoice.handler'
);
const { createQuickbooksPayment } = await import('../../../src/handlers/create-quickbooks-payment.handler');

const invoiceInput = () => ({
  customer_ref: 'c1',
  line_items: [{ item_ref: 'i1', qty: 2, unit_price: 5 }],
});
const paymentInput = () => ({ customer_ref: 'c1', total_amt: 10 });

const QBO_FAULT = { Fault: { Error: [{ code: '6240', Message: 'Duplicate Doc Number' }] } };

describe('create idempotency — invoice handler', () => {
  beforeEach(() => resetAllMocks());

  it('dry_run builds the payload and writes nothing', async () => {
    const res = await createQuickbooksInvoice(invoiceInput(), { dryRun: true });

    expect(res.isError).toBe(false);
    expect(res.result.dry_run).toBe(true);
    expect(res.result.would_create.CustomerRef).toEqual({ value: 'c1' });
    expect(mockQuickBooksInstance.createInvoice).not.toHaveBeenCalled();
  });

  it('creates successfully and returns the created invoice', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '10', SyncToken: '0', TotalAmt: 10 })
    );

    const res = await createQuickbooksInvoice(invoiceInput());

    expect(res.isError).toBe(false);
    expect(res.result).toMatchObject({ Id: '10' });
  });

  it('blocks an identical create within the window after a success', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '10' })
    );

    await createQuickbooksInvoice(invoiceInput());
    const dup = await createQuickbooksInvoice(invoiceInput());

    expect(dup.isError).toBe(true);
    expect(dup.error).toContain('Possible duplicate');
    expect(mockQuickBooksInstance.createInvoice).toHaveBeenCalledTimes(1);
  });

  it('allow_duplicate lets an identical create through', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '10' })
    );

    await createQuickbooksInvoice(invoiceInput());
    const again = await createQuickbooksInvoice(invoiceInput(), { allowDuplicate: true });

    expect(again.isError).toBe(false);
    expect(mockQuickBooksInstance.createInvoice).toHaveBeenCalledTimes(2);
  });

  it('forwards an explicit idempotency_key to QBO as requestId', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '10' })
    );

    await createQuickbooksInvoice(invoiceInput(), { idempotencyKey: 'inv-key-1' });

    const payload = (mockQuickBooksInstance.createInvoice as jest.Mock).mock.calls[0][0] as any;
    expect(payload.requestId).toBe('inv-key-1');
  });

  it('rejects an invalid idempotency_key before calling QBO', async () => {
    const res = await createQuickbooksInvoice(invoiceInput(), { idempotencyKey: 'bad key!' });

    expect(res.isError).toBe(true);
    expect(res.error).toContain('Invalid idempotency_key');
    expect(mockQuickBooksInstance.createInvoice).not.toHaveBeenCalled();
  });

  it('a QBO Fault frees the slot (nothing created → retry allowed)', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(QBO_FAULT, null)
    );

    const first = await createQuickbooksInvoice(invoiceInput());
    expect(first.isError).toBe(true);

    // Same payload again: QBO refused the first, so a retry is NOT blocked.
    const retry = await createQuickbooksInvoice(invoiceInput());
    expect(retry.error).not.toContain('Possible duplicate');
    expect(mockQuickBooksInstance.createInvoice).toHaveBeenCalledTimes(2);
  });

  it('a transport error keeps the slot (outcome unknown → retry blocked)', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(new Error('ETIMEDOUT'), null)
    );

    const first = await createQuickbooksInvoice(invoiceInput());
    expect(first.isError).toBe(true);

    const retry = await createQuickbooksInvoice(invoiceInput());
    expect(retry.error).toContain('Possible duplicate');
    expect(mockQuickBooksInstance.createInvoice).toHaveBeenCalledTimes(1);
  });

  it('an auth failure frees the slot (request never sent → retry allowed)', async () => {
    (mockQuickbooksClient.authenticate as any).mockRejectedValue(new Error('Auth failed'));

    const res = await createQuickbooksInvoice(invoiceInput());
    expect(res.isError).toBe(true);
    expect(res.error).toContain('Auth failed');

    (mockQuickbooksClient.authenticate as any).mockResolvedValue(mockQuickBooksInstance);
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '10' })
    );
    const retry = await createQuickbooksInvoice(invoiceInput());
    expect(retry.isError).toBe(false);
  });

  it('tolerates a success response with an empty body', async () => {
    (mockQuickBooksInstance.createInvoice as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, null)
    );

    const res = await createQuickbooksInvoice(invoiceInput());
    expect(res.isError).toBe(false);
    expect(res.result).toBeNull();
  });
});

describe('normalizeInvoiceFields', () => {
  it('coerces mapped primitive fields by type and leaves others untouched', () => {
    const out = normalizeInvoiceFields({
      DocNumber: 123, // string field, number value → "123"
      TotalAmt: '45.5', // number field, string value → 45.5
      ApplyTaxAfterDiscount: 'true', // boolean field, string value → true
      GlobalTaxCalculation: undefined, // skipped (undefined)
      CustomerRef: { value: 'c1' }, // not a mapped primitive → unchanged
    });

    expect(out.DocNumber).toBe('123');
    expect(out.TotalAmt).toBe(45.5);
    expect(out.ApplyTaxAfterDiscount).toBe(true);
    expect(out.CustomerRef).toEqual({ value: 'c1' });
  });

  it('keeps already-correct types and skips null values', () => {
    const out = normalizeInvoiceFields({
      TotalAmt: 10, // already a number → unchanged
      ApplyTaxAfterDiscount: false, // already a boolean → unchanged
      PrivateNote: null, // skipped (null)
    });

    expect(out.TotalAmt).toBe(10);
    expect(out.ApplyTaxAfterDiscount).toBe(false);
    expect(out.PrivateNote).toBeNull();
  });
});

describe('create idempotency — payment handler', () => {
  beforeEach(() => resetAllMocks());

  it('dry_run builds the payload and writes nothing', async () => {
    const res = await createQuickbooksPayment(paymentInput(), { dryRun: true });

    expect(res.isError).toBe(false);
    expect(res.result.dry_run).toBe(true);
    expect(res.result.would_create.TotalAmt).toBe(10);
    expect(mockQuickBooksInstance.createPayment).not.toHaveBeenCalled();
  });

  it('creates successfully and returns the created payment', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '20', TotalAmt: 10 })
    );

    const res = await createQuickbooksPayment(paymentInput());
    expect(res.isError).toBe(false);
    expect(res.result).toMatchObject({ Id: '20' });
  });

  it('blocks an identical create within the window after a success', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '20' })
    );

    await createQuickbooksPayment(paymentInput());
    const dup = await createQuickbooksPayment(paymentInput());

    expect(dup.isError).toBe(true);
    expect(dup.error).toContain('Possible duplicate');
    expect(mockQuickBooksInstance.createPayment).toHaveBeenCalledTimes(1);
  });

  it('allow_duplicate lets an identical create through', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '20' })
    );

    await createQuickbooksPayment(paymentInput());
    const again = await createQuickbooksPayment(paymentInput(), { allowDuplicate: true });

    expect(again.isError).toBe(false);
    expect(mockQuickBooksInstance.createPayment).toHaveBeenCalledTimes(2);
  });

  it('forwards an explicit idempotency_key to QBO as requestId', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '20' })
    );

    await createQuickbooksPayment(paymentInput(), { idempotencyKey: 'pay-key-1' });

    const payload = (mockQuickBooksInstance.createPayment as jest.Mock).mock.calls[0][0] as any;
    expect(payload.requestId).toBe('pay-key-1');
  });

  it('maps a check/reference number to QBO PaymentRefNum and links the invoice', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, { Id: '20' })
    );

    await createQuickbooksPayment({
      customer_ref: '1',
      total_amt: 29185.39,
      payment_ref_num: '9605',
      txn_date: '2026-06-23',
      line: [{ amount: 29185.39, linked_txn: [{ txn_id: '3234', txn_type: 'Invoice' }] }],
    });

    const payload = (mockQuickBooksInstance.createPayment as jest.Mock).mock.calls[0][0] as any;
    expect(payload.PaymentRefNum).toBe('9605');
    expect(payload.Line[0].LinkedTxn[0]).toEqual({ TxnId: '3234', TxnType: 'Invoice' });
  });

  it('rejects an invalid idempotency_key before calling QBO', async () => {
    const res = await createQuickbooksPayment(paymentInput(), { idempotencyKey: 'bad key!' });

    expect(res.isError).toBe(true);
    expect(res.error).toContain('Invalid idempotency_key');
    expect(mockQuickBooksInstance.createPayment).not.toHaveBeenCalled();
  });

  it('a QBO Fault frees the slot (nothing created → retry allowed)', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(QBO_FAULT, null)
    );

    await createQuickbooksPayment(paymentInput());
    const retry = await createQuickbooksPayment(paymentInput());

    expect(retry.error).not.toContain('Possible duplicate');
    expect(mockQuickBooksInstance.createPayment).toHaveBeenCalledTimes(2);
  });

  it('a transport error keeps the slot (outcome unknown → retry blocked)', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(new Error('ECONNRESET'), null)
    );

    await createQuickbooksPayment(paymentInput());
    const retry = await createQuickbooksPayment(paymentInput());

    expect(retry.error).toContain('Possible duplicate');
    expect(mockQuickBooksInstance.createPayment).toHaveBeenCalledTimes(1);
  });

  it('an auth failure frees the slot (request never sent → retry allowed)', async () => {
    (mockQuickbooksClient.authenticate as any).mockRejectedValue(new Error('Auth failed'));

    const res = await createQuickbooksPayment(paymentInput());
    expect(res.isError).toBe(true);
    expect(res.error).toContain('Auth failed');
  });

  it('tolerates a success response with an empty body', async () => {
    (mockQuickBooksInstance.createPayment as jest.Mock).mockImplementation((_p: any, cb: any) =>
      cb(null, null)
    );

    const res = await createQuickbooksPayment(paymentInput());
    expect(res.isError).toBe(false);
    expect(res.result).toBeNull();
  });
});
