import { jest, describe, it, expect } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { recordWrite, resolveLogPath, __setAuditClock } from '../../../src/helpers/write-audit';

describe('recordWrite', () => {
  it('appends one JSON line per write with a timestamp and the entry fields', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbo-audit-'));
    const file = path.join(dir, 'writes.jsonl');
    process.env.QBO_WRITE_AUDIT_PATH = file;
    __setAuditClock(() => '2026-07-03T12:00:00.000Z');

    recordWrite({ tool: 'create_invoice', outcome: 'created', entityId: '42', payloadHash: 'abc' });
    recordWrite({ tool: 'create_payment', outcome: 'dry_run', payloadHash: 'def' });

    const lines = fs.readFileSync(file, 'utf-8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0])).toMatchObject({
      ts: '2026-07-03T12:00:00.000Z',
      tool: 'create_invoice',
      outcome: 'created',
      entityId: '42',
    });
    expect(JSON.parse(lines[1]).outcome).toBe('dry_run');
  });

  it('creates the log directory if it does not exist', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbo-audit-'));
    const file = path.join(dir, 'nested', 'deep', 'writes.jsonl');
    process.env.QBO_WRITE_AUDIT_PATH = file;

    recordWrite({ tool: 'create_invoice', outcome: 'created' });

    expect(fs.existsSync(file)).toBe(true);
  });

  it('never throws on a write failure — it logs to stderr and swallows', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbo-audit-'));
    const asFile = path.join(dir, 'blocker');
    fs.writeFileSync(asFile, 'x'); // a regular file where a directory is expected
    // mkdir under a file path fails with ENOTDIR
    process.env.QBO_WRITE_AUDIT_PATH = path.join(asFile, 'child', 'writes.jsonl');

    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => recordWrite({ tool: 'create_payment', outcome: 'error' })).not.toThrow();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('resolveLogPath', () => {
  // Pure resolution test — avoids writing to the real production log at the
  // default path.
  it('honors the env override and otherwise defaults under logs/', () => {
    const saved = process.env.QBO_WRITE_AUDIT_PATH;
    try {
      process.env.QBO_WRITE_AUDIT_PATH = '/tmp/custom-audit.jsonl';
      expect(resolveLogPath()).toBe('/tmp/custom-audit.jsonl');

      delete process.env.QBO_WRITE_AUDIT_PATH;
      expect(resolveLogPath()).toMatch(/logs[\\/]qbo-writes\.jsonl$/);
    } finally {
      if (saved !== undefined) {
        process.env.QBO_WRITE_AUDIT_PATH = saved;
      }
    }
  });
});
