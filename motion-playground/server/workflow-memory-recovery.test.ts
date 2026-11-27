import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService } from './workflow-service.js';
import type { WorkflowRun, WorkflowReview } from '../src/workflow/types.js';
import type { CatalogEntry, EditingPlan } from '../src/overlay/editing-domain.mjs';

const catalog: CatalogEntry[] = [
  { id: 'pin-board', name: '要点', description: '列举内容', group: '要点', tags: [], defaults: { title: '两项功能', offsetX: 0 }, controls: [{ key: 'title', label: '标题', type: 'text' }, { key: 'offsetX', label: '位置', type: 'range', min: -100, max: 100, step: 1 }] },
  { id: 'caption-track', name: '字幕', description: '字幕', group: '字幕', tags: [], defaults: { lines: '', showEn: false }, controls: [] },
];
function fixture(t: { after(fn: () => void): void }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-memory-recovery-'));
  fs.mkdirSync(path.join(root, 'public', '_media'), { recursive: true }); fs.writeFileSync(path.join(root, 'public', '_media', 'audio.wav'), 'fixture'); fs.mkdirSync(path.join(root, 'exports'));
  const memory = new MemoryService(root);
  let renders = 0, extractionCalls = 0;
  memory.models.json = async (system) => {
    if (system.includes('文案分析')) return { segments: [{ cue_ids: ['cue:0'], source_quotes: ['两项功能'] }] };
    if (system.includes('调度')) return { patches: [{ card_id: 'shot-1', params: { offsetX: 20 }, source_quotes: [] }] };
    extractionCalls++; return { rule_proposals: [] };
  };
  const service = new WorkflowService(memory, {
    baseUrl: 'http://localhost:5190', mediaValidator: async () => {}, verifyMov: async () => {},
    planner: async run => ({ id: 'plan-test', name: run.name, subtitles: run.input.subtitles, duration: 2, fps: 30, notes: '', excludedIndices: [], revision: 1, segments: [{ id: 'shot-1', subtitleIndices: [0], start: 0, end: 2, text: '两项功能', kind: 'pin-board', params: { title: '两项功能', offsetX: 0 }, contentType: 'enumeration', reason: '', memoryIds: [], choiceSource: 'ai', feedback: '' }] } as EditingPlan),
    review: async run => ({ id: 'review-test', planRevision: run.planRevision, createdAt: new Date().toISOString(), checks: [], summary: '隔离审片', issues: run.planRevision === 1 ? [{ id: 'layout-test', type: 'layout', level: 'error', message: '位置需调整', cardId: 'shot-1', verdict: 'supported', repair: 'automatic' }] : [] } as WorkflowReview),
    exporter: async () => { renders++; const file = path.join(root, 'exports', 'fixture.mov'); fs.writeFileSync(file, 'movie'); return { ok: true, mov: file }; },
  });
  t.after(() => { service.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const input = { name: '学习恢复', script: '两项功能', subtitles: [{ start: 0, end: 2, text: '两项功能' }], duration: 2, fps: 30, audioUrl: '/_media/audio.wav', catalog, excludedIndices: [] };
  const exportRun = async () => {
    let run = service.create(input); service.action({ id: run.id, revision: run.revision, action: 'start' }); await service.idle(run.id); run = service.get(run.id);
    assert.equal(run.status, 'ready');
    service.action({ id: run.id, revision: run.revision, action: 'export' }); await service.idle(run.id); return service.get(run.id);
  };
  const retry = async (run: WorkflowRun) => { service.action({ id: run.id, revision: run.revision, action: 'retry_memory' }); await service.idle(run.id); return service.get(run.id); };
  return { root, memory, service, exportRun, retry, renders: () => renders, extractionCalls: () => extractionCalls };
}

test('交付完成后可单独补存案例，复用双MOV且自动返工不会成为用户偏好', async t => {
  const f = fixture(t), capture = f.memory.capture.bind(f.memory);
  let fail = true;
  f.memory.capture = input => { if (fail) throw new Error('模拟案例存储故障'); return capture(input); };
  const delivered = await f.exportRun();
  assert.equal(delivered.status, 'completed'); assert.ok(delivered.export!.memoryError); assert.equal(f.renders(), 2);
  const doc = structuredClone(delivered.doc), events = structuredClone(delivered.decisionEvents);
  fail = false; f.memory.models.ready = () => true;
  const restored = await f.retry(delivered);
  assert.equal(restored.status, 'completed'); assert.equal(restored.export!.memoryError, undefined); assert.ok(restored.export!.memoryCaseId);
  assert.equal(f.renders(), 2); assert.deepEqual(restored.doc, doc); assert.deepEqual(restored.decisionEvents, events);
  assert.equal(restored.planRevision, delivered.planRevision); assert.equal(restored.export!.motionMov, delivered.export!.motionMov); assert.equal(restored.export!.subtitleMov, delivered.export!.subtitleMov); assert.equal(restored.export!.completedAt, delivered.export!.completedAt);
  assert.equal(f.memory.store.entries().filter(e => e.kind === 'case').length, 1); assert.equal(f.memory.store.entries().filter(e => e.layer === 'L1').length, 0);
  assert.equal(f.extractionCalls(), 0); assert.equal(f.memory.store.jobs()[0].status, 'done');
  assert.throws(() => f.service.action({ id: restored.id, revision: restored.revision, action: 'retry_memory' }), /没有需要重试/);
});

test('缺失字幕MOV时不保存案例，失败仍保留完成状态，修改版本使旧重试失效', async t => {
  const f = fixture(t), capture = f.memory.capture.bind(f.memory);
  f.memory.capture = () => { throw new Error('模拟案例存储故障'); };
  const delivered = await f.exportRun(), subtitle = delivered.export!.subtitleMov!;
  fs.unlinkSync(subtitle); f.memory.capture = capture;
  let restored = await f.retry(delivered);
  assert.equal(restored.status, 'completed'); assert.match(restored.export!.memoryError!, /透明MOV/); assert.equal(f.renders(), 2); assert.equal(f.memory.store.entries().filter(e => e.kind === 'case').length, 0);
  assert.equal(f.service.outputFile(restored.id, 'motion'), delivered.export!.motionMov);
  fs.writeFileSync(subtitle, 'movie'); restored = await f.retry(restored);
  assert.equal(restored.export!.memoryError, undefined); assert.equal(f.renders(), 2);
  const changed = structuredClone(restored.doc!); changed.cards[0].params.offsetX = 25;
  const newer = f.service.saveEdit({ id: restored.id, revision: restored.revision, doc: changed });
  assert.throws(() => f.service.action({ id: newer.id, revision: newer.revision, action: 'retry_memory' }), /没有需要重试/);
  assert.throws(() => f.service.action({ id: newer.id, revision: delivered.revision, action: 'retry_memory' }), /新状态/);
});

test('案例写入成功而学习队列写入失败后，重复MOV补齐缺失任务；已有任务和JSON不重排', t => {
  const f = fixture(t), job = f.memory.store.job.bind(f.memory.store);
  const mov = path.join(f.root, 'exports', 'case.mov'); fs.writeFileSync(mov, 'movie');
  const input = { exportKind: 'mov', mov, projectName: '队列恢复', origin: { cards: [] }, final: { cards: [] }, cues: [], duration: 2, runId: 'job-recovery', projectRevision: 1, decisionEvents: [] };
  f.memory.store.job = () => { throw new Error('模拟队列写入失败'); };
  assert.throws(() => f.memory.capture(input), /队列写入失败/);
  assert.equal(f.memory.store.entries().filter(e => e.kind === 'case').length, 1); assert.equal(f.memory.store.jobs().length, 0);
  f.memory.store.job = job;
  const restored = f.memory.capture(input);
  assert.equal(restored.duplicate, true); assert.equal(f.memory.store.jobs().length, 1);
  const savedJob = f.memory.store.jobs()[0];
  assert.deepEqual(f.memory.capture(input), restored); assert.deepEqual(f.memory.store.jobs(), [savedJob]);
  const json = { ...input, exportKind: 'json' };
  f.memory.capture(json); assert.equal(f.memory.capture(json).learning, false); assert.deepEqual(f.memory.store.jobs(), [savedJob]);
});
