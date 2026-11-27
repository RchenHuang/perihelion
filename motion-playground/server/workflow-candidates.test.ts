import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';
import { normalizeCandidatePlan, type VisualStyle } from '../src/workflow/candidate-domain.js';
import type { WorkflowRun, WorkflowReview } from '../src/workflow/types.js';
import type { CatalogEntry, EditingPlan } from '../src/overlay/editing-domain.mjs';

const style: VisualStyle = { id: 'glass', name: '玻璃讲解', description: '深色玻璃和蓝色重点', theme: 'dark', accent: '#5599ff', inkColor: '#ffffff', font: 'default' };
const catalog: CatalogEntry[] = ['card-a', 'card-b'].map(id => ({ id, name: id, description: '简洁要点', group: '要点', tags: [], defaults: { title: '', offsetX: 0 }, controls: [{ key: 'title', label: '标题', type: 'text' }, { key: 'offsetX', label: '位置', type: 'range', min: -500, max: 500, step: 1 }] }));
const subtitles = [{ start: 0, end: 2, text: '先准备资料' }, { start: 2, end: 4, text: '再生成预览' }];
const review = (run: WorkflowRun, problem = false): WorkflowReview => ({ id: 'review-' + run.planRevision, planRevision: run.planRevision, createdAt: new Date().toISOString(), summary: '隔离审片', checks: [], issues: problem ? [{ id: 'layout', type: 'layout', level: 'error', message: '需要调整位置', cardId: run.doc!.cards[0].id, sourceQuotes: ['先准备资料'], verdict: 'supported', repair: 'automatic' }] : [] });
function candidatePlan(run: WorkflowRun, chosenStyle = style) {
  return normalizeCandidatePlan({ duration: run.input.duration, segments: run.input.subtitles.map((cue, i) => ({ segment_key: 's' + (i + 1), cue_ids: ['cue:' + i], goal: '说明本句对象', content_relation: 'sequence', reason: '原文有先后关系', candidates: [
    { id: 'clear', label: '重点卡', approach: 'clear', expression: '显示本句重点', cards: [{ template_id: 'card-a', parameter_overrides: { title: cue.text } }] },
    { id: 'combo', label: '组合表达', approach: 'creative', expression: '两个对象组合表现本句重点', cards: [{ template_id: 'card-a', parameter_overrides: { title: cue.text, offsetX: -120 } }, { template_id: 'card-b', parameter_overrides: { title: cue.text, offsetX: 120 } }] },
  ] })) }, run.input, run.input.catalog, chosenStyle);
}
function legacyPlan(run: WorkflowRun): EditingPlan {
  return { id: 'plan-' + run.id, name: run.name, subtitles: structuredClone(run.input.subtitles), duration: run.input.duration, fps: run.input.fps, notes: '', excludedIndices: [], revision: 1, segments: run.input.subtitles.map((cue, i) => ({ id: 'old-' + i, subtitleIndices: [i], start: cue.start, end: cue.end, text: cue.text, kind: 'card-a', params: { title: cue.text }, contentType: 'sequence', reason: '', memoryIds: [], choiceSource: 'ai', feedback: '' })) };
}
function fixture(t: { after(fn: () => void): void }, overrides: Partial<WorkflowOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-candidates-test-'));
  fs.mkdirSync(path.join(root, 'public', '_media'), { recursive: true }); fs.writeFileSync(path.join(root, 'public', '_media', 'audio.wav'), 'fixture');
  const memory = new MemoryService(root);
  let reviews = 0, oldPlans = 0;
  let dispatcher: (value: Record<string, unknown>) => Record<string, unknown> = () => ({ patches: [] });
  memory.models.json = async (system, value) => {
    const input = value as Record<string, unknown>;
    if (system.includes('文案分析')) return { segments: (input.cues as { cue_id: string; text: string }[]).map(cue => ({ cue_ids: [cue.cue_id], source_quotes: [cue.text] })) };
    return dispatcher(input);
  };
  const service = new WorkflowService(memory, { baseUrl: 'http://localhost:5190', mediaValidator: async () => {}, styles: async () => [style], candidates: async (run, selectedStyle) => candidatePlan(run, selectedStyle), planner: async run => { oldPlans++; return legacyPlan(run); }, review: async run => { reviews++; return review(run); }, ...overrides });
  t.after(() => { service.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const input = { name: '候选制作', script: subtitles.map(cue => cue.text).join('\n'), subtitles, duration: 4, fps: 25, audioUrl: '/_media/audio.wav', catalog, selectionMode: 'candidates' as const };
  return { service, memory, root, input, counters: () => ({ reviews, oldPlans }), dispatcher: (fn: typeof dispatcher) => { dispatcher = fn; } };
}
async function optionsReady(f: ReturnType<typeof fixture>) {
  let run = f.service.create(f.input);
  f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id);
  run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'select_style', styleId: style.id }); await f.service.idle(run.id);
  const result = f.service.get(run.id); assert.equal(result.status, 'awaiting_selection', result.message); return result;
}
function select(f: ReturnType<typeof fixture>, run: WorkflowRun, segmentId: string, candidateId: string) {
  return f.service.action({ id: run.id, revision: run.revision, action: 'select_candidate', segmentId, candidateId, candidateRevision: run.candidatePlan!.revision });
}
async function selectedReady(f: ReturnType<typeof fixture>, first = 'clear') {
  let run = await optionsReady(f);
  run = select(f, run, 's1', first); run = select(f, run, 's2', 'clear');
  f.service.action({ id: run.id, revision: run.revision, action: 'confirm_selections', candidateRevision: run.candidatePlan!.revision }); await f.service.idle(run.id);
  return f.service.get(run.id);
}

test('新任务先停在风格选择，再提供候选；未全选不能进入审片', async t => {
  const f = fixture(t); let run = f.service.create(f.input);
  f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'awaiting_style'); assert.equal(run.doc, undefined); assert.deepEqual(f.counters(), { reviews: 0, oldPlans: 0 });
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'select_style', styleId: 'invented' }), /整体风格/);
  f.service.action({ id: run.id, revision: run.revision, action: 'select_style', styleId: style.id }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'awaiting_selection', run.message); assert.equal(run.candidatePlan!.segments.length, 2); assert.equal(run.doc, undefined);
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'confirm_selections', candidateRevision: run.candidatePlan!.revision }), /每段方案/);
  run = select(f, run, 's1', 'combo');
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'confirm_selections', candidateRevision: run.candidatePlan!.revision }), /每段方案/);
  assert.equal(f.counters().reviews, 0);
});

test('单卡与多卡共同编译，确认后才审片，候选版本与运行版本均受保护', async t => {
  const f = fixture(t); let run = await optionsReady(f); const oldCandidateRevision = run.candidatePlan!.revision;
  run = select(f, run, 's1', 'combo');
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'select_candidate', segmentId: 's2', candidateId: 'clear', candidateRevision: oldCandidateRevision }), /候选方案已有新版本/);
  assert.throws(() => f.service.action({ id: run.id, revision: 1, action: 'select_candidate', segmentId: 's2', candidateId: 'clear', candidateRevision: run.candidatePlan!.revision }), /新状态/);
  run = select(f, run, 's2', 'clear');
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'confirm_selections', candidateRevision: oldCandidateRevision }), /候选方案已有新版本/);
  f.service.action({ id: run.id, revision: run.revision, action: 'confirm_selections', candidateRevision: run.candidatePlan!.revision }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'ready'); assert.equal(run.doc!.cards.length, 3); assert.equal(f.counters().reviews, 1);
  assert.equal(run.doc!.cards.filter(card => card.source?.segmentId === 's1').length, 2);
  assert.ok(run.doc!.cards.every(card => card.source?.choiceSource === 'user' && card.source.templateLocked && card.source.candidateId && card.source.layerId && !card.seg));
  assert.equal(run.history.length, 1); assert.equal(run.history[0].actor, 'user');
});

test('缺省模式的旧任务直接生成原方案，不进入风格或候选选择', async t => {
  const f = fixture(t); const { selectionMode: _mode, ...input } = f.input;
  const run = f.service.create(input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id);
  const result = f.service.get(run.id); assert.equal(result.status, 'ready'); assert.equal(result.candidatePlan, undefined); assert.equal(result.styleOptions, undefined);
  assert.deepEqual(f.counters(), { reviews: 1, oldPlans: 1 });
});

test('后期局部换候选保留其他段人工修改与历史，并作废旧审片', async t => {
  const f = fixture(t); let run = await selectedReady(f, 'combo');
  const doc = structuredClone(run.doc!); const other = doc.cards.find(card => card.source?.segmentId === 's2')!; other.params.offsetX = 77;
  run = f.service.saveEdit({ id: run.id, revision: run.revision, doc }); const history = run.history.length;
  const beforeOther = structuredClone(run.doc!.cards.find(card => card.source?.segmentId === 's2')!);
  run = select(f, run, 's1', 'clear');
  assert.equal(run.status, 'needs_attention'); assert.equal(run.doc!.cards.length, 2); assert.equal(run.history.length, history + 1); assert.equal(run.reviews.length, 0);
  assert.deepEqual(run.doc!.cards.find(card => card.source?.segmentId === 's2'), beforeOther);
  f.service.action({ id: run.id, revision: run.revision, action: 'retry' }); await f.service.idle(run.id); assert.equal(f.service.get(run.id).status, 'ready');
});

test('整体强调色在人工保存时保留，非法颜色不能进入工程', async t => {
  const f = fixture(t); let run = await selectedReady(f); const doc = structuredClone(run.doc!);
  doc.accentColor = '#ab66ff';
  run = f.service.saveEdit({ id: run.id, revision: run.revision, doc });
  assert.equal(run.doc!.accentColor, '#ab66ff');
  assert.throws(() => f.service.saveEdit({ id: run.id, revision: run.revision, doc: { ...run.doc!, accentColor: 'var(--bad)' } }), /六位HEX/);
});

test('手选模板允许自动修改文案位置时间，自动换模板仍须提案确认', async t => {
  const f = fixture(t, { review: async run => review(run, run.planRevision === 1) });
  let dispatcherInput: Record<string, unknown> | undefined;
  f.dispatcher(input => { dispatcherInput = input; const card = (input.doc as { cards: { id: string }[] }).cards[0]; return { patches: [{ card_id: card.id, params: { title: '准备资料', offsetX: 20 }, start: 0.1, end: 1.9, source_quotes: ['先准备资料'], reason: '提炼重点并调整显示位置' }] }; });
  let run = await selectedReady(f);
  assert.equal(run.status, 'ready'); assert.equal(run.doc!.cards[0].kind, 'card-a'); assert.equal(run.doc!.cards[0].params.title, '准备资料'); assert.equal(run.doc!.cards[0].params.offsetX, 20); assert.equal(run.doc!.cards[0].start, 0.1); assert.equal(run.doc!.cards[0].source?.templateLocked, true);
  assert.equal((dispatcherInput!.locked_templates as unknown[]).length, 2);
  const g = fixture(t, { review: async value => review(value, value.planRevision === 1) });
  g.dispatcher(input => ({ patches: [{ card_id: (input.doc as { cards: { id: string }[] }).cards[0].id, template_id: 'card-b', params: { title: '先准备资料' }, source_quotes: ['先准备资料'], reason: '更换布局' }] }));
  run = await selectedReady(g); assert.equal(run.status, 'awaiting_approval'); assert.equal(run.doc!.cards[0].kind, 'card-a'); assert.equal(run.proposals[0].status, 'pending');
  g.service.action({ id: run.id, revision: run.revision, action: 'approve', proposalId: run.proposals[0].id }); await g.service.idle(run.id); run = g.service.get(run.id);
  assert.equal(run.status, 'ready'); assert.equal(run.doc!.cards[0].kind, 'card-b'); assert.equal(run.candidatePlan!.segments[0].selectedCandidateId, null); assert.equal(run.doc!.cards[0].source?.candidateId, undefined);
});

test('编辑台手换模板保留段落追踪并解除候选，已有工程继续审片不用重新选齐', async t => {
  const f = fixture(t); let run = await selectedReady(f, 'combo'); const doc = structuredClone(run.doc!);
  const changed = doc.cards.find(card => card.source?.segmentId === 's1')!; changed.kind = 'card-b'; changed.params = { title: '先准备资料', offsetX: 10 };
  const previousCandidateRevision = run.candidatePlan!.revision;
  run = f.service.saveEdit({ id: run.id, revision: run.revision, doc });
  assert.equal(run.candidatePlan!.revision, previousCandidateRevision + 1); assert.equal(run.candidatePlan!.segments[0].selectedCandidateId, null);
  assert.ok(run.doc!.cards.filter(card => card.source?.segmentId === 's1').every(card => !card.source?.candidateId && card.source?.templateLocked));
  assert.equal(run.doc!.cards.find(card => card.source?.segmentId === 's2')!.source?.candidateId, 'clear');
  f.service.action({ id: run.id, revision: run.revision, action: 'retry' }); await f.service.idle(run.id);
  assert.equal(f.service.get(run.id).status, 'ready'); assert.equal(f.service.get(run.id).doc!.cards.find(card => card.id === changed.id)!.kind, 'card-b');
});

test('人工增删组合图层会解除该段候选，新增图层保持独立追踪且可继续审片', async t => {
  const f = fixture(t); let run = await selectedReady(f, 'combo'); const doc = structuredClone(run.doc!);
  const removed = doc.cards.find(card => card.source?.segmentId === 's1')!;
  doc.cards = doc.cards.filter(card => card.id !== removed.id);
  doc.cards.push({ id: 'user-added', kind: 'card-b', start: 0, end: 2, params: { title: '准备资料', offsetX: 0 } });
  run = f.service.saveEdit({ id: run.id, revision: run.revision, doc });
  const added = run.doc!.cards.find(card => card.id === 'user-added')!;
  assert.equal(added.source?.segmentId, 's1'); assert.equal(added.source?.layerId, 'manual-user-added'); assert.equal(added.source?.templateLocked, true);
  assert.equal(run.candidatePlan!.segments[0].selectedCandidateId, null); assert.ok(run.doc!.cards.filter(card => card.source?.segmentId === 's1').every(card => !card.source?.candidateId));
  assert.ok(run.decisionEvents.some(event => event.cardId === removed.id && event.changedFields.includes('deleted')));
  assert.ok(run.decisionEvents.some(event => event.cardId === 'user-added' && event.changedFields.includes('added')));
  f.service.action({ id: run.id, revision: run.revision, action: 'retry' }); await f.service.idle(run.id); assert.equal(f.service.get(run.id).status, 'ready');
});
