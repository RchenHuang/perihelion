import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { captureEvidence, evidenceTimes, type RenderRegion } from './workflow-render.js';
import type { WorkflowDoc } from '../src/workflow/types.js';

const root = path.resolve('.');
const doc:WorkflowDoc = {version:1,duration:2,fps:30,excludedRanges:[{start:0,end:2,text:'动效留空'}],cards:[
  {id:'caption',kind:'caption-track',start:0,end:2,params:{lines:'0|2|动效留空时，字幕仍然可见。|',showEn:false,keepOnMotionBlank:true}},
  {id:'motion',kind:'cost-drop',start:0,end:2,params:{originalCost:'100',newCost:'10'}},
]};
const options = {root,baseUrl:'http://127.0.0.1:5192',doc,runId:'render-caption-regression',revision:1};

test('独立口播时序采样按真实毫秒，固定入场倍速不提前逐项条目',()=>{
  for (const kind of ['step-timeline','blur-text','pin-board','checklist']) {
    const times=evidenceTimes({version:1,duration:12,cards:[{id:kind,kind,start:2,end:10,params:{speed:2,itemTimesMs:'0,4000'}}]},12);
    assert.ok(times.includes(6.3));
    assert.ok(!times.includes(4.3));
  }
});

test('只允许本地渲染和有效任务，不接触远端页面或任意文件夹',async()=>{
  await assert.rejects(captureEvidence({...options,baseUrl:'https://example.com'}),/只能使用本地/);
  await assert.rejects(captureEvidence({...options,runId:'../outside'}),/任务或版本无效/);
  await assert.rejects(captureEvidence({...options,doc:{...doc,duration:0}}),/时长无效/);
});

test('真实ExportView保留文档图层顺序，PinBoard高倍速不提前显式条目', {
  skip: !process.env.WORKFLOW_RENDER_TEST_URL, timeout: 90_000,
}, async t => {
  const doc: WorkflowDoc = { version: 1, duration: 5, fps: 25, cards: [
    { id: 'later-bottom', kind: 'pin-board', start: 1, end: 5, params: { title: '', subtitle: '', items: '后起点下层', itemTimesMs: '0', position: 'top-right', speed: 2 } },
    { id: 'earlier-top', kind: 'pin-board', start: 0, end: 5, params: { title: '', subtitle: '', items: '上层甲|上层乙', itemTimesMs: '0,3000', position: 'top-right', offsetY: 200, speed: 2 } },
  ] };
  const evidence = await captureEvidence({ root, baseUrl: process.env.WORKFLOW_RENDER_TEST_URL!, doc, runId: 'render-layer-item-regression', revision: 1, maxSamples: 12 });
  t.after(() => { if (evidence.frames[0]) fs.rmSync(path.dirname(evidence.frames[0].path), { recursive: true, force: true }); });
  const overlapping = evidence.frames.filter(frame => frame.cardIds.includes('later-bottom') && frame.cardIds.includes('earlier-top'));
  assert.ok(overlapping.length);
  for (const frame of overlapping) assert.deepEqual(frame.cardIds, ['later-bottom', 'earlier-top']);
  const second = (frame: typeof evidence.frames[number]) => frame.regions?.some(region => region.text === '上层乙');
  assert.ok(evidence.frames.some(frame => frame.at > 3 && second(frame)));
  assert.ok(evidence.frames.filter(frame => frame.at < 3).every(frame => !second(frame)));
});

// 启动隔离的 Overlay Studio 后显式提供 URL；默认测试不会启动浏览器或模型请求。
test('真实 ExportView：内部字幕层绕过动效留空，普通文档仍整段透明',{
  skip:!process.env.WORKFLOW_RENDER_TEST_URL,
  timeout:90_000,
},async(t)=>{
  const configured = {...options,baseUrl:process.env.WORKFLOW_RENDER_TEST_URL!,maxSamples:2};
  const backgroundPath=path.join(root,'public','demo',`.workflow-test-background-${process.pid}.png`);
  fs.mkdirSync(path.dirname(backgroundPath),{recursive:true});
  fs.writeFileSync(backgroundPath,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE8sAAAAASUVORK5CYII=','base64'));
  t.after(()=>fs.rmSync(backgroundPath,{force:true}));
  const combined = await captureEvidence({...configured,background:{path:backgroundPath,kind:'image'}});
  t.after(()=>{if(combined.frames[0]) fs.rmSync(path.dirname(combined.frames[0].path),{recursive:true,force:true});});
  const ordinary = await captureEvidence({...configured,revision:2,doc:{...doc,cards:doc.cards.map(card=>({...card,params:{...card.params,keepOnMotionBlank:false}}))}});
  t.after(()=>{if(ordinary.frames[0]) fs.rmSync(path.dirname(ordinary.frames[0].path),{recursive:true,force:true});});
  assert.ok(combined.frames.some(frame=>frame.cardIds.includes('caption')));
  assert.ok(combined.frames.every(frame=>!frame.cardIds.includes('motion')));
  assert.ok(combined.frames.some(frame=>JSON.stringify(frame.regions).includes('字幕仍然可见')));
  assert.ok(ordinary.frames.every(frame=>frame.cardIds.length===0));
  assert.equal(combined.checks.find(check=>check.type==='background-composition')?.status,'checked');
  assert.equal(ordinary.checks.find(check=>check.type==='background-composition')?.status,'unavailable');
});

test('真实 ExportView：CSS 入场逐项可见，mask过渡不冒称稳定裁切，真实越界仍拦截',{
  skip:!process.env.WORKFLOW_RENDER_TEST_URL,
  timeout:90_000,
},async(t)=>{
  const motion:WorkflowDoc={version:1,duration:14.1,fps:30,theme:'dark',cards:[
    {id:'entity',kind:'entity-chips',start:.4,end:4.4,params:{position:'left',chips:'light|文字标红|强调对象\ndark|玻璃卡片|动效对象\nlight|参考视频|输入素材',note:'示例对象',stepMs:800,offsetX:0,offsetY:0}},
    {id:'entity-fast',kind:'entity-chips',start:.4,end:4.4,params:{position:'right',chips:'light|文字标红|强调对象\ndark|玻璃卡片|动效对象\nlight|参考视频|输入素材',note:'示例对象',stepMs:800,speed:2,offsetX:0,offsetY:160}},
    {id:'steps',kind:'step-timeline',start:4.6,end:7.6,params:{position:'left',title:'文件*角色*',steps:'TSX · 画面|CSS · 样式|TS · 参数',revealed:3,offsetX:0,offsetY:0}},
    {id:'quote',kind:'quote-lockup',start:7.8,end:10.8,params:{side:'right',quote:'把它变成|自己可复用的素材？',author:'',offsetX:0,offsetY:0}},
    {id:'outside',kind:'quote-lockup',start:11,end:14,params:{side:'right',quote:'真实越界|应当报告',author:'',offsetX:1100,offsetY:0}},
  ]};
  const evidence=await captureEvidence({root,baseUrl:process.env.WORKFLOW_RENDER_TEST_URL!,doc:motion,runId:'render-css-entry-regression',revision:1,maxSamples:24});
  t.after(()=>{if(evidence.frames[0])fs.rmSync(path.dirname(evidence.frames[0].path),{recursive:true,force:true});});
  const rows=(frame:typeof evidence.frames[number],cardId:string)=>(frame.regions as RenderRegion[]).filter(region=>region.cardId===cardId);
  for(const id of ['entity','steps','quote'])assert.ok(evidence.frames.some(frame=>rows(frame,id).length),id+' 在真实帧中须可见');
  const entityFrames=evidence.frames.filter(frame=>rows(frame,'entity').length);
  assert.ok(entityFrames.length>=2);
  assert.ok(rows(entityFrames[0],'entity-fast').length>rows(entityFrames[0],'entity').length,'CSS倍速必须改变真实逐项出现速度');
  assert.ok(rows(entityFrames[0],'entity').length<rows(entityFrames.at(-1)!,'entity').length,'名牌应逐项出现，不能直接跳到最终状态');
  assert.ok(rows(entityFrames.at(-1)!,'entity').some(region=>region.text==='参考视频'));
  const quoteFrames=evidence.frames.filter(frame=>rows(frame,'quote').length);
  assert.ok(quoteFrames.some(frame=>rows(frame,'quote').some(region=>region.transitioning)),'早期mask帧应标记仍在过渡');
  assert.ok(rows(quoteFrames.at(-1)!,'quote').every(region=>!region.transitioning&&!region.clipped),'正常金句的末帧应完整稳定');
  assert.ok(!evidence.issues.some(issue=>['entity','entity-fast','steps','quote'].includes(issue.cardId??'')),'正常进场和逐行mask不应被报告为稳定裁切');
  assert.ok(evidence.issues.some(issue=>issue.cardId==='outside'&&issue.type==='text-clipping'),'真正越界不能因入场豁免而消失');
});

test('真实ExportView：强调色从红变紫并向右移动，按显式口播时刻回放',{
 skip:!process.env.WORKFLOW_RENDER_TEST_URL,timeout:90000,
},async t=>{
 const doc:WorkflowDoc={version:1,duration:4,fps:30,cards:[{id:'demo-motion',kind:'blur-text',start:0,end:4,params:{text:'文字*标红*',accent:'alert',position:'center',glass:'dark',glassAlpha:.6,motionStates:JSON.stringify([{atMs:0,accentColor:'#ff0000'},{atMs:1000,durationMs:400,accentColor:'#9900ff'},{atMs:2000,durationMs:400,offsetX:140}])}}]};
 const result=await captureEvidence({root,baseUrl:process.env.WORKFLOW_RENDER_TEST_URL!,doc,runId:'render-motion-state-regression',revision:1,maxSamples:8});
 t.after(()=>{if(result.frames[0])fs.rmSync(path.dirname(result.frames[0].path),{recursive:true,force:true});});
 const region=(at:number)=>result.frames.find(frame=>Math.abs(frame.at-at)<.2)?.regions?.find((r:any)=>r.text==='标红') as {x:number;color?:string}|undefined;
 const first=region(.667),purple=region(1.583),moved=region(2.583);
 assert.ok(first&&purple&&moved,'需要颜色和位置前后真实帧');
 assert.equal(first.color,'rgb(255, 0, 0)');assert.equal(purple.color,'rgb(153, 0, 255)');
 assert.ok(Math.abs((moved.x-first.x)-140)<3,'实际右移应为140px');
 assert.ok(!result.issues.some(issue=>issue.type==='text-clipping'));
});
