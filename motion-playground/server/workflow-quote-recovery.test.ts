import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkflowService } from './workflow-service.js';
import { semanticReviewPayload } from './workflow-review.js';
import type { MemoryService } from './memory-service.js';
import type { WorkflowRun, WorkflowEvidence, WorkflowIssue } from '../src/workflow/types.js';

const run: WorkflowRun = {
  id:'quote-test', name:'引用测试', revision:1, status:'reviewing', createdAt:'', updatedAt:'', planRevision:4, repairRound:0, maxRepairRounds:2, history:[], reviews:[], proposals:[], decisionEvents:[], message:'',
  input:{name:'引用测试',script:'累计90条。另一个项目100条。',subtitles:[{start:0,end:2,text:'累计90条。'},{start:2,end:4,text:'另一个项目100条。'}],duration:4,fps:30,audioUrl:'/_media/audio.wav',catalog:[]},
  doc:{version:1,duration:4,fps:30,subtitles:[{start:0,end:2,text:'累计90条。'},{start:2,end:4,text:'另一个项目100条。'}],cards:[{id:'card-a',kind:'pin-board',start:0,end:2,params:{title:'累计 · 90条'},source:{subtitleIndices:[0],contentType:'metric',reason:'人工修改',choiceSource:'user',feedback:''}}]},
};
const evidence:WorkflowEvidence = {id:'actual',frames:[{id:'frame-1',at:1,path:'',imageUrl:'',cardIds:['card-a']}],checks:[]};
const issue = (quote:string,refs:string[]=[]) => ({type:'layout',segmentId:'card-a',level:'warn',message:'标题需要复核',sourceQuotes:[quote],evidenceRefs:refs,verdict:'uncertain',repair:'manual_review'});
const response = (quote:string,refs:string[]=[]) => ({summary:'审片结论',issues:[issue(quote,refs)]});
function fixture(t:{after(fn:()=>void):void}, outputs:Record<string,unknown>[]) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'overlay-quote-test-'));
  const calls:{system:string;input:unknown}[]=[];
  const memory={store:{dir:root},models:{json:async(system:string,input:unknown)=>{calls.push({system,input});return structuredClone(outputs[calls.length-1] ?? {});}}} as unknown as MemoryService;
  const service=new WorkflowService(memory,{baseUrl:'http://localhost:5190'});
  t.after(()=>{service.close();fs.rmSync(root,{recursive:true,force:true});});
  const internal=service as unknown as {reviewWithSources(run:WorkflowRun,evidence:WorkflowEvidence,payload:Record<string,unknown>,signal:AbortSignal):Promise<{raw:Record<string,unknown>;issues:WorkflowIssue[]}>};
  return {calls,review:()=>internal.reviewWithSources(run,evidence,semanticReviewPayload(run.doc!,[]),new AbortController().signal)};
}

test('审片提供卡片对应字幕，显示文案不会冒充原文',()=>{
  const payload=semanticReviewPayload(run.doc!,[]);
  assert.deepEqual(payload.cards[0].sourceCues,[{index:0,start:0,end:2,text:'累计90条。'}]);
  assert.equal(payload.cards[0].params.title,'累计 · 90条');
});

test('改写引用只纠正一次，保留原有审片问题和人工方案',async t=>{
  const before=structuredClone(run.doc);
  const f=fixture(t,[response('累计 · 90条'),{quote_corrections:[{issue_index:0,sourceQuotes:['累计90条。']}],issues:[]}]);
  const result=await f.review();
  assert.equal(f.calls.length,2);
  assert.match(f.calls[1].system,/引用纠正阶段/);
  assert.equal(result.issues.length,1);
  assert.equal(result.issues[0].message,'标题需要复核');
  assert.equal(result.issues[0].repair,'manual_review');
  assert.deepEqual(result.issues[0].sourceQuotes,['累计90条。']);
  assert.deepEqual(run.doc,before);
});

test('纠正仍捏造百分号或引用其他卡片字幕时拒绝，不无限重试',async t=>{
  for(const quote of ['90%','另一个项目100条。']) {
    const f=fixture(t,[response(quote),{quote_corrections:[{issue_index:0,sourceQuotes:[quote]}]}]);
    await assert.rejects(f.review(),/审片卡片 card-a.*字幕原文不匹配/);
    assert.equal(f.calls.length,2);
  }
});

test('纯画面问题可删除错误文字引用，但必须保留实际帧依据与问题',async t=>{
  const f=fixture(t,[response('累计 · 90条',['frame-1']),{quote_corrections:[{issue_index:0,sourceQuotes:[]}]}]);
  const result=await f.review();
  assert.equal(result.issues.length,1);
  assert.deepEqual(result.issues[0].sourceQuotes,[]);
  assert.deepEqual(result.issues[0].evidenceRefs,['frame-1']);
  const missing=fixture(t,[response('累计 · 90条'),{quote_corrections:[{issue_index:0,sourceQuotes:[]}]}]);
  await assert.rejects(missing.review(),/没有原文或实际画面依据/);
});

test('不存在的画面证据不能通过引用纠正放行',async t=>{
  const f=fixture(t,[response('累计90条。',['fake-frame'])]);
  await assert.rejects(f.review(),/不存在的画面证据/);
  assert.equal(f.calls.length,1);
});

function dispatchFixture(t:{after(fn:()=>void):void},outputs:Record<string,unknown>[]) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'overlay-dispatch-quote-'));
  const calls:{system:string;input:unknown}[]=[];
  const memory={store:{dir:root},models:{json:async(system:string,input:unknown)=>{calls.push({system,input});return structuredClone(outputs[calls.length-1]??{});}}} as unknown as MemoryService;
  const service=new WorkflowService(memory,{baseUrl:'http://localhost:5190'});
  t.after(()=>{service.close();fs.rmSync(root,{recursive:true,force:true});});
  const internal=service as unknown as {dispatcherWithSources(run:WorkflowRun,payload:Record<string,unknown>,signal:AbortSignal):Promise<{raw:Record<string,unknown>;patches:{cardId:string;params?:Record<string,unknown>;sourceQuotes:string[]}[]}>};
  return {calls,dispatch:()=>internal.dispatcherWithSources(run,{card_sources:[{card_id:'card-a',source_cues:run.input.subtitles.slice(0,1)}]},new AbortController().signal)};
}
const badPatch=()=>({summary:'修复裁切',patches:[{card_id:'card-a',params:{scale:.9,offsetX:-20},source_quotes:['累计 · 90条'],reason:'收回安全区'}]});
test('返工引用纠正只重试一次，卡片与参数修复建议保持不变',async t=>{
  const input=badPatch(),before=structuredClone(run.doc);
  const f=dispatchFixture(t,[input,{quote_corrections:[{patch_index:0,sourceQuotes:['累计90条。']}],patches:[]}]);
  const result=await f.dispatch();
  assert.equal(f.calls.length,2);assert.match(f.calls[1].system,/返工引用纠正阶段/);
  assert.deepEqual(result.patches[0].params,input.patches[0].params);assert.equal(result.patches[0].cardId,'card-a');
  assert.deepEqual(result.patches[0].sourceQuotes,['累计90条。']);assert.deepEqual(run.doc,before);
});
test('返工纠正仍引用别段或伪造单位时停止，不放松原文校验',async t=>{
  for(const quote of ['另一个项目100条。','累计90%。']) {
    const f=dispatchFixture(t,[badPatch(),{quote_corrections:[{patch_index:0,sourceQuotes:[quote]}]}]);
    await assert.rejects(f.dispatch(),/字幕原文不匹配/);assert.equal(f.calls.length,2);
  }
});
test('纯位置修复可去除错误引用，显示文案修复仍须引用原文',async t=>{
  const f=dispatchFixture(t,[badPatch(),{quote_corrections:[{patch_index:0,sourceQuotes:[]}]}]);
  assert.deepEqual((await f.dispatch()).patches[0].sourceQuotes,[]);
  const textPatch=badPatch();textPatch.patches[0].params={title:'累计90条'} as never;
  const noSource=dispatchFixture(t,[textPatch,{quote_corrections:[{patch_index:0,sourceQuotes:[]}]}]);
  await assert.rejects(noSource.dispatch(),/显示内容修改必须引用/);
});
test('引用纠正不能夹带参数或模板变更',async t=>{
  const f=dispatchFixture(t,[badPatch(),{quote_corrections:[{patch_index:0,sourceQuotes:['累计90条。'],params:{scale:3}}]}]);
  await assert.rejects(f.dispatch(),/纠正格式无效/);
});
