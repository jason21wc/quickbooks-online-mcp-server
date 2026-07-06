import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { mockQuickbooksClient, mockQuickBooksInstance, resetAllMocks } from '../../mocks/quickbooks.mock';

// ESM-compatible module mocking
jest.unstable_mockModule('../../../src/clients/quickbooks-client', () => ({
  quickbooksClient: mockQuickbooksClient,
}));

const { deleteQuickbooksInvoice } = await import('../../../src/handlers/delete-quickbooks-invoice.handler');

describe('deleteQuickbooksInvoice (LE2 void-default)', () => {
  beforeEach(() => {
    resetAllMocks();
  });

  it('should void by default (not hard-delete)', async () => {
    (mockQuickBooksInstance.voidInvoice as jest.Mock).mockImplementation(
      (_idOrEntity: any, cb: any) => cb(null, { Id: '1', status: 'Voided' })
    );

    const result = await deleteQuickbooksInvoice('1');

    expect(result.isError).toBe(false);
    expect(mockQuickBooksInstance.voidInvoice).toHaveBeenCalled();
    expect(mockQuickBooksInstance.deleteInvoice).not.toHaveBeenCalled();
  });

  it('should surface a void error', async () => {
    (mockQuickBooksInstance.voidInvoice as jest.Mock).mockImplementation(
      (_idOrEntity: any, cb: any) => cb(new Error('Void failed'), null)
    );

    const result = await deleteQuickbooksInvoice('1');

    expect(result.isError).toBe(true);
    expect(result.error).toContain('Void failed');
  });

  it('should hard-delete when explicitly requested', async () => {
    (mockQuickBooksInstance.deleteInvoice as jest.Mock).mockImplementation(
      (_idOrEntity: any, cb: any) => cb(null, { Id: '1', status: 'Deleted' })
    );

    const result = await deleteQuickbooksInvoice('1', { hardDelete: true });

    expect(result.isError).toBe(false);
    expect(mockQuickBooksInstance.deleteInvoice).toHaveBeenCalled();
    expect(mockQuickBooksInstance.voidInvoice).not.toHaveBeenCalled();
  });

  it('should surface a hard-delete error', async () => {
    (mockQuickBooksInstance.deleteInvoice as jest.Mock).mockImplementation(
      (_idOrEntity: any, cb: any) => cb(new Error('Delete failed'), null)
    );

    const result = await deleteQuickbooksInvoice('1', { hardDelete: true });

    expect(result.isError).toBe(true);
  });

  it('should handle authentication errors', async () => {
    (mockQuickbooksClient.authenticate as any).mockRejectedValue(new Error('Auth failed'));

    const result = await deleteQuickbooksInvoice('1');

    expect(result.isError).toBe(true);
    expect(result.error).toContain('Auth failed');
  });
});
