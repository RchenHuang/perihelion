import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseSteps, parseBlocks, stepState} from '../src/effects/imported/case-pack/model.js';

register('data:text/javascript,' + encodeURIComponent(`export async function load(url,context,nextLoad){if(new URL(url).pathname.endsWith('.css'))return{format:'module',source:'export default {};',shortCircuit:true};return nextLoad(url,context);}`));
Reflect.set(globalThis,'React',React);
const {caseProgressDef} = await import('../src/effects/imported/case-pack/CaseProgress.js');
const {caseInfoStripDef} = await import('../src/effects/imported/case-pack/CaseInfoStrip.js');
const {caseMediaDef} = await import('../src/effects/imported/case-pack/CaseMedia.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
function render(def: typeof caseProgressDef, params: Record<string,unknown>, time: number, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider,{value:speed},React.createElement(def.Component,{params:{...def.defaults,...params,__start:100,__t:100+time},playToken:0})));
}
function states(markup: string) { return [...markup.matchAll(/data-state="([^"]+)"/g)].map(m=>m[1]); }

test('2、3、4项自动编号与时间推进；没有固定三项上限',()=>{
  for(const count of [2,3,4,12]) {
    const steps=Array.from({length:count},(_,i)=>'|'+i*2).join('\n');
    const parsed=parseSteps(steps);
    assert.equal(parsed.length,count);
    assert.equal(parsed[count-1].label,String(count).padStart(2,'0'));
    assert.deepEqual(states(render(caseProgressDef,{steps},2.5)),['done','active',...Array(count-2).fill('future')]);
  }
});
test('打勾按卡片局部时间推进，回拖后恢复原数字状态',()=>{
  const params={steps:'|0\n|3.2\n|9'};
  const first=render(caseProgressDef,params,2);
  assert.deepEqual(states(first),['active','future','future']);
  assert.deepEqual(states(render(caseProgressDef,params,3.8)),['done','active','future']);
  assert.deepEqual(states(render(caseProgressDef,params,9.8)),['done','done','active']);
  assert.equal(render(caseProgressDef,params,2),first);
  assert.deepEqual(states(render(caseProgressDef,params,2,2)),['done','active','future']);
});
test('自定义编号、空列表、手动预览和错序时间有明确结果',()=>{
  assert.equal(parseSteps('A|0\nB|5')[1].label,'B');
  assert.deepEqual(parseSteps(''),[]);
  assert.equal(stepState([],10),-1);
  assert.equal(stepState(parseSteps('|0\n|5'),1,2),1);
  assert.deepEqual(parseSteps('|0\n|5\n|2').map(s=>s.at),[0,5,5]);
  assert.deepEqual(states(render(caseProgressDef,{steps:''},4)),[]);
});
test('框与数据支持任意混排、增减、重排及独立时点',()=>{
  const blocks='metric|3|个人||none|0|accent\nbox|对话式检索|||chat|2|white\nmetric|几千个||世界观设定|none|5|white\nbox|完成|||check|7|white';
  assert.deepEqual(parseBlocks(blocks).map(b=>b.kind),['metric','box','metric','box']);
  const first=render(caseInfoStripDef,{blocks},1),later=render(caseInfoStripDef,{blocks},6);
  assert.match(first,/data-case-block="3" data-kind="metric"[^>]*opacity:0/);
  assert.match(later,/data-case-block="3" data-kind="metric"[^>]*opacity:1/);
  assert.equal(render(caseInfoStripDef,{blocks},1),first);
  const reversed=blocks.split('\n').reverse().join('\n');
  assert.match(render(caseInfoStripDef,{blocks:reversed},9),/data-case-block="1" data-kind="box"/);
  assert.doesNotMatch(render(caseInfoStripDef,{blocks:''},9),/data-case-block=/);
});
test('并列展示关闭箭头；流程仅在相邻框之间连线',()=>{
  const blocks='box|拍封面|||camera|0|white\nbox|向量检索|||search|1|white\nmetric|100|张||none|2|white';
  assert.equal((render(caseInfoStripDef,{blocks},5).match(/class="case-arrow"/g)??[]).length,1);
  assert.doesNotMatch(render(caseInfoStripDef,{blocks,showArrows:false},5),/class="case-arrow"/);
});
test('数量级保留原文、小数、加号与自定义单位，不伪造计数',()=>{
  for(const value of ['千万张','300+','3.5','1/2']) assert.ok(render(caseInfoStripDef,{blocks:`metric|${value}|份|说明|none|0|accent`},3).includes(value));
});
test('媒体清除后不回退示例；图片替换、裁切和尺寸生效',()=>{
  assert.equal(render(caseMediaDef,{mediaSrc:''},4),'');
  const markup=render(caseMediaDef,{mediaSrc:'/demo/real.png',objectFit:'cover',width:1000,height:500,mediaY:300,radius:10,focalX:70},4);
  assert.match(markup,/src="\/demo\/real.png"/);
  assert.match(markup,/left:460px;top:300px;width:1000px;height:500px;border-radius:10px/);
  assert.match(markup,/object-fit:cover;object-position:70% 50%/);
  assert.doesNotMatch(markup,/demo-case.svg/);
});
test('录屏参数接入既有视频对时接口，包含起播与卡片倍速',()=>{
  const markup=render(caseMediaDef,{mediaSrc:'/demo/real.mp4',mediaIn:2.5,mediaRate:1.5},4,2);
  assert.match(markup,/<video/);
  assert.match(markup,/data-t-start="100"/);
  assert.match(markup,/data-fx-clip="2.5"/);
  assert.match(markup,/data-fx-rate="3"/);
});
