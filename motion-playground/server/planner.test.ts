import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { MemoryService } from './memory-service.js';
import { PlannerService } from './planner-service.js';
import { normalizePlan, planToOverlay, locateSentence, isExcluded, type CatalogEntry, type EditingPlan } from '../src/overlay/editing-domain.mjs';
import { itemReveal } from '../src/effects/hud/itemTiming.js';
import { stepTimelineDef } from '../src/effects/hud/StepTimeline.js';
import { blurTextDef } from '../src/effects/hud/BlurText.js';

const catalog:CatalogEntry[]=[{id:'pin-board',name:'PinBoard',description:'逐条钉住要点',group:'要点',tags:[],defaults:{items:'示例一|示例二|示例三'},controls:[{key:'items',label:'要点',type:'text'},{key:'itemTimesMs',label:'时间',type:'text'}]}];
const subtitles=[{start:1,end:2,text:'第一，先准备。'},{start:3,end:4,text:'第二，再操作。'},{start:5.5,end:7,text:'第三，完成。'}];
const base={id:'test',name:'三点口播',subtitles,duration:9,fps:25,notes:'',excludedIndices:[],revision:1};
const segment={id:'s1',subtitleIndices:[0,1,2],kind:'pin-board',contentType:'enumeration',params:{items:'先准备|再操作|完成'},itemCueIndices:[0,1,2]};
function fixture(t:{after(fn:()=>void):void}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'overlay-planner-test-'));
  const memory=new MemoryService(process.cwd(),dir);
  t.after(()=>{memory.close();fs.rmSync(dir,{recursive:true,force:true});});
  return {memory,planner:new PlannerService(memory)};
}
function raw(meta:Omit<EditingPlan,'segments'>,ruleIds:string[]=[]) {
  return {project_id:meta.id,duration:meta.duration,clarifications:[],segments:[
    {segment_key:'head',start:0,end:1,cue_ids:[],action:'gap'},
    {segment_key:'list',start:1,end:7,cue_ids:['cue:0','cue:1','cue:2'],content_relation:'enumeration',action:'effect',rule_ids:ruleIds,reason:'并列要点',suggestions:[{template_id:'pin-board',parameter_overrides:{},items:subtitles.map((l,i)=>({text:l.text,cue_id:'cue:'+i,time:l.start,basis:'cue_start'}))}]},
    {segment_key:'tail',start:7,end:9,cue_ids:[],action:'gap'},
  ]};
}
test('逐项口播使用一个动效，不等间隔时间来自真实字幕，整期透明空段保留',()=>{
  const plan=normalizePlan({segments:[segment]},{...base,excludedIndices:[1]},catalog);
  assert.equal(plan.segments[0].params.itemTimesMs,'0,2000,4500');
  const doc=planToOverlay(plan,catalog);
  assert.equal(doc.cards.length,1);assert.equal(doc.duration,9);assert.equal(doc.cards[0].start,1);assert.equal(doc.cards[0].end,7);
  assert.equal(isExcluded(3,doc.excludedRanges),true);assert.equal(isExcluded(4,doc.excludedRanges),false);
  assert.equal(doc.cards[0].source?.contentType,'enumeration');
  assert.equal(normalizePlan({segments:[segment]},{...base,excludedIndices:[0,1,2]},catalog).segments[0].kind,null);
});
test('留空原话可以跨字幕定位；重复句需要明确到具体一条',()=>{
  assert.deepEqual(locateSentence(subtitles,'第一先准备第二再操作'),[0,1]);
  assert.throws(()=>locateSentence([...subtitles,subtitles[0]],'第一，先准备'),/出现了多次/);
  assert.throws(()=>locateSentence(subtitles,'不存在的原话'),/没有找到/);
});
test('不存在的模板、漏句、重复句、越界逐项时间均拒绝',()=>{
  assert.throws(()=>normalizePlan({segments:[{...segment,kind:'invented'}]},base,catalog),/不存在/);
  assert.throws(()=>normalizePlan({segments:[{...segment,subtitleIndices:[0,1]}]},base,catalog),/没有覆盖|字幕索引/);
  assert.throws(()=>normalizePlan({segments:[segment,segment]},base,catalog),/不重复/);
  assert.throws(()=>normalizePlan({segments:[{...segment,itemCueIndices:undefined,params:{items:'一|二|三',itemTimesMs:'0,2000,6000'}}]},base,catalog),/时长内/);
  assert.throws(()=>normalizePlan({segments:[{...segment,params:{unknown:'值'}}]},base,catalog),/不支持/);
});
test('生成前召回真实腾讯存储，只注入已确认规则及其派生来源',t=>{
  const {memory}=fixture(t);
  const feedback=memory.store.raw('feedback','并列条目按口播逐条出现');
  const rule={trigger:'并列条目',expression:'逐条出现',content_relation:'enumeration' as const,strength:'prefer' as const,timing_requirement:null,preferred_template_ids:['pin-board'],avoided_template_ids:[],exceptions:[],reason:null,retention:null};
  const candidate=memory.store.change(rule,'candidate',[feedback.id]);
  assert.equal(memory.store.recallForPlan('并列条目').confirmed_rules.length,0);
  const approved=memory.action({action:'confirm',id:candidate.entry.id,revision:1});
  const result=memory.store.recallForPlan('并列条目');
  assert.equal(result.confirmed_rules[0].id,approved.entry.id);assert.equal(result.verified_scenes.length,1);assert.equal(result.verified_style.length,1);
  memory.action({action:'disable',id:approved.entry.id,revision:approved.entry.revision});
  assert.equal(memory.store.recallForPlan('并列条目').verified_style.length,0);
});
test('第一版提示词模型适配：来源与零点时长验证，估算显式标记',t=>{
  const {planner}=fixture(t);
  const plan=planner.adapt(raw(base),base,catalog,[]);
  assert.equal(plan.segments.length,1);assert.equal(plan.segments[0].params.itemTimesMs,'0,2000,4500');
  const bad=raw(base,['candidate-id']);assert.throws(()=>planner.adapt(bad,base,catalog,[]),/未确认/);
  const missing=raw(base);missing.segments.pop();assert.throws(()=>planner.adapt(missing,base,catalog,[]),/结尾空段/);
  const estimated=raw(base);estimated.segments[1].suggestions![0].items![1].basis='estimated';
  assert.match(planner.adapt(estimated,base,catalog,[]).segments[0].timingNote??'',/估算/);
  const fakeSource=raw(base);fakeSource.segments[1].suggestions![0].items![0].basis='alignment_tool';
  assert.throws(()=>planner.adapt(fakeSource,base,catalog,[]),/对齐工具来源/);
  const duplicateTime=raw(base);duplicateTime.segments[1].suggestions![0].items![1]={...duplicateTime.segments[1].suggestions![0].items![0],text:'另一条目'};
  assert.throws(()=>planner.adapt(duplicateTime,base,catalog,[]),/估算逐项时间/);
});
test('允许预览的估算和模板固定节奏能形成草案，时间提醒保留给用户',async t=>{
  const {planner,memory}=fixture(t);
  const nativeCatalog:CatalogEntry[]=[...catalog,...[stepTimelineDef,blurTextDef].map(({id,name,description,tags,defaults,controls,capability})=>({id,name,description,tags:tags??[],defaults:{...defaults},controls,capability,group:'文字与章节'}))];
  const source=[{start:1,end:2,text:'只提取纸稿和标红'},{start:3,end:4,text:'TSX 是画面组件，CSS 控制样式。'},{start:5.5,end:7,text:'替换内容，修改样式，反复使用。'}];
  memory.models.json=async(prompt,payload)=>{
    assert.match(prompt,/不为“是否接受估算”生成 blocking clarification/);
    assert.match(prompt,/不阻塞草案、不声称用户已经接受/);
    const input=payload as {project_id:string;timing_policy:string};
    assert.equal(input.timing_policy,'estimate_for_review');
    return {project_id:input.project_id,duration:9,clarifications:[],review_notes:['固定节奏不是逐句精确对齐，请预览'],segments:[
      {segment_key:'head',start:0,end:1,cue_ids:[],action:'gap'},
      {segment_key:'targets',start:1,end:2,cue_ids:['cue:0'],action:'effect',suggestions:[{template_id:'pin-board',parameter_overrides:{items:'纸稿|标红'},items:[{text:'纸稿',cue_id:'cue:0',time:1,basis:'estimated'},{text:'标红',cue_id:'cue:0',time:1.2,basis:'estimated'}],timing_note:'同一条字幕内的两个目标使用估算时间。'}]},
      {segment_key:'gap1',start:2,end:3,cue_ids:[],action:'gap'},
      {segment_key:'files',start:3,end:4,cue_ids:['cue:1'],action:'effect',suggestions:[{template_id:'step-timeline',parameter_overrides:{title:'文件包',steps:'TSX · 画面|CSS · 样式',revealed:2},items:[],timing_note:'固定 240ms 入场，不代表逐句对齐，请预览核对。'}]},
      {segment_key:'gap2',start:4,end:5.5,cue_ids:[],action:'gap'},
      {segment_key:'ending',start:5.5,end:7,cue_ids:['cue:2'],action:'effect',suggestions:[{template_id:'blur-text',parameter_overrides:{text:'替换内容|修改样式|反复使用',staggerMs:420},items:[],timing_note:'采用统一间隔入场，请预览核对。'}]},
      {segment_key:'tail',start:7,end:9,cue_ids:[],action:'gap'},
    ]};
  };
  const plan=await planner.create({...base,subtitles:source,catalog:nativeCatalog});
  assert.equal(plan.segments.length,3);
  assert.equal(plan.segments[0].params.itemTimesMs,'0,200');
  assert.match(plan.segments[0].timingNote??'',/同一条字幕/);
  assert.match(plan.segments[0].timingNote??'',/估算/);
  assert.match(plan.segments[1].timingNote??'',/固定 240ms/);
  assert.match(plan.segments[2].timingNote??'',/统一间隔/);
  assert.equal('itemTimesMs' in plan.segments[1].params,false);
  assert.equal('timing_note' in plan.segments[1].params,false);
  const stored=memory.store.plan(plan.id) as unknown as EditingPlan;
  assert.equal(stored.segments[1].timingNote,plan.segments[1].timingNote);
});
test('事实不明或锁定冲突仍阻塞，不能把未回答问题自动视为用户接受',t=>{
  const {planner}=fixture(t);
  for(const question of ['原文这个数据是哪个对象？','锁定模板无法实现要求的词级精确时间，是否更换？']){
    const unresolved={...raw(base),clarifications:[{segment_key:'list',question,blocking:true}]};
    assert.throws(()=>planner.adapt(unresolved,base,catalog,[]),/方案有待明确的问题/);
  }
  const withoutFlag={...raw(base),clarifications:[{segment_key:'list',question:'缺少对象依据'}]};
  assert.throws(()=>planner.adapt(withoutFlag,base,catalog,[]),/缺少对象依据/);
});
test('真实 HTTP 生成、格式修复、保存版本检查及重新打开恢复',async t=>{
  const {memory,planner}=fixture(t);let calls=0;
  const server=http.createServer(async(req,res)=>{
    let value='';for await(const b of req)value+=b;
    const body=JSON.parse(value);const payload=JSON.parse(body.messages[1].content);
    assert.match(body.messages[0].content,/生成供用户审阅的整期动效方案/);
    assert.equal(req.headers.authorization,'Bearer local-fixture');
    const response=raw({...base,id:payload.project_id});
    if(++calls===1)response.segments[1].suggestions![0].template_id='invented';
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(response)}}]}));
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  memory.settings({name:'隔离测试',model:'fixture',baseUrl:`http://127.0.0.1:${(server.address() as {port:number}).port}/v1`,apiKey:'local-fixture',makeActive:true});
  const plan=await planner.create({...base,catalog});assert.equal(calls,2);
  const changed=planner.save({plan:{...plan,excludedIndices:[1]},catalog});
  assert.equal(changed.revision,2);assert.equal(memory.store.plan(plan.id).revision,2);
  assert.deepEqual(changed.originalSegments,plan.originalSegments);
  assert.throws(()=>planner.save({plan,catalog}),/新版本/);
  assert.equal(JSON.stringify(memory.state()).includes('local-fixture'),false);
});
test('逐项动画能倒退、重放，出现点之前全透明',()=>{
  const before=itemReveal('0,2000,4500',1999,1,'pin');assert.equal(before?.opacity,0);
  const after=itemReveal('0,2000,4500',2500,1,'pin');assert.equal(after?.opacity,1);
  assert.deepEqual(itemReveal('0,2000,4500',1999,1,'pin'),before);
  assert.equal(itemReveal('0,2000,4500',4500,2,'check')?.opacity,0);
});
