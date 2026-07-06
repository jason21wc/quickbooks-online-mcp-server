import { describe, it, expect } from '@jest/globals';
import { buildQuickbooksSearchCriteria } from '../../../src/helpers/build-quickbooks-search-criteria';
import { omittedSafetyFields, SAFETY_FIELDS } from '../../../src/helpers/write-safety-fields';

// The 8 date-range search handlers build criteria like
// { TxnDate: { $gte: from, $lte: to } }. Untranslated, node-quickbooks turned
// that into TxnDate = '[object Object]' → QBO ValidationFault 4000 (confirmed
// live 2026-07-05). The builder must translate to {field, value, operator}.
describe('date-range operator translation', () => {
  it('translates $gte/$lte objects in a simple criteria object to array form', () => {
    const out = buildQuickbooksSearchCriteria({
      CustomerRef: '1',
      TxnDate: { $gte: '2026-04-01', $lte: '2026-06-30' },
    });
    expect(out).toEqual([
      { field: 'CustomerRef', value: '1' },
      { field: 'TxnDate', value: '2026-04-01', operator: '>=' },
      { field: 'TxnDate', value: '2026-06-30', operator: '<=' },
    ]);
  });

  it('translates operator objects mixed with advanced keys (limit)', () => {
    const out = buildQuickbooksSearchCriteria({
      TxnDate: { $gte: '2026-04-01' },
      limit: 5,
    }) as Array<Record<string, any>>;
    expect(out).toContainEqual({ field: 'TxnDate', value: '2026-04-01', operator: '>=' });
    expect(out).toContainEqual({ field: 'limit', value: 5 });
    // no [object Object] value may survive
    expect(out.every((e) => typeof e.value !== 'object')).toBe(true);
  });

  it('supports the full operator map', () => {
    const out = buildQuickbooksSearchCriteria({
      Balance: { $gt: 0, $lt: 100, $ne: 50 },
    });
    expect(out).toEqual([
      { field: 'Balance', value: 0, operator: '>' },
      { field: 'Balance', value: 100, operator: '<' },
      { field: 'Balance', value: 50, operator: '!=' },
    ]);
  });

  it('leaves plain criteria objects untouched', () => {
    expect(buildQuickbooksSearchCriteria({ DisplayName: 'Foo' })).toEqual({
      DisplayName: 'Foo',
    });
  });

  it('does not treat objects with non-operator keys as operator objects', () => {
    const criteria = { CustomerRef: { value: '1' } };
    expect(buildQuickbooksSearchCriteria(criteria)).toEqual(criteria);
  });
});

describe('omittedSafetyFields', () => {
  it('names the safety fields missing from a Payment payload', () => {
    expect(omittedSafetyFields('Payment', { TotalAmt: 1 })).toEqual([
      'DepositToAccountRef',
      'PaymentMethodRef',
    ]);
  });

  it('returns [] when all safety fields are supplied', () => {
    expect(
      omittedSafetyFields('Payment', {
        DepositToAccountRef: { value: '30' },
        PaymentMethodRef: { value: '2' },
      })
    ).toEqual([]);
  });

  it('treats null field values as omitted', () => {
    expect(
      omittedSafetyFields('Deposit', { DepositToAccountRef: null })
    ).toEqual(['DepositToAccountRef']);
  });

  it('returns [] for entities without safety fields and for non-object payloads', () => {
    expect(omittedSafetyFields('Invoice', {})).toEqual([]);
    expect(omittedSafetyFields('Payment', null)).toEqual([]);
    expect(omittedSafetyFields('Payment', '77')).toEqual([]);
  });

  it('covers the entities where QBO silently defaults money-movement refs', () => {
    expect(Object.keys(SAFETY_FIELDS).sort()).toEqual([
      'Deposit',
      'Payment',
      'Purchase',
      'RefundReceipt',
      'SalesReceipt',
    ]);
  });
});
