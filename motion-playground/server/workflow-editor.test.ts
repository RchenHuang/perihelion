import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {editorContext,editorProvenance,hasWorkflowEdits} from '../src/workflow/editor-context.js';
import type {WorkflowRun,WorkflowDoc} from '../src/workflow/types.js';
import {MemoryService} from './memory-service.js';

function run():WorkflowRun {
  const doc:WorkflowDoc={version:1,duration:2,fps:30,projectId:'run-1',subtitles:[{start:0,end:2,text:'甲和乙'}],cards:[{id:'shot-1',kind:'pin-board',start:0,end:2,params:{title:'两项功能',items:'甲|乙',accent:'blue'},source:{subtitleIndices:[0],contentType:'enumeration',reason:'并列',choiceSource:'ai',feedback:''}}]};
  return {id:'run-1',name:'测试制作',revision:10,status:'ready',createdAt:'2026-10-10T00:00:00.000Z',updatedAt:'2026-10-10T00:00:10.000Z',input:{name:'测试制作',script:'甲和乙',subtitles:doc.subtitles!,duration:2,fps:30,audioUrl:'/_media/audio.wav',catalog:[]},planRevision:2,repairRound:1,maxRepairRounds:2,history:[],reviews:[],proposals:[],decisionEvents:[{id:'agent-initial',cardId:'shot-1',actor:'agent',origin:'agent_initial',scope:'project',changedFields:['kind','params'],resultRevision:1,createdAt:'2026-10-10T00:00:02.000Z'},{id:'agent-repair',cardId:'shot-1',actor:'agent',origin:'agent_repair',scope:'project',changedFields:['params.accent'],baseRevision:1,resultRevision:2,approvalId:'proposal-1',issueIds:['issue-1'],createdAt:'2026-10-10T00:00:08.000Z'}],message:'可以导出',doc,initialDoc:structuredClone(doc)};
}

test('重复导出和自动存档恢复保留同一人工事件ID及时间',()=>{
  const current=run(),context=editorContext(current),doc=structuredClone(current.doc!);
  doc.cards[0].params.title='功能组成';
  const first=editorProvenance(context,doc);
  const second=editorProvenance(JSON.parse(JSON.stringify(context)),structuredClone(doc));
  assert.deepEqual(first,second);
  const manual=first.decisionEvents!.at(-1)!;
  assert.equal(manual.createdAt,context.appliedAt);
  assert.equal(manual.actor,'user');
  assert.equal(manual.origin,'user_manual');
  const another=structuredClone(doc);another.cards[0].params.title='两项组成';
  assert.notEqual(editorProvenance(context,another).decisionEvents!.at(-1)!.id,manual.id);
});

test('人工参数来源只记录实际字段，包括删除参数，保留前后值和版本',()=>{
  const current=run(),context=editorContext(current),doc=structuredClone(current.doc!);
  doc.cards[0].params.title='功能组成';delete doc.cards[0].params.accent;
  const manual=editorProvenance(context,doc).decisionEvents!.at(-1)!;
  assert.deepEqual(manual.changedFields,['params.title','params.accent']);
  assert.equal(manual.baseRevision,2);assert.equal(manual.resultRevision,3);
  assert.deepEqual(manual.before,context.sourceDoc.cards[0]);assert.deepEqual(manual.after,doc.cards[0]);
  assert.equal(context.sourceDoc.cards[0].params.title,'两项功能');
});

test('模板和时间改动使用独立字段，原有Agent记录及批准来源完整保留',()=>{
  const current=run(),context=editorContext(current),doc=structuredClone(current.doc!);
  doc.cards[0].kind='checklist';doc.cards[0].start=0.25;doc.cards[0].end=1.9;
  const provenance=editorProvenance(context,doc);
  assert.deepEqual(provenance.decisionEvents!.slice(0,2),current.decisionEvents);
  assert.deepEqual(provenance.decisionEvents!.at(-1)!.changedFields,['kind','start','end']);
  assert.equal(provenance.decisionEvents![1].actor,'agent');
  assert.equal(provenance.decisionEvents![1].approvalId,'proposal-1');
  assert.equal(provenance.runId,current.id);assert.equal(provenance.projectRevision,2);
});

test('预览字幕及字幕编辑不会成为动效偏好证据，无动效修改只返回原事件',()=>{
  const current=run(),context=editorContext(current),doc=structuredClone(current.doc!);
  doc.cards.push({id:'workflow-subtitles',kind:'caption-track',start:0,end:2,params:{lines:'0|2|甲和乙|',keepOnMotionBlank:true}});
  const before=editorProvenance(context,doc);
  doc.cards.at(-1)!.params.lines='0|2|预览字幕修改|';
  assert.deepEqual(editorProvenance(context,doc),before);
  assert.deepEqual(before.decisionEvents,current.decisionEvents);
  assert.deepEqual(editorProvenance(null,doc),{});
});

test('应用方案的来源快照独立于后台状态对象的后续变化',()=>{
  const current=run(),context=editorContext(current);
  current.doc!.cards[0].params.title='后续后台改动';
  current.decisionEvents[1].actor='user';
  assert.equal(context.sourceDoc.cards[0].params.title,'两项功能');
  assert.equal(context.decisionEvents[1].actor,'agent');
  assert.equal(context.runRevision,10);
});

test('无修改预览返回原交付，只有动效或全局显示实际改动才需要重新审片',()=>{
  const current=run(),context=editorContext(current),doc=structuredClone(current.doc!);
  doc.cards.push({id:'workflow-subtitles',kind:'caption-track',start:0,end:2,params:{lines:'0|2|甲和乙|'}});
  doc.cards[0].source!.reason='不同解释';
  doc.cards[0].params=Object.fromEntries(Object.entries(doc.cards[0].params).reverse());
  assert.equal(hasWorkflowEdits(context,doc),false);
  doc.cards[0].params.dimAt=1;
  assert.equal(hasWorkflowEdits(context,doc),true);
  delete doc.cards[0].params.dimAt;
  doc.font='测试字体.ttf';
  assert.equal(hasWorkflowEdits(context,doc),true);
  const styled=editorContext({...current,doc});delete doc.font;
  assert.equal(hasWorkflowEdits(styled,doc),true);
  doc.accentColor='#aa55ee';
  assert.equal(hasWorkflowEdits(context,doc),true);
  delete doc.accentColor;
  assert.equal(hasWorkflowEdits(context,doc),false);
});

test('相同人工结果重复MOV导出在记忆消费者中仍只记录一个案例',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'overlay-editor-provenance-'));
  fs.mkdirSync(path.join(root,'exports'));const mov=path.join(root,'exports','fixture.mov');fs.writeFileSync(mov,'fixture');
  const memory=new MemoryService(root);
  t.after(()=>{memory.close();fs.rmSync(root,{recursive:true,force:true});});
  const current=run(),context=editorContext(current),doc=structuredClone(current.doc!);
  doc.cards[0].params.title='功能组成';
  const base={exportKind:'mov',mov,projectName:current.name,cues:current.input.subtitles,duration:2,origin:current.doc,final:doc,catalog:[{id:'pin-board',name:'并列要点'}]};
  const first=memory.capture({...base,...editorProvenance(context,doc)});
  const second=memory.capture({...base,...editorProvenance(JSON.parse(JSON.stringify(context)),structuredClone(doc))});
  assert.equal(first.duplicate,false);assert.equal(second.duplicate,true);
  assert.equal(first.caseId,second.caseId);
  assert.equal(memory.store.entries().filter(e=>e.kind==='case').length,1);
});
