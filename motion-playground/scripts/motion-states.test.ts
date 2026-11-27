import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMotionStates,resolveMotionParams,motionAccentVars} from '../src/overlay/motion-states.js';
const states=JSON.stringify([{atMs:0,accentColor:'#ff0000'},{atMs:1000,durationMs:400,accentColor:'#9900ff'},{atMs:2000,durationMs:400,offsetX:140}]);
test('颜色按口播时刻变化，位置平滑移动，回拖可恢复且原参数不变',()=>{
 const p={motionStates:states,offsetX:0,offsetY:0,scale:1};const original=JSON.stringify(p);
 assert.equal(resolveMotionParams(p,900).accentColor,'#ff0000');assert.equal(resolveMotionParams(p,1400).accentColor,'#9900ff');
 assert.equal(resolveMotionParams(p,2200).offsetX,70);assert.equal(resolveMotionParams(p,2400).offsetX,140);
 assert.equal(resolveMotionParams(p,900).offsetX,0);assert.equal(JSON.stringify(p),original);
 assert.equal(motionAccentVars('#9900ff')['--hud-alert-doc'],'#9900ff');
});
test('通用动作只修改真实视觉字段，非法数值、路径、文案和乱序被拒绝',()=>{
 for(const x of [[{atMs:0,text:'伪造'}],[{atMs:0,camSrc:'https://example.com'}],[{atMs:2,offsetX:0},{atMs:1,offsetX:2}],[{atMs:0,offsetX:900}],[{atMs:0,accentColor:'url(secret)'}]])assert.throws(()=>parseMotionStates(JSON.stringify(x)));
});
test('SVG和四框颜色映射保留原数值与对象数据',()=>{
 const p={motionStates:states,rows:'A|24|0|条|#ff0000||',row1Value:90,accent:'#0000ff'};
 assert.equal(resolveMotionParams(p,1400,'vector-applications').accent,'#9900ff');
 assert.equal(resolveMotionParams(p,1400,'full-chain').row1Value,90);
 assert.equal(resolveMotionParams(p,1400,'full-chain').row1Color,'#9900ff');
 assert.equal(resolveMotionParams(p,1400,'market-evidence').rows,'A|24|0|条|#9900ff||');
});
