import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { PlatformJobs } from './platform-jobs.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-platform-jobs-'));
const input = (key = 'request') => ({ kind: 'evaluation' as const, input: { datasetId: 'immutable-dataset' }, idempotencyKey: key, retryBackoffMs: 0 });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('idempotency survives reopen and rejects a different payload under the same key', () => {
  const dir = temp(); const first = new PlatformJobs({ dir }); const job = first.enqueue(input()); first.close();
  const reopened = new PlatformJobs({ dir });
  assert.equal(reopened.enqueue(input()).id, job.id);
  assert.throws(() => reopened.enqueue({ ...input(), input: { datasetId: 'changed' } }), /different payload/);
  assert.equal(reopened.state().jobs.length, 1); reopened.close();
});

test('atomic claims exclude a concurrent worker and checkpointed identity is kept through bounded retry', async () => {
  const dir = temp(); let release!: () => void;
  const first = new PlatformJobs({ dir, executor: async (_job, context) => { context.checkpoint({ experimentId: 'same-experiment' }); await new Promise<void>(resolve => { release = resolve; }); throw new Error('Transient interruption'); } });
  const second = new PlatformJobs({ dir, executor: async job => { assert.equal(job.result?.experimentId, 'same-experiment'); return { experimentId: 'same-experiment' }; } });
  const job = first.enqueue(input()); const attempt = first.runOnce();
  assert.equal(await second.runOnce(), false); release(); await attempt;
  assert.equal(first.get(job.id).status, 'queued'); assert.equal(await second.runOnce(), true);
  assert.equal(second.get(job.id).status, 'succeeded'); assert.equal(second.get(job.id).attempts.length, 2);
  first.close(); second.close();
});

test('expired lease is recovered without stealing healthy work; stale results cannot overwrite retry', async () => {
  let time = 1000; const dir = temp(); let release!: () => void;
  const first = new PlatformJobs({ dir, leaseMs: 100, now: () => time, executor: async () => { await new Promise<void>(resolve => { release = resolve; }); return { experimentId: 'stale' }; } });
  const second = new PlatformJobs({ dir, leaseMs: 100, now: () => time, executor: async () => ({ experimentId: 'new-result' }) });
  const job = first.enqueue(input()); const attempt = first.runOnce();
  assert.equal(second.recoverExpired(), 0); time += 101; assert.equal(second.recoverExpired(), 1);
  assert.equal(await second.runOnce(), true); release(); await attempt;
  const final = second.get(job.id); assert.equal(final.status, 'succeeded'); assert.equal(final.result?.experimentId, 'new-result');
  assert.equal(final.attempts[0].status, 'interrupted'); assert.equal(final.elapsedMs, 100); first.close(); second.close();
});

test('cancel and stop fence uncooperative executors; resume cannot reset attempts or duration budgets', async () => {
  let time = 1000; const releases: (() => void)[] = [];
  const worker = new PlatformJobs({ dir: temp(), now: () => time, executor: async (_job, context) => {
    context.checkpoint({ experimentId: 'original' }); await new Promise<void>(resolve => releases.push(resolve)); return { experimentId: 'late' };
  } });
  const cancelled = worker.enqueue(input('cancel')); const cancelledRun = worker.runOnce(); worker.cancel(cancelled.id); await cancelledRun;
  releases[0](); await wait(0); assert.equal(worker.get(cancelled.id).status, 'cancelled'); assert.equal(worker.get(cancelled.id).result?.experimentId, 'original');
  assert.throws(() => worker.resume(cancelled.id), /Only interrupted/);
  const job = worker.enqueue({ ...input('stop'), maxAttempts: 2, maxDurationMs: 100 });
  const attempt1 = worker.runOnce(); time += 40; worker.stop(); await attempt1;
  assert.equal(worker.get(job.id).elapsedMs, 40); assert.equal(worker.resume(job.id).elapsedMs, 40);
  const attempt2 = worker.runOnce(); time += 61; worker.stop(); await attempt2;
  assert.equal(worker.get(job.id).elapsedMs, 101); assert.throws(() => worker.resume(job.id), /budget exhausted/);
  releases.slice(1).forEach(release => release()); worker.close();
});

test('attempt exhaustion and checkpoint replacement fail instead of silently running a second experiment', async () => {
  const worker = new PlatformJobs({ dir: temp(), executor: async (_job, context) => { context.checkpoint({ experimentId: 'first' }); return { experimentId: 'second' }; } });
  const job = worker.enqueue({ ...input(), maxAttempts: 1 }); await worker.runOnce();
  const result = worker.get(job.id); assert.equal(result.status, 'failed'); assert.equal(result.result?.experimentId, 'first');
  assert.match(result.error!, /changed the checkpointed/); assert.throws(() => worker.resume(job.id), /budget exhausted/); worker.close();
});

test('duration deadline fences an executor that ignores abort and bounded retries obey exponential backoff', async () => {
  const deadline = new PlatformJobs({ dir: temp(), executor: async () => new Promise(() => {}) });
  const stuck = deadline.enqueue({ ...input(), maxDurationMs: 100 }); await deadline.runOnce();
  assert.equal(deadline.get(stuck.id).status, 'failed'); assert.throws(() => deadline.resume(stuck.id), /budget exhausted/); deadline.close();
  let time = 1000; const retries = new PlatformJobs({ dir: temp(), now: () => time, executor: async () => { throw new Error('retry'); } });
  const job = retries.enqueue({ ...input(), maxAttempts: 2, retryBackoffMs: 50 }); await retries.runOnce();
  assert.equal(retries.get(job.id).nextRunAt, new Date(1050).toISOString()); assert.equal(await retries.runOnce(), false);
  time = 1050; await retries.runOnce(); assert.equal(retries.get(job.id).status, 'failed'); assert.equal(retries.get(job.id).attempt, 2); retries.close();
});

test('process crash leaves a durable leased attempt that another process recovers after expiry', async () => {
  const dir = temp(); const owner = new PlatformJobs({ dir }); const job = owner.enqueue(input()); owner.close();
  const moduleUrl = new URL('./platform-jobs.ts', import.meta.url).href;
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `import { PlatformJobs } from ${JSON.stringify(moduleUrl)}; const worker = new PlatformJobs({dir:${JSON.stringify(dir)},leaseMs:90,executor:async(_job,ctx)=>{ctx.checkpoint({experimentId:'crash-checkpoint'});process.stdout.write('CLAIMED\\n');await new Promise(()=>{});}});worker.start();setInterval(()=>{},1000);`], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise<void>((resolve, reject) => { let output = ''; const timeout = setTimeout(() => reject(new Error('Child did not claim a job')), 10_000); child.stdout.on('data', data => { output += data.toString(); if (output.includes('CLAIMED')) { clearTimeout(timeout); resolve(); } }); child.once('error', reject); child.once('exit', code => { if (!output.includes('CLAIMED')) { clearTimeout(timeout); reject(new Error('Child exited before claim: ' + code)); } }); });
    child.kill('SIGKILL'); await once(child, 'exit'); await wait(130);
    const recovery = new PlatformJobs({ dir, leaseMs: 90, executor: async saved => { assert.equal(saved.result?.experimentId, 'crash-checkpoint'); return { experimentId: 'crash-checkpoint' }; } });
    assert.equal(await recovery.runOnce(), true); assert.equal(recovery.get(job.id).status, 'succeeded'); assert.equal(recovery.get(job.id).attempt, 2); recovery.close();
  } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }
});
