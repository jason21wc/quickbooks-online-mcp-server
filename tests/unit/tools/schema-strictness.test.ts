import { describe, it, expect } from '@jest/globals';
import { readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

// Every tool schema must be .strict(). Zod's default z.object() silently STRIPS
// unknown keys, which is how update_payment executed a live write on dry_run:true
// and silently dropped deposit_to_account_ref (live incident 2026-07-05, payments
// 3237/3238 — see docs/COWORK-HARDENING-RULES.md §1). A tool that doesn't map a
// parameter must reject it loudly, never ignore it.

const toolsDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/tools'
);
const files = readdirSync(toolsDir).filter((f) => f.endsWith('.tool.ts'));

const tools: Array<[string, string, any]> = [];
for (const file of files) {
  const mod: any = await import(`../../../src/tools/${file.replace(/\.ts$/, '')}`);
  for (const [exportName, value] of Object.entries(mod)) {
    const v: any = value;
    if (v && typeof v === 'object' && v.name && v.schema && v.handler) {
      tools.push([`${file} → ${exportName}`, v.name, v]);
    }
  }
}

describe('tool schema strictness (no silent parameter drops)', () => {
  it('covers the full registered tool surface', () => {
    expect(files.length).toBe(140);
    expect(tools.length).toBe(140);
  });

  it.each(tools)('%s rejects unknown parameters', (_label, _toolName, def) => {
    expect((def.schema as any)._def.unknownKeys).toBe('strict');

    const parsed = def.schema.safeParse({ __unknown_param__: true });
    expect(parsed.success).toBe(false);
    const codes = parsed.error.issues.map((i: any) => i.code);
    expect(codes).toContain('unrecognized_keys');
  });
});
