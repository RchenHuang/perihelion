import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';
import type { WorkflowRun, WorkflowReview, WorkflowEvidence } from '../src/workflow/types.js';
import type { CatalogEntry } from '../src/overlay/editing-domain.mjs';

const catalog: CatalogEntry[] = [
  ...['card-a', 'card-b'].map(id => ({ id, name: id, description: '信息卡片', group: '卡片', tags: [], defaults: { title: '两项功能', offsetX: 0 }, controls: [{ key: 'title', label: '标题', type: 'text' as const }, { key: 'offsetX', label: '位置', type: 'range' as const, min: -100, max: 100, step: 1 }] })),
  { id: 'caption-track', name: '字幕', description: '字幕', group: '字幕', tags: [], defaults: { lines: '', showEn: false }, controls: [] },
];
const checked = (run: WorkflowRun, issue = false): WorkflowReview => ({ id: 'fixture-review-' + run.planRevision, planRevision: run.planRevision, createdAt: new Date().toISOString(), checks: [{ type: 'isolated-test-review', status: 'checked' }], summary: '仅验证接线的隔离测试，非模型效果报告', issues: issue ? [{ id: 'layout-' + run.planRevision, type: 'layout', level: 'error', message: '位置需要调整', cardId: 'shot', sourceQuotes: [], evidenceRefs: [], verdict: 'supported', repair: 'automatic' }] : [] });
function fixture(t: { after(fn: () => void): void }, overrides: Partial<WorkflowOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-studio-quality-'));
  fs.mkdirSync(path.join(root, 'public', '_media'), { recursive: true }); fs.writeFileSync(path.join(root, 'public', '_media', 'audio.wav'), 'isolated media fixture');
  fs.mkdirSync(path.join(root, 'exports'));
  const memory = new MemoryService(root);
  memory.models.json = async system => {
    assert.ok(!system.includes('你的角色是文案分析'), 'Studio已有定稿和方案，不应重做研究/文案分析');
    return { summary: '只修位置', patches: [{ card_id: 'shot', params: { offsetX: 20 }, source_quotes: [] }] };
  };
  const service = new WorkflowService(memory, { baseUrl: 'http://localhost:5190', mediaValidator: async () => {}, review: async run => checked(run), verifyMov: async () => {}, exporter: async () => { const file = path.join(root, 'exports', 'temp.mov'); fs.writeFileSync(file, 'isolated fixture'); return { ok: true, mov: file }; }, ...overrides });
  t.after(() => { service.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const create = () => service.adoptStudioPlan({ name: 'Studio质量接线', studioProjectId: 'studio-project-fixture', script: '两项功能', subtitles: [{ start: 0, end: 2, text: '两项功能' }], duration: 2, fps: 30, audioUrl: '/_media/audio.wav', catalog, doc: { cards: [{ id: 'shot', kind: 'card-a', start: 0, end: 2, params: { title: '两项功能', offsetX: 0 }, source: { subtitleIndices: [0], contentType: 'enumeration', reason: 'AI初始方案', choiceSource: 'ai', feedback: '', templateLocked: true } }] } });
  return { root, memory, service, create };
}

test('Studio结构校验、独立审片、当前版本确认和交付各有独立状态', async t => {
  let mediaChecks = 0;
  const f = fixture(t, { mediaValidator: async () => { mediaChecks++; }, review: async run => checked(run, run.planRevision === 1) });
  const initial = f.create();
  assert.equal(initial.quality?.status, 'needs_attention');
  assert.throws(() => f.service.approveStudioSelection(initial.id, initial.revision), /独立审片/);
  const reviewed = await f.service.reviewStudioSelection(initial.id, initial.revision);
  assert.equal(mediaChecks, 1); assert.equal(reviewed.repairRound, 1); assert.equal(reviewed.planRevision, 2);
  assert.equal(reviewed.status, 'needs_attention'); assert.equal(reviewed.quality?.status, 'passed');
  assert.equal(reviewed.quality?.userConfirmedHash, undefined); assert.equal(reviewed.reviews.length, 2);
  assert.equal(reviewed.doc!.cards[0].kind, 'card-a'); assert.equal(reviewed.doc!.cards[0].params.offsetX, 20);
  assert.throws(() => f.service.approveStudioSelection(initial.id, initial.revision), /已变化/);
  const confirmed = f.service.approveStudioSelection(reviewed.id, reviewed.revision);
  assert.equal(confirmed.status, 'ready'); assert.equal(confirmed.quality?.userConfirmedRevision, 2);
  f.service.exportStudio(confirmed.id, confirmed.planRevision, confirmed.quality!.docHash); await f.service.idle(confirmed.id);
  const completed = f.service.get(confirmed.id);
  assert.equal(completed.status, 'completed'); assert.ok(completed.export?.motionMov); assert.ok(completed.export?.subtitleMov);
  assert.ok(completed.export?.memoryCaseId); assert.equal(f.memory.store.entries().filter(e => e.layer === 'L1').length, 0);
  assert.equal(f.memory.store.get(completed.export!.memoryCaseId!)?.data.decisionEvents instanceof Array, true);
});

test('Studio人工改动立刻作废旧审片、用户确认和导出授权', async t => {
  const f = fixture(t), initial = f.create();
  let run = await f.service.reviewStudioSelection(initial.id, initial.revision);
  run = f.service.approveStudioSelection(run.id, run.revision);
  const authorized = structuredClone(run), doc = structuredClone(run.doc!); doc.cards[0].params.offsetX = 25;
  run = f.service.saveEdit({ id: run.id, revision: run.revision, doc, reason: '本期右侧要留出人物', scope: 'project' });
  assert.notEqual(run.quality?.status, 'passed'); assert.equal(run.quality?.userConfirmedHash, undefined);
  assert.equal(run.decisionEvents.at(-1)?.reason, '本期右侧要留出人物');
  assert.throws(() => f.service.exportStudio(run.id, authorized.planRevision, authorized.quality!.docHash), /授权/);
  assert.throws(() => f.service.approveStudioSelection(run.id, run.revision), /独立审片/);
  run = await f.service.reviewStudioSelection(run.id, run.revision);
  assert.equal(run.quality?.status, 'passed'); assert.equal(run.doc!.cards[0].params.offsetX, 25);
});

test('Studio审片无法解决的问题最多返工两轮，不能从普通export动作绕过', async t => {
  const f = fixture(t, { review: async run => checked(run, true) });
  let offset = 0; f.memory.models.json = async () => ({ patches: [{ card_id: 'shot', params: { offsetX: ++offset }, source_quotes: [] }] });
  const initial = f.create(), run = await f.service.reviewStudioSelection(initial.id, initial.revision);
  assert.equal(run.repairRound, 2); assert.equal(run.reviews.length, 3); assert.equal(run.quality?.status, 'needs_attention');
  assert.throws(() => f.service.approveStudioSelection(run.id, run.revision), /独立审片/);
  assert.throws(() => f.service.action({ id: run.id, revision: run.revision, action: 'export' }), /审片和版本确认/);
});

test('Studio模板更换的批准不能充当新版本选型确认或个人偏好', async t => {
  const f = fixture(t, { review: async run => checked(run, run.planRevision === 1) });
  f.memory.models.json = async () => ({ patches: [{ card_id: 'shot', kind: 'card-b', source_quotes: [], reason: '原卡无法表达' }] });
  const initial = f.create(); let run = await f.service.reviewStudioSelection(initial.id, initial.revision);
  assert.equal(run.status, 'awaiting_approval'); assert.equal(run.doc!.cards[0].kind, 'card-a');
  f.service.action({ id: run.id, revision: run.revision, action: 'approve', proposalId: run.proposals[0].id }); await f.service.idle(run.id); run = f.service.get(run.id);
  assert.equal(run.doc!.cards[0].kind, 'card-b'); assert.equal(run.quality?.status, 'passed');
  assert.equal(run.quality?.userConfirmedHash, undefined); assert.equal(run.decisionEvents.at(-1)?.actor, 'agent');
  assert.ok(run.decisionEvents.at(-1)?.approvalId); assert.equal(run.status, 'needs_attention');
});

test('取消Studio审片后迟到结果不得覆盖版本与取消状态', async t => {
  let finish!: (review: WorkflowReview) => void, started!: () => void;
  const began = new Promise<void>(resolve => { started = resolve; });
  const f = fixture(t, { review: async () => { started(); return new Promise(resolve => { finish = resolve; }); } });
  const initial = f.create(), controller = new AbortController();
  const operation = f.service.reviewStudioSelection(initial.id, initial.revision, { signal: controller.signal });
  await began; controller.abort(); finish(checked(initial));
  const run = await operation;
  assert.equal(run.status, 'cancelled'); assert.equal(run.quality?.status, 'cancelled'); assert.equal(run.reviews.length, 0);
});


test('Studio完整交付后的人工局部改动只提炼本项目候选，并保留原因和实际字段来源', async t => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.root, 'server', 'prompts'), {recursive:true});
  fs.copyFileSync(path.join(process.cwd(), 'server', 'prompts', '01-l0-to-l1.system.txt'), path.join(f.root, 'server', 'prompts', '01-l0-to-l1.system.txt'));
  f.memory.models.ready = () => true;
  let extracted = 0;
  f.memory.models.json = async (_system, input) => {
    const cases = (input as {new_cases: {case_id:string;user_changed_fields:string[];modification_reasons:string[]}[]}).new_cases;
    assert.deepEqual(cases[0].user_changed_fields, ['params.offsetX']);
    assert.deepEqual(cases[0].modification_reasons, ['本期人物在左侧']);
    extracted++;
    return { rule_proposals: [{basis:'observed_choice',trigger:'并列功能',expression:'向右放置信息卡',content_relation:'enumeration',strength:'prefer',preferred_template_ids:['card-a'],evidence:[{case_id:cases[0].case_id,quote:'两项功能'}]}] };
  };
  let run = f.create();
  const doc = structuredClone(run.doc!); doc.cards[0].params.offsetX = 30;
  run = f.service.saveEdit({id:run.id,revision:run.revision,doc,reason:'本期人物在左侧',scope:'project'});
  run = await f.service.reviewStudioSelection(run.id,run.revision);
  run = f.service.approveStudioSelection(run.id,run.revision);
  f.service.exportStudio(run.id,run.planRevision,run.quality!.docHash); await f.service.idle(run.id);
  for(let i=0;i<100 && f.memory.store.jobs().some(job => job.status === 'running' || job.status === 'queued');i++) await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(extracted,1); assert.equal(f.memory.store.jobs()[0].status,'done');
  const candidate = f.memory.store.entries().find(entry => entry.layer === 'L1')!;
  assert.equal(candidate.status,'candidate'); assert.equal(candidate.data.scope,'project'); assert.equal(candidate.data.project_id,'studio-project-fixture');
  assert.deepEqual(candidate.data.preferred_template_ids,[]);
  f.memory.action({id:candidate.id,revision:candidate.revision,action:'confirm'});
  assert.equal(f.memory.motionContext({query:'并列功能',projectId:'other-project'}).confirmed_rules.length,0);
  assert.equal(f.memory.motionContext({query:'并列功能',projectId:'studio-project-fixture'}).confirmed_rules.length,1);
});

test('候选审片策略只追加指导，原文证据契约与单次引用纠正始终保留', async t => {
  const f=fixture(t,{reviewInstructions:()=> '额外检查逐项阅读时间'}), run=f.create();
  const calls:string[]=[];
  f.memory.models.json=async system=>{
    calls.push(system); assert.match(system,/额外检查逐项阅读时间/); assert.match(system,/不得放宽原文事实/);
    if(calls.length===1)return {issues:[{cardId:'shot',type:'semantic',level:'error',message:'核对文案',sourceQuotes:['不存在的引用'],evidenceRefs:['frame'],verdict:'supported',repair:'automatic'}]};
    return {quote_corrections:[{issue_index:0,sourceQuotes:['两项功能']}]};
  };
  const evidence={id:'fixture-evidence',frames:[{id:'frame',at:0.5,path:'/fixture.png',imageUrl:'/fixture.png',cardIds:['shot']}],checks:[]};
  const internal=f.service as unknown as {reviewWithSources:(run:WorkflowRun,evidence:WorkflowEvidence,payload:Record<string,unknown>,signal:AbortSignal)=>Promise<{issues:WorkflowReview['issues']}>};
  const result=await internal.reviewWithSources(run,evidence,{},new AbortController().signal);
  assert.equal(calls.length,2); assert.match(calls[1],/仅输出.*quote_corrections/); assert.deepEqual(result.issues[0].sourceQuotes,['两项功能']);
});
