import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { terminal3DDef } from '../src/effects/hud/Terminal3D.js';
import { stepTimelineDef } from '../src/effects/hud/StepTimeline.js';
import { pinBoardDef } from '../src/effects/hud/PinBoard.js';
import { vectorApplicationsDef } from '../src/effects/hud/VectorApplications.js';
import { focusCardDef } from '../src/effects/hud/FocusCard.js';
import { termCardDef } from '../src/effects/hud/TermCard.js';
import { quoteLockupDef } from '../src/effects/QuoteLockup.js';
import { checklistDef } from '../src/effects/hud/Checklist.js';
import { blurTextDef } from '../src/effects/hud/BlurText.js';
import { entityChipsDef } from '../src/effects/hud/EntityChips.js';
import { growthCurveDef } from '../src/effects/hud/GrowthCurve.js';
import { candidateHasGlassPanel, chooseCandidate, candidatePreviewDoc, selectedCandidateDoc, normalizeCandidatePlan, normalizeStyleOptions, type VisualStyle } from '../src/workflow/candidate-domain.js';
import { PlannerService } from './planner-service.js';
import { MemoryService } from './memory-service.js';
import { CandidateService } from './candidate-service.js';
import type { WorkflowRun } from '../src/workflow/types.js';

const style: VisualStyle = { id: 'technical', name: '技术说明', description: '冷色玻璃和短标签', theme: 'dark', accent: '#5599ee', inkColor: '#ffffff', font: 'default' };
const input = { name: '文件与修改', subtitles: [{ start: 0.5, end: 3, text: 'TSX 是画面，CSS 控制样式' }, { start: 3.2, end: 6, text: '把修改要求交给 AI' }, { start: 6.2, end: 9.5, text: '再换成自己的文案' }], duration: 10, fps: 30, excludedIndices: [] as number[] };
const catalog = new PlannerService(null as unknown as MemoryService).catalog([terminal3DDef, stepTimelineDef, pinBoardDef].map(e => ({ ...e, group: '测试目录', tags: e.tags ?? [] })));
const glass = { template_id: 'step-timeline', parameter_overrides: { title: '文件包', steps: 'TSX · 画面|CSS · 样式', revealed: 2 } };
const terminal = { template_id: 'terminal-3d', parameter_overrides: { file: '给 AI 的要求', lines: '> 更换文案', cps: 26 } };
const timingInput = { name: '时间校验', duration: 5, fps: 25, subtitles: [{ start: 0, end: 5, text: '一月是10，二月是20' }] };
const timingCatalog = new PlannerService(null as unknown as MemoryService).catalog([pinBoardDef, checklistDef, growthCurveDef].map(e => ({ ...e, group: '回归测试', tags: e.tags ?? [] })));
const timedCandidate = (kind: string, params: Record<string, unknown>) => ({ duration: 5, segments: [{ segment_key: 'timing', cue_ids: ['cue:0'], candidates: [{ id: 'one', approach: 'clear', expression: '忠实呈现本段内容', cards: [{ template_id: kind, parameter_overrides: params }] }] }] });

for (const kind of ['pin-board', 'checklist']) {
  test(`${kind} 高倍速不能让卡片结束后的条目通过校验`, () => {
    for (const at of [5000, 8000]) assert.throws(() => normalizeCandidatePlan(timedCandidate(kind, { items: '一月|二月', itemTimesMs: `0,${at}`, speed: 2 }), timingInput, timingCatalog, style), /卡片时长/);
  });
  test(`${kind} 低倍速仍接受实际卡片时长内的逐项时点`, () => {
    const plan = normalizeCandidatePlan(timedCandidate(kind, { items: '一月|二月', itemTimesMs: '0,4000', speed: 0.5 }), timingInput, timingCatalog, style);
    assert.equal(plan.segments[0].candidates[0].cards[0].params.itemTimesMs, '0,4000');
  });
}

test('增长曲线接受带月份标签的原文数据，拒绝畸形值与新造数字', () => {
  const params = { points: '一月 10|二月 20' };
  const plan = normalizeCandidatePlan(timedCandidate('growth-curve', params), timingInput, timingCatalog, style);
  assert.equal(plan.segments[0].candidates[0].cards[0].params.points, params.points);
  for (const points of ['一月 10|二月 99', '一月 1.0.0|二月 20', '一月 10', '10|20']) {
    assert.throws(() => normalizeCandidatePlan(timedCandidate('growth-curve', { points }), timingInput, timingCatalog, style), /真实有序数值/);
  }
});
function raw() {
  return { duration: 10, segments: input.subtitles.map((_, i) => ({ segment_key: 's' + i, cue_ids: ['cue:' + i], goal: '解释本段信息', content_relation: 'enumeration', reason: '一个完整主题', candidates: [
    { id: 'clear', label: '玻璃条目', approach: 'clear', expression: '两个短文件说明依次出现', cards: [structuredClone(glass)] },
    { id: 'terminal', label: '输入窗口', approach: 'creative', expression: '用终端输入要求', cards: [structuredClone(terminal)] },
  ] })) };
}

test('保留全部实际候选，按视觉差异推荐，用户选择前不编译最终方案', () => {
  const plan = normalizeCandidatePlan(raw(), input, catalog, style);
  assert.equal(plan.segments[0].candidates.length, 2);
  assert.equal(plan.segments[0].recommendedCandidateId, 'clear');
  assert.equal(plan.segments[1].recommendedCandidateId, 'terminal');
  assert.ok(plan.segments.every(s => s.selectedCandidateId === null));
  assert.throws(() => selectedCandidateDoc(plan, input, 'project'), /先选定每段/);
  const preview = candidatePreviewDoc(plan, 's0', 'terminal', input);
  assert.equal(preview.cards[0].params.lines, '> 更换文案');
  assert.equal(preview.cards[0].seg, undefined);
  assert.ok(preview.cards[0].source?.templateLocked);
});

test('相同画面换名字会去重；错误候选单独剔除，保留可播放候选和原因', () => {
  const source = raw();
  source.segments[0].candidates.push({ id: 'duplicate', label: '另一个名字', approach: 'variation', expression: '相同画面', cards: [structuredClone(glass)] });
  source.segments[1].candidates[1].cards[0].parameter_overrides = { impossible: '不支持' } as never;
  const plan = normalizeCandidatePlan(source, input, catalog, style);
  assert.equal(plan.segments[0].candidates.length, 2);
  assert.match(plan.segments[0].warnings.join(), /重复/);
  assert.equal(plan.segments[1].candidates.length, 1);
  assert.match(plan.segments[1].warnings.join(), /不支持参数/);
});

test('组合方案展开为真实多卡，所选风格与来源保留，不使用特殊seg布局', () => {
  const source = raw();
  source.segments[0].candidates[1].cards.push({ template_id: 'pin-board', parameter_overrides: { title: '文件包', items: 'TSX · 画面|CSS · 样式', itemTimesMs: '0,700', offsetX: 80 } } as never);
  let plan = normalizeCandidatePlan(source, input, catalog, style);
  for (const segment of plan.segments) plan = chooseCandidate(plan, segment.id, 'terminal');
  const doc = selectedCandidateDoc(plan, input, 'project');
  assert.equal(doc.cards.length, 4);
  assert.equal(new Set(doc.cards.map(c => c.id)).size, 4);
  assert.equal(doc.inkColor, '#ffffff');
  assert.equal(doc.accentColor, style.accent);
  assert.equal(doc.cards[1].params.accent, 'blue');
  assert.equal(doc.cards[1].source?.segmentId, 's0');
  assert.equal(doc.cards[1].source?.candidateId, 'terminal');
  assert.equal(doc.cards[1].source?.layerId, 'layer2');
  assert.equal(doc.cards[1].seg, undefined);
  assert.deepEqual(doc.subtitles, input.subtitles);
});

test('人工选择只改该段并更新推荐、版本；不会替用户确认其他段', () => {
  const plan = normalizeCandidatePlan(raw(), input, catalog, style), before = JSON.stringify(plan);
  const next = chooseCandidate(plan, 's0', 'terminal');
  assert.equal(JSON.stringify(plan), before);
  assert.equal(next.revision, 2);
  assert.equal(next.segments[1].recommendedCandidateId, 'clear');
  assert.equal(next.segments[1].selectedCandidateId, null);
  assert.throws(() => chooseCandidate(plan, 's0', 'missing'), /候选不存在/);
});

test('留空句保持显式覆盖，非法跨留空合并与漏句被拒绝', () => {
  const plan = normalizeCandidatePlan(raw(), { ...input, excludedIndices: [1] }, catalog, style);
  assert.deepEqual(plan.segments[1].candidates[0].cards, []);
  assert.equal(plan.segments[1].selectedCandidateId, 'blank');
  const missing = raw(); missing.segments.pop();
  assert.throws(() => normalizeCandidatePlan(missing, input, catalog, style), /覆盖全部字幕/);
  const merged = raw(); merged.segments[0].cue_ids.push('cue:1'); merged.segments.splice(1, 1);
  assert.throws(() => normalizeCandidatePlan(merged, { ...input, excludedIndices: [1] }, catalog, style), /留空句须单独/);
});

test('逐项估算限制在对应字幕内，不能把同一字幕多个条目标成精确起点', () => {
  const source = raw();
  source.segments[0].candidates = [{ id: 'items', label: '文件标签', approach: 'clear', expression: '随口播累积标签', cards: [{ template_id: 'pin-board', parameter_overrides: { items: 'TSX|CSS' }, items: [
    { text: 'TSX', cue_id: 'cue:0', time: 0.5, basis: 'cue_start' }, { text: 'CSS', cue_id: 'cue:0', time: 1.4, basis: 'estimated' },
  ] } as never] }];
  const plan = normalizeCandidatePlan(source, input, catalog, style);
  assert.equal(plan.segments[0].candidates[0].cards[0].params.itemTimesMs, '0,900');
  assert.match(plan.segments[0].candidates[0].timingNote!, /估算/);
  const items = (source.segments[0].candidates[0].cards[0] as unknown as { items: { time: number; basis: string }[] }).items;
  items[1].time = 0.5; items[1].basis = 'cue_start';
  assert.throws(() => normalizeCandidatePlan(source, input, catalog, style), /estimated/);
  items[1].basis = 'estimated'; items[1].time = 3.1;
  assert.throws(() => normalizeCandidatePlan(source, input, catalog, style), /本段|字幕范围|时长/);
});

test('终端必须在卡片时长内打完；不把默认例文当实际方案', () => {
  const source = raw();
  source.segments[0].candidates = [source.segments[0].candidates[1]];
  source.segments[0].candidates[0].cards[0].parameter_overrides = { file: '演示', lines: '很长的要求'.repeat(50), cps: 8 } as never;
  assert.throws(() => normalizeCandidatePlan(source, input, catalog, style), /打完/);
  source.segments[0].candidates[0].cards[0].parameter_overrides = {} as never;
  assert.throws(() => normalizeCandidatePlan(source, input, catalog, style), /默认例文/);
});

test('风格只接受有效配色和本地字体，忽略无效选项', () => {
  assert.deepEqual(normalizeStyleOptions({ styles: [style, { ...style, id: 'bad', accent: 'url(secret)' }] }), [style]);
  assert.throws(() => normalizeStyleOptions({ styles: [{ ...style, font: 'remote-font' }] }), /配色、字体/);
});

test('固定四框使用实际四项时间能力，不要求不存在的items文案字段', () => {
  const extended = new PlannerService(null as unknown as MemoryService).catalog([...catalog, { ...vectorApplicationsDef, group: '实际四框', tags: [] }]);
  const source = raw();
  source.segments[0].candidates = [{ id: 'grid', label: '四框', approach: 'creative', expression: '四个真实应用逐项出现', cards: [{ template_id: 'vector-applications', parameter_overrides: { ragTitle: '知识库', agentTitle: '记忆', searchTitle: '搜索', recommenderTitle: '推荐', showGrid: true, showBanner: false, showDocument: false, showEnterprise: false, itemTimesMs: '0,400,900,1600' } } as never] }];
  const plan = normalizeCandidatePlan(source, input, extended, style);
  const params = plan.segments[0].candidates[0].cards[0].params;
  assert.equal(params.itemTimesMs, '0,400,900,1600');
  assert.equal('items' in params, false);
  const layer=source.segments[0].candidates[0].cards[0] as unknown as { parameter_overrides: Record<string,unknown>; items?: unknown[] };
  layer.parameter_overrides={showGrid:true,showBanner:false,showDocument:false,showEnterprise:false};
  layer.items=['知识库','记忆','搜索','推荐'].map((text,i)=>({text,cue_id:'cue:0',time:.5+i*.4,basis:'estimated'}));
  const derived=normalizeCandidatePlan(source,input,extended,style).segments[0].candidates[0].cards[0].params;
  assert.equal(derived.ragTitle,'知识库');assert.equal(derived.recommenderTitle,'推荐');
  assert.equal('items' in derived,false);
});

test('人物运镜要求真实视频，正式工程沿用本期背景，不接受捏造的视频源', () => {
  const extended = new PlannerService(null as unknown as MemoryService).catalog([...catalog, { ...focusCardDef, group: '人物运镜', tags: [] }]);
  const source = raw();
  source.segments[0].candidates = [{ id: 'camera', label: '人物与要点', approach: 'creative', expression: '真人画面缩进与要点共存', cards: [{ template_id: 'focus-card', parameter_overrides: { items: '文件可编辑', camSrc: '' } } as never] }];
  assert.throws(() => normalizeCandidatePlan(source, input, extended, style), /真实背景视频/);
  const withVideo = { ...input, backgroundUrl: '/_media/background.mp4' };
  const plan = normalizeCandidatePlan(source, withVideo, extended, style);
  const doc = candidatePreviewDoc(plan, 's0', 'camera', withVideo);
  assert.equal(doc.cam, withVideo.backgroundUrl);
  source.segments[0].candidates[0].cards[0].parameter_overrides = { items: '文件可编辑', camSrc: 'https://example.com/made-up.mp4' } as never;
  assert.throws(() => normalizeCandidatePlan(source, withVideo, extended, style), /实际导入的背景/);
});

test('数字文本控件兼容合法JSON数值；嵌套素材不能从模型新造地址；变浅时间提前校验', () => {
  const evidence={id:'market-evidence',name:'证据图表',description:'实际图表',group:'证据',tags:[],defaults:{headlineValue:1,evidenceImageSrc:'assets/report.svg',rows:'A|1|0|个|#ffffff|assets/a.png|'},controls:[{key:'headlineValue',label:'数字',type:'text' as const},{key:'rows',label:'行',type:'textarea' as const},{key:'evidenceImageSrc',label:'图片',type:'text' as const}]};
  const extended=new PlannerService(null as unknown as MemoryService).catalog([...catalog,evidence]);
  const source=raw();source.segments[0].candidates=[{id:'proof',label:'数据证据',approach:'clear',expression:'显示来源数字',cards:[{template_id:'market-evidence',parameter_overrides:{headlineValue:24}} as never]}];
  assert.equal(normalizeCandidatePlan(source,input,extended,style).segments[0].candidates[0].cards[0].params.headlineValue,24);
  const layer=source.segments[0].candidates[0].cards[0] as unknown as {parameter_overrides:Record<string,unknown>};
  layer.parameter_overrides.evidenceImageSrc='https://example.com/invented.png';
  assert.throws(()=>normalizeCandidatePlan(source,input,extended,style),/不能编造路径/);
  delete layer.parameter_overrides.evidenceImageSrc;layer.parameter_overrides.rows='A|24|0|个|#ffffff|data:image/png;base64,xxx|';
  assert.throws(()=>normalizeCandidatePlan(source,input,extended,style),/不能编造图片路径/);
  source.segments[0].candidates=[{id:'list',label:'清单',approach:'clear',expression:'短标签',cards:[{...glass,parameter_overrides:{...glass.parameter_overrides,dimAt:9}} as never]}];
  assert.throws(()=>normalizeCandidatePlan(source,input,extended,style),/变浅时间/);
});

test('候选生成一次读取整条字幕和真实能力，分析建议与用户要求分开；不渲染或替用户选定', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-candidate-test-'));
  const memory = new MemoryService(process.cwd(), dir);
  t.after(() => { memory.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  let calls = 0;
  const run = { id: 'run', input: { ...input, catalog, script: '文件与修改', notes: '要点提炼', profiles: {} }, analysis: { visual_notes: '模型建议' } } as unknown as WorkflowRun;
  memory.models.json = async (system, payload) => {
    calls++;
    const p = payload as Record<string, unknown>;
    if (system.includes('统一视觉风格')) return { styles: [style] };
    assert.match(system, /完整主题合并连续字幕/);
    assert.equal(p.current_project_requirements, '要点提炼');
    assert.deepEqual(p.script_analysis, run.analysis);
    assert.equal((p.cues as unknown[]).length, 3);
    assert.equal((p.current_catalog as unknown[]).length, 3);
    return { ...raw(), project_id: 'run' };
  };
  const service = new CandidateService(memory);
  assert.deepEqual(await service.styles(run, new AbortController().signal), [style]);
  const plan = await service.create(run, style, new AbortController().signal);
  assert.equal(calls, 2);
  assert.equal(plan.segments[0].candidates.length, 2);
  assert.equal(plan.segments[0].selectedCandidateId, null);
});

test('玻璃对象覆盖按真实组件判断，文字提及本体仍标记未演示',()=>{
 const source=raw();const scoped={...input,subtitles:input.subtitles.map((cue,i)=>({...cue,text:i===0?'文字标红和玻璃卡片弹出':cue.text}))};
 source.segments[0].candidates=[{id:'words',label:'文字说明',approach:'clear',expression:'两个名词',cards:[{template_id:'blur-text',parameter_overrides:{text:'文字*标红*|玻璃卡片弹出',accent:'alert'}} as never]}, {id:'combo',label:'真实演示',approach:'creative',expression:'文字强调加玻璃卡片',cards:[{template_id:'blur-text',parameter_overrides:{text:'文字*标红*',accent:'alert'}} as never,{template_id:'term-card',parameter_overrides:{term:'玻璃卡片',en:'',def:''}} as never]}];
 const definitions=[...catalog,...[blurTextDef,termCardDef].map(e=>({...e,group:'真实组件',tags:e.tags??[]}))];
 const full=new PlannerService(null as unknown as MemoryService).catalog(definitions);
 const plan=normalizeCandidatePlan(source,scoped,full,style);
 assert.equal(plan.segments[0].candidates[0].coverage![0].covered,false);
 assert.equal(plan.segments[0].candidates[1].coverage![0].covered,true);
 assert.equal(plan.segments[0].recommendedCandidateId,'combo');
});

test('玻璃覆盖核对真实材质开关、透明度与阶段，普通勾选或暗牌不能替代',()=>{
 const panel=(kind:string,params:Record<string,unknown>)=>candidateHasGlassPanel({id:'panel',kind,start:0,end:2,params});
 for(const def of [termCardDef,quoteLockupDef,terminal3DDef])assert.equal(panel(def.id,def.defaults),true,def.id);
 for(const def of [checklistDef,pinBoardDef,entityChipsDef])assert.equal(panel(def.id,def.defaults),false,def.id);
 assert.equal(panel('step-timeline',{...stepTimelineDef.defaults,glass:'theme',glassAlpha:0}),true);
 assert.equal(panel('step-timeline',{...stepTimelineDef.defaults,glass:'none'}),false);
 assert.equal(panel('step-timeline',{...stepTimelineDef.defaults,glass:'dark',glassAlpha:.45}),true);
 for(const glassAlpha of [0,1])assert.equal(panel('step-timeline',{...stepTimelineDef.defaults,glass:'dark',glassAlpha}),false);
 assert.equal(panel('blur-text',blurTextDef.defaults),false);
 assert.equal(panel('blur-text',{...blurTextDef.defaults,glass:'light',glassAlpha:.4}),true);
 assert.equal(panel('blur-text',{...blurTextDef.defaults,glass:'light',glassAlpha:0}),false);
 assert.equal(panel('entity-chips',{...entityChipsDef.defaults,glass:'dark',glassAlpha:.4}),false);
 const vector={...vectorApplicationsDef.defaults,showGrid:false,showDocument:false,showEnterprise:false};
 assert.equal(panel('vector-applications',vector),false);
 assert.equal(panel('vector-applications',{...vector,showGrid:true,backgroundAlpha:.4}),true);
 assert.equal(panel('vector-applications',{...vector,showGrid:true,backgroundAlpha:1}),false);
 assert.equal(panel('vector-applications',{...vector,showDocument:true,docAt:3}),false);
 assert.equal(panel('vector-applications',{...vector,showDocument:true,docAt:0}),true);
});

test('开场标红与实际玻璃条分层，玻璃在第二句起点才入场，原字幕不变',()=>{
 const opening={name:'开场',subtitles:[{start:.76,end:2.76,text:'碰到这种文字标红'},{start:3.04,end:4.48,text:'玻璃卡片弹出的动效'}],duration:5,fps:30};
 const definitions=new PlannerService(null as unknown as MemoryService).catalog([stepTimelineDef,blurTextDef].map(e=>({...e,group:'真实组件',tags:e.tags??[]})));
 const option={id:'actual-glass',label:'标红与玻璃',approach:'creative',expression:'先突出关键词，第二句弹出玻璃条',cards:[
  {template_id:'blur-text',start:.76,end:4.48,parameter_overrides:{text:'文字*标红*',accent:'alert',glass:'none',itemTimesMs:'0',position:'top',offsetX:0,offsetY:0,scale:1}},
  {template_id:'step-timeline',start:3.04,end:4.48,parameter_overrides:{title:'',steps:'玻璃卡片',revealed:1,glass:'dark',glassAlpha:.45,itemTimesMs:'0',position:'right',offsetX:-80,offsetY:-140,scale:.85}},
 ]};
 const before=JSON.stringify(opening);
 const plan=normalizeCandidatePlan({duration:5,segments:[{segment_key:'opening',cue_ids:['cue:0','cue:1'],goal:'演示两种对象',content_relation:'enumeration',candidates:[option]}]},opening,definitions,style);
 const candidate=plan.segments[0].candidates[0];
 assert.equal(candidate.coverage![0].covered,true);
 assert.equal(candidate.cards[1].start,3.04);
 assert.equal(candidate.cards[1].end,4.48);
 assert.equal(candidate.cards[1].params.glass,'dark');
 assert.equal(candidate.cards[0].params.glass,'none');
 assert.equal(JSON.stringify(opening),before);
});

test('局部模型生成保留其他段与原选择，并修复缺少玻璃本体的备选',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'overlay-local-model-'));const memory=new MemoryService(process.cwd(),dir);
 t.after(()=>{memory.close();fs.rmSync(dir,{recursive:true,force:true});});
 const withBlur=new PlannerService(memory).catalog([...catalog,{id:'blur-text',name:'Blur',description:'文字',group:'文字',tags:[],defaults:{text:'默认',accent:'blue',glass:'none'},controls:[{key:'text',label:'文案',type:'text' as const},{key:'accent',label:'色',type:'select' as const,options:[{value:'alert',label:'红'}]}]}]);
 const scoped={...input,subtitles:input.subtitles.map((cue,i)=>({...cue,text:i===0?'文字标红和玻璃卡片弹出':cue.text}))};
 const initial=normalizeCandidatePlan(raw(),scoped,withBlur,style);
 const run={id:'local',input:{...scoped,catalog:withBlur,script:scoped.subtitles.map(c=>c.text).join(' '),notes:'整片要求',profiles:{}},candidatePlan:initial} as unknown as WorkflowRun;
 const before=JSON.stringify(run);let calls=0;
 memory.models.json=async (_system,payload)=>{
  calls++;const p=payload as Record<string,unknown>;assert.equal(p.current_project_requirements,'整片要求');assert.equal(p.segment_feedback,'补实际玻璃卡片');
  const cards=calls===1?[{template_id:'blur-text',parameter_overrides:{text:'文字*标红*|玻璃卡片弹出',accent:'alert'}}]:[{template_id:'blur-text',parameter_overrides:{text:'文字*标红*',accent:'alert'}},structuredClone(glass)];
  return {project_id:'local',duration:10,segments:[{segment_key:'s0',cue_ids:['cue:0'],goal:'演示实际对象',combination_suitable:true,candidates:[{id:'new',label:'新方案',approach:'creative',expression:'标红和玻璃卡片',cards}]}]};
 };
 const result=await new CandidateService(memory).regenerate(run,'s0','补实际玻璃卡片',new AbortController().signal);
 assert.equal(calls,2);assert.equal(result[0].cards.length,2);assert.equal(result[0].coverage![0].covered,true);assert.equal(JSON.stringify(run),before);
});
