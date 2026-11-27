import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, PassThrough } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';
import { qualityLabAsset, registerQualityLab } from './quality-lab-plugin.js';
import { QualityLab } from './quality-lab.js';

function harness(lab: QualityLab) {
  let handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  registerQualityLab({ middlewares: { use: (_prefix: string, callback: typeof handler) => { handler = callback; } } } as unknown as ViteDevServer, lab);
  return async (route: string, body?: unknown, options: { origin?: string; remoteAddress?: string } = {}) => {
    const request = Readable.from(body === undefined ? [] : [JSON.stringify(body)]) as unknown as IncomingMessage;
    Object.assign(request, { url: route, method: body === undefined ? 'GET' : 'POST', socket: { remoteAddress: options.remoteAddress ?? '127.0.0.1' }, headers: { host: 'localhost:5177', origin: options.origin, 'content-type': 'application/json' } });
    let output = ''; const response = { destroyed: false, statusCode: 200, setHeader() {}, end(value: string) { output = value; } } as unknown as ServerResponse;
    await handler!(request, response); return { status: response.statusCode, data: JSON.parse(output) };
  };
}

test('QualityLab API persists actual captured input, starts async jobs and exposes anonymous outputs', async () => {
  const lab = new QualityLab({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'quality-plugin-')), capture: async ({ projectId }) => ({ projectId, brief: 'actual source' }), execute: async context => ({ output: { text: (context.input.data as { brief: string }).brief } }) });
  const request = harness(lab);
  const capture = await request('/capture', { projectId: 'isolated-project', taskType: 'writing' }); assert.equal(capture.status, 200); assert.equal(capture.data.snapshot.data.brief, 'actual source');
  const dataset = await request('/datasets', { name: 'API data', samples: [{ id: 'api-sample', name: 'api sample', taskType: 'writing', projectFamily: 'api-family', split: 'dev', snapshot: capture.data.snapshot, rules: [{ id: 'text', path: 'text', operator: 'equals', expected: 'actual source' }], rubrics: [] }] }); assert.equal(dataset.status, 201);
  const started = await request('/experiments', { datasetId: dataset.data.dataset.id }); assert.equal(started.status, 202); await lab.wait(started.data.experiment.id);
  const experiment = await request('/experiment?id=' + started.data.experiment.id); assert.equal(experiment.data.experiment.summary.hardPassRate, 1);
  const anonymous = await request('/blind?experimentId=' + started.data.experiment.id); assert.equal(anonymous.data.items.length, 1); assert.equal('arm' in anonymous.data.items[0], false);
  const rated = await request('/ratings', { experimentId: started.data.experiment.id, trialId: anonymous.data.items[0].trialId, rubricId: 'overall', score: 4, evidence: 'Verified the original source' }); assert.equal(rated.data.experiment.summary.humanRatings, 1);
  const state = await request('/state'); assert.equal(state.data.experiments.length, 1); assert.equal(state.data.capabilities.capture, true);
});

test('QualityLab API refuses foreign origin, non-loopback requests and invalid snapshots', async () => {
  const request = harness(new QualityLab({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'quality-plugin-')) }));
  assert.equal((await request('/state', undefined, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await request('/state', undefined, { remoteAddress: '192.168.1.10' })).status, 403);
  assert.equal((await request('/datasets', { name: 'bad', samples: [{}] })).status, 400);
  assert.equal((await request('/not-found', {})).status, 404);
});


test('content-addressed asset lookup allows frozen files and rejects traversal or escaping symlinks', () => {
  const lab = new QualityLab({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'quality-assets-')) });
  const media = path.join(lab.dir, 'media'); fs.mkdirSync(media); const name = 'a'.repeat(64) + '.png'; fs.writeFileSync(path.join(media, name), 'frozen');
  const asset = qualityLabAsset(lab, name); assert.equal(asset.size, 6); assert.equal(asset.mime, 'image/png');
  assert.throws(() => qualityLabAsset(lab, '../outside.png'), /素材标识/);
  const outside = path.join(lab.dir, 'outside.png'); fs.writeFileSync(outside, 'outside'); const link = 'b'.repeat(64) + '.png'; fs.symlinkSync(outside, path.join(media, link));
  assert.throws(() => qualityLabAsset(lab, link), /冻结目录/);
});


test('frozen asset route streams immutable bytes, supports ranges and HEAD without exposing paths', async () => {
  const lab = new QualityLab({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'quality-range-')) });
  fs.mkdirSync(path.join(lab.dir, 'media')); const name = 'c'.repeat(64) + '.mp4'; fs.writeFileSync(path.join(lab.dir, 'media', name), '0123456789');
  let handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  registerQualityLab({ middlewares: { use: (_prefix: string, callback: typeof handler) => { handler = callback; } } } as unknown as ViteDevServer, lab);
  const request = async (method: string, range?: string) => {
    const input = Readable.from([]) as unknown as IncomingMessage;
    Object.assign(input, { url: '/assets/' + name, method, socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost:5177', range } });
    const stream = new PassThrough(); const chunks: Buffer[] = []; const headers: Record<string, unknown> = {}; stream.on('data', chunk => chunks.push(Buffer.from(chunk)));
    const response = Object.assign(stream, { statusCode: 200, setHeader(key: string, value: unknown) { headers[key] = value; } }) as unknown as ServerResponse;
    const finished = new Promise<void>(resolve => stream.once('finish', () => resolve()));
    await handler!(input, response); await finished; return { status: response.statusCode, headers, text: Buffer.concat(chunks).toString('utf8') };
  };
  const whole = await request('GET'); assert.equal(whole.text, '0123456789'); assert.equal(whole.headers['Content-Type'], 'video/mp4');
  const partial = await request('GET', 'bytes=2-5'); assert.equal(partial.status, 206); assert.equal(partial.text, '2345'); assert.equal(partial.headers['Content-Range'], 'bytes 2-5/10');
  const head = await request('HEAD'); assert.equal(head.text, ''); assert.equal(head.headers['Content-Length'], 10);
  const invalid = await request('GET', 'bytes=100-200'); assert.equal(invalid.status, 416); assert.equal(invalid.text, '');
});
