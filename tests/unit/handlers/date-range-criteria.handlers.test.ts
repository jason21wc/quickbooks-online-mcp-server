import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { mockQuickbooksClient, mockQuickBooksInstance, resetAllMocks } from '../../mocks/quickbooks.mock';

// ESM-compatible module mocking
jest.unstable_mockModule('../../../src/clients/quickbooks-client', () => ({
  quickbooksClient: mockQuickbooksClient,
}));

// Dynamic imports after mock setup
const { searchQuickbooksPayments } = await import('../../../src/handlers/search-quickbooks-payments.handler');
const { searchQuickbooksRefundReceipts } = await import('../../../src/handlers/search-quickbooks-refund-receipts.handler');
const { searchQuickbooksTimeActivities } = await import('../../../src/handlers/search-quickbooks-time-activities.handler');
const { searchQuickbooksTransfers } = await import('../../../src/handlers/search-quickbooks-transfers.handler');
const { searchQuickbooksPurchaseOrders } = await import('../../../src/handlers/search-quickbooks-purchase-orders.handler');
const { searchQuickbooksDeposits } = await import('../../../src/handlers/search-quickbooks-deposits.handler');
const { searchQuickbooksSalesReceipts } = await import('../../../src/handlers/search-quickbooks-sales-receipts.handler');
const { searchQuickbooksCreditMemos } = await import('../../../src/handlers/search-quickbooks-credit-memos.handler');

// Every handler that supports txn_date_from/txn_date_to. Passing a raw
// { TxnDate: { $gte } } object through to node-quickbooks serializes as
// TxnDate = '[object Object]' → QBO ValidationFault 4000 (confirmed live
// 2026-07-05), so each handler must normalize criteria before the find call.
const DATE_RANGE_HANDLERS: Array<{
  name: string;
  search: (data: any) => Promise<any>;
  mockName: keyof typeof mockQuickBooksInstance;
}> = [
  { name: 'payments', search: searchQuickbooksPayments, mockName: 'findPayments' },
  { name: 'refund receipts', search: searchQuickbooksRefundReceipts, mockName: 'findRefundReceipts' },
  { name: 'time activities', search: searchQuickbooksTimeActivities, mockName: 'findTimeActivities' },
  { name: 'transfers', search: searchQuickbooksTransfers, mockName: 'findTransfers' },
  { name: 'purchase orders', search: searchQuickbooksPurchaseOrders, mockName: 'findPurchaseOrders' },
  { name: 'deposits', search: searchQuickbooksDeposits, mockName: 'findDeposits' },
  { name: 'sales receipts', search: searchQuickbooksSalesReceipts, mockName: 'findSalesReceipts' },
  { name: 'credit memos', search: searchQuickbooksCreditMemos, mockName: 'findCreditMemos' },
];

function containsOperatorObject(criteria: unknown): boolean {
  const values = Array.isArray(criteria)
    ? criteria.map((entry: any) => entry.value)
    : Object.values(criteria as Record<string, unknown>);
  return values.some(
    (v) => v !== null && typeof v === 'object' && Object.keys(v).some((k) => k.startsWith('$'))
  );
}

describe.each(DATE_RANGE_HANDLERS)('search $name date-range criteria', ({ search, mockName }) => {
  beforeEach(() => {
    resetAllMocks();
    (mockQuickBooksInstance[mockName] as jest.Mock).mockImplementation(
      (_criteria: any, cb: any) => cb(null, { QueryResponse: {} })
    );
  });

  it('translates txn_date_from/to into operator entries node-quickbooks understands', async () => {
    await search({ txn_date_from: '2026-06-01', txn_date_to: '2026-06-30' });

    const criteria = (mockQuickBooksInstance[mockName] as jest.Mock).mock.calls[0][0];
    expect(containsOperatorObject(criteria)).toBe(false);
    expect(criteria).toEqual(
      expect.arrayContaining([
        { field: 'TxnDate', value: '2026-06-01', operator: '>=' },
        { field: 'TxnDate', value: '2026-06-30', operator: '<=' },
      ])
    );
  });

  it('keeps dates translated when limit routes criteria through advanced mode', async () => {
    await search({ txn_date_from: '2026-06-01', limit: 5 });

    const criteria = (mockQuickBooksInstance[mockName] as jest.Mock).mock.calls[0][0];
    expect(containsOperatorObject(criteria)).toBe(false);
    expect(criteria).toEqual(
      expect.arrayContaining([
        { field: 'TxnDate', value: '2026-06-01', operator: '>=' },
        { field: 'limit', value: 5 },
      ])
    );
  });
});
