import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { annotationsFor } from '../../../src/helpers/tool-annotations';
import { toolError } from '../../../src/helpers/tool-result';

// Mock the handler so the tool wrapper's error/success branches can be exercised
// without touching the real QuickBooks client.
const createCustomerMock = jest.fn();
jest.unstable_mockModule('../../../src/handlers/create-quickbooks-customer.handler', () => ({
  createQuickbooksCustomer: createCustomerMock,
}));

const { CreateCustomerTool } = await import('../../../src/tools/create-customer.tool');

describe('toolError helper', () => {
  it('sets isError:true and carries the message', () => {
    const r = toolError('nope');
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toBe('nope');
  });
});

describe('annotationsFor (MCP hints derived from tool name)', () => {
  it('marks reads read-only', () => {
    expect(annotationsFor('get_invoice')).toEqual({ readOnlyHint: true });
    expect(annotationsFor('search_bills')).toEqual({ readOnlyHint: true });
    expect(annotationsFor('read_invoice')).toEqual({ readOnlyHint: true });
  });

  it('marks deletes destructive, including kebab-case names', () => {
    expect(annotationsFor('delete_invoice')).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(annotationsFor('delete-bill')).toMatchObject({ destructiveHint: true });
  });

  it('marks creates non-idempotent (double-billing signal) and updates idempotent', () => {
    expect(annotationsFor('create_invoice')).toMatchObject({ readOnlyHint: false, idempotentHint: false });
    expect(annotationsFor('update_customer')).toMatchObject({ readOnlyHint: false, idempotentHint: true });
  });
});

describe('tool error signaling', () => {
  beforeEach(() => {
    createCustomerMock.mockReset();
  });

  it('sets isError:true on the MCP result when the handler fails', async () => {
    (createCustomerMock as any).mockResolvedValue({ result: null, isError: true, error: 'boom' });

    const res: any = await (CreateCustomerTool.handler as any)({ params: { customer: {} } });

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('boom');
  });

  it('does not set isError on success', async () => {
    (createCustomerMock as any).mockResolvedValue({ result: { Id: '1' }, isError: false, error: null });

    const res: any = await (CreateCustomerTool.handler as any)({ params: { customer: {} } });

    expect(res.isError).toBeUndefined();
    expect(JSON.stringify(res.content)).toContain('Customer created');
  });
});
