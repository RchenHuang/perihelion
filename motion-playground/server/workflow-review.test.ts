import test from 'node:test';
import assert from 'node:assert/strict';
import { deterministicReview, enrichCatalog, semanticReviewPayload } from './workflow-review.js';
import { evidenceTimes } from './workflow-render.js';
import type { CatalogEntry } from '../src/overlay/editing-domain.mjs';
import type { WorkflowDoc as OverlayDoc } from '../src/workflow/types.js';

const catalog:CatalogEntry[]=[
  {id:'vector-applications',name:'Vector',description:'四框、映射和累计',group:'我的动效',tags:[],defaults:{ragTitle:'RAG 知识库',agentTitle:'Agent 记忆',searchTitle:'搜索应用',recommenderTitle:'推荐应用',docValue:'几百条',enterpriseCount:100000000,enterpriseAt:10.4,countMs:2500,showGrid:true,showDocument:true,showEnterprise:true},controls:[]},
  {id:'cost-drop',name:'Cost',description:'前后',group:'我的动效',tags:[],defaults:{originalCost:100,newCost:10,animationMs:1600},controls:[]},
];
const doc:OverlayDoc={version:1,duration:6,fps:30,subtitles:[{start:0,end:6,text:'功能包括 RAG 知识库、Agent 记忆、搜索应用和推荐应用。'}],cards:[{id:'a',kind:'vector-applications',start:0,end:6,params:{ragTitle:'RAG 知识库',agentTitle:'Agent 记忆',searchTitle:'搜索应用',recommenderTitle:'推荐应用',showGrid:true,showDocument:false,showEnterprise:false,itemTimesMs:'0,1000,2000,3000'},source:{subtitleIndices:[0],contentType:'enumeration',reason:'生成者认为最佳',choiceSource:'ai',feedback:''}}]};

test('能力目录明确固定项数和阶段开关，未审计模板不编造能力',()=>{
  const c=enrichCatalog([...catalog,{...catalog[0],id:'another'}]);
  assert.equal(c[0].capability.fixedItemCount,4);
  assert.equal(c[0].capability.phases?.length,4);
  assert.deepEqual(c[2].capability.relations,[]);
});
test('本期并列原话支持默认四框，关闭的规模阶段不被当成示例残留',()=>{
  const review=deterministicReview(doc,catalog);
  assert.equal(review.issues.length,0);
  assert.equal(review.checks.find(c=>c.type==='audio-word-alignment')?.status,'unavailable');
});
test('独立审查含原文及模板能力，不信生成者reason或contentType',()=>{
  const payload=semanticReviewPayload(doc,catalog);
  assert.equal(payload.subtitles[0].text,doc.subtitles![0].text);
  assert.equal(JSON.stringify(payload).includes('生成者认为最佳'),false);
  assert.equal('contentType' in payload.cards[0],false);
});
test('审片保留短问题与动作标签事实，区分合法表达与实际对象演示要求',()=>{
  const definitions:CatalogEntry[]=['punch-pill','entity-chips'].map(id=>({id,name:id,description:'测试模板',group:'测试',tags:[],defaults:{},controls:[]}));
  const source:OverlayDoc={version:1,duration:5,subtitles:[{start:0,end:1,text:'如何进行复用？'},{start:1,end:5,text:'可以修改文案、颜色和位置。'}],cards:[
    {id:'question',kind:'punch-pill',start:0,end:1,params:{text:'如何进行复用？'},source:{subtitleIndices:[0],contentType:'other',reason:'不转发的判断',choiceSource:'user',feedback:''}},
    {id:'labels',kind:'entity-chips',start:1,end:5,params:{chips:'light|修改文案|修改要求\ndark|调整颜色|修改要求\nlight|移动位置|修改要求',note:''},source:{subtitleIndices:[1],contentType:'sequence',reason:'不转发的判断',choiceSource:'user',feedback:''}},
  ]};
  const before=JSON.stringify(source);
  const payload=semanticReviewPayload(source,definitions);
  assert.equal(payload.cards[0].params.text,'如何进行复用？');
  assert.equal(payload.cards[1].sourceCues[0].text,'可以修改文案、颜色和位置。');
  assert.match(payload.reviewPolicy.freedom,/短提问.*不是语义错误/);
  assert.match(payload.reviewPolicy.freedom,/动作名.*relations不是用途白名单/);
  assert.match(payload.reviewPolicy.objectRequirements,/不等于实际演示.*真实组件/);
  assert.equal('contentType' in payload.cards[1],false);
  assert.equal(JSON.stringify(source),before);
  assert.equal(deterministicReview(source,definitions).issues.length,0);
});
test('四框时间、全部关闭、数字与动画未完成会阻止错误方案',()=>{
  const bad=structuredClone(doc);
  bad.cards[0].params.itemTimesMs='0,1000,2000,7000';
  assert.ok(deterministicReview(bad,catalog).issues.some(i=>i.type==='item-timing'));
  bad.cards[0].params={showGrid:false,showDocument:false,showEnterprise:false};
  assert.ok(deterministicReview(bad,catalog).issues.some(i=>i.type==='empty-phases'));
  bad.cards=[{id:'b',kind:'cost-drop',start:0,end:1,params:{originalCost:'100',newCost:'-10',animationMs:1600}}];
  const issues=deterministicReview(bad,catalog).issues;
  assert.ok(issues.some(i=>i.type==='invalid-number'));
  assert.ok(issues.some(i=>i.type==='incomplete-animation'));
});
test('未知模板和重复卡ID不能静默通过',()=>{
  const bad=structuredClone(doc);bad.cards.push({...bad.cards[0]});
  assert.ok(deterministicReview(bad,catalog).issues.some(i=>i.type==='duplicate-card'));
  bad.cards[0].kind='missing';
  assert.ok(deterministicReview(bad,catalog).issues.some(i=>i.type==='unknown-template'));
});
test('未传文案参数仍会显示模板默认值，必须审查这些实际默认内容',()=>{
  const defaultsCatalog=catalog.map(c=>c.id==='cost-drop' ? {...c,defaults:{...c.defaults,description:'这里是默认示例'}} : c);
  const defaultsDoc:OverlayDoc={version:1,duration:4,cards:[{id:'defaults',kind:'cost-drop',start:0,end:4,params:{}}]};
  assert.ok(deterministicReview(defaultsDoc,defaultsCatalog).issues.some(i=>i.type==='placeholder-text'));
});
test('证据计划限制帧数，关闭阶段不会生成越界采样事件',()=>{
  const times=evidenceTimes(doc,8);
  assert.ok(times.length<=8);
  assert.ok(times.every(t=>t>=0 && t<6));
  assert.ok(times.includes(3.3));
  const long:OverlayDoc={version:1,duration:60,cards:Array.from({length:20},(_,i)=>({id:String(i),kind:'cost-drop',start:i*3,end:i*3+2.8,params:{animationMs:600}}))};
  const selected=evidenceTimes(long,12);
  assert.equal(selected.length,12);
  assert.ok(selected.at(-1)!>55);
});
