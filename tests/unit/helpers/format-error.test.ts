import { formatError, hasQboFault } from '../../../src/helpers/format-error';

describe('formatError', () => {
  it('should format Error instances', () => {
    const error = new Error('Something went wrong');
    expect(formatError(error)).toBe('Error: Something went wrong');
  });

  it('should format string errors', () => {
    expect(formatError('A string error')).toBe('Error: A string error');
  });

  it('should format unknown error types', () => {
    const unknownError = { code: 500, message: 'Server error' };
    expect(formatError(unknownError)).toBe(
      'Unknown error: {"code":500,"message":"Server error"}'
    );
  });

  it('should handle null errors', () => {
    expect(formatError(null)).toBe('Unknown error: null');
  });

  it('should handle undefined errors', () => {
    expect(formatError(undefined)).toBe('Unknown error: undefined');
  });

  it('should handle number errors', () => {
    expect(formatError(404)).toBe('Unknown error: 404');
  });

  it('should extract a QBO Fault with code, message and detail', () => {
    const qboError = {
      Fault: {
        Error: [
          {
            code: '6240',
            Message: 'Duplicate Name Exists Error',
            Detail: 'The name supplied already exists.',
          },
        ],
        type: 'ValidationFault',
      },
    };
    expect(formatError(qboError)).toBe(
      'QBO Fault type=ValidationFault: code 6240: Duplicate Name Exists Error — The name supplied already exists.'
    );
  });

  it('should handle a QBO Fault whose Error is a single object (not an array)', () => {
    const qboError = { Fault: { Error: { code: 610, Message: 'Object Not Found' } } };
    expect(formatError(qboError)).toBe('QBO Fault: code 610: Object Not Found');
  });

  it('should handle a QBO Fault with no Error entries', () => {
    expect(formatError({ Fault: { type: 'SystemFault' } })).toBe('QBO Fault type=SystemFault');
  });

  it('should handle a QBO Fault Error that has a message but no code', () => {
    expect(formatError({ Fault: { Error: [{ Message: 'Something went wrong' }] } })).toBe(
      'QBO Fault: Something went wrong'
    );
  });
});

describe('hasQboFault', () => {
  it('is true when the error carries a QBO Fault (QBO reached and rejected it)', () => {
    expect(hasQboFault({ Fault: { Error: [{ code: '6240' }] } })).toBe(true);
    expect(hasQboFault({ fault: { error: { code: 610 } } })).toBe(true);
  });

  it('is false for transport/plain errors (outcome unknown)', () => {
    expect(hasQboFault(new Error('ETIMEDOUT'))).toBe(false);
    expect(hasQboFault('some string')).toBe(false);
    expect(hasQboFault(null)).toBe(false);
  });
});
