import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';
import { DataPlatform } from './data-platform.js';
import { PlatformJobs } from './platform-jobs.js';
import { PlatformRegistry } from './platform-registry.js';
import { QualityLab, labHash } from './quality-lab.js';
import { registerDataPlatform, gateExport } from './data-platform-plugin.js';
import { executePlatformEvaluation } from './platform-lab-bridge.js';
import { qualityProvenance } from './quality-provenance.js';
import type { StudioService } from './studio-service.js';
import type { LabJson } from '../src/observability/lab-types.js';

function fixture(t: { after(fn: () => void | Promise<void>): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-integration-'));
  const platform = new DataPlatform({ dir }); const registry = new PlatformRegistry(dir);
  const lab = new QualityLab({ dir: path.join(dir, 'lab'), provenance: dataset => qualityProvenance(path.resolve('.'), dataset), datasetAccess: dataset => { if (dataset.sourceReleaseId) platform.release(dataset.sourceReleaseId); }, judge: async () => [{ rubricId: 'clarity', score: 0.5, evidence: 'SYNTHETIC test stub score; no real model or human evaluation' }] });
  const jobs = new PlatformJobs({ dir, executor: (job, context) => executePlatformEvaluation(lab, job, context) });
  const studio = { state: () => ({ dataCaptureError: undefined }) } as StudioService;
  let handler!: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  registerDataPlatform({ middlewares: { use: (_prefix: string, callback: typeof handler) => { handler = callback; } } } as unknown as ViteDevServer, { platform, jobs, registry, lab, studio });
  const request = async (route: string, body?: unknown, options: { origin?: string; host?: string; remoteAddress?: string; method?: string } = {}) => {
    const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]) as unknown as IncomingMessage;
    Object.assign(req, { url: route, method: options.method ?? (body === undefined ? 'GET' : 'POST'), socket: { remoteAddress: options.remoteAddress ?? '127.0.0.1' }, headers: { host: options.host ?? 'localhost:5177', origin: options.origin, 'content-type': 'application/json' } });
    const res = new EventEmitter() as ServerResponse; let raw = ''; Object.assign(res, { destroyed: false, statusCode: 200, setHeader() {}, end(value: string) { raw = value; } });
    await handler(req, res); return { status: res.statusCode, data: JSON.parse(raw) };
  };
  t.after(async () => { jobs.close(); await lab.close(); registry.close(); platform.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { dir, platform, registry, lab, jobs, request };
}
function sample(f: ReturnType<typeof fixture>) {
  const task = f.platform.ingest({ idempotencyKey: 'fixture-ingest', taskId: 'fixture-task', projectId: 'synthetic-project', taskType: 'writing.generate', mode: 'fixture', event: 'completed', status: 'completed', input: { sourceProjectId: 'synthetic-project', capturedAt: new Date().toISOString(), context: { brief: 'SYNTHETIC data, no personal manuscript' } }, output: { text: 'SYNTHETIC output', approved: false } });
  const candidate = f.platform.curate({ taskId: task.id, split: 'validation' });
  const annotation = f.platform.annotate({ candidateId: candidate.id, author: 'fixture author', source: 'human', reason: 'SYNTHETIC test of human review protocol', rules: [{ id: 'authorization', path: 'approved', operator: 'equals', expected: false }], rubrics: [{ id: 'clarity', description: 'SYNTHETIC contract test rubric' }], evidence: ['Fixture JSON approved field'] });
  f.platform.review({ candidateId: candidate.id, annotationId: annotation.id, decision: 'approve', reviewer: 'fixture reviewer', reason: 'SYNTHETIC isolated test, not a user approval' });
  const release = f.platform.publish({ name: 'SYNTHETIC release', candidateIds: [candidate.id] });
  return { task, candidate, annotation, release };
}

test('reviewed release -> stable dataset -> durable queue -> saved trial -> gate exports preserves fixture origin', async t => {
  const f = fixture(t), { release } = sample(f);
  const first = await f.request(`/releases/${release.id}/dataset`, {}), second = await f.request(`/releases/${release.id}/dataset`, {});
  assert.equal(first.status, 201); assert.equal(first.data.dataset.id, second.data.dataset.id); assert.deepEqual(first.data.dataset.sourceModes, ['fixture']);
  const body = { releaseId: release.id, split: 'validation', mode: 'replay', arms: ['combined'], idempotencyKey: 'same-request' };
  const queued = await f.request('/jobs', body), repeated = await f.request('/jobs', body);
  assert.equal(queued.status, 202); assert.equal(queued.data.job.id, repeated.data.job.id);
  await f.jobs.runOnce(); const done = f.jobs.get(queued.data.job.id); assert.equal(done.status, 'succeeded');
  const experiment = f.lab.experiment(done.result!.experimentId); assert.equal(experiment.trials[0].rules?.[0].passed, true); assert.equal(gateExport(experiment).label, 'synthetic');
  assert.equal(experiment.provenance?.datasetReleaseId, release.id); assert.equal(f.lab.state().experiments.length, 1);
  const invalid = await f.request('/jobs', { ...body, arms: ['baseline'], idempotencyKey: 'bad-arm' }); assert.equal(invalid.status, 400); assert.equal(f.jobs.state().jobs.length, 1);
});

test('restriction affects existing lab copies, resume and source reads, while metadata supports recovery', async t => {
  const f = fixture(t), { task, release } = sample(f); const dataset = f.registry.dataset(release.id, f.platform, f.lab);
  const experiment = f.lab.createExperiment({ datasetId: dataset.id, mode: 'replay', split: 'validation' }); await f.lab.wait(experiment.id);
  const before = JSON.stringify(f.lab.state()); assert.match(before, /no personal manuscript/);
  assert.equal((await f.request(`/evidence/${task.inputHash}/retention`, { action: 'restrict', reason: 'SYNTHETIC access test' })).status, 200);
  const restricted = await f.request('/evidence?id=' + task.inputHash); assert.equal(restricted.status, 200); assert.equal(restricted.data.evidence.restricted, true); assert.equal(restricted.data.value, undefined); assert.ok(restricted.data.accessError);
  assert.doesNotMatch(JSON.stringify(f.lab.state()), /no personal manuscript/); assert.equal(f.lab.experiment(experiment.id).trials[0].output, undefined);
  assert.throws(() => f.lab.createExperiment({ datasetId: dataset.id, mode: 'replay', split: 'validation' }), /限制/); assert.throws(() => f.lab.blind(experiment.id), /限制/);
  await f.request(`/evidence/${task.inputHash}/retention`, { action: 'unrestrict', reason: 'Restore isolated fixture' }); assert.match(JSON.stringify(f.lab.state()), /no personal manuscript/);
});

test('API rejects foreign origin, DNS-rebinding host, external peer and unsupported methods', async t => {
  const f = fixture(t);
  assert.equal((await f.request('/state', undefined, { host: 'attacker.example' })).status, 403);
  assert.equal((await f.request('/state', undefined, { origin: 'https://attacker.example' })).status, 403);
  assert.equal((await f.request('/state', undefined, { remoteAddress: '192.0.2.1' })).status, 403);
  assert.equal((await f.request('/state', undefined, { method: 'DELETE' })).status, 405);
  assert.equal((await f.request('/execute', { jobId: 'nonexistent', fencingToken: 'guessed' })).status, 400);
});

test('crash after creating an experiment but before checkpoint reattaches without executing twice', async t => {
  const f = fixture(t), { release } = sample(f), dataset = f.registry.dataset(release.id, f.platform, f.lab);
  const job = f.jobs.enqueue({ kind: 'evaluation', input: { datasetId: dataset.id, split: 'validation', mode: 'replay' }, idempotencyKey: 'crash-window' });
  const experiment = f.lab.createExperiment({ ...job.input, externalJobId: job.id }); await f.lab.wait(experiment.id);
  await f.jobs.runOnce(); assert.equal(f.jobs.get(job.id).result?.experimentId, experiment.id); assert.equal(f.lab.state().experiments.length, 1);
});

test('old lease cancellation cannot stop an experiment reattached by a new fenced owner', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-fencing-')); let finish!: (value: { output: LabJson }) => void;
  const lab = new QualityLab({ dir, execute: async () => new Promise(resolve => { finish = resolve; }) });
  const data = { text: 'isolated fixture' }, dataset = lab.createDataset({ name: 'fixture', samples: [{ id: 's', name: 's', taskType: 'writing', projectFamily: 'f', split: 'dev', snapshot: { id: 'snapshot', hash: labHash(data), capturedAt: new Date().toISOString(), data }, rules: [], rubrics: [] }] });
  const jobs = new PlatformJobs({ dir }); const job = jobs.enqueue({ kind: 'evaluation', input: { datasetId: dataset.id }, idempotencyKey: 'fenced-job' });
  const old = new AbortController(), current = new AbortController(); let experimentId = '';
  const context = (controller: AbortController, token: string) => ({ jobId: job.id, signal: controller.signal, attempt: 1, fencingToken: token, remainingDurationMs: 1000, heartbeat: () => true, checkpoint: (value: { experimentId: string }) => { experimentId = value.experimentId; } });
  const first = executePlatformEvaluation(lab, job, context(old, 'old-token')).catch(error => error);
  const second = executePlatformEvaluation(lab, { ...job, result: { experimentId } }, context(current, 'new-token'));
  old.abort(); finish({ output: { text: 'one accepted result' } });
  assert.ok(await first instanceof Error); assert.equal((await second).experimentId, experimentId); assert.equal(lab.experiment(experimentId).status, 'completed');
  t.after(async () => { jobs.close(); await lab.close(); fs.rmSync(dir, { recursive: true, force: true }); });
});

test('regression releases cannot optimize, and an ad-hoc final test also consumes heldout isolation', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-heldout-'));
  const lab = new QualityLab({ dir, execute: async () => ({ output: { ok: true } }), judge: async () => [], propose: async () => { throw new Error('Proposal must never run'); } });
  t.after(async () => { await lab.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const samples = (['dev', 'validation', 'test'] as const).map(split => ({ id: split, name: split, taskType: 'writing', projectFamily: split + '-family', split, snapshot: { data: { sourceProjectId: split + '-source' } }, historicalOutput: { ok: true }, rules: [{ id: 'ok', path: 'ok', operator: 'equals', expected: true, critical: true }], rubrics: [{ id: 'clarity', description: 'SYNTHETIC isolation contract' }] }));
  const regression = lab.createDataset({ name: 'SYNTHETIC regression', sourcePurpose: 'regression', samples });
  assert.throws(() => lab.createOptimizer({ datasetId: regression.id, component: 'writing.prompt' }), /持续回归/);
  const optimization = lab.createDataset({ name: 'SYNTHETIC optimization', sourcePurpose: 'optimization', samples });
  const exposed = lab.createExperiment({ datasetId: optimization.id, split: 'test', mode: 'replay' }); await lab.wait(exposed.id);
  assert.equal(lab.experiment(exposed.id).status, 'completed');
  assert.throws(() => lab.createOptimizer({ datasetId: optimization.id, component: 'writing.prompt' }), /已经曝光/);
});
