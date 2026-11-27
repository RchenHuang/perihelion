import test from 'node:test';
import assert from 'node:assert/strict';
import { runStudioLive } from './studio.mjs';
import { validateDataset } from './core.mjs';

test('Studio adapter uses isolated quality-lab APIs and returns the actual artifact', async () => {
  const previous = globalThis.fetch; const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url, body: init.body ? JSON.parse(init.body) : undefined });
    const value = url.endsWith('/datasets') ? { dataset: { id: 'dataset-id' } } : url.endsWith('/experiments') ? { experiment: { id: 'experiment-id' } } : { experiment: { status: 'completed', trials: [{ status: 'completed', output: { draft: 'actual adapter output' } }] } };
    return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const result = await runStudioLive({ id: 'writing-case', name: 'writing', taskType: 'writing', input: { brief: 'project' }, arm: 'memory' }, 'http://127.0.0.1:5177');
    assert.deepEqual(result, { draft: 'actual adapter output' });
    assert.equal(requests[0].body.samples[0].snapshot.data.brief, 'project'); assert.deepEqual(requests[1].body.arms, ['memory']);
    assert.equal(requests.some(request => request.url.includes('/api/workflow')), false);
  } finally { globalThis.fetch = previous; }
});

test('Studio adapter rejects remote hosts and invalid task kinds', async () => {
  await assert.rejects(() => runStudioLive({ taskType: 'writing', input: {} }, 'https://example.com'), /本机/);
  await assert.rejects(() => runStudioLive({ taskType: 'unknown', input: {} }, 'http://localhost:5177'), /taskType/);
  assert.throws(() => validateDataset({ version: 1, id: 'bad', cases: [{ id: 'a', name: 'a', stage: 'writer', source: 'real', taskType: 'bad', checks: [{ name: 'x', path: '', op: 'exists' }] }] }), /taskType/);
});
