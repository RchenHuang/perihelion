import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DataPlatform } from './data-platform.js';
import { QualityLab } from './quality-lab.js';
import type { PlatformCurateInput, PlatformIngest } from '../src/observability/platform-types.js';
import type { LabJson } from '../src/observability/lab-types.js';
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function fixture(t: { after(fn: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-data-platform-'));
  const store = new DataPlatform({ dir });
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { dir, store };
}
function ingest(store: DataPlatform, overrides: Partial<PlatformIngest> = {}) {
  return store.ingest({ idempotencyKey: 'event-1', taskId: 'task-1', projectId: 'project-1', taskType: 'writing.generate', mode: 'fixture', event: 'completed', status: 'completed', input: { sourceProjectId: 'project-1', context: { topic: '如何做好城市公共交通', writingMemory: { rules: [] } }, learning: false }, output: { text: '样本输出' }, ...overrides });
}
function approved(store: DataPlatform, input: PlatformCurateInput) {
  const candidate = store.curate(input);
  const annotation = store.annotate({ candidateId: candidate.id, author: 'isolated-test', source: 'human', rules: [{ id: 'text', path: 'text', operator: 'exists', critical: true }], evidence: ['测试资料的 text 字段'], reason: '测试明确约束' });
  return store.review({ candidateId: candidate.id, annotationId: annotation.id, decision: 'approve', reviewer: 'isolated-test', reason: '已核对测试输入与标注位置' });
}

test('event ledger is idempotent, versioned, independent across execution modes, and survives reopening', t => {
  const { dir, store } = fixture(t);
  const first = ingest(store); assert.equal(first.version, 1);
  assert.equal(ingest(store).id, first.id); assert.equal(store.task(first.id).version, 1);
  assert.throws(() => ingest(store, { status: 'failed' }), /幂等键/);
  const production = ingest(store, { idempotencyKey: 'prod', mode: 'production' }); assert.notEqual(production.id, first.id);
  const second = new DataPlatform({ dir }); t.after(() => second.close());
  second.ingest({ idempotencyKey: 'later', taskId: 'task-1', projectId: 'project-1', taskType: 'writing.generate', mode: 'fixture', event: 'feedback', status: 'completed', feedback: { scope: 'task', before: '初稿', after: '改稿' } });
  assert.equal(store.task(first.id).version, 2); assert.equal(store.task(first.id).events.length, 2);
  assert.equal(store.state().metrics.fixture.tasks, 1); assert.equal(store.state().metrics.production.tasks, 1);
});

test('out-of-order old events remain auditable without rolling latest task status backwards', t => {
  const { store } = fixture(t);
  const task = ingest(store, { at: '2026-11-06T12:00:00Z' });
  store.ingest({ idempotencyKey: 'late-arrival', taskId: 'task-1', projectId: 'project-1', taskType: 'writing.generate', mode: 'fixture', event: 'running', status: 'running', at: '2026-11-06T11:00:00Z' });
  const current = store.task(task.id); assert.equal(current.status, 'completed'); assert.equal(current.events.length, 2);
});

test('future memory or reference revisions cannot be laundered into an earlier captured task', t => {
  const { store } = fixture(t);
  const task = ingest(store, { input: { capturedAt: '2026-11-01T00:00:00.000Z', context: { writingMemory: { rules: [{ id: 'future-rule', createdAt: '2026-11-02T00:00:00.000Z' }] } } } });
  assert.throws(() => store.curate({ taskId: task.id }), /未来上下文/);
});

test('CAS stores deduplicated redacted evidence, preserves frozen local motion paths, and rejects tampering/path traversal', t => {
  const { dir, store } = fixture(t);
  const input: LabJson = { context: { script: '联系 abc@example.com 或 13812345678', apiKey: 'very-secret', authorization: 'Bearer this-is-very-secret' }, assets: [{ path: '/private/material/13812345678/source.mov', url: '/api/media/asset-1', sha256: 'frozen-1' }] };
  const task = ingest(store, { input });
  const data = store.evidence(task.inputHash!) as Record<string, LabJson>;
  assert.equal((data.context as Record<string, LabJson>).apiKey, null);
  assert.equal((data.context as Record<string, LabJson>).script, '联系 [email] 或 [phone]');
  assert.equal(((data.assets as LabJson[])[0] as Record<string, LabJson>).path, '/private/material/13812345678/source.mov');
  assert.ok(store.evidenceMetadata(task.inputHash!).redaction.paths.length >= 3);
  ingest(store, { idempotencyKey: 'another-task', taskId: 'task-2', input });
  assert.equal(store.state().evidence.count, 2); // one input + one shared output
  assert.throws(() => store.evidence('../platform.sqlite'), /指纹/);
  fs.writeFileSync(path.join(dir, 'evidence', task.inputHash! + '.json'), '{}');
  assert.throws(() => store.evidence(task.inputHash!), /完整性/);
});

test('model suggestions need reasoned human approval; new immutable annotation invalidates old approval', t => {
  const { dir, store } = fixture(t); const task = ingest(store); const candidate = store.curate({ taskId: task.id });
  const suggestion = store.annotate({ candidateId: candidate.id, author: 'fixture-model', source: 'model', rubrics: [{ id: 'clarity', description: '结构清晰且观点保持' }], evidence: ['输出第一段'], reason: '模型草拟，待人工核对' });
  assert.equal(store.candidate(candidate.id).status, 'pending');
  assert.throws(() => store.publish({ name: '未审核', candidateIds: [candidate.id] }), /人工审核/);
  store.review({ candidateId: candidate.id, annotationId: suggestion.id, decision: 'approve', reviewer: 'test-human', reason: '逐条核对测试证据' });
  const published = store.publish({ name: '不可变 v1', candidateIds: [candidate.id] });
  const revision = store.annotate({ candidateId: candidate.id, parentAnnotationId: suggestion.id, author: 'test-human', source: 'human', rubrics: [{ id: 'clarity', description: '新版本评分标准' }], evidence: ['修改位置'], reason: '补充细则' });
  assert.notEqual(revision.id, suggestion.id); assert.equal(store.candidate(candidate.id).status, 'pending');
  assert.throws(() => store.review({ candidateId: candidate.id, annotationId: suggestion.id, decision: 'approve', reviewer: 'human', reason: '尝试沿用旧版本' }), /最新标注/);
  assert.equal((store.release(published.id).dataset.samples[0] as { rubrics: { description: string }[] }).rubrics[0].description, '结构清晰且观点保持');
  const db = new DatabaseSync(path.join(dir, 'platform.sqlite')); t.after(() => db.close());
  assert.throws(() => db.prepare('UPDATE annotations SET data=? WHERE id=?').run('{}', suggestion.id), /immutable/);
  assert.throws(() => db.prepare('DELETE FROM task_events').run(), /immutable/);
  assert.throws(() => db.prepare('UPDATE releases SET data=? WHERE id=?').run('{}', published.id), /immutable/);
});

test('published release is compatible with the existing QualityLab and immutable lineage uses frozen input not current task', t => {
  const { dir, store } = fixture(t); const task = ingest(store);
  const candidate = approved(store, { taskId: task.id });
  const release = store.publish({ name: '执行契约 v1', candidateIds: [candidate.id] });
  const lab = new QualityLab({ dir: path.join(dir, 'quality-lab') });
  const dataset = lab.createDataset(release.dataset); assert.equal(dataset.samples.length, 1);
  assert.equal(dataset.samples[0].snapshot.hash, candidate.inputHash);
  store.ingest({ idempotencyKey: 'task-updated', taskId: 'task-1', projectId: 'project-1', taskType: 'writing.generate', mode: 'fixture', event: 'revision', status: 'completed', input: { context: { topic: '完全不同的新输入' } } });
  assert.equal(store.release(release.id).datasetHash, release.datasetHash);
  const next = store.publish({ name: '执行契约 v2', candidateIds: [candidate.id], parentReleaseId: release.id }); assert.equal(next.parentReleaseId, release.id);
});

test('split leakage is prevented across release versions, family renaming, source recording and exact duplicates', t => {
  const { store } = fixture(t); const first = ingest(store);
  const candidate = approved(store, { taskId: first.id, split: 'test', purpose: 'optimization', projectFamily: 'test-family' });
  store.publish({ name: '保留测试', candidateIds: [candidate.id], purpose: 'optimization' });
  const second = ingest(store, { idempotencyKey: 'task-2', taskId: 'task-2', projectId: 'different-project', input: { sourceProjectId: 'different-project', context: { topic: '如何做好城市公共交通', writingMemory: { rules: [] } } } });
  const renamed = approved(store, { taskId: second.id, split: 'dev', purpose: 'optimization', projectFamily: 'renamed-family' });
  assert.equal(renamed.duplicateGroup, candidate.duplicateGroup);
  assert.throws(() => store.publish({ name: '污染开发集', candidateIds: [renamed.id], purpose: 'optimization' }), /不能跨/);
  const third = ingest(store, { idempotencyKey: 'task-3', taskId: 'task-3', projectId: 'third-project', input: { context: { topic: '一份不同主题' } }, source: { recordingId: 'recording-same' } });
  const a = approved(store, { taskId: third.id, split: 'validation', projectFamily: 'third' }); store.publish({ name: '同录音验证集', candidateIds: [a.id] });
  const fourth = ingest(store, { idempotencyKey: 'task-4', taskId: 'task-4', projectId: 'fourth-project', input: { context: { topic: '另一份不同主题' } }, source: { recordingId: 'recording-same' } });
  const b = approved(store, { taskId: fourth.id, split: 'test', projectFamily: 'fourth' });
  assert.throws(() => store.publish({ name: '同录音跨组', candidateIds: [b.id] }), /不能跨/);
});

test('near duplicates are grouped, temporal cutoff cannot backdate sources, and purpose cannot be silently changed', t => {
  const { store } = fixture(t);
  const body = '城市公共交通应该优先改善换乘体验并提高高峰时段发车密度，让居民能更稳定地规划出行时间，同时保障老人儿童的无障碍通行需求。';
  const one = ingest(store, { input: { context: { script: body } } });
  const a = approved(store, { taskId: one.id, split: 'validation' });
  const two = ingest(store, { idempotencyKey: 'near', taskId: 'near', projectId: 'near-project', input: { context: { script: body + '。' } } });
  const b = approved(store, { taskId: two.id, split: 'dev' }); assert.equal(a.duplicateGroup, b.duplicateGroup);
  assert.throws(() => store.publish({ name: '近重复跨组', candidateIds: [a.id, b.id] }), /不能跨/);
  assert.throws(() => store.publish({ name: '回填过去', candidateIds: [a.id], cutoff: '2020-01-01' }), /截止点/);
  assert.throws(() => store.publish({ name: '改变用途', candidateIds: [a.id], purpose: 'optimization' }), /用途/);
});

test('retention restriction blocks old releases, deletion removes CAS bytes but retains audit metadata', t => {
  const { dir, store } = fixture(t); const task = ingest(store); const candidate = approved(store, { taskId: task.id });
  const release = store.publish({ name: '保留策略', candidateIds: [candidate.id] });
  store.retain({ hash: task.inputHash!, action: 'restrict', reason: '用户要求暂时限制' });
  assert.throws(() => store.release(release.id), /限制访问/); assert.equal(store.state().releases[0].available, false);
  store.retain({ hash: task.inputHash!, action: 'unrestrict', reason: '测试恢复' }); assert.equal(store.release(release.id).id, release.id);
  store.retain({ hash: task.inputHash!, action: 'expire', until: '2020-01-01', reason: '测试过期' });
  assert.throws(() => store.evidence(task.inputHash!), /保留期限/); assert.equal(store.purgeExpired(), 1);
  assert.ok(store.evidenceMetadata(task.inputHash!).deletedAt); assert.equal(fs.existsSync(path.join(dir, 'evidence', task.inputHash! + '.json')), false);
  assert.throws(() => store.release(release.id), /删除/);
  assert.throws(() => store.retain({ hash: task.inputHash!, action: 'unrestrict', reason: '禁止复活' }), /不能恢复/);
  assert.throws(() => ingest(store, { idempotencyKey: 'reingest', taskId: 'new-task' }), /重新采集/);
});

test('missing input capture is explicit, unsupported phases cannot masquerade as executable writing, no automatic labels', t => {
  const { store } = fixture(t);
  const missing = ingest(store, { input: undefined, captureFailure: '隔离测试中没有捕获输入', status: 'failed' });
  assert.equal(store.state().metrics.fixture.captureFailures, 1); assert.throws(() => store.curate({ taskId: missing.id }), /完整可恢复/);
  const research = ingest(store, { idempotencyKey: 'research', taskId: 'research', taskType: 'writing.research' });
  assert.throws(() => store.curate({ taskId: research.id }), /没有可执行评测适配/);
  assert.equal(store.state().candidates.length, 0);
});
