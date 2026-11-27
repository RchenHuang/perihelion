import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'puppeteer';
import { runPlatformVisual } from './platform-visual.js';

test('unconfigured AI checks remain unavailable with all steps unexecuted', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-unavailable-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = await runPlatformVisual({ root: '.', page: {} as Page, outDir: dir, modelConfigured: false });
  assert.equal(result.status, 'unavailable'); assert.ok(result.steps.every(step => step.status === 'not_run')); assert.equal(result.steps.some(step => step.status === 'passed'), false); assert.equal(fs.readdirSync(dir).length, 1);
});
test('fixture agent failure blocks later assertions; adapter tests do not become real visual evidence', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-contract-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let assertions = 0, destroyed = false;
  const result = await runPlatformVisual({ root: '.', page: {} as Page, outDir: dir, modelConfigured: true, createAgent: () => ({ aiAct: async () => { throw new Error('SYNTHETIC adapter failure'); }, aiAssert: async () => { assertions++; }, destroy: async () => { destroyed = true; } }) });
  assert.equal(result.status, 'failed'); assert.equal(result.steps[0].status, 'failed'); assert.equal(result.steps[1].status, 'not_run'); assert.equal(assertions, 0); assert.equal(destroyed, true);
});
