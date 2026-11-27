import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { PlannerService } from './planner-service.js';
import { WorkflowService } from './workflow-service.js';
import { enrichCatalog } from './workflow-review.js';
import { planToOverlay, type CatalogEntry } from '../src/overlay/editing-domain.mjs';
import { adaptiveSceneDef } from '../src/effects/imported/scene-pack/index.js';
import { sceneAt } from '../src/effects/imported/scene-pack/model.js';
import { sceneParamErrors } from '../src/effects/imported/scene-pack/validate.js';

const { id, name, description, tags, defaults, controls, capability } = adaptiveSceneDef;
const entry: CatalogEntry = { id, name, description, tags: tags ?? [], group: '场景动效', defaults: { ...defaults }, controls, capability };
const samples = [
  {
    name: '两个对象的横向流程', layout: 'horizontal', relation: 'sequence',
    text: '资料整理后生成报告。',
    nodes: 'input|paper|资料|本期资料|document||0|\nreport|paper|报告|整理后的报告|document||8|',
    count: 2, edges: 1, finalId: 'report',
  },
  {
    name: '六项纵向操作', layout: 'vertical', relation: 'sequence',
    text: '导入素材，核对字幕，选择动效，修改内容，预览，最后导出。',
    nodes: ['导入素材', '核对字幕', '选择动效', '修改内容', '预览', '导出'].map((title, i) => `step${i + 1}|paper|${title}||document||${i * 3}|`).join('\n'),
    count: 6, edges: 5, finalId: 'step6',
  },
  {
    name: '七个工具按用途分组', layout: 'grouped', relation: 'enumeration',
    text: '资料工具有搜索、文档和笔记；制作工具有图像、剪辑、配音和字幕。',
    nodes: ['搜索', '文档', '笔记', '图像', '剪辑', '配音', '字幕'].map((title, i) => `tool${i + 1}|icon|${title}||document||${i * 3}|${i < 3 ? '资料' : '制作'}`).join('\n'),
    count: 7, edges: 0, finalId: 'tool7',
  },
];

function fixture(t: { after(fn: () => void): void }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-adaptive-selection-'));
  fs.mkdirSync(path.join(root, 'server', 'prompts'), { recursive: true });
  fs.copyFileSync(path.join(process.cwd(), 'server', 'prompts', '05-memory-to-plan.system.txt'), path.join(root, 'server', 'prompts', '05-memory-to-plan.system.txt'));
  fs.mkdirSync(path.join(root, 'public', '_media'), { recursive: true });
  fs.writeFileSync(path.join(root, 'public', '_media', 'fixture.wav'), 'isolated test fixture');
  const memory = new MemoryService(root);
  const workflow = new WorkflowService(memory, { baseUrl: 'http://localhost:5190', mediaValidator: async () => {}, review: async run => {
    const evidenceDir=path.join(root,'.memory','workflow-evidence',run.id,String(run.planRevision)); fs.mkdirSync(evidenceDir,{recursive:true});
    const frame=path.join(evidenceDir,'isolated-fixture.png'); fs.writeFileSync(frame,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX2kAAAAASUVORK5CYII=','base64'));
    return {id:'scene-review-fixture',planRevision:run.planRevision,createdAt:new Date().toISOString(),issues:[],checks:[{type:'isolated-scene-review',status:'checked',reason:'只验证接线；非真实模型质量评估'}],evidence:{id:'scene-evidence-fixture',runId:run.id,revision:run.planRevision,frames:[{id:'scene-frame',at:10,path:frame,imageUrl:'/fixture-scene.png',cardIds:run.doc!.cards.map(card=>card.id)}],checks:[{type:'fixture-frame',status:'checked'}]},summary:'场景审片接线fixture'};
  } });
  const planner = new PlannerService(memory);
  t.after(() => { workflow.close(); memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { memory, workflow, planner };
}

test('真实目录向选型与审片公开可变元素、布局和镜头参数', t => {
  const { planner } = fixture(t);
  const catalog = planner.catalog([entry]);
  const published = enrichCatalog(catalog)[0];
  for (const key of ['nodes', 'edges', 'shots', 'layout', 'cameraMode', 'duration']) {
    assert.ok(published.controls.some(control => control.key === key), key);
  }
  assert.deepEqual(published.capability, capability);
  assert.equal(published.capability.fixedItemCount, undefined);
  assert.ok(published.capability.usageExamples && published.capability.usageExamples.length >= 3);
});

for (const sample of samples) {
  test(`模型方案经选型、持久化与工作台接收仍保留${sample.name}`, async t => {
    const { memory, workflow, planner } = fixture(t);
    const subtitles = [{ start: 2, end: 14, text: sample.text }, { start: 14, end: 26, text: '核对本期内容后再使用。' }];
    let calls = 0;
    memory.models.json = async (_prompt, raw) => {
      calls++;
      const payload = raw as { project_id: string; duration: number; current_catalog: (CatalogEntry & { writable_parameters: string[]; timing_capability: string })[]; cues: { text: string }[] };
      const scene = payload.current_catalog.find(template => template.id === 'adaptive-scene')!;
      assert.ok(scene.writable_parameters.includes('nodes'));
      assert.ok(scene.writable_parameters.includes('shots'));
      assert.equal(scene.timing_capability, 'individual_relative_seconds_in_scene_rows');
      assert.ok(scene.capability?.limits?.some(limit => limit.includes('ID|类型')));
      assert.equal(payload.cues[0].text, sample.text);
      // This stands in for a model response: no paid model calls or user projects are used.
      return { project_id: payload.project_id, duration: payload.duration, clarifications: [], segments: [
        { segment_key: 'head', start: 0, end: 2, cue_ids: [], action: 'gap' },
        { segment_key: 'scene', start: 2, end: 26, cue_ids: ['cue:0', 'cue:1'], action: 'effect', content_relation: sample.relation, suggestions: [{ template_id: 'adaptive-scene', parameter_overrides: {
          nodes: sample.nodes, edges: '', layout: sample.layout, cameraMode: 'auto', shots: '', duration: 24,
        } }] },
        { segment_key: 'tail', start: 26, end: 30, cue_ids: [], action: 'gap' },
      ] };
    };
    const catalog = planner.catalog([entry]);
    const plan = await planner.create({ name: sample.name, subtitles, duration: 30, fps: 30, catalog });
    assert.equal(calls, 1);
    assert.equal(plan.segments.length, 1);
    assert.equal(plan.segments[0].params.nodes, sample.nodes);
    assert.equal((memory.store.plan(plan.id).segments as { params: { nodes: string } }[])[0].params.nodes, sample.nodes);
    const doc = planToOverlay(plan, catalog);
    assert.equal(doc.cards[0].start, 2);
    assert.equal(doc.cards[0].end, 26);
    assert.equal(doc.cards[0].params.duration, 24);
    const state = sceneAt(doc.cards[0].params, 23);
    assert.equal(state.layout, sample.layout);
    assert.equal(state.nodes.length, sample.count);
    assert.equal(state.edges.length, sample.edges);
    assert.equal(state.nodes[0].at, 0, 'node time stays relative to the card start');
    assert.ok(state.nodes.some(node => node.id === sample.finalId));
    if (sample.count > 4) {
      assert.equal(state.readable, true, 'large scenes follow a readable target rather than shrink everything');
    }
    if (sample.layout === 'vertical') {
      assert.equal(state.activeTarget, sample.finalId);
      assert.ok(state.nodes.every((node, i) => !i || node.y > state.nodes[i - 1].y));
    }
    const run = workflow.adoptStudioPlan({ name: sample.name, script: sample.text, audioUrl: '/_media/fixture.wav', subtitles, duration: 30, fps: 30, catalog, doc });
    assert.equal(run.input.studioManaged, true);
    assert.equal(run.status, 'needs_attention');
    assert.equal(run.doc?.cards[0].params.nodes, sample.nodes);
    assert.equal(run.doc?.cards[0].params.layout, sample.layout);
    assert.equal(run.doc?.cards[0].params.duration, 24);
    assert.deepEqual(run.doc?.subtitles, subtitles);
    assert.equal(workflow.get(run.id).doc?.cards[0].params.nodes, sample.nodes);
    assert.throws(()=>workflow.approveStudioSelection(run.id,run.revision),/独立审片/);
    const reviewed=await workflow.reviewStudioSelection(run.id,run.revision);
    assert.equal(reviewed.quality?.status,'passed'); assert.equal(reviewed.reviews[0].evidence?.frames.length,1);
    assert.equal(reviewed.quality?.userConfirmedHash,undefined); assert.deepEqual(reviewed.doc,run.doc); assert.equal(calls,1);
    const confirmed=workflow.approveStudioSelection(reviewed.id,reviewed.revision);
    assert.equal(confirmed.status,'ready'); assert.equal(confirmed.quality?.userConfirmedRevision,reviewed.planRevision);
  });
}

test('脚本镜头与连线在改标题、换素材并重排节点后仍使用稳定ID', t => {
  const { planner, workflow } = fixture(t);
  const catalog = planner.catalog([entry]);
  const subtitles = [{ start: 10, end: 22, text: '把资料交给AI，生成报告。' }];
  const nodes = 'report|image|交付的报告||none|/_media/report.png|0|输出\nsource|paper|本期资料|按要求整理|document||0|输入\nai|icon|AI|整理资料|sparkles||0|处理';
  const params = { ...defaults, nodes, edges: 'source|ai|整理|5\nai|report|生成|5', layout: 'horizontal', cameraMode: 'script', shots: '0|overview|all|0\n1|focus|report|0.8\n5|unfold|all|0.8', duration: 12 };
  const run = workflow.adoptStudioPlan({ name: '稳定对象', script: subtitles[0].text, audioUrl: '/_media/fixture.wav', subtitles, duration: 24, fps: 30, catalog, doc: { cards: [{ id: 'scene', kind: 'adaptive-scene', start: 10, end: 22, params }] } });
  assert.equal(run.doc?.cards[0].params.shots, params.shots);
  const focused = sceneAt(run.doc!.cards[0].params, 3);
  assert.equal(focused.activeTarget, 'report');
  assert.equal(focused.nodes.find(node => node.id === 'report')?.src, '/_media/report.png');
  assert.equal(focused.nodeStates.report.emphasis, 1);
  assert.equal(focused.edges[1].to, 'report');
  const unfolded = sceneAt(run.doc!.cards[0].params, 7);
  assert.equal(unfolded.activeTarget, 'all');
  assert.equal(unfolded.nodeStates.report.emphasis, 0);
  assert.deepEqual(sceneAt(run.doc!.cards[0].params, 3), focused, 'seeking backward is deterministic');
});

test('工作台拒绝重复ID、无效引用、未知类型及超出卡片时长的场景', t => {
  const { planner, workflow } = fixture(t);
  const catalog = planner.catalog([entry]);
  const valid = { ...defaults, nodes: 'source|paper|资料||document||0|输入\nresult|paper|报告||document||4|输出', edges: 'source|result|生成|4', shots: '0|overview|all|0\n1|focus|result|.8\n7|unfold|all|.8', duration: 12 };
  const bad: { params: Record<string, unknown>; error: RegExp }[] = [
    { params: { nodes: 'source|paper|资料||document||0|\nsource|paper|报告||document||1|' }, error: /ID.*重复/ },
    { params: { edges: 'source|missing|生成|4' }, error: /连线.*不存在/ },
    { params: { shots: '0|focus|missing|.8' }, error: /聚焦.*已有元素ID/ },
    { params: { shots: '0|group|不存在的组|.8' }, error: /分组目标/ },
    { params: { shots: '0|spin|result|.8' }, error: /动作.*不支持/ },
    { params: { nodes: 'source|video|资料||document||0|' }, error: /类型.*不支持/ },
    { params: { nodes: 'source|paper|资料||document||NaN|' }, error: /出现时间.*非负秒数/ },
    { params: { edges: 'source|result|生成|-1' }, error: /出现时间.*非负秒数/ },
    { params: { nodes: 'source|paper|资料||document||12|' }, error: /出现时间.*有效时长/ },
    { params: { shots: '11.8|focus|result|.8' }, error: /转位须.*时长内完成/ },
    { params: { nodes: Array.from({ length: 65 }, (_, i) => `node${i}|text|对象${i}||||0|`).join('\n'), cameraMode: 'auto', edges: '' }, error: /不能超过64/ },
  ];
  for (const sample of bad) {
    assert.throws(() => workflow.adoptStudioPlan({ name: '拒绝无效场景', script: '资料生成报告。', audioUrl: '/_media/fixture.wav', subtitles: [{ start: 2, end: 14, text: '资料生成报告。' }], duration: 16, fps: 30, catalog,
      doc: { cards: [{ id: 'scene', kind: 'adaptive-scene', start: 2, end: 14, params: { ...valid, ...sample.params } }] },
    }), sample.error);
  }
  assert.deepEqual(sceneParamErrors(valid, 12), []);
});

test('场景时序校验使用卡片的有效本地时长并忽略未启用的镜头清单', t => {
  const { planner, workflow } = fixture(t);
  const catalog = planner.catalog([entry]);
  const params = { ...defaults, nodes: 'source|paper|资料||document||0|\nresult|paper|报告||document||8|', duration: 12, cameraMode: 'auto', speed: 2 };
  const raw = { name: '加速播放', script: '资料生成报告。', audioUrl: '/_media/fixture.wav', subtitles: [{ start: 0, end: 6, text: '资料生成报告。' }], duration: 6, fps: 30, catalog,
    doc: { cards: [{ id: 'scene', kind: 'adaptive-scene', start: 0, end: 6, params }] },
  };
  assert.doesNotThrow(() => workflow.adoptStudioPlan(raw));
  assert.throws(() => workflow.adoptStudioPlan({ ...raw, doc: { cards: [{ ...raw.doc.cards[0], params: { ...params, speed: 1 } }] } }), /出现时间.*有效时长/);
  assert.deepEqual(sceneParamErrors({ ...params, shots: '1|focus|missing|.8' }, 12), []);
});
