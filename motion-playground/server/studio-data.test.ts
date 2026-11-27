import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DataPlatform } from './data-platform.js';
import { AgentManager } from './agent-manager.js';
import { MemoryService } from './memory-service.js';
import { WorkflowService } from './workflow-service.js';
import { StudioService } from './studio-service.js';
import type { LabJson } from '../src/observability/lab-types.js';

const sleep = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate: () => boolean) { for (let i = 0; i < 300; i++) { if (predicate()) return; await sleep(); } throw new Error('Fixture task did not settle'); }
const source = { title: 'SYNTHETIC source', location: '/fixture/source.ts', version: 'fixture', notes: 'No real research or personal manuscript' };
const draft = (index: number) => ({ title: '程序资料 ' + index, script: '这是隔离测试的程序稿件 ' + index, screenNotes: '程序测试画面备注', sources: [source], verification: 'SYNTHETIC result, not model evidence' });
function fixture(t: { after(fn: () => void | Promise<void>): void }, failCapture = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-platform-test-'));
  const memory = new MemoryService(root), agents = new AgentManager(path.join(root, '.memory', 'agents'));
  const workflow = new WorkflowService(memory, { baseUrl: 'http://localhost:5190' }), platform = new DataPlatform({ dir: path.join(root, 'data-platform') });
  const calls: { system: string; input: Record<string, any> }[] = [];
  agents.executeJson = async (system, input) => { calls.push({ system, input: input as Record<string, any> }); return (input as { phase: string }).phase === 'research' ? { summary: 'SYNTHETIC research', facts: ['程序资料事实'], sources: [source], angles: ['程序资料观点'] } : { drafts: [draft(1), draft(2), draft(3)] }; };
  let policy = 'FROZEN_POLICY_FIRST';
  const studio = new StudioService(root, agents, workflow, memory, { maxRetries: 0, qualityPolicy: () => ({ id: policy, instructions: policy }), onQualityEvent: event => { if (failCapture) throw new Error('Fixture disk unavailable'); platform.ingest({ ...event, mode: 'fixture' }); }, directorFactory: () => ({ turn: async () => ({ threadId: 'fixture-director', text: 'fixture' }), close() {}, interrupt: async () => {} }) });
  const project = studio.create({ name: 'SYNTHETIC project' });
  t.after(async () => { studio.close(); await sleep(30); workflow.close(); agents.close(); memory.close(); platform.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const get = () => studio.get(project.id);
  const run = async (tool: 'delegate_research' | 'delegate_writer', brief: string) => {
    const result = await studio.handleTool(project.id, tool, { brief, mode: 'fork' }) as { taskId: string };
    await until(() => ['completed', 'failed', 'cancelled'].includes(get().tasks.find(task => task.id === result.taskId)?.status ?? ''));
    const task = get().tasks.find(task => task.id === result.taskId)!; assert.equal(task.status, 'completed', task.error); return task;
  };
  const prepare = async () => { await run('delegate_research', '程序资料研究'); const writing = get().writing!; studio.confirmWritingViewpoint(project.id, { revision: writing.revision, researchId: writing.research!.id, text: '只讨论程序测试的核心观点' }); };
  return { studio, platform, calls, project, get, run, prepare, setPolicy: (value: string) => { policy = value; } };
}

test('production writing hook freezes exact fork input and prompt before execution, with distinct task phases', async t => {
  const f = fixture(t); await f.prepare();
  const originalSettings = structuredClone(f.get().writing!.settings);
  const scheduled = await f.studio.handleTool(f.project.id, 'delegate_writer', { brief: '特定本期要求，需要原样保存', mode: 'fork' }) as { taskId: string };
  f.setPolicy('POLICY_CHANGED_AFTER_SCHEDULING');
  await until(() => f.get().tasks.find(task => task.id === scheduled.taskId)?.status === 'completed');
  const task = f.platform.state().tasks.find(task => task.taskId === scheduled.taskId)!;
  const snapshot = f.platform.evidence(task.inputHash!) as Record<string, any>, call = f.calls.find(call => call.input.phase === 'draft')!;
  assert.equal(task.taskType, 'writing.generate'); assert.equal(task.mode, 'fixture'); assert.equal(task.events.length, 3);
  assert.equal(snapshot.context.brief, call.input.brief); assert.deepEqual(snapshot.context.snapshot, JSON.parse(JSON.stringify(call.input.snapshot))); assert.deepEqual(snapshot.context.writingMemory, JSON.parse(JSON.stringify(call.input.writingMemory))); assert.deepEqual(snapshot.context.referenceLibrary, JSON.parse(JSON.stringify(call.input.referenceLibrary)));
  assert.match(call.system, /FROZEN_POLICY_FIRST/); assert.doesNotMatch(call.system, /POLICY_CHANGED_AFTER_SCHEDULING/);
  assert.equal((f.platform.evidence(task.outputHash!) as Record<string, LabJson>).candidateCount, 3);
  const writing = f.get().writing!; f.studio.configureWriting(f.project.id, { revision: writing.revision, settings: { ...writing.settings, durationMinutes: 7 } });
  assert.deepEqual((f.platform.evidence(task.inputHash!) as Record<string, any>).context.settings, originalSettings);
  const research = f.platform.state().tasks.find(task => task.taskType === 'writing.research')!; assert.ok(research); assert.equal(research.captureFailure, undefined);
  const researchInput = f.platform.evidence(research.inputHash!) as Record<string, any>;
  assert.deepEqual(researchInput.context.writingMemory, JSON.parse(JSON.stringify(f.calls.find(call => call.input.phase === 'research')!.input.writingMemory)));
  assert.throws(() => f.platform.curate({ taskId: research.id }), /任务阶段/);
});

test('manual revision records concrete before/after fields, reason and task-only scope without confirming preference or manuscript', async t => {
  const f = fixture(t); await f.prepare(); await f.run('delegate_writer', '隔离测试三稿');
  let writing = f.get().writing!; const first = writing.drafts[0]; f.studio.selectWritingDraft(f.project.id, { revision: writing.revision, draftId: first.id });
  writing = f.get().writing!;
  f.studio.editWritingDraft(f.project.id, { revision: writing.revision, draftId: first.id, script: '本期修改后的程序测试稿件', screenNotes: '只修改本期备注', scope: 'this_script', note: '修正本期例子', feedbackReasons: ['factual_error'] });
  const edit = f.platform.state().tasks.find(task => task.taskType === 'writing.revision')!; const feedback = f.platform.evidence(edit.feedbackHash!) as Record<string, any>;
  assert.equal(edit.source.role, 'human'); assert.deepEqual(feedback.fields, ['script', 'screenNotes']); assert.equal(feedback.scope, 'this_script'); assert.equal(feedback.preferenceConfirmed, false); assert.equal(feedback.before.script, first.script); assert.equal(feedback.after.script, '本期修改后的程序测试稿件'); assert.equal(feedback.reason, '修正本期例子');
  assert.equal(f.get().scriptApproved, false); assert.equal(f.studio.memoryState().rules.filter(rule => rule.status === 'confirmed').length, 0);
});

test('queued motion freezes the actual brief, prompt, recall and snapshot before a strategy changes', async t => {
  const f = fixture(t), internal = f.studio as any;
  const project = internal.stored(f.project.id); Object.assign(project, { scriptApproved: true, script: 'SYNTHETIC motion', srt: '1\n00:00:00,000 --> 00:00:01,000\nSYNTHETIC', audioUrl: '/synthetic.wav', duration: 1 });
  const frozen = { sourceProjectId: project.id, capturedAt: new Date().toISOString(), taskType: 'motion', context: { script: 'SYNTHETIC motion', subtitles: [], duration: 1, catalog: [], motionMemory: { entries: [] } }, configs: {}, learning: false };
  internal.captureEvaluation = () => structuredClone(frozen);
  const calls: { system: string; input: any }[] = [];
  internal.agents.executeJson = async (system: string, input: any) => { calls.push({system, input}); throw new Error('SYNTHETIC stop after capturing the actual model request'); };
  const scheduled = internal.delegateSelection(project, {brief: '本期明确要求，必须保存在冻结输入中'});
  f.setPolicy('POLICY_CHANGED_WHILE_QUEUED');
  await until(() => f.get().tasks.find(task => task.id === scheduled.taskId)?.status === 'failed');
  const task = f.platform.state().tasks.find(task => task.taskId === scheduled.taskId)!;
  const saved = f.platform.evidence(task.inputHash!) as any;
  assert.equal(saved.capturedAt, frozen.capturedAt); assert.equal(saved.context.brief, calls[0].input.brief); assert.deepEqual(saved.context.motionMemory, JSON.parse(JSON.stringify(calls[0].input.motionMemory)));
  assert.match(calls[0].system, /FROZEN_POLICY_FIRST/); assert.doesNotMatch(calls[0].system, /POLICY_CHANGED_WHILE_QUEUED/);
});

test('failed quality storage is visible and does not turn a successfully generated manuscript into business failure', async t => {
  const f = fixture(t, true); await f.prepare(); const task = await f.run('delegate_writer', '存储故障隔离测试');
  assert.equal(task.status, 'completed'); assert.equal(f.get().writing!.drafts.length, 3); assert.match(f.studio.state().dataCaptureError ?? '', /disk unavailable/);
  assert.equal(f.platform.state().tasks.length, 0);
});
