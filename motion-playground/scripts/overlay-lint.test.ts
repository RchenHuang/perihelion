import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { OverlayDoc } from '../src/overlay/types';

// 使用真实组件 defaults；检查器不渲染组件，Node 只需忽略组件的样式副作用。
const styles = registerHooks({load(url,context,nextLoad){
  if (new URL(url).pathname.endsWith('.css')) return {format:'module',source:'',shortCircuit:true};
  if (/\.(?:svg|png|jpe?g|webp)$/.test(new URL(url).pathname)) return {format:'module',source:'export default ' + JSON.stringify(new URL(url).pathname) + ';',shortCircuit:true};
  return nextLoad(url,context);
}});
const { lintOverlayText } = await import('../src/overlay/lint');
styles.deregister();

const original = '它的功能包括 ＲＡＧ 知识库、Agent 记忆、搜索应用和推荐应用。';
const source = {subtitleIndices:[0],contentType:'enumeration',reason:'',choiceSource:'ai',feedback:''};
const grid = {showGrid:true,showBanner:false,showDocument:false,showEnterprise:false,gridDimAt:0};
function review(params:Record<string,unknown>,extra:Partial<OverlayDoc>={},cardExtra:Record<string,unknown>={},maxQuietGap=10,kind='vector-applications') {
  const result=lintOverlayText(JSON.stringify({version:1,duration:20,subtitles:[{start:0,end:20,text:original}],cards:[{id:'card',kind,start:0,end:20,source,params,...cardExtra}],...extra}),{maxQuietGap,warnCaptionTrack:false});
  assert.ok(result.doc,result.issues.map(i=>i.message).join('\n'));
  return result.issues;
}

test('同一段原文支持搜索应用和推荐应用，不把真实内容当占位示例',()=>{
  assert.equal(review(grid).filter(i=>i.rule==='placeholder-text').length,0);
});
test('别的段落、生成者reason、缺失或越界来源都不能为默认文案免责',()=>{
  const subtitles=[{start:0,end:10,text:'本句只讨论成本。'},{start:10,end:20,text:original}];
  const wrong=review(grid,{subtitles},{source:{...source,reason:original}}).filter(i=>i.rule==='placeholder-text');
  assert.ok(wrong.some(i=>i.message.includes('searchTitle')));
  assert.ok(wrong.some(i=>i.message.includes('recommenderTitle')));
  assert.ok(review(grid,{}, {source:undefined}).some(i=>i.rule==='placeholder-text'));
  assert.ok(review(grid,{}, {source:{...source,subtitleIndices:[999]}}).some(i=>i.rule==='placeholder-text'));
});
test('隐藏阶段的文案不报占位，未关闭且无来源的默认示例保持旧提示',()=>{
  assert.equal(review({showGrid:false,showBanner:true,showDocument:false,showEnterprise:false},{},{source:undefined}).filter(i=>i.rule==='placeholder-text').length,0);
  assert.ok(review({}, {}, {source:undefined}).some(i=>i.rule==='placeholder-text'));
  assert.equal(review(grid, {}, {source:undefined,lintOff:['placeholder-text']}).filter(i=>i.rule==='placeholder-text').length,0);
});
test('四框按实际毫秒逐项出现，stepMs 和隐藏阶段不再制造错误安静区间',()=>{
  const issues=review({...grid,itemTimesMs:'0,6000,12000,18000',stepMs:1000}, {}, {},6.1);
  assert.equal(issues.filter(i=>i.rule==='quiet-gap').length,0);
});
test('Vector 逐项时刻正确应用倍速和卡片起点',()=>{
  const issues=review({...grid,itemTimesMs:'0，6000，12000，18000',speed:2},{duration:15,subtitles:[{start:5,end:15,text:original}]},{start:5,end:15},3);
  assert.equal(issues.filter(i=>i.rule==='quiet-gap').length,0);
});
test('已关闭的四框、标语、文档和累计阶段不能掩盖真实长时间无动作',()=>{
  const countOnly=review({showGrid:false,showBanner:true,showDocument:false,showEnterprise:true,enterpriseAt:0,countMs:100}, {}, {},12).filter(i=>i.rule==='quiet-gap');
  assert.equal(countOnly.length,1);
  assert.equal(countOnly[0].at,1);
  const documentOnly=review({showGrid:false,showBanner:true,showDocument:true,showEnterprise:false,docAt:0}, {}, {},12).filter(i=>i.rule==='quiet-gap');
  assert.equal(documentOnly.length,1);
  assert.equal(documentOnly[0].at,0.6);
});
test('非法四框逐项时刻与组件一致回退默认间隔，不计作真实出现时间',()=>{
  const issues=review({...grid,itemTimesMs:'0,6000,4000,10000'},{duration:7,subtitles:[{start:0,end:7,text:original}]},{end:7},3.1).filter(i=>i.rule==='quiet-gap');
  assert.equal(issues.length,1);
  assert.equal(issues[0].at,3);
});
test('Checklist 和 PinBoard 的 itemTimesMs 覆盖默认间隔，不把毫秒当秒或随倍速改变',()=>{
  for(const kind of ['checklist','pin-board']) {
    const issues=review({items:'第一项|第二项|第三项|第四项',itemTimesMs:'0,6000,12000,18000',stepMs:100,speed:2},{},{},6.1,kind);
    assert.equal(issues.filter(i=>i.rule==='quiet-gap').length,0,kind);
  }
});

test('StepTimeline 和 BlurText 使用实际逐项毫秒，不让旧间隔掩盖或制造动作',()=>{
  for (const kind of ['step-timeline','blur-text']) {
    const content = kind === 'step-timeline' ? {steps:'TSX|CSS|TS|JSON',revealed:4} : {text:'文案|颜色|时间|位置'};
    const issues = review({...content,itemTimesMs:'0,6000,12000,18000',speed:2},{},{},6.1,kind);
    assert.equal(issues.filter(i=>i.rule==='quiet-gap').length,0,kind);
  }
});

test('非法或缺项 StepTimeline 时序整体回退 240ms，BlurText 保留旧起步和倍速',()=>{
  for (const itemTimesMs of ['0,3000,1000','0,3000']) {
    const issues = review({steps:'A|B|C',revealed:3,itemTimesMs},{duration:7,subtitles:[{start:0,end:7,text:original}]},{end:7},3.1,'step-timeline').filter(i=>i.rule==='quiet-gap');
    assert.equal(issues.length,1);
    assert.equal(issues[0].at,0.48);
  }
  const blur = review({text:'A|B|C',staggerMs:600,itemTimesMs:'',speed:2},{duration:7,subtitles:[{start:0,end:7,text:original}]},{end:7},3.1,'blur-text').filter(i=>i.rule==='quiet-gap');
  assert.equal(blur[0].at,0.7);
});

test('短驻留仅建议简化视觉，不要求改口播或无条件延长到下一段',()=>{
  const issues = review({text:'关键词'},{},{end:1.4},0,'blur-text').filter(i=>i.rule==='short-dwell');
  assert.equal(issues.length,1);
  assert.equal(issues[0].level,'warn');
  assert.match(issues[0].message,/减少文字或层数/);
  assert.match(issues[0].message,/保留口播原时间/);
});

test('长卡片仍会提示最后一项阅读时间不足，建议保留口播时点',()=>{
  const issues = review({steps:'A|B',revealed:2,itemTimesMs:'0,19000'},{},{},0,'step-timeline');
  assert.equal(issues.filter(i=>i.rule==='short-dwell').length,0);
  const last = issues.find(i=>i.rule==='item-short-dwell')!;
  assert.equal(last.level,'warn');
  assert.equal(last.at,19);
  assert.match(last.message,/保持口播时点/);
  assert.match(last.message,/本段合法范围/);
});

test('通用 motionStates 的开始和结束都是实际动作时点，不受speed重定时',()=>{
  const motionStates = JSON.stringify([
    {atMs:0,accentColor:'#ff5555'}, {atMs:6000,durationMs:500,accentColor:'#9900ff'},
    {atMs:12000,durationMs:500,offsetX:100}, {atMs:18000,durationMs:500,scale:1.2},
  ]);
  const issues = review({text:'关键词',motionStates,speed:2},{},{},6.1,'blur-text');
  assert.equal(issues.filter(i=>i.rule==='quiet-gap').length,0);
  const ending = review({text:'关键词',motionStates:JSON.stringify([{atMs:0,offsetX:100,durationMs:500}])},{},{},12,'blur-text').filter(i=>i.rule==='quiet-gap');
  assert.equal(ending[0].at,0.5);
});

test('非法 motionStates 不能伪造真实动作，lint依然提示实际静态区间',()=>{
  const motionStates = JSON.stringify([{atMs:6000,text:'假动作'},{atMs:12000,offsetX:100}]);
  const issues = review({text:'关键词',motionStates},{},{},12,'blur-text').filter(i=>i.rule==='quiet-gap');
  assert.equal(issues.length,1);
  assert.equal(issues[0].at,0.2);
});
