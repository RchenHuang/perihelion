import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';
import type { WorkflowRun, WorkflowReview } from '../src/workflow/types.js';
import type { CatalogEntry, EditingPlan } from '../src/overlay/editing-domain.mjs';

const catalog: CatalogEntry[] = [
  ...['card-a', 'card-b'].map(id => ({ id, name: id, description: '要点', group: '要点', tags: [], defaults: { title: '三个优势', offsetX: 0 }, controls: [{ key: 'title', label: '标题', type: 'text' as const }, { key: 'offsetX', label: '位置', type: 'range' as const, min: -500, max: 500, step: 1 }] })),
  { id: 'caption-track', name: '字幕', description: '字幕', group: '字幕', tags: [], defaults: { lines: '', showEn: false }, controls: [{ key: 'lines', label: '字幕', type: 'textarea', rows: 3 }, { key: 'showEn', label: '英文', type: 'toggle' }] },
];
function plan(run: WorkflowRun): EditingPlan {
  return { id: 'plan-' + run.id, name: run.name, subtitles: structuredClone(run.input.subtitles), duration: run.input.duration, fps: run.input.fps, notes: run.input.notes ?? '', excludedIndices: run.input.excludedIndices ?? [], revision: 1, segments: run.input.subtitles.map((s, i) => ({ id: 'segment-' + i, subtitleIndices: [i], start: s.start, end: s.end, text: s.text, kind: run.input.excludedIndices?.includes(i) ? null : 'card-a', params: { title: s.text, offsetX: 0 }, contentType: 'enumeration', reason: '', memoryIds: [], choiceSource: 'ai', feedback: '' })) };
}
function review(run: WorkflowRun, problem = false): WorkflowReview {
  return { id: 'review-' + run.planRevision, planRevision: run.planRevision, createdAt: new Date().toISOString(), summary: '隔离测试', checks: [{ type: 'fixture', status: 'checked' }], issues: problem ? [{ id: 'issue-' + run.planRevision, type: 'layout', level: 'error', message: '显示超界', segmentId: 'segment-0', sourceQuotes: ['三个优势'], evidenceRefs: [], verdict: 'supported', repair: 'automatic' }] : [] };
}
function fixture(t: { after(fn: () => void): void }, overrides: Partial<WorkflowOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-workflow-test-'));
  fs.mkdirSync(path.join(root, 'public', '_media'), { recursive: true }); fs.writeFileSync(path.join(root, 'public', '_media', 'audio.wav'), 'fixture');
  fs.mkdirSync(path.join(root, 'exports'), { recursive: true });
  const memory = new MemoryService(root);
  let dispatcher: (input: Record<string, unknown>) => Record<string, unknown> = () => ({ summary: '移动卡片', patches: [{ card_id: 'segment-0', params: { offsetX: 20 }, source_quotes: [], reason: '避免超界' }] });
  memory.models.json = async (system, value) => {
    const input = value as Record<string, unknown>;
    if (system.includes('文案分析')) return { summary: '原文信息关系', segments: (input.cues as { text: string; cue_id: string }[]).map(s => ({ cue_ids: [s.cue_id], relation: 'enumeration', source_quotes: [s.text], visual_notes: '展示要点' })) };
    return dispatcher(input);
  };
  const service = new WorkflowService(memory, { baseUrl: 'http://localhost:5190', planner: async r => plan(r), review: async r => review(r), mediaValidator: async () => {}, verifyMov: async () => {}, ...overrides });
  t.after(() => { service.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const input = { name: '定稿口播', script: '三个优势', subtitles: [{ start: 0, end: 2, text: '三个优势' }], duration: 2, fps: 25, audioUrl: '/_media/audio.wav', catalog, excludedIndices: [] };
  return { root, memory, service, input, dispatcher: (fn: typeof dispatcher) => { dispatcher = fn; } };
}

for (const kind of ['pin-board', 'checklist']) {
  test(`编辑后的 ${kind} 逐项时间仍按真实卡片时长验证`, async t => {
    const f = fixture(t, { planner: async run => {
      const current = plan(run); current.segments[0].kind = kind; current.segments[0].params = { items: '甲|乙' }; return current;
    } });
    const entry: CatalogEntry = { id: kind, name: kind, description: '要点', group: '要点', tags: [], defaults: { items: '' }, controls: [
      { key: 'items', label: '要点', type: 'text' }, { key: 'itemTimesMs', label: '出现时间', type: 'text' },
    ] };
    const created = f.service.create({ ...f.input, catalog: [entry] });
    f.service.action({ id: created.id, revision: created.revision, action: 'start' }); await f.service.idle(created.id);
    const run = f.service.get(created.id); assert.equal(run.status, 'ready');
    const doc = structuredClone(run.doc!);
    doc.cards[0].params = { items: '甲|乙', speed: 2, itemTimesMs: '0,3000' };
    assert.throws(() => f.service.saveEdit({ id: run.id, revision: run.revision, doc }), /有效时长/);
    doc.cards[0].params = { items: '甲|乙', speed: 0.5, itemTimesMs: '0,1500' };
    assert.doesNotThrow(() => f.service.saveEdit({ id: run.id, revision: run.revision, doc }));
  });
}

test('立即返回持久状态，四角色安全返工后保留版本，原稿与字幕不变', async t => {
  const f = fixture(t, { review: async r => review(r, r.planRevision === 1) });
  const created = f.service.create(f.input);
  assert.equal(created.status, 'draft');
  const queued = f.service.action({ id: created.id, revision: created.revision, action: 'start' });
  assert.equal(queued.status, 'queued');
  await f.service.idle(created.id);
  const run = f.service.get(created.id);
  assert.equal(run.status, 'ready'); assert.equal(run.repairRound, 1); assert.equal(run.history.length, 2);
  assert.equal(run.doc!.cards[0].params.offsetX, 20);
  assert.deepEqual(run.input.subtitles, f.input.subtitles); assert.equal(run.input.script, f.input.script);
  assert.equal(run.decisionEvents.at(-1)!.actor, 'agent');
  const reopened = new WorkflowService(f.memory, { baseUrl: 'http://localhost:5190' });
  try { assert.equal(reopened.get(run.id).planRevision, 2); assert.equal(reopened.get(run.id).status, 'ready'); }
  finally { reopened.close(); }
});

test('模型文案分析不会混入用户要求或存档notes，实际分镜调用收到独立辅助字段', async t => {
  const f = fixture(t, { planner: undefined });
  fs.mkdirSync(path.join(f.root, 'server', 'prompts'), { recursive: true });
  fs.copyFileSync(path.join(process.cwd(), 'server', 'prompts', '05-memory-to-plan.system.txt'), path.join(f.root, 'server', 'prompts', '05-memory-to-plan.system.txt'));
  const userNotes = '动效提炼重点，允许预览核对节奏。';
  const analysis = { summary: '辅助分析', segments: [{ cue_ids: ['cue:0'], relation: 'enumeration', source_quotes: ['三个优势'], visual_notes: '必须逐句精确对齐，只能使用指定模板。' }] };
  let planningCalls = 0;
  f.memory.models.json = async (system, value) => {
    if (system.includes('你的角色是文案分析')) return analysis;
    planningCalls++;
    assert.match(system, /script_analysis 是另一个模型生成的辅助分析/);
    const payload = value as { project_id: string; current_project_requirements: string; script_analysis: unknown };
    assert.equal(payload.current_project_requirements, userNotes);
    assert.deepEqual(payload.script_analysis, analysis);
    return { project_id: payload.project_id, duration: 2, clarifications: [], segments: [{ segment_key: 'scene', start: 0, end: 2, cue_ids: ['cue:0'], action: 'effect', content_relation: 'enumeration', suggestions: [{ template_id: 'card-a', parameter_overrides: { title: '三个优势' }, items: [] }], reason: '原文支持的三个优势' }] };
  };
  const created = f.service.create({ ...f.input, notes: userNotes });
  f.service.action({ id: created.id, revision: created.revision, action: 'start' });
  await f.service.idle(created.id);
  const run = f.service.get(created.id);
  assert.equal(run.status, 'ready');
  assert.equal(planningCalls, 1);
  assert.equal(run.input.notes, userNotes);
  assert.equal(run.plan!.notes, userNotes);
  assert.deepEqual(run.analysis, analysis);
});

test('更换模板必须确认绑定版本，旧请求被拒绝，拒绝不改原方案', async t => {
  const f = fixture(t, { review: async r => review(r, r.planRevision === 1) });
  f.dispatcher(() => ({ summary: '换卡', patches: [{ card_id: 'segment-0', template_id: 'card-b', params: { title: '三个优势' }, source_quotes: ['三个优势'], reason: '改用适合布局' }] }));
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id);
  run = f.service.get(run.id); assert.equal(run.status, 'awaiting_approval'); assert.equal(run.doc!.cards[0].kind, 'card-a');
  assert.throws(() => f.service.action({ id: run.id, revision: 1, action: 'approve', proposalId: run.proposals[0].id }), /新状态/);
  f.service.action({ id: run.id, revision: run.revision, action: 'approve', proposalId: run.proposals[0].id }); await f.service.idle(run.id);
  const approved = f.service.get(run.id); assert.equal(approved.status, 'ready'); assert.equal(approved.doc!.cards[0].kind, 'card-b');
  assert.equal(approved.decisionEvents.at(-1)!.actor, 'agent'); assert.ok(approved.decisionEvents.at(-1)!.approvalId);
  assert.throws(() => f.service.action({ id: approved.id, revision: approved.revision, action: 'approve', proposalId: run.proposals[0].id }), /失效/);
  let rejected = f.service.create(f.input); f.service.action({ id: rejected.id, revision: rejected.revision, action: 'start' }); await f.service.idle(rejected.id); rejected = f.service.get(rejected.id);
  const after = f.service.action({ id: rejected.id, revision: rejected.revision, action: 'reject', proposalId: rejected.proposals[0].id });
  assert.equal(after.status, 'needs_attention'); assert.equal(after.doc!.cards[0].kind, 'card-a');
});

test('调度不能改字幕、加入素材、免检或编造数字事实', async t => {
  for (const response of [
    { subtitles: [], patches: [] },
    { patches: [{ card_id: 'segment-0', lintOff: true }] },
    { patches: [{ card_id: 'segment-0', params: { camSrc: '/_media/other.mp4' } }] },
    { patches: [{ card_id: 'segment-0', params: { title: '99个优势' }, source_quotes: ['三个优势'] }] },
  ]) {
    const f = fixture(t, { review: async r => review(r, true) }); f.dispatcher(() => response);
    const created = f.service.create(f.input); f.service.action({ id: created.id, revision: created.revision, action: 'start' }); await f.service.idle(created.id);
    const run = f.service.get(created.id); assert.equal(run.status, 'failed'); assert.equal(run.planRevision, 1); assert.equal(run.doc!.cards[0].params.title, '三个优势');
  }
});

test('重复质量问题最多返工两轮，字幕留空不被自动补卡', async t => {
  const f = fixture(t, { review: async r => review(r, true) });
  f.dispatcher(input => ({ patches: [{ card_id: 'segment-0', params: { offsetX: ((input.doc as { cards: { params: { offsetX: number } }[] }).cards[0].params.offsetX || 0) + 10 }, source_quotes: [], reason: '再次调整' }] }));
  const created = f.service.create(f.input); f.service.action({ id: created.id, revision: created.revision, action: 'start' }); await f.service.idle(created.id);
  const run = f.service.get(created.id); assert.equal(run.status, 'needs_attention'); assert.equal(run.repairRound, 2); assert.equal(run.planRevision, 3);
  const blank = f.service.create({ ...f.input, excludedIndices: [0] });
  assert.deepEqual(blank.input.excludedIndices, [0]);
  assert.throws(() => f.service.create({ ...f.input, audioUrl: '/../outside.wav' }), /素材/);
});

test('取消后晚到结果不覆盖，服务重开标记中断任务可重试', async t => {
  let resolveReview!: (r: WorkflowReview) => void;
  const f = fixture(t, { review: async () => new Promise(resolve => { resolveReview = resolve; }) });
  const created = f.service.create(f.input); f.service.action({ id: created.id, revision: created.revision, action: 'start' });
  for (let i = 0; i < 100 && !resolveReview; i++) await new Promise(r => setTimeout(r, 5));
  const running = f.service.get(created.id);
  const recovered = new WorkflowService(f.memory, { baseUrl: 'http://localhost:5190' });
  try { assert.equal(recovered.get(created.id).status, 'failed'); assert.match(recovered.get(created.id).message, /中断/); }
  finally { recovered.close(); }
  f.service.action({ id: running.id, revision: running.revision, action: 'cancel' }); resolveReview(review(running));
  await new Promise(r => setTimeout(r, 10)); assert.equal(f.service.get(created.id).status, 'cancelled');
});

test('两份透明MOV与SRT分别保存，只有成功动效MOV触发案例记录，AI改动不学成偏好', async t => {
  let exports = 0;
  const f = fixture(t, { exporter: async doc => {
    assert.equal(doc.cards.every(c => c.kind === 'caption-track'), exports === 1);
    const mov = path.join(f.root, 'exports', 'same-second.mov'); fs.writeFileSync(mov, 'isolated movie fixture'); exports++; return { ok: true, mov };
  } });
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'export' }); await f.service.idle(run.id);
  const complete = f.service.get(run.id); assert.equal(complete.status, 'completed'); assert.equal(exports, 2);
  assert.notEqual(complete.export!.motionMov, complete.export!.subtitleMov); assert.ok(fs.existsSync(complete.export!.srtPath!));
  assert.match(complete.export!.srt, /三个优势/); assert.ok(complete.export!.memoryCaseId);
  assert.equal(f.memory.store.entries().filter(e => e.layer === 'L1').length, 0);
  assert.equal(f.service.outputFile(run.id, 'motion'), complete.export!.motionMov);
  assert.throws(() => f.service.outputFile(run.id, '../anything'), /尚未/);
});

test('MOV缺失或导出失败不能标记完成和触发学习', async t => {
  const f = fixture(t, { exporter: async () => ({ ok: true, mov: null }) });
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'export' }); await f.service.idle(run.id);
  assert.equal(f.service.get(run.id).status, 'failed'); assert.equal(f.memory.store.entries().length, 0);
});

test('人工保存派生可信字段来源，增删卡进入当前版本，重审不恢复旧卡', async t => {
  const reviewed: string[][] = [];
  const f = fixture(t, { review: async run => { reviewed.push(run.doc!.cards.map(c => c.id)); return review(run); } });
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  const edited = structuredClone(run.doc!);
  edited.cards = [{ ...edited.cards[0], id: 'manual-card', params: { title: '优势', offsetX: 40 }, source: { subtitleIndices: [999], contentType: 'fake', reason: 'fake', choiceSource: 'ai', feedback: 'fake' } }];
  const saved = f.service.saveEdit({ id: run.id, revision: run.revision, doc: edited });
  assert.equal(saved.status, 'needs_attention'); assert.equal(saved.planRevision, 2); assert.equal(saved.repairRound, 0);
  assert.deepEqual(saved.doc!.cards[0].source!.subtitleIndices, [0]); assert.equal(saved.doc!.cards[0].source!.choiceSource, 'user');
  const manual = saved.decisionEvents.filter(e => e.actor === 'user');
  assert.equal(manual.length, 2); assert.ok(manual.some(e => e.cardId === 'manual-card' && e.changedFields.includes('added'))); assert.ok(manual.some(e => e.cardId === 'segment-0' && e.changedFields.includes('deleted')));
  assert.throws(() => f.service.saveEdit({ id: run.id, revision: run.revision, doc: edited }), /新状态/);
  f.service.action({ id: run.id, revision: saved.revision, action: 'retry' }); await f.service.idle(run.id);
  assert.deepEqual(reviewed.at(-1), ['manual-card']); assert.equal(f.service.get(run.id).status, 'ready');
  const { semanticReviewPayload } = await import('./workflow-review.js');
  assert.deepEqual(semanticReviewPayload(saved.doc!, catalog).cards.map(c => c.id), ['manual-card']);
});

test('人工保存仍锁定字幕/留空/时长，模板确认在保存后失效', async t => {
  const f = fixture(t, { review: async run => review(run, true) });
  f.dispatcher(() => ({ patches: [{ card_id: 'segment-0', template_id: 'card-b', params: { title: '三个优势' }, source_quotes: ['三个优势'] }] }));
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'awaiting_approval');
  for (const changed of [ { ...run.doc!, duration: 3 }, { ...run.doc!, subtitles: [] }, { ...run.doc!, excludedRanges: [{ start: 0, end: 2, text: '冒充留空' }] } ]) {
    assert.throws(() => f.service.saveEdit({ id: run.id, revision: run.revision, doc: changed }), /锁定|留空/);
  }
  const edited = structuredClone(run.doc!); edited.cards[0].params.offsetX = 30;
  const saved = f.service.saveEdit({ id: run.id, revision: run.revision, doc: edited });
  assert.equal(saved.proposals[0].status, 'rejected'); assert.equal(saved.planRevision, 2);
  assert.deepEqual(saved.decisionEvents.at(-1)!.changedFields, ['params.offsetX']);
  assert.throws(() => f.service.action({ id: saved.id, revision: saved.revision, action: 'approve', proposalId: run.proposals[0].id }), /失效/);
});

test('字幕导出失败后恢复复用同版本动效，修改新版本清除旧交付引用', async t => {
  let calls = 0;
  const f = fixture(t, { exporter: async () => {
    calls++; if (calls === 2) throw new Error('模拟字幕导出失败');
    const mov = path.join(f.root, 'exports', 'fixture.mov'); fs.writeFileSync(mov, 'movie'); return { ok: true, mov };
  } });
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'export' }); await f.service.idle(run.id); run = f.service.get(run.id);
  const firstMotion = f.service.outputFile(run.id, 'motion'); assert.equal(run.status, 'failed'); assert.equal(calls, 2);
  f.service.action({ id: run.id, revision: run.revision, action: 'retry' }); await f.service.idle(run.id); run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'export' }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.status, 'completed'); assert.equal(calls, 3); assert.equal(run.export!.motionMov, firstMotion);
  const edited = structuredClone(run.doc!); edited.cards[0].params.offsetX = 20;
  const saved = f.service.saveEdit({ id: run.id, revision: run.revision, doc: edited });
  assert.equal(saved.export, undefined); assert.equal(saved.partialOutput, undefined); assert.throws(() => f.service.outputFile(run.id, 'motion'), /尚未/);
});

test('导出取消后迟到模型或渲染结果不能覆盖状态或触发学习', async t => {
  let finish!: (value: {ok:true;mov:string}) => void;
  const f = fixture(t, { exporter: async () => new Promise(resolve => { finish = resolve; }) });
  let run = f.service.create(f.input); f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
  f.service.action({ id: run.id, revision: run.revision, action: 'export' });
  for (let i = 0; i < 100 && !finish; i++) await new Promise(r => setTimeout(r, 5));
  run = f.service.get(run.id);
  assert.throws(() => f.service.saveEdit({ id: run.id, revision: run.revision, doc: run.doc! }), /正在进行/);
  f.service.action({ id: run.id, revision: run.revision, action: 'cancel' });
  const file = path.join(f.root, 'exports', 'late.mov'); fs.writeFileSync(file, 'late fixture'); finish({ok:true,mov:file});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(f.service.get(run.id).status, 'cancelled'); assert.equal(f.memory.store.entries().length, 0);
});

test('标题事实核对不能靠数字子串，必须保留符号、小数和变化方向', async t => {
  for (const [source, title] of [ ['累计110条', '累计10条'], ['价格−10.5元', '价格10.5元'], ['价格1.05元', '价格105元'], ['成本从100元降低到10元', '10元降到100元'] ]) {
    const f = fixture(t, { review: async run => review(run, true) });
    f.dispatcher(() => ({ patches: [{ card_id: 'segment-0', params: { title }, source_quotes: [source] }] }));
    let run = f.service.create({ ...f.input, script: source, subtitles: [{ start: 0, end: 2, text: source }] });
    f.service.action({ id: run.id, revision: run.revision, action: 'start' }); await f.service.idle(run.id); run = f.service.get(run.id);
    assert.equal(run.status, 'failed'); assert.equal(run.doc!.cards[0].params.title, source);
  }
});

test('旧任务目录缺少公共参数时，人工scale/speed/sfx仍受统一范围校验', t => {
  const f = fixture(t);
  const service = f.service as unknown as {validateParams(params:Record<string,unknown>,entry:CatalogEntry):void};
  assert.doesNotThrow(() => service.validateParams({scale:1.2,speed:1.5,sfx:'none'},catalog[0]));
  assert.throws(() => service.validateParams({scale:4},catalog[0]), /范围/);
  assert.throws(() => service.validateParams({sfx:'arbitrary-file.mp3'},catalog[0]), /选项/);
});

test('人工显示设置随独立字幕层导出，程序字幕仍使用锁定SRT而非编辑卡文字', async t => {
  const exported: import('../src/workflow/types.js').WorkflowDoc[] = [];
  const f = fixture(t, { exporter: async doc => {
    exported.push(structuredClone(doc));
    const mov = path.join(f.root, 'exports', 'styled-'+exported.length+'.mov'); fs.writeFileSync(mov, 'movie'); return {ok:true,mov};
  } });
  let run = f.service.create(f.input); f.service.action({id:run.id,revision:run.revision,action:'start'}); await f.service.idle(run.id); run=f.service.get(run.id);
  const edited = {...structuredClone(run.doc!),theme:'light' as const,glow:false,font:'mono',inkColor:'#2288cc'};
  edited.cards.push({id:'editable-caption',kind:'caption-track',start:0,end:2,params:{lines:'0|2|伪造字幕|',showEn:true}});
  run=f.service.saveEdit({id:run.id,revision:run.revision,doc:edited});
  f.service.action({id:run.id,revision:run.revision,action:'retry'}); await f.service.idle(run.id); run=f.service.get(run.id);
  f.service.action({id:run.id,revision:run.revision,action:'export'}); await f.service.idle(run.id); run=f.service.get(run.id);
  assert.equal(run.status,'completed'); assert.equal(exported.length,2);
  const subtitle=exported[1];
  assert.equal(subtitle.theme,'light'); assert.equal(subtitle.glow,false); assert.equal(subtitle.font,'mono'); assert.equal(subtitle.inkColor,'#2288cc');
  assert.equal(subtitle.cards[0].params.theme,'light'); assert.equal(subtitle.cards[0].params.showEn,false);
  assert.match(String(subtitle.cards[0].params.lines),/三个优势/); assert.doesNotMatch(String(subtitle.cards[0].params.lines),/伪造字幕/);
  assert.deepEqual(subtitle.subtitles,f.input.subtitles); assert.equal(subtitle.duration,2); assert.equal(subtitle.fps,25);
  assert.throws(()=>f.service.saveEdit({id:run.id,revision:run.revision,doc:{...run.doc!,theme:'sepia' as 'light'}}),/底色/);
  const cleared=structuredClone(run.doc!);delete cleared.theme;delete cleared.glow;delete cleared.font;delete cleared.inkColor;
  run=f.service.saveEdit({id:run.id,revision:run.revision,doc:cleared});
  assert.equal(run.doc!.theme,undefined);assert.equal(run.doc!.glow,undefined);assert.equal(run.doc!.font,undefined);assert.equal(run.doc!.inkColor,undefined);
  f.service.action({id:run.id,revision:run.revision,action:'retry'});await f.service.idle(run.id);run=f.service.get(run.id);
  f.service.action({id:run.id,revision:run.revision,action:'export'});await f.service.idle(run.id);run=f.service.get(run.id);
  assert.equal(run.status,'completed');assert.equal(exported.length,4);
  const defaultSubtitle=exported[3];
  assert.equal(defaultSubtitle.theme,undefined);assert.equal(defaultSubtitle.glow,undefined);assert.equal(defaultSubtitle.font,undefined);assert.equal(defaultSubtitle.inkColor,undefined);
  assert.equal(defaultSubtitle.cards[0].params.theme,catalog.find(c=>c.id==='caption-track')!.defaults.theme);
  assert.deepEqual(defaultSubtitle.subtitles,f.input.subtitles);
});

test('讲过变浅可人工保存与重新审片，时间和模式受到真实卡片范围约束',async t=>{
 const reviewed:import('../src/workflow/types.js').WorkflowDoc[]=[];
 const f=fixture(t,{review:async run=>{reviewed.push(structuredClone(run.doc!));return review(run);}});
 let run=f.service.create({...f.input,subtitles:[{start:1,end:2,text:'三个优势'}]});f.service.action({id:run.id,revision:run.revision,action:'start'});await f.service.idle(run.id);run=f.service.get(run.id);
 const edited=structuredClone(run.doc!);edited.cards[0].params.dimAt=1.5;edited.cards[0].params.dimMode='fade';
 run=f.service.saveEdit({id:run.id,revision:run.revision,doc:edited});
 assert.deepEqual(run.decisionEvents.at(-1)!.changedFields,['params.dimAt','params.dimMode']);
 f.service.action({id:run.id,revision:run.revision,action:'retry'});await f.service.idle(run.id);run=f.service.get(run.id);
 assert.equal(run.status,'ready');assert.equal(reviewed.at(-1)!.cards[0].params.dimAt,1.5);assert.equal(reviewed.at(-1)!.cards[0].params.dimMode,'fade');
 for(const dimAt of [-1,0.5,2.1,NaN,Infinity]){const invalid=structuredClone(run.doc!);invalid.cards[0].params.dimAt=dimAt;assert.throws(()=>f.service.saveEdit({id:run.id,revision:run.revision,doc:invalid}),/范围|时间|参数值/);}
 const mode=structuredClone(run.doc!);mode.cards[0].params.dimMode='unknown';assert.throws(()=>f.service.saveEdit({id:run.id,revision:run.revision,doc:mode}),/选项/);
 const disabled=structuredClone(run.doc!);disabled.cards[0].params.dimAt=0;delete disabled.cards[0].params.dimMode;
 const saved=f.service.saveEdit({id:run.id,revision:run.revision,doc:disabled});assert.equal(saved.doc!.cards[0].params.dimAt,0);assert.equal(saved.doc!.cards[0].params.dimMode,undefined);
});

test('段落标记增删是人工字段修改，纯卡片重排进入历史且不冒充偏好',async t=>{
 const f=fixture(t);
 let run=f.service.create({...f.input,subtitles:[{start:0,end:1,text:'三个优势'},{start:1,end:2,text:'优势很多'}]});f.service.action({id:run.id,revision:run.revision,action:'start'});await f.service.idle(run.id);run=f.service.get(run.id);
 const grouped=structuredClone(run.doc!);grouped.cards[0].seg='章节一';run=f.service.saveEdit({id:run.id,revision:run.revision,doc:grouped});
 assert.equal(run.doc!.cards[0].seg,'章节一');assert.deepEqual(run.decisionEvents.at(-1)!.changedFields,['seg']);assert.equal(run.decisionEvents.at(-1)!.origin,'user_manual');
 const ungrouped=structuredClone(run.doc!);delete ungrouped.cards[0].seg;run=f.service.saveEdit({id:run.id,revision:run.revision,doc:ungrouped});assert.equal(run.doc!.cards[0].seg,undefined);assert.deepEqual(run.decisionEvents.at(-1)!.changedFields,['seg']);
 const previousEvents=run.decisionEvents.length,previousVersion=run.planRevision;
 const reordered=structuredClone(run.doc!);reordered.cards.reverse();run=f.service.saveEdit({id:run.id,revision:run.revision,doc:reordered});
 assert.deepEqual(run.doc!.cards.map(c=>c.id),['segment-1','segment-0']);assert.equal(run.planRevision,previousVersion+1);assert.equal(run.decisionEvents.length,previousEvents);
 f.service.action({id:run.id,revision:run.revision,action:'retry'});await f.service.idle(run.id);assert.equal(f.service.get(run.id).status,'ready');
});
