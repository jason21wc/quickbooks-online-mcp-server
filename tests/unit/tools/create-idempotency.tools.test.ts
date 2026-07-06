import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const invoiceMock = jest.fn();
const paymentMock = jest.fn();

jest.unstable_mockModule('../../../src/handlers/create-quickbooks-invoice.handler', () => ({
  createQuickbooksInvoice: invoiceMock,
}));
jest.unstable_mockModule('../../../src/handlers/create-quickbooks-payment.handler', () => ({
  createQuickbooksPayment: paymentMock,
}));

const { CreateInvoiceTool } = await import('../../../src/tools/create-invoice.tool');
const { CreatePaymentTool } = await import('../../../src/tools/create-payment.tool');

describe('create-invoice tool wrapper', () => {
  beforeEach(() => {
    invoiceMock.mockReset();
  });

  it('splits control fields into options and reports success', async () => {
    (invoiceMock as any).mockResolvedValue({ result: { Id: '1' }, isError: false, error: null });

    const res: any = await (CreateInvoiceTool.handler as any)({
      params: {
        customer_ref: 'c1',
        line_items: [{ item_ref: 'i1', qty: 1, unit_price: 1 }],
        idempotency_key: 'k1',
        allow_duplicate: true,
        dry_run: false,
      },
    });

    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toBe('Invoice created successfully:');

    const [data, options] = (invoiceMock as any).mock.calls[0];
    expect(data).not.toHaveProperty('idempotency_key');
    expect(options).toEqual({ idempotencyKey: 'k1', allowDuplicate: true, dryRun: false });
  });

  it('uses a DRY RUN heading when dry_run is set', async () => {
    (invoiceMock as any).mockResolvedValue({
      result: { dry_run: true, would_create: {} },
      isError: false,
      error: null,
    });

    const res: any = await (CreateInvoiceTool.handler as any)({
      params: { customer_ref: 'c1', line_items: [{ item_ref: 'i1', qty: 1, unit_price: 1 }], dry_run: true },
    });

    expect(res.content[0].text).toContain('DRY RUN');
  });

  it('surfaces handler errors as an isError tool result', async () => {
    (invoiceMock as any).mockResolvedValue({ result: null, isError: true, error: 'boom' });

    const res: any = await (CreateInvoiceTool.handler as any)({ params: { customer_ref: 'c1', line_items: [] } });

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Error creating invoice: boom');
  });
});

describe('create-payment tool wrapper', () => {
  beforeEach(() => {
    paymentMock.mockReset();
  });

  it('splits control fields into options and reports success', async () => {
    (paymentMock as any).mockResolvedValue({ result: { Id: '2' }, isError: false, error: null });

    const res: any = await (CreatePaymentTool.handler as any)({
      params: { customer_ref: 'c1', total_amt: 5, idempotency_key: 'k2' },
    });

    expect(res.content[0].text).toBe('Payment created successfully:');
    const [, options] = (paymentMock as any).mock.calls[0];
    expect(options.idempotencyKey).toBe('k2');
  });

  it('uses a DRY RUN heading when dry_run is set', async () => {
    (paymentMock as any).mockResolvedValue({
      result: { dry_run: true, would_create: {} },
      isError: false,
      error: null,
    });

    const res: any = await (CreatePaymentTool.handler as any)({
      params: { customer_ref: 'c1', total_amt: 5, dry_run: true },
    });

    expect(res.content[0].text).toContain('DRY RUN');
  });

  it('surfaces handler errors as an isError tool result', async () => {
    (paymentMock as any).mockResolvedValue({ result: null, isError: true, error: 'nope' });

    const res: any = await (CreatePaymentTool.handler as any)({ params: { customer_ref: 'c1', total_amt: 5 } });

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Error creating payment: nope');
  });
});
