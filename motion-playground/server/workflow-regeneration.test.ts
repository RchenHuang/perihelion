import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';
import { normalizeCandidatePlan, type CandidateOption, type VisualStyle } from '../src/workflow/candidate-domain.js';
import type { WorkflowRun } from '../src/workflow/types.js';
import type { CatalogEntry } from '../src/overlay/editing-domain.mjs';

const style: VisualStyle = { id: 'glass', name: '玻璃讲解', description: '玻璃蓝色', theme: 'dark', accent: '#5599ff', inkColor: '#ffffff', font: 'default' };
const catalog: CatalogEntry[] = [
  ...['card-a', 'card-b'].map(id => ({ id, name: id, description: '要点', group: '要点', tags: [], defaults: { title: '', offsetX: 0 }, controls: [{ key: 'title', label: '标题', type: 'text' as const }, { key: 'offsetX', label: '位置', type: 'range' as const, min: -500, max: 500, step: 1 }] })),
  { id: 'caption-track', name: '字幕', description: '字幕', group: '字幕', tags: [], defaults: { lines: '', showEn: false }, controls: [{ key: 'lines', label: '字幕', type: 'textarea', rows: 3 }, { key: 'showEn', label: '英文', type: 'toggle' }] },
];
const subtitles = [{ start: 0, end: 2, text: '先准备资料' }, { start: 2, end: 4, text: '再生成预览' }];
function initialPlan(run: WorkflowRun, selectedStyle: VisualStyle) {
  return normalizeCandidatePlan({ duration: 4, segments: run.input.subtitles.map((cue, i) => ({ segment_key: 's' + (i + 1), cue_ids: ['cue:' + i], goal: '本句对象', content_relation: 'sequence', reason: '原文依据', candidates: [
    { id: 'clear', label: '原画法', approach: 'clear', expression: '突出本句对象', cards: [{ template_id: 'card-a', parameter_overrides: { title: cue.text } }] },
    { id: 'creative', label: '原变化', approach: 'variation', expression: '变化布局', cards: [{ template_id: 'card-b', parameter_overrides: { title: cue.text, offsetX: 10 } }] },
  ] })) }, run.input, run.input.catalog, selectedStyle);
}
function alternatives(run: WorkflowRun, segmentId: string): CandidateOption[] {
  const segment = run.candidatePlan!.segments.find(value => value.id === segmentId)!;
  return [0, 1, 2].map(i => ({ id: 'clear', label: '新画法' + i, approach: i ? 'creative' : 'clear', expression: '用户要求的不同布局', cards: [{ id: 'arbitrary', kind: i ? 'card-b' : 'card-a', start: segment.start, end: segment.end, params: { title: segment.text, offsetX: 100 + i * 50 } }] }));
}
function fixture(t: { after(fn: () => void): void }, overrides: Partial<WorkflowOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-regeneration-test-'));
  fs.mkdirSync(path.join(root, 'public', '_media'), { recursive: true }); fs.writeFileSync(path.join(root, 'public', '_media', 'audio.wav'), 'fixture'); fs.mkdirSync(path.join(root, 'exports'), { recursive: true });
  const memory = new MemoryService(root); let reviews = 0;
  memory.models.json = async (_system, value) => ({ segments: ((value as { cues: { cue_id: string; text: string }[] }).cues).map(cue => ({ cue_ids: [cue.cue_id], source_quotes: [cue.text] })) });
  const options: WorkflowOptions = { baseUrl: 'http://localhost:5190', mediaValidator: async () => {}, styles: async () => [style], candidates: async (run, selectedStyle) => initialPlan(run, selectedStyle), regenerateCandidates: async (run, segmentId) => alternatives(run, segmentId), review: async run => { reviews++; return { id: 'review-' + run.planRevision, planRevision: run.planRevision, createdAt: new Date().toISOString(), summary: '隔离审片', checks: [], issues: [] }; }, exporter: async () => { const mov = path.join(root, 'exports', 'fixture.mov'); fs.writeFileSync(mov, 'fixture'); return { ok: true, mov }; }, verifyMov: async () => {}, ...overrides };
  const service = new WorkflowService(memory, options);
  t.after(() => { service.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const input = { name: '局部重做', script: subtitles.map(cue => cue.text).join('\n'), subtitles, duration: 4, fps: 25, audioUrl: '/_media/audio.wav', catalog, notes: '整期用户要求', selectionMode: 'candidates' as const };
  return { service, memory, root, input, options, reviews: () => reviews };
}
async function optionsReady(f: ReturnType<typeof fixture>) {
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'select_style', styleId: style.id }); await f.service.idle(run.id); return f.service.get(run.id);
}
function choose(f: ReturnType<typeof fixture>, run: WorkflowRun, segmentId: string, candidateId: string) {
  return f.service.action({ id: run.id, revision: run.revision, action: 'select_candidate', candidateRevision: run.candidatePlan!.revision, segmentId, candidateId });
}
async function selectedReady(f: ReturnType<typeof fixture>) {
  let run = await optionsReady(f); run = choose(f, run, 's1', 'clear'); run = choose(f, run, 's2', 'clear');
  f.service.action({ id: run.id, revision: run.revision, action: 'confirm_selections', candidateRevision: run.candidatePlan!.revision }); await f.service.idle(run.id); return f.service.get(run.id);
}
function regenerate(f: ReturnType<typeof fixture>, run: WorkflowRun, feedback = '这句想换成两层玻璃布局') {
  return f.service.action({ id: run.id, revision: run.revision, action: 'regenerate_segment', candidateRevision: run.candidatePlan!.revision, segmentId: 's1', feedback });
}

test('局部重做追加可比较候选并记录本期反馈，原选择和其他段保持原样', async t => {
  let received: unknown;
  const f = fixture(t, { regenerateCandidates: async (run, segmentId, feedback) => { received = { notes: run.input.notes, segmentId, feedback }; return alternatives(run, segmentId); } });
  let run = await optionsReady(f); run = choose(f, run, 's1', 'clear'); const before = structuredClone(run.candidatePlan!); const queued = regenerate(f, run);
  assert.equal(queued.status, 'planning'); assert.equal(queued.candidateRevisions![0].status, 'running'); assert.deepEqual(queued.candidatePlan, before);
  await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'awaiting_selection'); assert.equal(run.doc, undefined); assert.equal(f.reviews(), 0);
  assert.equal(run.candidatePlan!.revision, before.revision + 1); assert.equal(run.candidatePlan!.segments[0].selectedCandidateId, 'clear'); assert.equal(run.candidatePlan!.segments[0].candidates.length, 5);
  assert.deepEqual(run.candidatePlan!.segments[0].candidates.slice(0, 2), before.segments[0].candidates); assert.deepEqual(run.candidatePlan!.segments[1], before.segments[1]);
  assert.deepEqual(received, { notes: '整期用户要求', segmentId: 's1', feedback: '这句想换成两层玻璃布局' }); assert.equal(run.input.notes, '整期用户要求');
  const record = run.candidateRevisions![0]; assert.equal(record.status, 'completed'); assert.equal(record.baseCandidateRevision, before.revision); assert.equal(record.resultCandidateRevision, before.revision + 1);
  assert.equal(record.candidateIds!.length, 3); assert.equal(new Set(run.candidatePlan!.segments[0].candidates.map(candidate => candidate.id)).size, 5);
});

test('已交付任务仅新增备选，不自动改工程、审片、历史或导出；选择后才局部应用', async t => {
  const f = fixture(t); let run = await selectedReady(f); f.service.action({ id: run.id, revision: run.revision, action: 'export' }); await f.service.idle(run.id); run = f.service.get(run.id); assert.equal(run.status, 'completed');
  const before = structuredClone(run), reviews = f.reviews(); regenerate(f, run); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'needs_attention'); assert.deepEqual(run.doc, before.doc); assert.deepEqual(run.history, before.history); assert.deepEqual(run.export, before.export); assert.deepEqual(run.reviews, before.reviews); assert.equal(f.reviews(), reviews); assert.equal(run.planRevision, before.planRevision);
  const newId = run.candidateRevisions![0].candidateIds![1];
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'select_candidate', segmentId: 's1', candidateId: newId, candidateRevision: before.candidatePlan!.revision }), /候选方案已有新版本/);
  run = choose(f, run, 's1', newId); assert.equal(run.doc!.cards.find(card => card.source?.segmentId === 's1')!.params.offsetX, 150); assert.equal(run.export, undefined); assert.equal(run.reviews.length, 0);
  assert.deepEqual(run.doc!.cards.find(card => card.source?.segmentId === 's2'), before.doc!.cards.find(card => card.source?.segmentId === 's2'));
});

test('局部重做失败保留选定工程与候选，并持久保存失败批次', async t => {
  const f = fixture(t, { regenerateCandidates: async () => { throw new Error('隔离模型失败'); } }); let run = await selectedReady(f); const before = structuredClone(run);
  regenerate(f, run); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'failed'); assert.deepEqual(run.doc, before.doc); assert.deepEqual(run.candidatePlan, before.candidatePlan); assert.deepEqual(run.history, before.history); assert.deepEqual(run.reviews, before.reviews);
  assert.equal(run.candidateRevisions![0].status, 'failed'); assert.match(run.candidateRevisions![0].error!, /模型失败/);
  const reopened = new WorkflowService(f.memory, f.options); try { assert.deepEqual(reopened.get(run.id).candidateRevisions, run.candidateRevisions); } finally { reopened.close(); }
});

test('取消局部重做时晚到结果不能覆盖选择或写入新候选', async t => {
  let resolve!: (candidates: CandidateOption[]) => void, requestedRun!: WorkflowRun;
  const f = fixture(t, { regenerateCandidates: async run => { requestedRun = run; return new Promise(done => { resolve = done; }); } }); let run = await selectedReady(f); const before = structuredClone(run);
  regenerate(f, run);
  for (let i = 0; i < 50 && !resolve; i++) await new Promise(done => setTimeout(done, 1));
  run = f.service.get(run.id); f.service.action({ id: run.id, revision: run.revision, action: 'cancel' }); resolve(alternatives(requestedRun, 's1'));
  await new Promise(done => setTimeout(done, 5)); run = f.service.get(run.id);
  assert.equal(run.status, 'cancelled'); assert.deepEqual(run.doc, before.doc); assert.deepEqual(run.candidatePlan, before.candidatePlan); assert.equal(run.candidateRevisions![0].status, 'cancelled'); assert.equal(run.candidateRevisions![0].candidateIds, undefined);
});

test('无效反馈、陈旧请求和指定留空段不能生成或改写候选', async t => {
  const f = fixture(t); let run = await optionsReady(f);
  assert.throws(() => regenerate(f, run, '  '), /修改要求/);
  assert.throws(() => f.service.action({ id: run.id, revision: 1, action: 'regenerate_segment', segmentId: 's1', candidateRevision: run.candidatePlan!.revision, feedback: '换画法' }), /新状态/);
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'regenerate_segment', segmentId: 's1', candidateRevision: 99, feedback: '换画法' }), /候选方案已有新版本/);
  const blank = f.service.create({ ...f.input, excludedIndices: [0] }); f.service.action({ id: blank.id, revision: blank.revision, action: 'start' }); await f.service.idle(blank.id); run = f.service.get(blank.id); f.service.action({ id: run.id, revision: run.revision, action: 'select_style', styleId: style.id }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.throws(() => regenerate(f, run), /指定留空/); assert.equal(run.candidateRevisions, undefined);
});

test('旧Step和Blur目录缺少新控件时，人工逐项时间与玻璃参数仅为已审计模板放行', async t => {
  const f = fixture(t);
  f.input.catalog = [...f.input.catalog, ...['step-timeline', 'blur-text'].map(id => ({ id, name: id, description: '旧目录快照', group: '要点', tags: [], defaults: id === 'step-timeline' ? { title: '', steps: '', revealed: 2 } : { text: '' }, controls: id === 'step-timeline' ? [{ key: 'title', label: '标题', type: 'text' as const }, { key: 'steps', label: '步骤', type: 'text' as const }] : [{ key: 'text', label: '文案', type: 'text' as const }] }))];
  let run = await selectedReady(f);
  f.service.close();
  const file = path.join(f.memory.store.dir, 'workflows', 'runs.json'), stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const entry of stored.runs[0].input.catalog) if (['step-timeline', 'blur-text'].includes(entry.id)) entry.controls = entry.controls.filter((control: { key: string }) => !['itemTimesMs', 'glass', 'glassAlpha'].includes(control.key));
  fs.writeFileSync(file, JSON.stringify(stored));
  const reopened = new WorkflowService(f.memory, f.options); t.after(() => reopened.close()); run = reopened.get(run.id);
  const doc = structuredClone(run.doc!);
  doc.cards[0].kind = 'step-timeline'; doc.cards[0].params = { title: '准备', steps: '准备|资料', itemTimesMs: '0,900', glass: 'dark', glassAlpha: 0.5 };
  doc.cards[1].kind = 'blur-text'; doc.cards[1].params = { text: '生成|预览', itemTimesMs: '0,900', glass: 'light', glassAlpha: 0.4 };
  run = reopened.saveEdit({ id: run.id, revision: run.revision, doc }); assert.equal(run.doc!.cards[0].params.itemTimesMs, '0,900'); assert.equal(run.doc!.cards[1].params.glassAlpha, 0.4);
  const badTiming = structuredClone(run.doc!); badTiming.cards[0].params.itemTimesMs = '0';
  assert.throws(() => reopened.saveEdit({ id: run.id, revision: run.revision, doc: badTiming }), /数量必须/);
  badTiming.cards[0].params.itemTimesMs = '0,2500'; badTiming.cards[0].params.speed = 3;
  assert.throws(() => reopened.saveEdit({ id: run.id, revision: run.revision, doc: badTiming }), /有效时长/);
  const bad = structuredClone(run.doc!); bad.cards[1].kind = 'card-a'; bad.cards[1].params = { title: '再生成预览', glassAlpha: 0.5 };
  assert.throws(() => reopened.saveEdit({ id: run.id, revision: run.revision, doc: bad }), /不支持参数/);
});
