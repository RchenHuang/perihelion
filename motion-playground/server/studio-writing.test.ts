import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AgentManager } from './agent-manager.js';
import { MemoryService } from './memory-service.js';
import { WorkflowService } from './workflow-service.js';
import { StudioService, STUDIO_TOOLS } from './studio-service.js';
import type { StudioOptions } from './studio-service.js';
import type { ModelCallOptions } from './model.js';
import type { WritingCase } from '../src/studio/writing-types.js';
import { referenceAnalysisFixture, referencePhaseFixture } from './writing-reference-test-helper.js';

const source = { title: '项目源码', location: '/fixture/src/main.ts', version: 'fixture-commit', notes: '读取入口并核对本地调用步骤。' };
const researchResult = { summary: '已核对源码和运行方式。', facts: ['输入一张图片可以生成透明动效。'], sources: [source], angles: ['从把截图变成动效这个用途展开。'] };
const makeDraft = (script = '把截图变成动效，只要先提供一张图片。') => ({ title: '先讲具体用途', script, screenNotes: '显示输入图片和实际生成结果。', sources: [source], verification: '已核对项目入口，未执行收费服务。' });
const draftsResult = () => ({ drafts: [makeDraft(), makeDraft('先看输入截图，再看生成的透明动效。'), makeDraft('做视频时，截图也能变成可编辑的动效。')], summary: '三篇完整稿件，等待用户选择。' });
const pause = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate: () => boolean) {
  for (let i = 0; i < 400; i++) { if (predicate()) return; await pause(); }
  throw new Error('等待写稿状态超时');
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }

function fixture(t: { after(fn: () => void | Promise<void>): void }, options: StudioOptions = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-writing-test-'));
  const memory = new MemoryService(root), agents = new AgentManager(path.join(root, '.memory', 'agents'));
  const workflow = new WorkflowService(memory, { baseUrl: 'http://localhost:5190' });
  const calls: { system: string; input: Record<string, unknown>; options: ModelCallOptions }[] = [];
  let execute: AgentManager['executeJson'] = async (_system, raw) => {
    const input = raw as { phase: string };
    if (input.phase === 'research') return researchResult;
    if (input.phase === 'learning') return { proposals: [] };
    return input.phase === 'revision' ? { ...makeDraft('先展示图片变动效，再展开具体操作。'), summary: '已按用户原话修改。' } : draftsResult();
  };
  agents.executeJson = async (system, raw, options) => { calls.push({ system, input: raw as Record<string, unknown>, options }); return execute(system, raw, options); };
  const service = new StudioService(root, agents, workflow, memory, {
    maxRetries: 0,
    directorFactory: () => ({ turn: async () => ({ threadId: 'writing-fixture', text: '已收到。' }), close() {}, interrupt: async () => {} }),
    ...options,
  });
  const project = service.create({ name: '源码介绍' });
  t.after(async () => { service.close(); await pause(30); agents.close(); workflow.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { service, project, calls, execute: (fn: typeof execute) => { execute = fn; }, get: () => service.get(project.id) };
}
type Fixture = ReturnType<typeof fixture>;

async function run(f: Fixture, tool: 'delegate_research' | 'delegate_writer', brief: string, mode: 'isolated' | 'fork' = 'isolated') {
  const scheduled = await f.service.handleTool(f.project.id, tool, { brief, mode }) as { taskId: string };
  await until(() => ['completed', 'failed', 'cancelled'].includes(f.get().tasks.find(task => task.id === scheduled.taskId)?.status ?? ''));
  const task = f.get().tasks.find(task => task.id === scheduled.taskId)!;
  assert.equal(task.status, 'completed', task.error);
  return task;
}
async function researched(f: Fixture) { await run(f, 'delegate_research', '读取项目源码，核实输入和运行步骤。'); }
function confirm(f: Fixture) {
  const writing = f.get().writing;
  return f.service.confirmWritingViewpoint(f.project.id, { revision: writing.revision, researchId: writing.research!.id, text: '围绕图片如何变成动效，先讲整体用途再展开实际步骤。' });
}
async function candidates(f: Fixture) { await researched(f); confirm(f); await run(f, 'delegate_writer', '按已确认的观点给出三篇完整稿。'); }
function select(f: Fixture, index = 0) {
  const writing = f.get().writing, draft = writing.drafts.filter(draft => draft.batchId === writing.activeBatchId)[index];
  f.service.selectWritingDraft(f.project.id, { revision: writing.revision, draftId: draft.id });
  return draft;
}
async function message(f: Fixture, text: string) {
  f.service.message(f.project.id, text);
  await until(() => !f.get().messages.some(message => message.streaming));
}
function approve(f: Fixture) {
  const approval = f.get().approvals.find(approval => approval.kind === 'script' && approval.status === 'pending')!;
  f.service.decide(f.project.id, approval.id, approval.version, 'approve');
}
function proposal(caseData: WritingCase) {
  const feedback = caseData.feedback.at(-1)!;
  return { trigger: '介绍工具时开场', expression: '开头先说具体用途。', audience: 'all' as const, scenario: 'all' as const, exceptions: [], reason: '来自用户明确修改意见。', evidence: [{ messageId: feedback.id, quote: feedback.text }] };
}
async function savedCase(f: Fixture) {
  await candidates(f); select(f);
  await message(f, '开头先说具体用途。');
  await run(f, 'delegate_writer', '开头先说具体用途。'); approve(f);
  await until(() => f.get().writing.learning?.status === 'done');
  const caseId = f.get().writing.learning!.caseId;
  return f.service.writingMemory.getCase(caseId)!;
}

test('研究和用户确认观点是写稿前提，模型工具不能代替用户确认和选稿', async t => {
  const f = fixture(t);
  await assert.rejects(f.service.handleTool(f.project.id, 'delegate_writer', { brief: '直接写稿' }), /研究|资料/);
  assert.equal(f.calls.length, 0);
  await researched(f);
  await assert.rejects(f.service.handleTool(f.project.id, 'delegate_writer', { brief: '我已经确认观点', coreViewpoint: '模型自称已确认' }), /观点|确认/);
  for (const name of ['confirm_writing_viewpoint', 'select_writing_draft', 'decide_writing_memory']) {
    assert.ok(!STUDIO_TOOLS.some(tool => tool.name === name));
    await assert.rejects(f.service.handleTool(f.project.id, name, {}), /未授权/);
  }
  const writing = f.get().writing;
  assert.throws(() => f.service.confirmWritingViewpoint(f.project.id, { revision: writing.revision - 1, researchId: writing.research!.id, text: '旧页面的确认' }), /版本|变化|失效/);
  confirm(f);
  assert.equal(f.get().writing.coreViewpoint?.researchId, writing.research!.id);
});

test('三篇候选不自动选稿，用户选中后仍须单独定稿确认', async t => {
  const f = fixture(t); await candidates(f);
  assert.equal(f.get().writing.drafts.length, 3);
  assert.equal(f.get().writing.selectedDraftId, undefined);
  assert.equal(f.get().script, undefined);
  assert.equal(f.get().approvals.filter(approval => approval.kind === 'script').length, 0);
  const draft = select(f, 1);
  assert.equal(f.get().script, draft.script);
  assert.equal(f.get().writing.selectedDraftId, draft.id);
  assert.equal(f.get().scriptApproved, false);
  assert.equal(f.get().approvals.filter(approval => approval.kind === 'script' && approval.status === 'pending').length, 1);
  assert.throws(() => f.service.transcribe(f.project.id, 'missing-audio'), /先确认/);
  assert.equal(f.service.memoryState().cases.length, 0);
});

test('调整受众和时长使旧稿选择与确认失效，新候选显式使用新要求', async t => {
  const f = fixture(t); await candidates(f); const draft = select(f);
  const approval = f.get().approvals.find(approval => approval.kind === 'script' && approval.status === 'pending')!;
  const revision = f.get().writing.revision;
  const settings = { audience: 'beginner', durationMinutes: 4, scenario: 'tutorial' };
  f.service.configureWriting(f.project.id, { revision, settings });
  assert.deepEqual(f.get().writing.settings, settings);
  assert.equal(f.get().writing.selectedDraftId, undefined);
  assert.equal(f.get().writing.activeBatchId, undefined);
  assert.throws(() => f.service.selectWritingDraft(f.project.id, { revision, draftId: draft.id }), /版本|变化|失效/);
  assert.throws(() => f.service.decide(f.project.id, approval.id, approval.version, 'approve'), /失效/);
  await run(f, 'delegate_writer', '向初学者解释操作步骤，写四分钟。');
  const call = f.calls.filter(call => call.input.phase === 'draft').at(-1)!;
  assert.deepEqual(call.input.settings, settings);
  assert.equal(call.input.currentDraft, undefined);
  assert.equal(f.get().writing.drafts.filter(draft => draft.batchId === f.get().writing.activeBatchId).length, 3);
});

test('没有选稿时不能把单篇修稿输出当成新候选提交', async t => {
  const f = fixture(t); await researched(f); confirm(f);
  f.execute(async () => ({ ...makeDraft('只有一篇，不是三篇完整候选。'), summary: '模型返回了修稿结构' }));
  const scheduled = await f.service.handleTool(f.project.id, 'delegate_writer', { brief: '请修改还没选中的稿件' }) as { taskId: string };
  await until(() => f.get().tasks.find(task => task.id === scheduled.taskId)?.status === 'failed');
  assert.equal(f.get().writing.drafts.length, 0);
  assert.equal(f.get().script, undefined);
  assert.equal(f.get().approvals.length, 0);
});

test('直接编辑保留父稿和用户原文，旧确认失效且不能自动学习', async t => {
  const f = fixture(t); await candidates(f); const parent = select(f);
  const approval = f.get().approvals.find(approval => approval.kind === 'script' && approval.status === 'pending')!;
  const script = '先把这张截图交给工具。运行后，会得到一段透明动效。';
  const writing = f.get().writing;
  f.service.editWritingDraft(f.project.id, { revision: writing.revision, draftId: parent.id, script, screenNotes: '并排显示输入截图和输出结果。' });
  const edited = f.get().writing.drafts.find(draft => draft.id === f.get().writing.selectedDraftId)!;
  assert.notEqual(edited.id, parent.id); assert.equal(edited.parentDraftId, parent.id);
  assert.equal(edited.script, script); assert.equal(f.get().script, script);
  assert.equal(f.get().writing.drafts.find(draft => draft.id === parent.id)?.script, parent.script);
  assert.ok(f.get().writing.feedback.some(feedback => feedback.text.includes(script)));
  assert.equal(f.get().scriptApproved, false);
  assert.throws(() => f.service.decide(f.project.id, approval.id, approval.version, 'approve'), /失效/);
  assert.deepEqual(f.service.memoryState().rules, []);
});

test('isolated修稿也显式带研究、用户原话、当前稿和已确认写作经验', async t => {
  const f = fixture(t), caseData = await savedCase(f);
  f.service.writingMemory.propose(caseData.id, { proposals: [proposal(caseData)] });
  const candidate = f.service.memoryState().rules[0];
  assert.equal(candidate.status, 'candidate');
  assert.deepEqual(f.service.writingMemory.recall(f.get().writing.settings, '介绍工具时开场，开头先说具体用途。'), []);
  f.service.decideWritingMemory({ ruleId: candidate.id, revision: candidate.revision, action: 'remember' });
  const confirmed = f.service.memoryState().rules.find(rule => rule.id === candidate.id)!;
  assert.equal(confirmed.status, 'confirmed');
  await message(f, '开头先说具体用途，概念必须配一个具体例子。');
  const currentDraft = f.get().writing.drafts.find(draft => draft.id === f.get().writing.selectedDraftId)!;
  await run(f, 'delegate_writer', '介绍工具时开场，开头先说具体用途，并为概念配例子。', 'isolated');
  const call = f.calls.filter(call => call.input.phase === 'revision').at(-1)!;
  assert.equal(call.options.agent?.fresh, true);
  assert.equal((call.input.snapshot as { mode: string }).mode, 'isolated');
  assert.equal((call.input.research as { id: string }).id, f.get().writing.research!.id);
  assert.equal((call.input.currentDraft as { id: string }).id, currentDraft.id);
  assert.ok((call.input.userMessages as { text: string }[]).some(message => message.text === '开头先说具体用途，概念必须配一个具体例子。'));
  assert.ok((call.input.feedback as { text: string }[]).some(feedback => feedback.text.includes('概念必须配一个具体例子')));
  assert.ok((call.input.writingMemory as { rules: { id: string }[] }).rules.some(rule => rule.id === confirmed.id));
});

test('候选经验必须有真实用户证据，忽略和停用的经验不进入写稿检索', async t => {
  const f = fixture(t), caseData = await savedCase(f);
  assert.throws(() => f.service.writingMemory.propose(caseData.id, { proposals: [{ ...proposal(caseData), evidence: [{ messageId: 'invented', quote: '模型虚构的用户要求' }] }] }), /证据|原话|不存在/);
  assert.deepEqual(f.service.memoryState().rules, []);
  f.service.writingMemory.propose(caseData.id, { proposals: [proposal(caseData)] });
  const rule = f.service.memoryState().rules[0];
  f.service.decideWritingMemory({ ruleId: rule.id, revision: rule.revision, action: 'ignore' });
  assert.equal(f.service.memoryState().rules[0].status, 'ignored');
  assert.deepEqual(f.service.writingMemory.recall(f.get().writing.settings, rule.trigger), []);
  for (const action of ['restore', 'remember', 'disable']) {
    const current = f.service.memoryState().rules[0];
    f.service.decideWritingMemory({ ruleId: current.id, revision: current.revision, action });
  }
  assert.equal(f.service.memoryState().rules[0].status, 'disabled');
  assert.deepEqual(f.service.writingMemory.recall(f.get().writing.settings, rule.trigger), []);
});

test('学习失败不撤销定稿，用户可重试，学习会话与写稿会话隔离', async t => {
  const f = fixture(t); await candidates(f); select(f);
  await message(f, '以后介绍工具，开头先说具体用途。');
  await run(f, 'delegate_writer', '开头先说具体用途。');
  f.execute(async (_system, raw) => { if ((raw as { phase: string }).phase === 'learning') throw new Error('模拟学习暂时失败'); return draftsResult(); });
  approve(f); await until(() => f.get().writing.learning?.status === 'failed');
  const caseId = f.get().writing.learning!.caseId;
  assert.equal(f.get().scriptApproved, true);
  assert.ok(f.service.writingMemory.getCase(caseId));
  assert.match(f.get().writing.learning!.error!, /模拟学习暂时失败/);
  const writerCall = f.calls.find(call => call.input.phase === 'draft')!, learningCall = f.calls.find(call => call.input.phase === 'learning')!;
  assert.notEqual(learningCall.options.agent?.groupId, writerCall.options.agent?.groupId);
  assert.ok(f.get().tasks.some(task => task.role === 'learning' && task.status === 'failed'));
  assert.equal(learningCall.options.agent?.fresh, true);
  const caseData = f.service.writingMemory.getCase(caseId)!;
  f.execute(async () => ({ proposals: [proposal(caseData)] }));
  f.service.retryWritingLearning(f.project.id, caseId);
  await until(() => f.get().writing.learning?.status === 'done');
  assert.equal(f.get().scriptApproved, true);
  assert.equal(f.service.memoryState().cases.length, 1);
  assert.equal(f.service.memoryState().rules.length, 1);
  assert.equal(f.service.memoryState().rules[0].status, 'candidate');
  assert.deepEqual(f.service.writingMemory.recall(f.get().writing.settings, '介绍工具时开场'), []);
});

test('前一篇学习在途时再次定稿保留新案例，调度失败后仍能重试', async t => {
  const f = fixture(t); await candidates(f); select(f);
  const late = deferred<Record<string, unknown>>(); f.execute(async () => late.promise);
  approve(f); await until(() => f.get().writing.learning?.status === 'running');
  const firstCaseId = f.get().writing.learning!.caseId;
  const firstTask = f.get().tasks.find(task => task.role === 'learning' && task.status === 'running')!;
  const secondDraft = select(f, 1); approve(f);
  const failed = f.get().writing.learning!;
  assert.equal(failed.status, 'failed');
  assert.ok(failed.caseId); assert.notEqual(failed.caseId, firstCaseId);
  assert.equal(f.service.writingMemory.getCase(failed.caseId)?.selectedDraftId, secondDraft.id);
  assert.equal(f.service.memoryState().cases.length, 2);
  assert.equal(f.get().scriptApproved, true);
  assert.match(failed.error!, /在途|等待/);
  late.resolve({ proposals: [] });
  await until(() => f.get().tasks.find(task => task.id === firstTask.id)?.status === 'completed');
  assert.equal(f.get().writing.learning?.caseId, failed.caseId);
  assert.equal(f.get().writing.learning?.status, 'failed');
  f.execute(async () => ({ proposals: [] }));
  f.service.retryWritingLearning(f.project.id, failed.caseId);
  await until(() => f.get().writing.learning?.status === 'done');
  assert.equal(f.get().writing.learning?.caseId, failed.caseId);
  assert.equal(f.service.memoryState().cases.length, 2);
  const retried = f.calls.filter(call => call.input.phase === 'learning').at(-1)!;
  assert.equal((retried.input.case as WritingCase).id, failed.caseId);
});

test('最终确认后立即取消排队学习会标为可重试，不会永久停在queued', async t => {
  const f = fixture(t); await candidates(f); select(f);
  approve(f);
  const learning = f.get().writing.learning!;
  const task = f.get().tasks.find(task => task.role === 'learning' && task.status === 'queued')!;
  assert.equal(learning.status, 'queued'); assert.ok(task);
  f.service.cancel(f.project.id, task.id);
  assert.equal(f.get().tasks.find(current => current.id === task.id)?.status, 'cancelled');
  assert.equal(f.get().writing.learning?.status, 'failed');
  assert.equal(f.get().writing.learning?.caseId, learning.caseId);
  assert.ok(f.service.writingMemory.getCase(learning.caseId));
  assert.equal(f.get().scriptApproved, true);
  assert.equal(f.calls.filter(call => call.input.phase === 'learning').length, 0);
  f.service.retryWritingLearning(f.project.id, learning.caseId);
  await until(() => f.get().writing.learning?.status === 'done');
  assert.equal(f.get().writing.learning?.caseId, learning.caseId);
  assert.equal(f.calls.filter(call => call.input.phase === 'learning').length, 1);
  assert.equal(f.service.memoryState().cases.length, 1);
});

test('定稿后的学习使用确认时案例，新一轮写稿不会污染学习证据', async t => {
  const f = fixture(t); await candidates(f); select(f);
  await message(f, '这一篇开头先说具体用途。');
  await run(f, 'delegate_writer', '把用途放在开场。');
  const late = deferred<Record<string, unknown>>();
  f.execute(async (_system, raw) => (raw as { phase: string }).phase === 'learning' ? late.promise : { ...makeDraft('新一轮临时改稿。'), summary: '按新一轮要求修改。' });
  approve(f); await until(() => f.get().writing.learning?.status === 'running');
  const caseId = f.get().writing.learning!.caseId;
  const caseData = f.service.writingMemory.getCase(caseId)!;
  await message(f, '下一版先补充限制条件，这是另一条反馈。');
  await run(f, 'delegate_writer', '补充限制条件。');
  late.resolve({ proposals: [proposal(caseData)] });
  await until(() => f.get().writing.learning?.status === 'done');
  const saved = f.service.writingMemory.getCase(caseId)!;
  assert.equal(saved.finalDraft.script, caseData.finalDraft.script);
  assert.ok(!saved.feedback.some(feedback => feedback.text.includes('另一条反馈')));
  assert.equal(f.service.memoryState().rules[0].caseId, caseId);
  assert.equal(f.service.memoryState().rules[0].status, 'candidate');
});

test('新用户消息使旧研究结果过期，不会覆盖当前写作上下文', async t => {
  const f = fixture(t), late = deferred<Record<string, unknown>>(); f.execute(async () => late.promise);
  const scheduled = await f.service.handleTool(f.project.id, 'delegate_research', { brief: '旧主题研究' }) as { taskId: string };
  await until(() => f.calls.length === 1);
  await message(f, '主题改成另一个项目，先别沿用上一轮资料。');
  late.resolve(researchResult);
  await until(() => ['failed', 'cancelled'].includes(f.get().tasks.find(task => task.id === scheduled.taskId)?.status ?? ''));
  assert.equal(f.get().writing.research, undefined);
  assert.equal(f.get().writing.drafts.length, 0);
});

test('新用户反馈和取消任务都会拒收迟到稿件', async t => {
  for (const action of ['message', 'cancel'] as const) {
    const f = fixture(t); await researched(f); confirm(f);
    const late = deferred<Record<string, unknown>>(); f.execute(async () => late.promise);
    const scheduled = await f.service.handleTool(f.project.id, 'delegate_writer', { brief: '等待旧候选' }) as { taskId: string };
    await until(() => f.calls.some(call => call.input.phase === 'draft'));
    if (action === 'message') await message(f, '请改为面向初学者，旧版本先别交付。');
    else f.service.cancel(f.project.id, scheduled.taskId);
    late.resolve(draftsResult());
    await until(() => ['failed', 'cancelled'].includes(f.get().tasks.find(task => task.id === scheduled.taskId)?.status ?? ''));
    await pause(20);
    assert.equal(f.get().writing.drafts.length, 0, action);
    assert.equal(f.get().script, undefined, action);
    assert.equal(f.get().approvals.length, 0, action);
  }
});

test('选稿前的明确意见进入冻结学习依据，选稿记录候选集合与理由但不制造其他稿负评', async t => {
  const f = fixture(t); await message(f, '以后介绍工具时，先讲具体用途。'); await candidates(f);
  const w = f.get().writing, draft = w.drafts[1];
  f.service.selectWritingDraft(f.project.id, { revision: w.revision, draftId: draft.id, reasonTags: ['structure'], reason: '这一版先讲用途，结构更清楚。' });
  const selected = f.get().writing; assert.equal(selected.selections?.[0].candidateIds.length, 3); assert.deepEqual(selected.selections?.[0].reasonTags, ['structure']);
  approve(f); await until(() => f.get().writing.learning?.status === 'done');
  const source = f.service.writingMemory.getCase(f.get().writing.learning!.caseId)!;
  assert.ok(source.feedback.some(x => x.text === '以后介绍工具时，先讲具体用途。'));
  assert.ok(source.feedback.some(x => x.kind === 'selection_reason')); assert.equal(source.selections?.[0].selectedDraftId, draft.id);
  assert.ok(!source.feedback.some(x => /其他稿.*差/.test(x.text)));
});
test('人工只改画面备注不制造写作反馈；改正文保留差分、原因与仅本期范围', async t => {
  const f = fixture(t); await candidates(f); select(f);
  let w = f.get().writing; const parent = w.drafts.find(d => d.id === w.selectedDraftId)!;
  f.service.editWritingDraft(f.project.id, { revision: w.revision, draftId: parent.id, script: parent.script, screenNotes: '只改这个画面备注' });
  assert.equal(f.get().writing.feedback.length, 0);
  w = f.get().writing;
  f.service.editWritingDraft(f.project.id, { revision: w.revision, draftId: w.selectedDraftId, script: '这期只讲图片输入。', scope: 'this_script', note: '这期不介绍录屏功能', feedbackReasons: ['too_generic', 'order'] });
  const feedback = f.get().writing.feedback[0]; assert.equal(feedback.kind, 'manual_edit'); assert.equal(feedback.scope, 'this_script'); assert.deepEqual(feedback.feedbackReasons, ['too_generic', 'order']); assert.ok(feedback.edit!.hunks[0].before.includes('截图'));
  const latest = f.get().writing;
  assert.throws(() => f.service.editWritingDraft(f.project.id, { revision: latest.revision, draftId: latest.selectedDraftId, script: '新的正文', feedbackReasons: ['not_a_reason'] }), /修改原因无效/);
  assert.equal(f.get().writing.revision, latest.revision);
  approve(f); await until(() => f.get().writing.learning?.status === 'done');
  const caseId = f.get().writing.learning!.caseId;
  const frozen = f.service.writingMemory.getCase(caseId)!;
  assert.deepEqual(frozen.feedback.find(item => item.id === feedback.id)?.feedbackReasons, ['too_generic', 'order']);
  const learningCall = f.calls.find(call => call.input.phase === 'learning')!;
  assert.deepEqual((learningCall.input.case as WritingCase).feedback.find(item => item.id === feedback.id)?.feedbackReasons, ['too_generic', 'order']);
  assert.throws(() => f.service.writingMemory.propose(caseId, { proposals: [{ trigger: '以后', expression: '只讲图片', audience: 'all', scenario: 'all', exceptions: [], reason: '错误扩大范围', evidence: [{ messageId: feedback.id, quote: '这期只讲图片输入。' }] }] }), /仅限本期/);
});

const referenceText = '先展示具体用途。然后解释为什么。最后给一个例子。';
const referenceResult = referenceAnalysisFixture(referenceText);
async function importReadyReference(f: Fixture) {
  f.service.importReference(f.project.id, { transcript: referenceText });
  await until(() => f.service.referenceStore.list()[0]?.status === 'ready');
  const r = f.service.referenceStore.list()[0];
  f.service.editReference({ referenceId: r.id, revision: r.revision, active: true, selectedTechniqueIds: r.analysis!.techniques.map(t => t.id) });
  return r.id;
}
test('参考分析调用真实任务管线，默认不启用；用户启用后写稿携带来源，暂停后不再带入', async t => {
  const f = fixture(t);
  f.execute(async (_sys, raw) => { const p = raw as {phase:string}; return p.phase.startsWith('reference_') ? referencePhaseFixture(raw, referenceResult) : p.phase === 'research' ? researchResult : draftsResult(); });
  f.service.importReference(f.project.id, { transcript: referenceText });
  await until(() => f.service.referenceStore.list()[0]?.status === 'ready');
  const r = f.service.referenceStore.list()[0]; assert.equal(r.active, false);
  await researched(f); confirm(f); await run(f, 'delegate_writer', '先给三篇候选稿。');
  assert.deepEqual(f.calls.find(c=>c.input.phase==='draft')!.input.referenceLibrary, []);
  f.service.editReference({ referenceId: r.id, revision: r.revision, active: true, selectedTechniqueIds: [r.analysis!.techniques[0].id] });
  // Explicit fresh user input allows a new candidate batch.
  await message(f, '按我启用的参考再写三篇。'); await run(f, 'delegate_writer', '用我启用的参考重新写三篇。');
  const used = f.calls.filter(c=>c.input.phase==='draft').at(-1)!;
  assert.equal((used.input.referenceLibrary as {id:string}[])[0].id, r.id);
  assert.ok(f.get().writing.drafts.filter(d=>d.batchId===f.get().writing.activeBatchId).every(d=>d.referenceIds?.includes(r.id)));
  const active = f.service.referenceStore.get(r.id); f.service.editReference({ referenceId:r.id, revision:active.revision, active:false, selectedTechniqueIds:active.selectedTechniqueIds });
  assert.equal(f.service.referenceStore.recall(f.get().writing.settings, '工具').length, 0);
});
test('显式重分析遇到复查失败，自动重试只补失败阶段而不重复付出普通稿与提取调用', async t => {
  const f = fixture(t, { maxRetries: 1 }); let failReview = false;
  f.execute(async (_system, raw) => {
    const p = raw as { phase: string };
    if (p.phase === 'reference_review' && failReview) { failReview = false; throw new Error('复查暂时失败'); }
    return referencePhaseFixture(raw, referenceResult);
  });
  f.service.importReference(f.project.id, { transcript: referenceText });
  await until(() => f.service.referenceStore.list()[0]?.status === 'ready');
  const r = f.service.referenceStore.list()[0], before = f.calls.length;
  failReview = true; f.service.retryReference(f.project.id, r.id);
  await until(() => f.service.referenceStore.get(r.id).status === 'ready');
  assert.deepEqual(f.calls.slice(before).map(c => c.input.phase), ['reference_baseline', 'reference_analysis', 'reference_review', 'reference_review']);
  assert.ok(f.service.referenceStore.get(r.id).analysis?.pipeline?.stages.filter(s => ['baseline', 'extract'].includes(s.id)).every(s => s.cached));
});
test('参考失败保留原文可重试；取消后拒收迟到分析', async t => {
  const f = fixture(t); let fail = true;
  f.execute(async (_system, raw)=> { if (fail) throw new Error('模拟模型不可用'); return referencePhaseFixture(raw, referenceResult); });
  f.service.importReference(f.project.id, { transcript: referenceText });
  await until(()=>f.service.referenceStore.list()[0]?.status==='failed');
  const r = f.service.referenceStore.list()[0]; assert.equal(r.transcript, referenceText);
  fail=false; f.service.retryReference(f.project.id,r.id); await until(()=>f.service.referenceStore.get(r.id).status==='ready');
  const pending=deferred<Record<string,unknown>>(); f.execute(async()=>pending.promise);
  f.service.retryReference(f.project.id,r.id); await until(()=>f.service.referenceStore.get(r.id).status==='analyzing');
  f.service.cancel(f.project.id, f.service.referenceStore.get(r.id).taskId); pending.resolve(referenceResult);
  await until(()=>!f.get().tasks.some(t=>['running','queued'].includes(t.status)));
  assert.equal(f.service.referenceStore.get(r.id).status,'failed'); assert.equal(f.service.referenceStore.get(r.id).active,false);
});
test('盲选使用相同资料与观点、独立两次调用，投票前隐藏来源，不覆盖当前稿件', async t => {
  const f=fixture(t); f.execute(async(_s,raw)=> { const p=raw as {phase:string;referenceLibrary?:unknown[]}; return p.phase.startsWith('reference_')?referencePhaseFixture(raw,referenceResult):p.phase==='research'?researchResult:p.phase==='comparison'?{script:p.referenceLibrary?.length?'先讲用途，再解释。':'先介绍项目背景。'}:draftsResult(); });
  await importReadyReference(f); await candidates(f); select(f);
  const before=f.get().script; f.service.compareWriting(f.project.id,{revision:f.get().writing.revision});
  await until(()=>f.service.comparisons(f.project.id).comparisons[0]?.status==='done');
  const calls=f.calls.filter(c=>c.input.phase==='comparison'); assert.equal(calls.length,2);
  assert.deepEqual(calls[0].input.research,calls[1].input.research); assert.deepEqual(calls[0].input.coreViewpoint,calls[1].input.coreViewpoint);
  assert.deepEqual(calls.map(c=>(c.input.referenceLibrary as unknown[]).length).sort(),[0,1]);
  assert.ok(calls.every(c=>c.options.agent?.fresh && !('currentDraft' in c.input) && !('snapshot' in c.input)));
  const hidden=f.service.comparisons(f.project.id).comparisons[0]; assert.equal(hidden.personalizedSide,undefined); assert.equal(f.get().script,before);
  f.service.voteWriting(f.project.id,{comparisonId:hidden.id,vote:'a',reason:'开头更直接'});
  assert.ok(f.service.comparisons(f.project.id).comparisons[0].personalizedSide); assert.equal(f.service.memoryState().rules.length,0);
});
test('盲选第二次调用失败不会整组自动重跑；要求更新后旧稿不进入比较', async t => {
  const f=fixture(t,{maxRetries:1}); let comparisonCalls=0;
  f.execute(async(_s,raw)=>{const p=raw as {phase:string}; if(p.phase.startsWith('reference_'))return referencePhaseFixture(raw,referenceResult);if(p.phase==='research')return researchResult;if(p.phase==='comparison'){comparisonCalls++;if(comparisonCalls===2)throw new Error('模拟第二稿失败');return {script:'第一稿'};}return draftsResult();});
  await importReadyReference(f); await researched(f); confirm(f);
  f.service.compareWriting(f.project.id,{revision:f.get().writing.revision}); await until(()=>f.service.comparisons(f.project.id).comparisons[0]?.status==='failed'); assert.equal(comparisonCalls,2);
  const pending=deferred<Record<string,unknown>>(); f.execute(async()=>pending.promise);
  f.service.compareWriting(f.project.id,{revision:f.get().writing.revision}); await until(()=>f.service.comparisons(f.project.id).comparisons[0]?.status==='running');
  await message(f,'这次要换一个重点'); pending.resolve({script:'过时的稿'});
  await until(()=>f.service.comparisons(f.project.id).comparisons[0]?.status==='failed'); assert.equal(f.service.comparisons(f.project.id).comparisons[0].a,undefined);
});

test('参考消融重复试验保留共同输入，隐藏实验分组且不触发学习', async t => {
  const f = fixture(t);
  f.execute(async (_system, raw) => {
    const input = raw as { phase: string };
    if (input.phase.startsWith('reference_')) return referencePhaseFixture(raw, referenceResult);
    if (input.phase === 'research') return researchResult;
    if (input.phase === 'comparison') return { script: '隔离测试稿件。' };
    return draftsResult();
  });
  await importReadyReference(f); await researched(f); confirm(f);
  const productionBefore = f.service.memoryState();
  f.service.compareWriting(f.project.id, { revision: f.get().writing.revision, contrast: 'reference', repetitions: 3 });
  await until(() => f.service.comparisons(f.project.id).comparisons.length === 3 && f.service.comparisons(f.project.id).comparisons.every(item => item.status === 'done'));
  const calls = f.calls.filter(call => call.input.phase === 'comparison');
  assert.equal(calls.length, 6);
  assert.deepEqual(calls.map(call => (call.input.referenceLibrary as unknown[]).length).sort(), [0, 0, 0, 1, 1, 1]);
  assert.ok(calls.every(call => (call.input.writingMemory as { rules: unknown[] }).rules.length === 0));
  for (const call of calls) {
    assert.deepEqual(call.input.research, calls[0].input.research);
    assert.deepEqual(call.input.coreViewpoint, calls[0].input.coreViewpoint);
    assert.equal(call.options.execution?.mode, 'live');
    assert.equal(call.options.execution?.taskType, 'writing.compare');
    assert.ok(call.options.execution?.snapshotHash);
  }
  assert.equal(new Set(calls.map(call => call.options.execution?.trialId)).size, 6);
  assert.equal(new Set(calls.map(call => call.options.execution?.experimentId)).size, 1);
  for (const comparison of f.service.comparisons(f.project.id).comparisons) {
    assert.equal(comparison.snapshot, undefined); assert.equal(comparison.armA, undefined); assert.equal(comparison.armB, undefined);
    const stored = f.service.referenceStore.rawComparison(comparison.id)!;
    assert.ok(stored.snapshot); assert.equal(stored.snapshotHash?.length, 64);
  }
  assert.deepEqual(f.service.memoryState(), productionBefore);
});

test('重复盲选取消后所有未完成组终止且拒收迟到稿件', async t => {
  const f = fixture(t);
  f.execute(async (_system, raw) => {
    const input = raw as { phase: string };
    return input.phase.startsWith('reference_') ? referencePhaseFixture(raw, referenceResult) : researchResult;
  });
  await importReadyReference(f); await researched(f); confirm(f);
  const late = deferred<Record<string, unknown>>(); f.execute(async () => late.promise);
  const scheduled = f.service.compareWriting(f.project.id, { revision: f.get().writing.revision, contrast: 'reference', repetitions: 3 });
  await until(() => f.service.comparisons(f.project.id).comparisons.some(item => item.status === 'running'));
  f.service.cancel(f.project.id, scheduled.taskId); late.resolve({ script: '不应被写回的旧稿。' });
  await pause(50);
  assert.ok(f.service.comparisons(f.project.id).comparisons.every(item => item.status === 'cancelled' && !item.a && !item.b));
});

test('捕获写稿实验保存原始参考池与提示词策略，后续修改不改变项目输入', async t => {
  const f = fixture(t, { qualityPolicy: component => component === 'memory.retrieval' ? { id: 'retrieval-fixture', instructions: '只验证冻结策略', parameters: { referenceLimit: 0 } } : undefined });
  f.execute(async (_system, raw) => (raw as { phase: string }).phase.startsWith('reference_') ? referencePhaseFixture(raw, referenceResult) : researchResult);
  await importReadyReference(f); await researched(f); confirm(f);
  const before = f.get(); const captured = f.service.captureEvaluation(f.project.id, 'writing') as any;
  assert.equal(captured.context.referenceLibrary.length, 0); assert.equal(captured.context.referencePool.length, 1);
  assert.ok(captured.prompts.writing); assert.ok(captured.prompts.review);
  assert.equal(captured.activeVersions['memory.retrieval'], 'retrieval-fixture');
  assert.ok(captured.configs.reviewer); assert.ok(captured.configs.dispatcher);
  captured.context.research.summary = '修改实验副本';
  assert.deepEqual(f.get(), before);
});

test('参考取消后立即重试，前一次迟到错误不能覆盖新分析', async t => {
  const f=fixture(t), old=deferred<Record<string,unknown>>(); let count=0;
  f.execute(async(_system, raw)=> ++count===1?old.promise:referencePhaseFixture(raw,referenceResult));
  f.service.importReference(f.project.id,{transcript:referenceText}); await until(()=>f.service.referenceStore.list()[0]?.status==='analyzing');
  const r=f.service.referenceStore.list()[0]; f.service.cancel(f.project.id,r.taskId); f.service.retryReference(f.project.id,r.id);
  await until(()=>f.service.referenceStore.get(r.id).status==='ready'); old.resolve(referenceResult); await pause(40);
  assert.equal(f.service.referenceStore.get(r.id).status,'ready'); assert.equal(f.service.referenceStore.get(r.id).analysis?.techniques.length,1);
});

const authorPage = {author:'作者样例',profileUrl:'https://www.douyin.com/user/MS4wLjABAA_fixture',items:[{id:'7644347037009366326',title:'第一部作品',url:'https://www.douyin.com/video/7644347037009366326',createdAt:1700000000,durationSeconds:60,isImagePost:false,pinned:false},{id:'7646665973897973043',title:'第二部作品',url:'https://www.douyin.com/video/7646665973897973043',createdAt:1700000000,durationSeconds:60,isImagePost:false,pinned:false}],hasMore:false,nextCursor:'0'};
function authorFixture(t: Parameters<typeof fixture>[0], download?: (url:string)=>void) {
  const f=fixture(t,{douk:{status:()=>({available:true,root:'fixture',message:'fixture'}),listAuthor:async()=>structuredClone(authorPage),download:async({url,outputDir})=>{download?.(url);fs.mkdirSync(outputDir,{recursive:true});const file=path.join(outputDir,'fixture.mp4');execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=black:s=16x16:d=1','-an','-y',file]);return{path:file,title:'参考',author:'作者',sourceUrl:url};}},buzz:{status:()=>({available:true}),transcribe:async()=>({srt:'1\n00:00:00,000 --> 00:00:01,000\n'+referenceText+'\n',srtPath:'fixture',model:'fixture',language:'zh'})}});
  f.execute(async(_system, raw)=>referencePhaseFixture(raw)); return f;
}
test('作者读取不调用模型不下载；批量仅接受本项目实际列出的作品，重复提交不重建任务',async t=>{
  let downloads=0;const f=authorFixture(t,()=>downloads++),page=await f.service.listAuthor(f.project.id,{url:'https://v.douyin.com/author/'});
  assert.equal(downloads,0);assert.equal(f.calls.length,0);
  assert.throws(()=>f.service.importAuthorReferences(f.project.id,{listId:page.listId,workIds:['not-listed']}),/本页/);
  const other=f.service.create({name:'其他项目'});assert.throws(()=>f.service.importAuthorReferences(other.id,{listId:page.listId,workIds:[authorPage.items[0].id]}),/过期/);
  f.service.importAuthorReferences(f.project.id,{listId:page.listId,workIds:authorPage.items.map(x=>x.id),focus:['structure'],title:'不采信伪造题名'});
  await until(()=>f.service.referenceStore.list().length===2&&f.service.referenceStore.list().every(r=>r.status==='ready'));
  assert.equal(downloads,2);assert.equal(f.get().tasks.filter(t=>t.role==='reference').length,1);assert.ok(f.service.referenceStore.list().every(r=>!r.active&&r.author==='作者样例'));assert.ok(f.service.referenceStore.list().every(r=>r.title!=='不采信伪造题名'));
  f.service.importAuthorReferences(f.project.id,{listId:page.listId,workIds:authorPage.items.map(x=>x.id)});assert.equal(downloads,2);assert.equal(f.get().tasks.filter(t=>t.role==='reference').length,1);
});
test('作者批量逐条容错，第一条失败不影响第二条，失败可单独重试',async t=>{
  let fail=true;const f=authorFixture(t,url=>{if(fail&&url===authorPage.items[0].url)throw new Error('模拟本条下载失败');}),page=await f.service.listAuthor(f.project.id,{url:'https://v.douyin.com/author/'});
  f.service.importAuthorReferences(f.project.id,{listId:page.listId,workIds:authorPage.items.map(x=>x.id)});await until(()=>f.get().tasks.find(t=>t.role==='reference')?.status==='completed');
  const refs=f.service.referenceStore.list();assert.equal(refs.find(r=>r.title==='第一部作品')?.status,'failed');assert.equal(refs.find(r=>r.title==='第二部作品')?.status,'ready');fail=false;f.service.retryReference(f.project.id,refs.find(r=>r.status==='failed')!.id);await until(()=>f.service.referenceStore.list().every(r=>r.status==='ready'));
});
test('作者批量立即取消使全部排队项可重试；重复和超过上限的选择无副作用',async t=>{
  let downloads=0;const f=authorFixture(t,()=>downloads++),page=await f.service.listAuthor(f.project.id,{url:'https://v.douyin.com/author/'});
  assert.throws(()=>f.service.importAuthorReferences(f.project.id,{listId:page.listId,workIds:Array(4).fill(authorPage.items[0].id)}),/1到3/);assert.equal(f.service.referenceStore.list().length,0);
  f.service.importAuthorReferences(f.project.id,{listId:page.listId,workIds:authorPage.items.map(x=>x.id)});const task=f.get().tasks.find(t=>t.role==='reference')!;f.service.cancel(f.project.id,task.id);await pause(30);assert.equal(downloads,0);assert.ok(f.service.referenceStore.list().every(r=>r.status==='failed'));
});
