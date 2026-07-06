import { describe, it, expect } from '@jest/globals';
import {
  reserveCreate,
  hashPayload,
  __setIdempotencyClock,
} from '../../../src/helpers/idempotency';

// Note: tests/setup.ts calls __resetIdempotency() after each test, which also
// restores the clock — so each test starts from a clean store and real clock.

describe('hashPayload', () => {
  it('is stable regardless of object key order', () => {
    expect(hashPayload({ a: 1, b: 2 })).toBe(hashPayload({ b: 2, a: 1 }));
  });

  it('differs when content differs', () => {
    expect(hashPayload({ a: 1 })).not.toBe(hashPayload({ a: 2 }));
  });

  it('handles arrays, nested objects, primitives and null', () => {
    expect(hashPayload([1, { x: 1 }])).toBe(hashPayload([1, { x: 1 }]));
    expect(hashPayload({ a: [{ b: 1 }], c: null, d: 'x' })).toBe(
      hashPayload({ d: 'x', c: null, a: [{ b: 1 }] })
    );
    expect(typeof hashPayload('s')).toBe('string');
    expect(typeof hashPayload(5)).toBe('string');
    expect(typeof hashPayload(null)).toBe('string');
  });
});

describe('reserveCreate', () => {
  it('allows the first create and blocks an identical one within the window', () => {
    const first = reserveCreate({ toolName: 'create_invoice', payload: { a: 1 } });
    expect(first.blocked).toBe(false);
    expect(first.requestId).toBeUndefined();

    const second = reserveCreate({ toolName: 'create_invoice', payload: { a: 1 } });
    expect(second.blocked).toBe(true);
    expect(second.message).toContain('Possible duplicate');
    expect(second.message).toContain('5 min');
    // settle on a blocked reservation is a safe no-op
    expect(() => second.settle('created')).not.toThrow();
  });

  it('scopes the guard per tool name', () => {
    reserveCreate({ toolName: 'create_invoice', payload: { a: 1 } });
    const other = reserveCreate({ toolName: 'create_payment', payload: { a: 1 } });
    expect(other.blocked).toBe(false);
  });

  it('lets allow_duplicate bypass the guard', () => {
    reserveCreate({ toolName: 't', payload: { a: 1 } });
    const forced = reserveCreate({ toolName: 't', payload: { a: 1 }, allowDuplicate: true });
    expect(forced.blocked).toBe(false);
  });

  it('forwards a valid explicit key as requestId and guards by that key', () => {
    const r = reserveCreate({ toolName: 't', payload: { a: 1 }, idempotencyKey: 'abc-123.KEY_9' });
    expect(r.requestId).toBe('abc-123.KEY_9');

    // Same key, DIFFERENT payload → still blocked (key is the dedup identity).
    const r2 = reserveCreate({ toolName: 't', payload: { a: 999 }, idempotencyKey: 'abc-123.KEY_9' });
    expect(r2.blocked).toBe(true);
  });

  it('rejects an invalid idempotency key without reserving anything', () => {
    const bad = reserveCreate({ toolName: 't', payload: {}, idempotencyKey: 'has space!' });
    expect(bad.blocked).toBe(true);
    expect(bad.message).toContain('Invalid idempotency_key');
    expect(bad.requestId).toBeUndefined();
    expect(() => bad.settle('created')).not.toThrow();

    const tooLong = reserveCreate({ toolName: 't', payload: {}, idempotencyKey: 'x'.repeat(51) });
    expect(tooLong.blocked).toBe(true);
  });

  it('settle("rejected") frees the slot for a real retry', () => {
    const r = reserveCreate({ toolName: 't', payload: { a: 1 } });
    r.settle('rejected');
    const retry = reserveCreate({ toolName: 't', payload: { a: 1 } });
    expect(retry.blocked).toBe(false);
  });

  it('settle("created") keeps the slot so a retry is blocked', () => {
    const r = reserveCreate({ toolName: 't', payload: { a: 1 } });
    r.settle('created');
    expect(reserveCreate({ toolName: 't', payload: { a: 1 } }).blocked).toBe(true);
  });

  it('settle("ambiguous") keeps the slot (outcome unknown → block retry)', () => {
    const r = reserveCreate({ toolName: 't', payload: { a: 1 } });
    r.settle('ambiguous');
    expect(reserveCreate({ toolName: 't', payload: { a: 1 } }).blocked).toBe(true);
  });

  it('expires reservations after the TTL', () => {
    let t = 1000;
    __setIdempotencyClock(() => t);
    reserveCreate({ toolName: 't', payload: { a: 1 }, ttlMs: 1000 });

    t = 2001; // past 1000 + 1000
    const after = reserveCreate({ toolName: 't', payload: { a: 1 }, ttlMs: 1000 });
    expect(after.blocked).toBe(false);
  });

  it('reports the configured window in the duplicate message', () => {
    reserveCreate({ toolName: 't', payload: { a: 1 }, ttlMs: 120000 });
    const blocked = reserveCreate({ toolName: 't', payload: { a: 1 }, ttlMs: 120000 });
    expect(blocked.message).toContain('2 min');
  });
});
