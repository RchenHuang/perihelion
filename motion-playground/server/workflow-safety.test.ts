import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';
import { isExcluded, type CatalogEntry, type EditingPlan } from '../src/overlay/editing-domain.mjs';
import type { WorkflowRun, WorkflowReview, WorkflowDoc as OverlayDoc } from '../src/workflow/types.js';

const range = (key: string) => ({ key, label: key, type: 'range' as const, min: 0, max: 10000, step: 1 });
const text = (key: string) => ({ key, label: key, type: 'text' as const });
const captions: CatalogEntry = { id: 'caption-track', name: '字幕', group: '字幕', description: '字幕', tags: [], defaults: { lines: '', showEn: false }, controls: [text('lines'), { key: 'showEn', label: '英文', type: 'toggle' }] };
const cost: CatalogEntry = { id: 'cost-drop', name: '对比', group: '对比', description: '同一指标前后比较', tags: [], defaults: { title: '成本下降', originalCost: 100, newCost: 10, unit: '元', animationMs: 1000 }, controls: [text('title'), text('unit'), range('originalCost'), range('newCost'), range('animationMs')] };
const board: CatalogEntry = { id: 'pin-board', name: '并列', group: '并列', description: '逐项出现', tags: [], defaults: { title: '累计90条', items: '甲|乙', itemTimesMs: '0,1000' }, controls: [text('title'), text('items'), text('itemTimesMs')] };
function review(run: WorkflowRun, issue: boolean): WorkflowReview {
  return { id: 'review-'+run.planRevision, planRevision: run.planRevision, createdAt: new Date().toISOString(), summary: '安全边界模拟', checks: [], issues: issue ? [{ id: 'issue-1', type: 'parameter', level: 'error', message: '待修复', cardId: 'segment-0', repair: 'automatic', verdict: 'supported' }] : [] };
}
function fixture(t: { after(fn: () => void): void }, script: string, template: CatalogEntry = board, overrides: Partial<WorkflowOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-workflow-safety-'));
  fs.mkdirSync(path.join(root,'public','_media'),{recursive:true}); fs.writeFileSync(path.join(root,'public','_media','audio.wav'),'fixture'); fs.mkdirSync(path.join(root,'exports'));
  const memory = new MemoryService(root);
  let dispatch: Record<string, unknown> = { patches: [] };
  let writerQuotes: string[] | undefined;
  memory.models.json = async (system, value) => {
    const input = value as { cues: { cue_id: string; text: string }[] };
    if (system.includes('文案分析')) return { segments: input.cues.map(c => ({ cue_ids: [c.cue_id], source_quotes: writerQuotes ?? [c.text] })) };
    return dispatch;
  };
  const service = new WorkflowService(memory,{baseUrl:'http://localhost:5190',mediaValidator:async()=>{},verifyMov:async()=>{},planner:async run => ({id:'plan-'+run.id,name:run.name,subtitles:run.input.subtitles,duration:run.input.duration,fps:run.input.fps,notes:'',excludedIndices:run.input.excludedIndices ?? [],revision:1,segments:run.input.subtitles.map((s,i)=>({id:'segment-'+i,subtitleIndices:[i],start:s.start,end:s.end,text:s.text,kind:run.input.excludedIndices?.includes(i)?null:template.id,params:{...template.defaults},contentType:'other',reason:'',memoryIds:[],choiceSource:'ai',feedback:''}))} as EditingPlan),review:async run=>review(run,run.planRevision===1),...overrides});
  t.after(()=>{service.close();memory.close();fs.rmSync(root,{recursive:true,force:true});});
  const input = {name:'安全边界',script,subtitles:[{start:0,end:2,text:script}],duration:2,fps:25,audioUrl:'/_media/audio.wav',catalog:[template,captions],excludedIndices:[]};
  return {root,memory,service,input,dispatch:(raw:Record<string,unknown>)=>{dispatch=raw;},writerQuotes:(quotes:string[])=>{writerQuotes=quotes;},run:async(extra:Record<string,unknown>={})=>{const created=service.create({...input,...extra});service.action({id:created.id,revision:created.revision,action:'start'});await service.idle(created.id);return service.get(created.id);}};
}

test('修复依据必须保留原文百分号和计量单位，不能把90条引用为90%',async t=>{
  const f=fixture(t,'累计90条');
  f.dispatch({patches:[{card_id:'segment-0',params:{title:'累计90%'},source_quotes:['90%']}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.title,'累计90条');
});

test('只有标点的来源不能证明文案分析依据',async t=>{
  const f=fixture(t,'累计90条。',board,{review:async run=>review(run,false)});
  f.writerQuotes(['。']);
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.analysis,undefined);
});

test('引用正确原文也不能把标题中的90条改写为90%',async t=>{
  const f=fixture(t,'累计90条');
  f.dispatch({patches:[{card_id:'segment-0',params:{title:'累计90%'},source_quotes:['累计90条']}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.title,'累计90条');
});

test('自动修复不能把元改成美元，即使引用了正确原文',async t=>{
  const f=fixture(t,'成本从100元降低到10元',cost);
  f.dispatch({patches:[{card_id:'segment-0',params:{unit:'美元'},source_quotes:['成本从100元降低到10元']}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.unit,'元');
});

test('自动修复不能颠倒前后数值，数字都在原文也须保持对应关系',async t=>{
  const f=fixture(t,'成本从100元降低到10元',cost);
  f.dispatch({patches:[{card_id:'segment-0',params:{originalCost:10,newCost:100},source_quotes:['成本从100元降低到10元']}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.originalCost,100);
});

test('排名表的结构化数字也必须来自本段原文',async t=>{
  const rank: CatalogEntry={id:'rank-bars',name:'排名',group:'数据',description:'数据排名',tags:[],defaults:{title:'数据',rows:'甲,10|乙,20',suffix:'条'},controls:[text('title'),text('rows'),text('suffix')]};
  const f=fixture(t,'甲10条，乙20条',rank);
  f.dispatch({patches:[{card_id:'segment-0',params:{rows:'甲,100|乙,200'},source_quotes:['甲10条，乙20条']}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.rows,'甲,10|乙,20');
});

test('自动返工的逐项时间必须非负递增且位于卡片内',async t=>{
  const f=fixture(t,'甲和乙',board);
  f.dispatch({patches:[{card_id:'segment-0',params:{itemTimesMs:'-100,999999'},source_quotes:[]}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.itemTimesMs,'0,1000');
});

test('逐项时间条数必须与实际显示条目一致，避免渲染器回退默认节奏',async t=>{
  const f=fixture(t,'甲和乙',board);
  f.dispatch({patches:[{card_id:'segment-0',params:{itemTimesMs:'0'},source_quotes:[]}]});
  const run=await f.run();
  assert.equal(run.status,'failed');
  assert.equal(run.doc!.cards[0].params.itemTimesMs,'0,1000');
});

test('动效留空期间，审片的字幕可见性必须与独立字幕交付一致',async t=>{
  const f=fixture(t,'甲和乙',board,{review:async run=>review(run,false)});
  const run=await f.run({subtitles:[{start:0,end:2,text:'甲'},{start:2,end:4,text:'乙'}],duration:4,excludedIndices:[1]});
  const internal=f.service as unknown as {reviewDoc(run:WorkflowRun):OverlayDoc;subtitleDoc(run:WorkflowRun):OverlayDoc};
  const reviewDoc=internal.reviewDoc(run),subtitleDoc=internal.subtitleDoc(run);
  const visibleCaption=(doc:OverlayDoc,at:number)=>doc.cards.some(c=>c.kind==='caption-track'&&c.start<=at&&at<c.end&&(!isExcluded(at,doc.excludedRanges)||c.params.keepOnMotionBlank===true));
  assert.equal(visibleCaption(reviewDoc,3),visibleCaption(subtitleDoc,3));
});

test('字幕导出失败后，成功的动效产物要有持久引用供恢复和交付',async t=>{
  let count=0;
  const f=fixture(t,'甲和乙',board,{review:async run=>review(run,false),exporter:async()=>{count++;if(count===2)throw new Error('字幕导出失败');const mov=path.join(f.root,'exports','motion.mov');fs.writeFileSync(mov,'fixture');return {ok:true,mov};}});
  let run=await f.run();f.service.action({id:run.id,revision:run.revision,action:'export'});await f.service.idle(run.id);run=f.service.get(run.id);
  assert.equal(run.status,'failed');
  assert.doesNotThrow(()=>f.service.outputFile(run.id,'motion'));
  assert.equal(f.memory.store.entries().length,0);
});

test('服务重启后的导出重试复用同版本动效，仅完整交付记录一次案例',async t=>{
  let count=0;
  const exporter=async()=>{count++;if(count===2)throw new Error('字幕导出失败');const mov=path.join(f.root,'exports','render.mov');fs.writeFileSync(mov,'fixture');return {ok:true,mov};};
  const f=fixture(t,'甲和乙',board,{review:async run=>review(run,false),exporter});
  let run=await f.run();f.service.action({id:run.id,revision:run.revision,action:'export'});await f.service.idle(run.id);run=f.service.get(run.id);
  const retained=f.service.outputFile(run.id,'motion');
  f.service.close();
  const restored=new WorkflowService(f.memory,{baseUrl:'http://localhost:5190',mediaValidator:async()=>{},verifyMov:async()=>{},review:async current=>review(current,false),exporter});
  try {
    run=restored.get(run.id);
    assert.equal(restored.outputFile(run.id,'motion'),retained);
    restored.action({id:run.id,revision:run.revision,action:'retry'});await restored.idle(run.id);run=restored.get(run.id);
    restored.action({id:run.id,revision:run.revision,action:'export'});await restored.idle(run.id);run=restored.get(run.id);
    assert.equal(run.status,'completed');
    assert.equal(count,3);
    assert.equal(restored.outputFile(run.id,'motion'),retained);
    assert.equal(f.memory.store.entries().filter(e=>e.kind==='case').length,1);
  } finally {restored.close();}
});
