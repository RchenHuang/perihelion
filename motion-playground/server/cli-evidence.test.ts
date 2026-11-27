import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { piModelEvidence } from './cli-evidence.js';
test('actual Pi model metadata excludes prior tasks, prose claims, malformed events and linked files', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-evidence-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'session.jsonl');
  const row = (timestamp: string, role: string, model: string) => JSON.stringify({ type: 'message', timestamp, message: { role, model, provider: 'fixture' } });
  fs.writeFileSync(file, [row('2026-10-29T01:00:00Z', 'assistant', 'prior'), row('2026-10-30T01:00:00Z', 'user', 'claimed'), row('2026-10-30T01:00:01Z', 'assistant', 'actual'), row('2026-10-30T01:00:02Z', 'assistant', 'actual'), '{unfinished'].join('\n'));
  assert.deepEqual(piModelEvidence(file, '2026-10-30T01:00:00Z'), [{ model: 'actual', provider: 'fixture' }]);
  const link = path.join(dir, 'linked'); fs.symlinkSync(file, link); assert.deepEqual(piModelEvidence(link, '2026-10-30T01:00:00Z'), []);
});
