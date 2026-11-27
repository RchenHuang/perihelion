import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';
import { AgentManager } from './agent-manager.js';
import { StudioService, STUDIO_TOOLS } from './studio-service.js';
import type { StudioOptions } from './studio-service.js';
import type { ModelCallOptions } from './model.js';
import type { WorkflowDoc, WorkflowRun, WorkflowReview } from '../src/workflow/types.js';
import { parseSrt } from '../src/overlay/srt.js';
import { isGeneratedIconSource } from '../src/effects/icon-assets.js';

const source = { title: '本地源码', location: '/fixture/README.md', notes: '已核对入口和运行步骤。' };
const research = { summary: '已读取源码入口。', facts: ['工具能把本地素材转换为可编辑动效。'], sources: [source], angles: ['从实际用途开始，再展开操作步骤。'] };
const draft = (script = '这是口播稿。') => ({ title: '从具体用途开场', script, screenNotes: '展示输入与运行结果。', sources: [source], verification: '依据本地源码核对。' });
const draftResult = () => ({ drafts: [draft(), draft('第二个完整候选稿。'), draft('第三个完整候选稿。')], summary: '请用户选稿。' });

const catalog = [
  { id: 'card-a', name: '要点卡', description: '展示要点', group: '要点', defaults: { title: '' }, controls: [{ key: 'title', label: '标题', type: 'text' }] },
  { id: 'card-b', name: '替代要点卡', description: '另一种信息表达', group: '要点', defaults: { title: '' }, controls: [{ key: 'title', label: '标题', type: 'text' }] },
  { id: 'caption-track', name: '字幕', description: '字幕', group: '字幕', defaults: { lines: '', showEn: false }, controls: [{ key: 'lines', label: '字幕', type: 'textarea' }, { key: 'showEn', label: '英文', type: 'toggle' }] },
  { id: 'chapter-bar', name: '章节导航', description: '顶部导航', group: '导航', defaults: { chapters: '' }, controls: [{ key: 'chapters', label: '章节', type: 'text' }] },
];
const srt = '1\n00:00:00,000 --> 00:00:00,800\n这是本地录音。\n';
const pause = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate: () => boolean) {
  for (let i = 0; i < 400; i++) { if (predicate()) return; await pause(); }
  throw new Error('测试等待状态超时');
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
function fixture(t: { after(fn: () => void | Promise<void>): void }, options: StudioOptions = {}, workflowOptions: Partial<WorkflowOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-studio-test-'));
  fs.mkdirSync(path.join(root, 'public', '_media', 'studio'), { recursive: true });
  fs.mkdirSync(path.join(root, 'exports'), { recursive: true });
  const memory = new MemoryService(root);
  const agents = new AgentManager(path.join(root, '.memory', 'agents'));
  const calls: { system: string; input: unknown; options: ModelCallOptions }[] = [];
  let execute: AgentManager['executeJson'] = async (_system, raw) => {
    const input = raw as { phase: string };
    return input.phase === 'research' ? research : input.phase === 'revision' ? { ...draft('修改后的口播稿。'), summary: '按反馈修改。' } : draftResult();
  };
  agents.executeJson = async (system, input, options) => { calls.push({ system, input, options }); return (input as { phase?: string }).phase === 'learning' ? { proposals: [] } : execute(system, input, options); };
  let exports = 0, exportFailure = false;
  const rendered: WorkflowDoc[] = [];
  let reviewer: NonNullable<WorkflowOptions['review']> = async run => {
    const evidenceDir = path.join(root, '.memory', 'workflow-evidence', run.id, String(run.planRevision)); fs.mkdirSync(evidenceDir, {recursive:true});
    const frame = path.join(evidenceDir, 'isolated-fixture.png'); fs.writeFileSync(frame, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX2kAAAAASUVORK5CYII=', 'base64'));
    return { id:'fixture-review-'+run.planRevision, planRevision:run.planRevision, createdAt:new Date().toISOString(), issues:[], checks:[{type:'injected-review-fixture',status:'checked',reason:'隔离验证审片接线；并非真实模型效果'}], evidence:{id:'fixture-evidence',runId:run.id,revision:run.planRevision,frames:[{id:'fixture-frame',at:0.4,path:frame,imageUrl:'/api/workflow/evidence/'+run.id+'/isolated-fixture.png',cardIds:run.doc!.cards.map(card=>card.id)}],checks:[{type:'fixture-frame',status:'checked'}]}, summary:'隔离审片通过' };
  };
  const defaultReviewer = reviewer;
  const workflow = new WorkflowService(memory, { baseUrl: 'http://localhost:5190', review: (run,signal) => reviewer(run,signal), ...workflowOptions, verifyMov: async () => {}, exporter: async doc => {
    rendered.push(structuredClone(doc));
    exports++; if (exportFailure) { exportFailure = false; throw new Error('模拟首次导出失败'); }
    const file = path.join(root, 'exports', 'fixture-' + exports + '.mov'); fs.writeFileSync(file, 'fake-alpha-mov'); return { ok: true, mov: file };
  } });
  let turns = 0;
  const service = new StudioService(root, agents, workflow, memory, {
    directorFactory: options => ({ turn: async () => { turns++; options.onText?.('已处理' + turns, '增量'); return { threadId: 'thread-fixture', text: '已处理' + turns }; }, close() {}, interrupt: async () => {} }),
    buzz: { status: () => ({ available: true }), transcribe: async input => {
      fs.mkdirSync(input.outputDir, { recursive: true }); const file = path.join(input.outputDir, 'result.srt'); fs.writeFileSync(file, srt); return { srt, srtPath: file, model: 'fixture', language: 'zh' };
    } },
    ...options,
  });
  t.after(async () => { service.close(); await pause(30); agents.close(); workflow.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const project = service.create({ name: '测试制作', catalog });
  const recording = (id = project.id) => {
    const dir = path.join(root, 'public', '_media', 'studio', id); fs.mkdirSync(dir, { recursive: true });
    const pcm = Buffer.alloc(44 + 16000 * 2);
    pcm.write('RIFF'); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(16000, 24); pcm.writeUInt32LE(32000, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(32000, 40);
    fs.writeFileSync(path.join(dir, 'recording.wav'), pcm);
    service.addAttachment(id, { id: 'audio', kind: 'audio', name: '录音.wav', url: '/_media/studio/' + id + '/recording.wav', size: pcm.length });
  };
  const prepare = async () => {
    const previous = execute;
    execute = async () => research;
    try {
      const scheduled = await service.handleTool(project.id, 'delegate_research', { brief: '核实项目源码与操作步骤' }) as { taskId: string };
      await until(() => service.get(project.id).tasks.find(task => task.id === scheduled.taskId)?.status === 'completed');
      const writing = service.get(project.id).writing;
      service.confirmWritingViewpoint(project.id, { revision: writing.revision, researchId: writing.research!.id, text: '先展示具体用途，再用源码支持操作步骤。' });
    } finally { execute = previous; }
    calls.length = 0;
  };
  return { root, memory, agents, workflow, service, project, calls, rendered, recording, prepare, turns: () => turns, exports: () => exports, failExport: () => { exportFailure = true; }, review: (fn?: typeof reviewer) => {reviewer=fn??defaultReviewer;}, defaultReview: defaultReviewer, execute: (fn: typeof execute) => { execute = fn; } };
}
async function write(f: ReturnType<typeof fixture>, brief = '写一段口播稿', mode?: 'isolated' | 'fork') {
  const scheduled = await f.service.handleTool(f.project.id, 'delegate_writer', { brief, mode }) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)?.status === 'completed');
  return f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)!;
}
function selectDraft(f: ReturnType<typeof fixture>) {
  const writing = f.service.get(f.project.id).writing;
  f.service.selectWritingDraft(f.project.id, { revision: writing.revision, draftId: writing.drafts.at(-3)!.id });
}
async function writeAndApprove(f: ReturnType<typeof fixture>) {
  await f.prepare(); await write(f); selectDraft(f);
  const approval = f.service.get(f.project.id).approvals.find(a => a.kind === 'script' && a.status === 'pending')!;
  f.service.decide(f.project.id, approval.id, approval.version, 'approve');
}
async function motionSettled(f: ReturnType<typeof fixture>) {
  await until(() => f.service.get(f.project.id).tasks.filter(task => task.role === 'review').every(task => !['queued','running'].includes(task.status)) && !['working','thinking'].includes(f.service.get(f.project.id).status));
  return f.service.get(f.project.id);
}
async function selection(f: ReturnType<typeof fixture>, cardCount = 1) {
  await writeAndApprove(f); f.recording();
  f.service.transcribe(f.project.id, 'audio');
  await until(() => !!f.service.get(f.project.id).srt);
  await f.service.handleTool(f.project.id, 'propose_selection', { doc: { cards: Array.from({ length: cardCount }, (_, index) => ({ id: 'one-' + index, kind: 'card-a', start: 0, end: 0.8, params: { title: '本地录音' + index } })) }, summary: '展示本句要点。' });
  await motionSettled(f);
  return f.service.get(f.project.id).approvals.find(a => a.kind === 'selection' && a.status === 'pending')!;
}
test('动效实验冻结实际录音和模板素材，输入快照不跟随源文件后续更新', async t => {
  const f = fixture(t); await writeAndApprove(f); f.recording();
  f.service.transcribe(f.project.id, 'audio'); await until(() => !!f.service.get(f.project.id).srt);
  const image = path.join(f.root, 'public', 'assets', 'fixture.svg'); fs.mkdirSync(path.dirname(image), { recursive: true }); fs.writeFileSync(image, '<svg xmlns="http://www.w3.org/2000/svg"/>');
  f.service.setCatalog(f.project.id, catalog.map(entry => entry.id === 'card-a' ? { ...entry, defaults: { ...entry.defaults, iconSrc: '/assets/fixture.svg' } } : entry));
  const captured = f.service.captureEvaluation(f.project.id, 'motion') as any;
  assert.equal(captured.assets.length, 2); assert.equal(captured.assets[0].url, f.service.get(f.project.id).audioUrl);
  const entry = captured.context.catalog.find((item: { id: string }) => item.id === 'card-a');
  assert.match(entry.defaults.iconSrc, /^\/api\/quality-lab\/assets\/[a-f0-9]{64}\.svg$/);
  assert.equal(captured.assets[1].sha256.length, 64); const original = fs.readFileSync(captured.assets[1].path, 'utf8');
  fs.writeFileSync(image, 'changed'); assert.equal(fs.readFileSync(captured.assets[1].path, 'utf8'), original);
  assert.ok(captured.prompts.motion); assert.ok(captured.configs.reviewer);
});

async function groupedSelection(t: Parameters<typeof fixture>[0]) {
  const srt = '1\n00:00:00,000 --> 00:00:00,400\n第一句\n\n2\n00:00:00,400 --> 00:00:00,800\n第二句\n';
  const f = fixture(t, { buzz: { status: () => ({ available: true }), transcribe: async input => {
    fs.mkdirSync(input.outputDir, { recursive: true }); const file = path.join(input.outputDir, 'source.srt'); fs.writeFileSync(file, srt);
    return { srt, srtPath: file, model: 'fixture', language: 'zh' };
  } } });
  await writeAndApprove(f); f.recording(); f.service.transcribe(f.project.id, 'audio');
  await until(() => !!f.service.get(f.project.id).srt && f.service.get(f.project.id).status === 'idle');
  await f.service.handleTool(f.project.id, 'propose_selection', { doc: { cards: [
    { id: 'main', kind: 'card-a', start: 0, end: 0.4, params: { title: '人工原文' } },
    { id: 'navigation', kind: 'chapter-bar', start: 0, end: 1, params: { chapters: '开场 0|结论 0.4' } },
    { id: 'support', kind: 'card-a', start: 0, end: 0.4, params: { title: '辅助原文' } },
    { id: 'other', kind: 'card-a', start: 0.4, end: 0.8, params: { title: '另一段原文' } },
  ] }, summary: '已有组合。' });
  await motionSettled(f);
  return f;
}

test('新制作只有文稿Pi与动效Codex两个子角色，没有继承旧四角色', t => {
  const f = fixture(t);
  const team = f.service.state().agents.sessions.filter(s => s.groupId === f.project.id);
  assert.deepEqual(team.map(s => [s.role, s.config.runtime]), [['writer', 'pi'], ['motion', 'codex']]);
});
test('新制作显式继承工作台Codex默认模型，之后总管可独立选择', t => {
  const f = fixture(t);
  f.agents.configure('studio-coordinator--motion', { runtime: 'codex', model: 'account-supported-model', provider: '' });
  const next = f.service.create({ name: '继承可用默认模型', catalog });
  assert.equal(next.directorModel, 'account-supported-model');
  assert.equal(f.service.state().agents.sessions.find(s => s.id === next.id + '--motion')?.config.model, 'account-supported-model');
  f.service.configureDirector(next.id, 'another-supported-model');
  assert.equal(f.service.get(next.id).directorModel, 'another-supported-model');
  assert.equal(f.service.state().agents.sessions.find(s => s.id === next.id + '--motion')?.config.model, 'account-supported-model');
});
test('两轮持续聊天的增量分别写当前消息，不改写上一轮', async t => {
  const f = fixture(t); f.service.message(f.project.id, '第一轮');
  await until(() => f.service.get(f.project.id).status === 'idle');
  const first = f.service.get(f.project.id).messages.find(m => m.role === 'assistant')!;
  f.service.message(f.project.id, '第二轮');
  await until(() => f.turns() === 2 && f.service.get(f.project.id).status === 'idle');
  const messages = f.service.get(f.project.id).messages.filter(m => m.role === 'assistant');
  assert.equal(messages[0].text, first.text); assert.equal(messages[1].text, '已处理2');
});
test('isolated与fork传业务快照，子任务必须新会话且没有父评分或todo状态', async t => {
  const f = fixture(t);
  f.service.message(f.project.id, '语气自然，保留限定词'); await until(() => f.service.get(f.project.id).status === 'idle');
  await f.prepare(); await write(f, '写稿', 'fork');
  assert.equal(f.calls[0].options.agent?.fresh, true);
  const snapshot = (f.calls[0].input as { snapshot: Record<string, unknown> }).snapshot;
  assert.equal(snapshot.mode, 'fork');
  assert.ok((snapshot.requirements as string[]).includes('语气自然，保留限定词'));
  assert.ok((snapshot.requirements as string[]).some(requirement => requirement.includes('先展示具体用途，再用源码支持操作步骤。')));
  assert.equal('rubric' in snapshot, false); assert.equal('todos' in snapshot, false);
});
test('稿件需明确确认，重写使旧确认失效，确认不能重复消费', async t => {
  const f = fixture(t); await f.prepare(); await write(f, '第一版'); selectDraft(f);
  const old = f.service.get(f.project.id).approvals.find(approval => approval.kind === 'script' && approval.status === 'pending')!;
  assert.throws(() => f.service.transcribe(f.project.id, 'audio'), /先确认/);
  f.execute(async () => ({ ...draft('第二版修稿。'), summary: '按反馈重写。' }));
  await write(f, '第二版');
  assert.throws(() => f.service.decide(f.project.id, old.id, old.version, 'approve'), /失效/);
  const current = f.service.get(f.project.id).approvals.at(-1)!;
  f.service.decide(f.project.id, current.id, current.version, 'approve');
  assert.equal(f.service.get(f.project.id).scriptApproved, true);
  assert.throws(() => f.service.decide(f.project.id, current.id, current.version, 'approve'), /失效/);
});
test('模型工具白名单不能代替用户审批或直接导出', async t => {
  const f = fixture(t);
  assert.ok(!STUDIO_TOOLS.some(tool => /approve|delete|shell/.test(tool.name)));
  await assert.rejects(f.service.handleTool(f.project.id, 'approve', {}), /未授权/);
  await assert.rejects(f.service.handleTool(f.project.id, 'request_export', {}), /无可导出/);
  assert.equal(f.exports(), 0);
});
test('停止所有后丢弃迟到稿件，不会再次自动唤醒总管', async t => {
  const f = fixture(t), late = deferred<Record<string, unknown>>(); await f.prepare();
  f.execute(async () => late.promise);
  const scheduled = await f.service.handleTool(f.project.id, 'delegate_writer', { brief: '慢任务' }) as { taskId: string };
  await until(() => f.calls.length === 1); f.service.cancel(f.project.id); const before = f.turns();
  late.resolve(draftResult()); await pause(70);
  assert.equal(f.service.get(f.project.id).script, undefined);
  assert.equal(f.service.get(f.project.id).writing.drafts.length, 0);
  assert.equal(f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)?.status, 'cancelled'); assert.equal(f.turns(), before);
});
test('有限重试只提交一次产物，保留真实输入基准版本', async t => {
  const f = fixture(t); await f.prepare(); let attempts = 0;
  const baseVersion = f.service.get(f.project.id).contentVersion;
  f.execute(async () => { if (++attempts === 1) throw new Error('暂时失败'); return draftResult(); });
  const task = await write(f, '重试任务');
  const current = f.service.get(f.project.id); assert.equal(attempts, 2);
  assert.equal(task.attempt, 2); assert.equal(task.baseVersion, baseVersion);
  assert.equal(current.writing.drafts.length, 3); assert.equal(current.approvals.length, 0);
});
test('动效首次尝试目录含唯一任务ID，跨任务不复用旧产物', async t => {
  const seen: string[] = [];
  const f = fixture(t, { installEffect: async input => ({ id: 'effect', name: '效果', directory: input.effectDir }) });
  const dir = path.join(f.root, 'public', '_media', 'studio', f.project.id); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'ref.mp4'), 'fixture');
  f.service.addAttachment(f.project.id, { id: 'ref', kind: 'video', name: '参考.mp4', size: 7, url: '/_media/studio/' + f.project.id + '/ref.mp4' });
  f.execute(async (_system, raw) => { const input = raw as { warehouse: string }; seen.push(input.warehouse); return { effectDir: input.warehouse, summary: 'fixture' }; });
  // This test needs only the skill contract, not model execution.
  const skill = path.join(f.root, 'skill'); fs.mkdirSync(skill); fs.writeFileSync(path.join(skill, 'SKILL.md'), 'fixture');
  (f.service as unknown as { skillPath: string }).skillPath = skill;
  for (let i = 0; i < 2; i++) {
    f.service.message(f.project.id, '明确重新提取第' + (i + 1) + '次');
    await until(() => f.service.get(f.project.id).status === 'idle');
    const result = await f.service.handleTool(f.project.id, 'delegate_motion', { attachmentId: 'ref', start: '0', end: '1', brief: '参考提取' }) as { taskId: string };
    await until(() => f.service.get(f.project.id).tasks[i]?.status === 'completed');
    assert.ok(seen[i].includes(result.taskId));
  }
  assert.notEqual(seen[0], seen[1]);
});
test('后台报告不能无限创建新任务，跨轮总预算生效且用户新消息才续期', async t => {
  let turn = 0;
  const f = fixture(t, { directorFactory: () => ({
    turn: async (_input, _tools, handler) => {
      turn++;
      try { await handler('delegate_research', { brief: '不同措辞的失败任务' + turn }); } catch { /* return the tool error to the user */ }
      return { threadId: 'bounded-fixture', text: '已报告' };
    }, close() {}, interrupt: async () => {},
  }) });
  f.execute(async () => { throw new Error('持续失败'); });
  f.service.message(f.project.id, '开始');
  await until(() => f.service.get(f.project.id).tasks.length === 6 && f.service.get(f.project.id).tasks.every(task => task.status === 'failed'));
  await pause(80);
  assert.equal(f.calls.length, 12); assert.equal(turn, 7);
  const prior = f.calls.length;
  await pause(80); assert.equal(f.calls.length, prior);
  f.service.message(f.project.id, '我确认继续一次');
  await until(() => f.calls.length > prior);
  f.service.cancel(f.project.id);
});
test('相同失败输入只能在同一任务内重试，不能重建任务绕过上限', async t => {
  const f = fixture(t); f.execute(async () => { throw new Error('失败'); });
  await f.service.handleTool(f.project.id, 'delegate_research', { brief: '相同输入' });
  await until(() => f.service.get(f.project.id).tasks[0].status === 'failed');
  await assert.rejects(f.service.handleTool(f.project.id, 'delegate_research', { brief: '相同输入' }), /相同输入已派单/);
  assert.equal(f.calls.length, 2); assert.equal(f.service.get(f.project.id).tasks.length, 1);
});
test('选型与导出分别确认，导出失败仅在原授权版本上重试', async t => {
  const f = fixture(t), approval = await selection(f);
  await assert.rejects(f.service.handleTool(f.project.id, 'request_export', {}), /先确认/);
  f.service.decide(f.project.id, approval.id, approval.version, 'approve');
  await f.service.handleTool(f.project.id, 'request_export', {});
  assert.equal(f.exports(), 0);
  const exportApproval = f.service.get(f.project.id).approvals.at(-1)!; f.failExport();
  f.service.decide(f.project.id, exportApproval.id, exportApproval.version, 'approve');
  await until(() => f.service.get(f.project.id).tasks.some(task => task.role === 'export' && task.status === 'completed'));
  assert.equal(f.exports(), 3); // one failure, then motion + subtitle
  assert.equal(f.service.get(f.project.id).artifacts.filter(a => ['mov', 'subtitle_mov'].includes(a.kind)).length, 2);
});
test('人工编辑使旧导出授权失效，并要求重新确认当前方案', async t => {
  const f = fixture(t), approval = await selection(f);
  f.service.decide(f.project.id, approval.id, approval.version, 'approve'); await f.service.handleTool(f.project.id, 'request_export', {});
  const old = f.service.get(f.project.id).approvals.at(-1)!;
  const run = f.workflow.get(f.service.get(f.project.id).workflowRunId!);
  const doc = structuredClone(run.doc!); doc.cards[0].params.title = '人工改稿';
  f.workflow.saveEdit({ id: run.id, revision: run.revision, doc }); f.service.editorSync(run.id);
  assert.throws(() => f.service.decide(f.project.id, old.id, old.version, 'approve'), /失效/);
  await assert.rejects(f.service.handleTool(f.project.id, 'request_export', {}), /正在进行/);
  const reviewed = await motionSettled(f);
  await assert.rejects(f.service.handleTool(f.project.id, 'request_export', {}), /先确认/);
  assert.ok(reviewed.approvals.some(approval=>approval.kind==='selection'&&approval.status==='pending'&&approval.version===reviewed.contentVersion));
  assert.equal(f.exports(), 0);
});

test('字幕校对保留32张动效和人工改动，重新确认后字幕MOV及SRT使用新文字', async t => {
  const f = fixture(t); await selection(f, 32);
  await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  const originalRun = f.workflow.get(f.service.get(f.project.id).workflowRunId!);
  const doc = structuredClone(originalRun.doc!); doc.cards[0].params.title = '保留人工动效文字';
  f.workflow.saveEdit({ id: originalRun.id, revision: originalRun.revision, doc }); f.service.editorSync(originalRun.id); await motionSettled(f);
  const approved = f.service.get(f.project.id).approvals.at(-1)!;
  f.service.decide(f.project.id, approved.id, approved.version, 'approve');
  await until(() => f.service.get(f.project.id).status === 'idle');
  await f.service.handleTool(f.project.id, 'request_export', {});
  const before = f.service.get(f.project.id), oldExport = before.approvals.at(-1)!;
  const priorRun = f.workflow.get(before.workflowRunId!);
  const originalSrt = before.artifacts.find(artifact => artifact.kind === 'srt')!;
  const originalFile = f.service.artifactFile(before.id, originalSrt.id);
  const calls = f.calls.length, turns = f.turns();
  const after = f.service.correctSubtitles(before.id, { projectId: before.id, version: before.contentVersion, texts: ['这是校对后的录音。'] });
  const run = f.workflow.get(after.workflowRunId!);
  assert.equal(after.contentVersion, before.contentVersion + 1);
  assert.equal(after.script, before.script); assert.equal(after.scriptApproved, true); assert.equal(after.audioUrl, before.audioUrl);
  assert.deepEqual(after.writing, before.writing);
  assert.equal(after.workflowRunId, before.workflowRunId);
  assert.deepEqual(run.doc!.cards, priorRun.doc!.cards); assert.equal(run.doc!.cards.length, 32);
  assert.deepEqual(run.initialDoc!.cards, priorRun.initialDoc!.cards);
  assert.notDeepEqual(run.initialDoc!.cards, run.doc!.cards);
  assert.deepEqual(run.input, { ...priorRun.input, subtitles: [{ ...priorRun.input.subtitles[0], text: '这是校对后的录音。' }] });
  assert.deepEqual(run.doc!.subtitles, run.input.subtitles); assert.deepEqual(run.initialDoc!.subtitles, run.input.subtitles);
  assert.deepEqual(parseSrt(after.srt!), run.input.subtitles);
  assert.equal(fs.readFileSync(originalFile, 'utf8'), srt);
  const correctedArtifact = after.artifacts.at(-1)!;
  assert.equal(correctedArtifact.kind, 'srt'); assert.notEqual(correctedArtifact.path, originalFile);
  assert.equal(fs.readFileSync(f.service.artifactFile(after.id, correctedArtifact.id), 'utf8'), after.srt);
  assert.equal(f.calls.length, calls); assert.equal(f.turns(), turns); assert.equal(f.exports(), 0);
  assert.equal(after.approvals.find(approval => approval.id === approved.id)?.status, 'stale');
  assert.equal(after.approvals.find(approval => approval.id === oldExport.id)?.status, 'stale');
  assert.throws(() => f.service.decide(after.id, oldExport.id, oldExport.version, 'approve'), /失效/);
  await assert.rejects(f.service.handleTool(after.id, 'request_export', {}), /正在进行/);
  const reviewed = await motionSettled(f);
  const selectionApproval = reviewed.approvals.at(-1)!;
  assert.equal(selectionApproval.kind, 'selection'); assert.equal(selectionApproval.version, after.contentVersion);
  assert.deepEqual(selectionApproval.doc, run.doc);
  f.service.decide(after.id, selectionApproval.id, selectionApproval.version, 'approve');
  await f.service.handleTool(after.id, 'request_export', {});
  const exportApproval = f.service.get(after.id).approvals.at(-1)!;
  f.service.decide(after.id, exportApproval.id, exportApproval.version, 'approve');
  await until(() => f.service.get(after.id).tasks.some(task => task.role === 'export' && task.status === 'completed'));
  const exported = f.workflow.get(run.id);
  assert.match(exported.export!.srt, /这是校对后的录音。/);
  assert.equal(fs.readFileSync(exported.export!.srtPath!, 'utf8'), exported.export!.srt);
  const subtitleRender = f.rendered.find(render => render.cards.some(card => card.kind === 'caption-track'))!;
  assert.match(String(subtitleRender.cards[0].params.lines), /这是校对后的录音。/);
  assert.deepEqual(subtitleRender.subtitles, run.input.subtitles);
});

test('无动效方案也能校对多条字幕，原时间及原始ASR文件保持不变', async t => {
  const original = '1\n00:00:00,123 --> 00:00:00,456\n原来第一句\n\n2\n00:00:00,456 --> 00:00:00,890\n原来第二句\n';
  const f = fixture(t, { buzz: { status: () => ({ available: true }), transcribe: async input => {
    fs.mkdirSync(input.outputDir, { recursive: true }); const file = path.join(input.outputDir, 'asr-original.srt'); fs.writeFileSync(file, original);
    return { srt: original, srtPath: file, model: 'fixture', language: 'zh' };
  } } });
  await writeAndApprove(f); f.recording(); f.service.transcribe(f.project.id, 'audio');
  await until(() => !!f.service.get(f.project.id).srt && f.service.get(f.project.id).status === 'idle');
  const before = f.service.get(f.project.id);
  const after = f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['校对第一句', '校对第二句'] });
  assert.equal(after.workflowRunId, undefined); assert.equal(after.plan, undefined); assert.equal(after.scriptApproved, true);
  assert.deepEqual(parseSrt(after.srt!), parseSrt(original).map((cue, index) => ({ ...cue, text: ['校对第一句', '校对第二句'][index] })));
  assert.deepEqual(after.srt!.match(/\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}/g), original.match(/\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}/g));
  assert.equal(fs.readFileSync(before.artifacts.find(artifact => artifact.kind === 'srt')!.path!, 'utf8'), original);
  assert.deepEqual(f.service.correctSubtitles(after.id, { version: after.contentVersion, texts: ['校对第一句', '校对第二句'] }), after);
  assert.ok(!STUDIO_TOOLS.some(tool => /subtitles|correct/.test(tool.name)));
});

test('旧版本、条数、空值、过长文字及时间字段均拒绝，状态与文件不变', async t => {
  const f = fixture(t); await selection(f);
  await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  const before = f.service.get(f.project.id), run = f.workflow.get(before.workflowRunId!);
  const files = fs.readdirSync(path.join(f.service.dir, before.id));
  for (const raw of [
    { version: before.contentVersion - 1, texts: ['新字幕'] },
    { version: String(before.contentVersion), texts: ['新字幕'] },
    { version: before.contentVersion, texts: [] },
    { version: before.contentVersion, texts: [' '] },
    { version: before.contentVersion, texts: [null] },
    { version: before.contentVersion, texts: ['长'.repeat(5001)] },
    { version: before.contentVersion, texts: [{ text: '新字幕', start: 0, end: 0.8 }] },
    { version: before.contentVersion, texts: ['新字幕'], start: 0 },
    { version: before.contentVersion, texts: ['新字幕'], script: '不能替换原稿' },
    { version: before.contentVersion, texts: ['插入\n\n新字幕'] },
  ]) {
    assert.throws(() => f.service.correctSubtitles(before.id, raw));
    assert.deepEqual(f.service.get(before.id), before); assert.deepEqual(f.workflow.get(run.id), run);
    assert.deepEqual(fs.readdirSync(path.join(f.service.dir, before.id)), files);
  }
});

test('字幕单条多行输入统一为空格，保存后仍可继续校对', async t => {
  const f = fixture(t); await selection(f); await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  const before = f.service.get(f.project.id);
  const first = f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['第一行\n第二行'] });
  assert.equal(parseSrt(first.srt!)[0].text, '第一行 第二行');
  assert.equal(f.workflow.get(first.workflowRunId!).input.subtitles[0].text, '第一行 第二行');
  await motionSettled(f);
  const second = f.service.correctSubtitles(first.id, { version: first.contentVersion, texts: ['继续修改'] });
  assert.equal(f.workflow.get(second.workflowRunId!).input.subtitles[0].text, '继续修改');
  assert.equal(parseSrt(second.srt!)[0].text, '继续修改');
});

test('字幕校对清除旧审片和导出缓存，重建分段文字并保留动效基线', async t => {
  const f = fixture(t); const approval = await selection(f);
  await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  f.service.decide(f.project.id, approval.id, approval.version, 'approve');
  await f.service.handleTool(f.project.id, 'request_export', {});
  const exportApproval = f.service.get(f.project.id).approvals.at(-1)!;
  f.service.decide(f.project.id, exportApproval.id, exportApproval.version, 'approve');
  await until(() => f.service.get(f.project.id).tasks.some(task => task.role === 'export' && task.status === 'completed') && f.service.get(f.project.id).status === 'idle');
  const before = f.service.get(f.project.id), current = f.workflow.get(before.workflowRunId!);
  // Existing persisted runs may have analysis/candidate caches from earlier workflow versions.
  const internal = f.workflow as unknown as { update: (id: string, change: (run: WorkflowRun) => void) => WorkflowRun };
  internal.update(current.id, run => {
    run.doc!.excludedRanges = [{ start: 0, end: 0.8, text: '这是本地录音。' }];
    run.initialDoc!.excludedRanges = structuredClone(run.doc!.excludedRanges);
    run.analysis = { segments: [{ cue_ids: ['cue:0'], source_quotes: ['这是本地录音。'] }] };
    const segment = { id: 'segment', subtitleIndices: [0], start: 0, end: 0.8, text: '这是本地录音。', kind: 'card-a', params: { title: '保留动效' }, contentType: 'other', reason: '说明', memoryIds: [], choiceSource: 'ai' as const, feedback: '' };
    run.plan = { id: run.id, name: run.name, subtitles: structuredClone(run.input.subtitles), duration: run.input.duration, fps: run.input.fps, notes: '', excludedIndices: [], segments: [segment], originalSegments: [structuredClone(segment)], revision: 1 };
    run.candidatePlan = { revision: 1, style: { id: 'style', name: '简洁', description: '', theme: 'dark', accent: '#ffffff', inkColor: '#ffffff', font: 'default' }, segments: [{ id: 'segment', subtitleIndices: [0], start: 0, end: 0.8, text: '这是本地录音。', intent: '', contentRelation: 'other', reason: '', candidates: [{ id: 'candidate', label: '', approach: 'clear', expression: '', cards: [{ id: 'cached-card', kind: 'card-a', start: 0, end: 0.8, params: { title: '不重排候选' } }] }], recommendedCandidateId: 'candidate', selectedCandidateId: 'candidate', warnings: [] }] };
    run.reviews = [{ id: 'old-review', planRevision: run.planRevision, createdAt: '', issues: [], checks: [], summary: '旧审片' }];
    run.proposals = [{ id: 'old-proposal', basePlanRevision: run.planRevision, baseHash: 'old', patches: [], issueIds: [], reason: '', status: 'approved', createdAt: '' }];
  });
  const seeded = f.workflow.get(current.id);
  const after = f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['这是校对字幕。'] });
  const run = f.workflow.get(current.id);
  assert.equal(run.analysis, undefined); assert.deepEqual(run.reviews, []);
  assert.equal(run.proposals[0].status, 'rejected'); assert.equal(run.export, undefined); assert.equal(run.partialOutput, undefined);
  assert.equal(run.plan!.subtitles[0].text, '这是校对字幕。');
  assert.equal(run.plan!.segments[0].text, '这是校对字幕。'); assert.equal(run.plan!.originalSegments![0].text, '这是校对字幕。');
  assert.equal(run.candidatePlan!.segments[0].text, '这是校对字幕。');
  assert.deepEqual(run.doc!.excludedRanges, [{ start: 0, end: 0.8, text: '这是校对字幕。' }]);
  assert.deepEqual(run.initialDoc!.excludedRanges, run.doc!.excludedRanges);
  assert.deepEqual(run.candidatePlan!.segments[0].candidates, seeded.candidatePlan!.segments[0].candidates);
  assert.equal(run.candidatePlan!.segments[0].selectedCandidateId, 'candidate');
  assert.equal(run.planRevision, seeded.planRevision + 1); assert.equal(run.status, 'needs_attention');
  assert.ok(!after.artifacts.some(artifact => artifact.kind === 'mov' || artifact.kind === 'subtitle_mov'));
  assert.ok(!after.artifacts.some(artifact => artifact.kind === 'srt' && artifact.url?.startsWith('/api/workflow/output/')));
});

test('写稿在途不能校对字幕，拒绝不会取消原任务', async t => {
  const f = fixture(t); await selection(f); await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  const previousCalls = f.calls.length, late = deferred<Record<string, unknown>>(); f.execute(async () => late.promise);
  const task = await f.service.handleTool(f.project.id, 'delegate_writer', { brief: '继续修改稿件' }) as { taskId: string };
  await until(() => f.calls.length === previousCalls + 1);
  const before = f.service.get(f.project.id);
  assert.throws(() => f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['新字幕'] }), /正在进行/);
  assert.deepEqual(f.service.get(before.id), before);
  f.service.cancel(before.id, task.taskId); late.resolve({ script: '迟到稿件' });
});

test('源码研究共用文稿角色，研究期间不能校对字幕', async t => {
  const f = fixture(t); await selection(f); await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  const late = deferred<Record<string, unknown>>(); f.execute(async () => late.promise);
  const task = await f.service.handleTool(f.project.id, 'delegate_research', { brief: '核对新补充的源码' }) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(item => item.id === task.taskId)?.status === 'running');
  const before = f.service.get(f.project.id);
  assert.throws(() => f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['新字幕'] }), /正在进行/);
  assert.deepEqual(f.service.get(before.id), before);
  f.service.cancel(before.id, task.taskId); late.resolve(research);
});

test('字幕校对保留独立写作学习进度和已确认的研究观点三稿', async t => {
  const f = fixture(t), late = deferred<Record<string, unknown>>(), execute = f.agents.executeJson.bind(f.agents);
  f.agents.executeJson = async (system, input, options) => (input as { phase?: string }).phase === 'learning' ? late.promise : execute(system, input, options);
  await writeAndApprove(f); f.recording(); f.service.transcribe(f.project.id, 'audio');
  await until(() => !!f.service.get(f.project.id).srt && f.service.get(f.project.id).tasks.filter(task => task.role !== 'learning').every(task => task.status === 'completed') && f.service.get(f.project.id).status !== 'thinking');
  const before = f.service.get(f.project.id);
  assert.equal(before.writing.learning?.status, 'running');
  const after = f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['校对字幕'] });
  assert.deepEqual(after.writing, before.writing); assert.equal(after.scriptApproved, true);
  assert.equal(after.tasks.find(task => task.role === 'learning')?.status, 'running');
  late.resolve({ proposals: [] });
  await until(() => f.service.get(f.project.id).writing.learning?.status === 'done');
  assert.equal(f.service.get(f.project.id).writing.drafts.length, 3);
});

test('转写及导出排队期间不能校对字幕', async t => {
  const f = fixture(t); const approval = await selection(f); await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  f.service.decide(f.project.id, approval.id, approval.version, 'approve');
  await until(() => f.service.get(f.project.id).status === 'idle');
  await f.service.handleTool(f.project.id, 'request_export', {});
  const exportApproval = f.service.get(f.project.id).approvals.at(-1)!;
  f.service.decide(f.project.id, exportApproval.id, exportApproval.version, 'approve');
  const exporting = f.service.get(f.project.id);
  assert.throws(() => f.service.correctSubtitles(exporting.id, { version: exporting.contentVersion, texts: ['新字幕'] }), /正在进行/);
  assert.deepEqual(f.service.get(exporting.id), exporting);
  await until(() => f.service.get(exporting.id).tasks.some(task => task.role === 'export' && task.status === 'completed') && f.service.get(exporting.id).status === 'idle');
  f.service.transcribe(exporting.id, 'audio');
  const transcribing = f.service.get(exporting.id);
  assert.throws(() => f.service.correctSubtitles(exporting.id, { version: transcribing.contentVersion, texts: ['新字幕'] }), /正在进行/);
  assert.deepEqual(f.service.get(exporting.id), transcribing);
});

test('总管正在回复时不能提交字幕校对', async t => {
  const wait = deferred<{ threadId: string; text: string }>(); let hold = false;
  const f = fixture(t, { directorFactory: () => ({ turn: async () => hold ? wait.promise : { threadId: 'fixture', text: '完成' }, close() {}, interrupt: async () => {} }) });
  await selection(f); await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  hold = true; f.service.message(f.project.id, '讨论一下');
  const before = f.service.get(f.project.id);
  assert.equal(before.status, 'thinking');
  assert.throws(() => f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['新字幕'] }), /正在进行/);
  assert.deepEqual(f.service.get(before.id), before); wait.resolve({ threadId: 'fixture', text: '完成' });
});

test('工作台写盘失败时回滚方案和字幕，不留下半更新的存档或新产物', async t => {
  const f = fixture(t); await selection(f); await until(() => f.service.get(f.project.id).status === 'awaiting_approval');
  const before = f.service.get(f.project.id), run = f.workflow.get(before.workflowRunId!);
  const studioFile = path.join(f.service.dir, 'projects.json'), workflowFile = path.join(f.memory.store.dir, 'workflows', 'runs.json');
  const studioDisk = fs.readFileSync(studioFile, 'utf8'), workflowDisk = fs.readFileSync(workflowFile, 'utf8');
  const files = fs.readdirSync(path.join(f.service.dir, before.id));
  const internal = f.service as unknown as { persist: () => void }, persist = internal.persist;
  internal.persist = () => { throw new Error('模拟工作台写盘失败'); };
  try { assert.throws(() => f.service.correctSubtitles(before.id, { version: before.contentVersion, texts: ['新字幕'] }), /模拟工作台写盘失败/); }
  finally { internal.persist = persist; }
  assert.deepEqual(f.service.get(before.id), before); assert.deepEqual(f.workflow.get(run.id), run);
  assert.equal(fs.readFileSync(studioFile, 'utf8'), studioDisk); assert.equal(fs.readFileSync(workflowFile, 'utf8'), workflowDisk);
  assert.deepEqual(fs.readdirSync(path.join(f.service.dir, before.id)), files);
});

test('读取组合预置纯派生，选择当前组合不新增版本或确认卡', async t => {
  const f = await groupedSelection(t), before = f.service.get(f.project.id), run = f.workflow.get(before.workflowRunId!);
  const counts = { calls: f.calls.length, turns: f.turns(), exports: f.exports(), runs: f.workflow.state().runs.length };
  const plan = f.service.candidates(before.id);
  assert.equal(plan.version, before.contentVersion); assert.equal(plan.workflowRevision, run.revision);
  assert.deepEqual(plan.sharedCards, [run.doc!.cards[1]]);
  assert.deepEqual(plan.segments.map(segment => segment.subtitleIndices), [[0], [1]]);
  assert.deepEqual(plan.segments[0].candidates.map(candidate => candidate.label), ['当前组合', '只保留主卡', '不加本段动效']);
  assert.deepEqual(plan.segments[0].candidates[0].cards.map(card => card.id), ['main', 'support']);
  assert.deepEqual(f.service.candidates(before.id), plan);
  assert.deepEqual(f.service.selectCandidate(before.id, { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'current' }), before);
  assert.deepEqual(f.workflow.get(run.id), run);
  assert.deepEqual({ calls: f.calls.length, turns: f.turns(), exports: f.exports(), runs: f.workflow.state().runs.length }, counts);
  assert.ok(!STUDIO_TOOLS.some(tool => /candidate|regenerate/.test(tool.name)));
});

test('预置只改本段，留白保留导航并可恢复手工改字后的完整组合', async t => {
  const f = await groupedSelection(t), before = f.service.get(f.project.id), baseline = f.workflow.get(before.workflowRunId!);
  const calls = f.calls.length, turns = f.turns();
  let plan = f.service.candidates(before.id);
  let selected = f.service.selectCandidate(before.id, { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'primary' });
  await motionSettled(f);
  let run = f.workflow.get(baseline.id);
  assert.deepEqual(run.doc!.cards.map(card => card.id), ['main', 'navigation', 'other']);
  assert.deepEqual(run.doc!.cards.find(card => card.id === 'main'), baseline.doc!.cards[0]);
  assert.deepEqual(run.input, baseline.input); assert.deepEqual(run.initialDoc, baseline.initialDoc);
  assert.equal(selected.srt, before.srt); assert.equal(selected.script, before.script); assert.equal(selected.scriptApproved, true);
  const manual = structuredClone(run.doc!);
  manual.cards.find(card => card.id === 'main')!.params.title = '继续保留我新写的原文';
  manual.cards.find(card => card.id === 'other')!.params.title = '另一段手工修改';
  f.workflow.saveEdit({ id: run.id, revision: run.revision, doc: manual }); f.service.editorSync(run.id); await motionSettled(f);
  plan = f.service.candidates(before.id);
  assert.equal(plan.segments[0].candidates[0].cards[0].params.title, '继续保留我新写的原文');
  selected = f.service.selectCandidate(before.id, { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'none' });
  assert.deepEqual(selected.plan!.cards.map(card => card.id), ['navigation', 'other']);
  selected = await motionSettled(f);
  const reloaded = new WorkflowService(f.memory, { baseUrl: 'http://localhost:5190' });
  assert.equal(reloaded.get(run.id).studioCandidates!.baselineCards.length, 4); reloaded.close();
  selected = f.service.correctSubtitles(before.id, { version: selected.contentVersion, texts: ['第一句已校对', '第二句'] });
  selected = await motionSettled(f);
  plan = f.service.candidates(before.id);
  assert.equal(plan.segments[0].selectedCandidateId, 'none'); assert.equal(plan.segments[0].text, '第一句已校对');
  const initialBeforeRestore = f.workflow.get(run.id).initialDoc;
  selected = f.service.selectCandidate(before.id, { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'current' });
  selected = await motionSettled(f);
  run = f.workflow.get(run.id);
  assert.deepEqual(run.doc!.cards.map(card => card.id), ['main', 'navigation', 'support', 'other']);
  assert.equal(run.doc!.cards[0].params.title, '继续保留我新写的原文');
  assert.deepEqual(run.doc!.cards[1], baseline.doc!.cards[1]); assert.deepEqual(run.doc!.cards[2], baseline.doc!.cards[2]);
  assert.equal(run.doc!.cards[3].params.title, '另一段手工修改');
  assert.deepEqual(run.initialDoc, initialBeforeRestore);
  assert.equal(selected.approvals.at(-1)!.kind, 'selection'); assert.equal(selected.approvals.at(-1)!.version, selected.contentVersion);
  assert.deepEqual(selected.approvals.at(-1)!.doc, run.doc);
  assert.equal(f.calls.length, calls); assert.equal(f.turns(), turns + 5); assert.equal(f.exports(), 0);
});

test('预置选择校验制作及工作流双版本和合法候选，拒绝后无改动', async t => {
  const f = await groupedSelection(t), before = f.service.get(f.project.id), run = f.workflow.get(before.workflowRunId!), plan = f.service.candidates(before.id);
  const input = { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'none' };
  for (const raw of [{ ...input, version: plan.version - 1 }, { ...input, workflowRevision: plan.workflowRevision - 1 }, { ...input, workflowRevision: String(plan.workflowRevision) }, { ...input, segmentId: 'missing' }, { ...input, candidateId: 'invented' }, { ...input, start: 1 }]) {
    assert.throws(() => f.service.selectCandidate(before.id, raw));
    assert.deepEqual(f.service.get(before.id), before); assert.deepEqual(f.workflow.get(run.id), run);
  }
  f.service.selectCandidate(before.id, input);
  const updating = f.service.get(before.id);
  assert.throws(() => f.service.decide(before.id, before.approvals.at(-1)!.id, before.approvals.at(-1)!.version, 'approve'), /失效/);
  await assert.rejects(f.service.handleTool(before.id, 'request_export', {}), /正在进行/);
  assert.equal(updating.approvals.filter(approval=>approval.kind==='selection'&&approval.status==='pending').length,0);
  const updated = await motionSettled(f);
  const approval = updated.approvals.at(-1)!;
  f.service.decide(before.id, approval.id, approval.version, 'approve');
  await f.service.handleTool(before.id, 'request_export', {});
  assert.equal(f.exports(), 0);
});

test('组合选择写盘失败时回滚两份状态与持久baseline', async t => {
  const f = await groupedSelection(t), before = f.service.get(f.project.id), run = f.workflow.get(before.workflowRunId!), plan = f.service.candidates(before.id);
  const studioFile = path.join(f.service.dir, 'projects.json'), workflowFile = path.join(f.memory.store.dir, 'workflows', 'runs.json');
  const disk = [fs.readFileSync(studioFile, 'utf8'), fs.readFileSync(workflowFile, 'utf8')];
  const internal = f.service as unknown as { persist: () => void }, persist = internal.persist;
  internal.persist = () => { throw new Error('模拟组合写盘失败'); };
  try { assert.throws(() => f.service.selectCandidate(before.id, { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'none' }), /模拟组合写盘失败/); }
  finally { internal.persist = persist; }
  assert.deepEqual(f.service.get(before.id), before); assert.deepEqual(f.workflow.get(run.id), run);
  assert.deepEqual([fs.readFileSync(studioFile, 'utf8'), fs.readFileSync(workflowFile, 'utf8')], disk);
});

test('写稿在途时组合只读仍可查看，提交选择被拒且原任务保留', async t => {
  const f = await groupedSelection(t), late = deferred<Record<string, unknown>>();
  f.execute(async () => late.promise);
  const scheduled = await f.service.handleTool(f.project.id, 'delegate_writer', { brief: '继续修改已选稿' }) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)?.status === 'running');
  const before = f.service.get(f.project.id), plan = f.service.candidates(before.id), run = f.workflow.get(plan.workflowRunId);
  assert.throws(() => f.service.selectCandidate(before.id, { version: plan.version, workflowRevision: plan.workflowRevision, segmentId: plan.segments[0].id, candidateId: 'none' }), /正在进行/);
  assert.deepEqual(f.service.get(before.id), before); assert.deepEqual(f.workflow.get(run.id), run);
  f.service.cancel(before.id, scheduled.taskId); late.resolve(draft('迟到稿件'));
});

const iconCatalog = catalog.map(effect => effect.id === 'card-a' ? { ...effect, defaults: { title: '', iconSrc: '' }, controls: [...effect.controls, { key: 'iconSrc', label: '图标', type: 'text' }] } : effect);
const iconProposal = (iconSrc = '') => ({ doc: { cards: [{ id: 'one-0', kind: 'card-a', start: 0, end: 0.8, params: { title: '本地录音', iconSrc } }] }, summary: '按本段口播绘制图标。' });
const drawIcons = (_system: string, raw: unknown) => ({ icons: (raw as { requests: { id: string; label: string }[] }).requests.map(request => ({ id: request.id, concept: request.label, paths: ['M3 8H21V20H3ZM8 8V4H16V8M8 14H16'] })) });

test('提交选型自动派图标角色，完整图标先进入预览确认，再随透明导出交付', async t => {
  const f = fixture(t), prior = await selection(f);
  f.service.setCatalog(f.project.id, iconCatalog);
  f.memory.models.agentExecutor = (system, input, options) => f.agents.executeJson(system, input, options);
  f.execute(async (system, input) => drawIcons(system, input));
  const scheduled = await f.service.handleTool(f.project.id, 'propose_selection', iconProposal()) as { taskId: string };
  assert.ok(scheduled.taskId);
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)?.status === 'completed'); await motionSettled(f);
  const project = f.service.get(f.project.id), approval = project.approvals.find(a => a.kind === 'selection' && a.status === 'pending')!;
  assert.equal(project.approvals.find(a => a.id === prior.id)?.status, 'stale');
  assert.ok(isGeneratedIconSource(approval.doc!.cards[0].params.iconSrc));
  assert.equal(f.calls.at(-1)?.options.agent?.role, 'icon');
  assert.equal(f.calls.at(-1)?.options.agent?.groupId, project.id);
  assert.match(approval.summary, /生成1个/);
  f.service.decide(project.id, approval.id, approval.version, 'approve');
  const request = await f.service.handleTool(project.id, 'request_export', {}) as { approval: { id: string; version: number } };
  f.service.decide(project.id, request.approval.id, request.approval.version, 'approve');
  await until(() => f.exports() > 0);
  assert.equal(f.rendered[0].cards.find(card => card.id === 'one-0')!.params.iconSrc, approval.doc!.cards[0].params.iconSrc);
});

test('手动指定图标不会调用绘制模型，任务仍交付完整选型方案', async t => {
  const f = fixture(t); await selection(f); f.service.setCatalog(f.project.id, iconCatalog);
  const count = f.calls.length;
  const scheduled = await f.service.handleTool(f.project.id, 'propose_selection', iconProposal('/manual-icon.png')) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)?.status === 'completed'); await motionSettled(f);
  assert.equal(f.calls.length, count);
  assert.equal(f.service.get(f.project.id).plan!.cards[0].params.iconSrc, '/manual-icon.png');
});

test('图标模型失败保留默认图标，依然提供选型确认与清晰失败提示', async t => {
  const f = fixture(t); await selection(f); f.service.setCatalog(f.project.id, iconCatalog);
  f.memory.models.agentExecutor = async () => { throw new Error('模拟图标模型离线'); };
  const scheduled = await f.service.handleTool(f.project.id, 'propose_selection', iconProposal()) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === scheduled.taskId)?.status === 'completed'); await motionSettled(f);
  const approval = f.service.get(f.project.id).approvals.find(a => a.kind === 'selection' && a.status === 'pending')!;
  assert.equal(approval.doc!.cards[0].params.iconSrc, '');
  assert.match(approval.summary, /保留原图标/);
});

test('图标在途不能确认旧选型，取消后迟到图标不会替换原方案或创建确认卡', async t => {
  const f = fixture(t), oldApproval = await selection(f); f.service.setCatalog(f.project.id, iconCatalog);
  const wait = deferred<Record<string, unknown>>(); let payload: unknown;
  f.memory.models.agentExecutor = async (_system, input) => { payload = input; return wait.promise; };
  const before = f.service.get(f.project.id);
  const scheduled = await f.service.handleTool(f.project.id, 'propose_selection', iconProposal()) as { taskId: string };
  await until(() => payload !== undefined);
  assert.throws(() => f.service.decide(f.project.id, oldApproval.id, oldApproval.version, 'approve'), /图标正在生成/);
  f.service.cancel(f.project.id, scheduled.taskId);
  wait.resolve(drawIcons('', payload)); await pause(50);
  const after = f.service.get(f.project.id);
  assert.deepEqual(after.plan, before.plan); assert.equal(after.contentVersion, before.contentVersion);
  assert.equal(after.approvals.length, before.approvals.length);
  assert.equal(after.tasks.find(task => task.id === scheduled.taskId)?.status, 'cancelled');
});

test('编辑台手动清空生成图标后重新选型，保留内置图标选择且不再自动绘制', async t => {
  const f = fixture(t); await selection(f); f.service.setCatalog(f.project.id, iconCatalog);
  f.memory.models.agentExecutor = (system, input, options) => f.agents.executeJson(system, input, options);
  f.execute(async (system, input) => drawIcons(system, input));
  const first = await f.service.handleTool(f.project.id, 'propose_selection', iconProposal()) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === first.taskId)?.status === 'completed'); await motionSettled(f);
  const run = f.workflow.get(f.service.get(f.project.id).workflowRunId!), doc = structuredClone(run.doc!);
  doc.cards[0].params.iconSrc = '';
  f.workflow.saveEdit({ id: run.id, revision: run.revision, doc }); f.service.editorSync(run.id); await motionSettled(f);
  assert.deepEqual(f.service.get(f.project.id).plan!.cards[0].source?.manualIconSlots, ['iconSrc']);
  const calls = f.calls.length;
  f.service.message(f.project.id, '保持手工图标，重新提出方案。');
  const next = await f.service.handleTool(f.project.id, 'propose_selection', iconProposal()) as { taskId: string };
  await until(() => f.service.get(f.project.id).tasks.find(task => task.id === next.taskId)?.status === 'completed');
  assert.equal(f.service.get(f.project.id).plan!.cards[0].params.iconSrc, '');
  assert.equal(f.calls.length, calls);
});


test('真实Studio审片入口失败不能产生选型确认，恢复后只确认新审片版本', async t => {
  const f = fixture(t); f.review(async () => {throw new Error('隔离测试：审片模型不可用');});
  await selection(f);
  let project=f.service.get(f.project.id), run=f.workflow.get(project.workflowRunId!);
  assert.equal(project.tasks.filter(task=>task.role==='review').at(-1)?.status,'failed');
  assert.equal(run.quality?.status,'failed'); assert.equal(project.approvals.filter(approval=>approval.kind==='selection'&&approval.status==='pending').length,0);
  await assert.rejects(f.service.handleTool(project.id,'request_export',{}),/先确认/); assert.equal(f.exports(),0);
  f.review(); f.service.reviewMotion(project.id); project=await motionSettled(f); run=f.workflow.get(project.workflowRunId!);
  const approval=project.approvals.find(approval=>approval.kind==='selection'&&approval.status==='pending')!;
  assert.equal(run.quality?.status,'passed'); assert.ok(approval.doc); assert.deepEqual(approval.doc,run.doc);
  f.service.decide(project.id,approval.id,approval.version,'approve');
  assert.equal(f.workflow.get(run.id).quality?.userConfirmedRevision,run.planRevision);
});

test('Studio审片取消保留产物和证据，迟到结果不创建确认；用户可重新审片', async t => {
  const f=fixture(t), late=deferred<WorkflowReview>(); let reviewedRun:WorkflowRun|undefined;
  f.review(async run=>{reviewedRun=run;return late.promise;});
  const preparing=selection(f);
  await until(()=>!!reviewedRun);
  const before=f.service.get(f.project.id), task=before.tasks.find(task=>task.role==='review'&&task.status==='running')!;
  assert.equal(before.approvals.filter(approval=>approval.kind==='selection'&&approval.status==='pending').length,0);
  f.service.cancel(before.id,task.id); late.resolve(await f.defaultReview(reviewedRun!,new AbortController().signal)); await preparing; await pause(30);
  let project=f.service.get(before.id); const cancelled=f.workflow.get(project.workflowRunId!);
  assert.equal(project.tasks.find(item=>item.id===task.id)?.status,'cancelled'); assert.equal(cancelled.status,'cancelled'); assert.equal(cancelled.reviews.length,0);
  assert.deepEqual(project.plan,before.plan); assert.equal(project.approvals.filter(approval=>approval.kind==='selection'&&approval.status==='pending').length,0);
  f.review(); f.service.reviewMotion(project.id); project=await motionSettled(f);
  assert.equal(f.workflow.get(project.workflowRunId!).quality?.status,'passed');
  assert.ok(project.approvals.some(approval=>approval.kind==='selection'&&approval.status==='pending'));
});

test('Studio模板批准只修复所列版本，修复后重新审片并确认新选型才能导出', async t => {
  const f=fixture(t);
  f.review(async run=>{
    const result=await f.defaultReview(run,new AbortController().signal);
    if(run.planRevision===1) result.issues=[{id:'requires-template',type:'semantic',level:'error',message:'需使用另一种表达',cardId:'one-0',sourceQuotes:['这是本地录音。'],evidenceRefs:['fixture-frame'],verdict:'supported',repair:'template_confirmation'}];
    return result;
  });
  f.memory.models.json=async()=>({summary:'以替代卡保留原文要点',patches:[{card_id:'one-0',kind:'card-b',params:{title:'本地录音'},source_quotes:['这是本地录音。'],reason:'修复表达问题'}]});
  await selection(f); let project=f.service.get(f.project.id), run=f.workflow.get(project.workflowRunId!);
  const permission=project.approvals.find(approval=>approval.kind==='permission'&&approval.status==='pending')!;
  assert.ok(permission); assert.equal(run.status,'awaiting_approval'); assert.equal(project.plan!.cards[0].kind,'card-a');
  await assert.rejects(f.service.handleTool(project.id,'request_export',{}),/先确认/);
  f.service.decide(project.id,permission.id,permission.version,'approve'); project=await motionSettled(f); run=f.workflow.get(project.workflowRunId!);
  assert.equal(run.doc!.cards[0].kind,'card-b'); assert.deepEqual(project.plan,run.doc); assert.equal(run.quality?.status,'passed');
  assert.equal(run.quality?.userConfirmedHash,undefined); assert.equal(run.decisionEvents.at(-1)?.actor,'agent'); assert.ok(run.decisionEvents.at(-1)?.approvalId);
  const selectionApproval=project.approvals.find(approval=>approval.kind==='selection'&&approval.status==='pending')!;
  assert.equal(selectionApproval.version,project.contentVersion); assert.deepEqual(selectionApproval.doc,run.doc);
  assert.throws(()=>f.service.decide(project.id,permission.id,permission.version,'approve'),/失效/);
  await assert.rejects(f.service.handleTool(project.id,'request_export',{}),/先确认/);
  f.service.decide(project.id,selectionApproval.id,selectionApproval.version,'approve'); await f.service.handleTool(project.id,'request_export',{});
  const exportApproval=f.service.get(project.id).approvals.at(-1)!; f.service.decide(project.id,exportApproval.id,exportApproval.version,'approve');
  await until(()=>f.service.get(project.id).tasks.some(task=>task.role==='export'&&task.status==='completed'));
  assert.equal(f.exports(),2); assert.equal(f.memory.store.entries().filter(entry=>entry.layer==='L1').length,0);
});

test('写作记忆替代入口保留明确用户选择，撤销同时恢复新旧经验', async t => {
  const f=fixture(t); await f.prepare();
  const store=(f.service as unknown as {writingMemory:import('./writing-memory.js').WritingMemoryStore}).writingMemory;
  const date=new Date().toISOString(), seed={id:'fixture-draft',batchId:'fixture-batch',title:'来源稿',script:'本地稿件',screenNotes:'',sources:[],verification:'隔离fixture',createdAt:date,memoryIds:[]};
  const caseId=store.capture({projectId:'fixture-source',projectName:'明确反馈',approvedVersion:1,approvedAt:date,selectedDraftId:seed.id,settings:f.service.get(f.project.id).writing.settings,coreViewpoint:'展示用途',drafts:[seed],feedback:[{id:'fixture-feedback',text:'以后开头先展示用途。',createdAt:date,scope:'long_term'}],finalDraft:seed}).caseId;
  const proposal=(expression:string)=>({trigger:'工具介绍开头',expression,audience:'all',scenario:'all',exceptions:[],reason:'明确用户反馈',evidence:[{messageId:'fixture-feedback',quote:'以后开头先展示用途。'}]});
  const original=store.propose(caseId,{proposals:[proposal('先展示用途')]})[0]; f.service.decideWritingMemory({ruleId:original.id,revision:1,action:'remember'});
  const next=store.propose(caseId,{proposals:[proposal('先展示实际结果，再说明用途')]})[0];
  const updated=f.service.decideWritingMemory({ruleId:next.id,revision:1,action:'replace',replaceRuleId:original.id,replaceRevision:2});
  assert.equal(updated.rules.find(rule=>rule.id===original.id)?.status,'disabled');
  const confirmed=updated.rules.find(rule=>rule.id===next.id)!; assert.equal(confirmed.status,'confirmed'); assert.equal(confirmed.supersedes?.ruleId,original.id);
  const undone=f.service.undoWritingMemory({ruleId:next.id,revision:confirmed.revision});
  assert.equal(undone.rules.find(rule=>rule.id===original.id)?.status,'confirmed'); assert.equal(undone.rules.find(rule=>rule.id===next.id)?.status,'candidate');
});

test('写稿评测冻结完整候选记忆池，不把已启用检索策略的截断结果当作全部经验', async t => {
  const f=fixture(t,{qualityPolicy:component=>component==='memory.retrieval'?{id:'fixture-one-rule',instructions:'',parameters:{memoryLimit:1}}:undefined}); await f.prepare();
  const store=(f.service as unknown as {writingMemory:import('./writing-memory.js').WritingMemoryStore}).writingMemory;
  const date=new Date().toISOString(),seed={id:'fixture-draft',batchId:'fixture-batch',title:'来源稿',script:'本地稿件',screenNotes:'',sources:[],verification:'隔离fixture',createdAt:date,memoryIds:[]};
  const caseId=store.capture({projectId:'fixture-memory-pool',projectName:'记忆池',approvedVersion:1,approvedAt:date,selectedDraftId:seed.id,settings:f.service.get(f.project.id).writing.settings,coreViewpoint:'展示用途',drafts:[seed],feedback:[{id:'pool-feedback',text:'以后开头先展示用途。',createdAt:date,scope:'long_term'}],finalDraft:seed}).caseId;
  for(let i=0;i<12;i++) { const rule=store.propose(caseId,{proposals:[{trigger:'介绍工具的适用情景'+i,expression:'先展示实际用途'+i,audience:'all',scenario:'all',exceptions:[],reason:'用户反馈fixture',evidence:[{messageId:'pool-feedback',quote:'以后开头先展示用途。'}]}]})[0]; store.decide(rule.id,1,'remember'); }
  const before=f.service.get(f.project.id), snapshot=f.service.captureEvaluation(f.project.id,'writing') as {context:{writingMemory:{rules:{id:string}[]};memoryPool:{id:string;expression:string}[]};policies:Record<string,unknown>;learning:boolean;contract:string;prompts:{writing:string}};
  assert.equal(snapshot.context.writingMemory.rules.length,1); assert.equal(snapshot.context.memoryPool.length,12);
  assert.equal(snapshot.learning,false); assert.equal(snapshot.contract,'draft'); assert.match(snapshot.prompts.writing,/口播/);
  assert.deepEqual(f.service.get(f.project.id),before);
  const first=snapshot.context.memoryPool[0]; store.decide(first.id,store.state().rules.find(rule=>rule.id===first.id)!.revision,'edit',{expression:'后来改动'});
  assert.notEqual(snapshot.context.memoryPool[0].expression,'后来改动');
});

test('动效评测按内容哈希冻结音频和目录图片，快照不修改生产项目或随后跟随素材变化', async t => {
  const f=fixture(t); await selection(f);
  const dir=path.join(f.root,'public','assets');fs.mkdirSync(dir,{recursive:true}); const image=path.join(dir,'fixture-image.png');fs.writeFileSync(image,'isolated-image-original');
  f.service.setCatalog(f.project.id,[...catalog,{id:'image-fixture',name:'图片fixture',description:'测试资产快照',group:'隔离测试',defaults:{imageSrc:'/assets/fixture-image.png'},controls:[{key:'imageSrc',label:'图片',type:'text'}]}]);
  const before=f.service.get(f.project.id), snapshot=f.service.captureEvaluation(f.project.id,'motion') as {assets:{url:string;path:string;sha256:string}[];context:{catalog:{id:string;defaults:Record<string,unknown>}[]};prompts:{motion:string;review:string};learning:boolean};
  assert.deepEqual(f.service.get(f.project.id),before); assert.equal(snapshot.learning,false);assert.match(snapshot.prompts.review,/审片/);
  const audio=snapshot.assets.find(asset=>asset.url===before.audioUrl)!, picture=snapshot.assets.find(asset=>asset.url==='/assets/fixture-image.png')!;
  assert.ok(audio);assert.ok(picture);assert.equal(picture.sha256.length,64);
  assert.equal(fs.readFileSync(picture.path,'utf8'),'isolated-image-original');
  assert.match(String(snapshot.context.catalog.find(entry=>entry.id==='image-fixture')!.defaults.imageSrc),/^\/api\/quality-lab\/assets\/[a-f0-9]{64}\.png$/);
  const frozenAudio=fs.readFileSync(audio.path);fs.writeFileSync(path.join(f.root,'public',before.audioUrl!.slice(1)),'later-recording');fs.writeFileSync(image,'later-image');
  assert.deepEqual(fs.readFileSync(audio.path),frozenAudio);assert.equal(fs.readFileSync(picture.path,'utf8'),'isolated-image-original');
  const newer=f.service.captureEvaluation(f.project.id,'motion') as {assets:{url:string;sha256:string}[]};
  assert.notEqual(newer.assets.find(asset=>asset.url===before.audioUrl)!.sha256,audio.sha256);
  assert.notEqual(newer.assets.find(asset=>asset.url===picture.url)!.sha256,picture.sha256);
});
