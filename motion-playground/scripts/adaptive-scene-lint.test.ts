import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({load(url,context,nextLoad){const pathname=new URL(url).pathname;if(pathname.endsWith('.svg'))return{format:'module',source:`export default ${JSON.stringify(pathname)};`,shortCircuit:true};if(pathname.endsWith('.css'))return{format:'module',source:'export default {};',shortCircuit:true};return nextLoad(url,context);}});
const {lintOverlay}=await import('../src/overlay/lint');
const {adaptiveSceneDef}=await import('../src/effects/imported/scene-pack');
const doc=(params:Record<string,unknown>,lintOff?:string[])=>({version:1 as const,theme:'dark' as const,cards:[{id:'scene',kind:'adaptive-scene',start:0,end:12,params,lintOff}]});
test('手改场景的无效镜头和连线在导出前显示清楚的错误',()=>{
 const issues=lintOverlay(doc({...adaptiveSceneDef.defaults,shots:'1|focus|missing|.8',edges:'source|unknown|解释|1'}));
 assert.equal(issues.filter(issue=>issue.rule==='scene-parameters').length,2);
 assert.ok(issues.some(issue=>issue.rule==='scene-parameters'&&issue.message.includes('镜头')));
});
test('合法场景参数通过结构检查，用户主动忽略标记保持有效',()=>{
 assert.equal(lintOverlay(doc(adaptiveSceneDef.defaults)).filter(issue=>issue.rule==='scene-parameters').length,0);
 assert.equal(lintOverlay(doc({...adaptiveSceneDef.defaults,shots:'1|focus|missing|.8'},['scene-parameters'])).filter(issue=>issue.rule==='scene-parameters').length,0);
});
test('自动跟随与展开镜头属于真实动作，按实际卡片长度和倍速计算静态区间',()=>{
 const nodes=Array.from({length:6},(_,i)=>`s${i}|paper|步骤${i+1}|本期要点|check||0|`).join('\n');
 const params={...adaptiveSceneDef.defaults,nodes,cameraMode:'auto',layout:'vertical',duration:1,shots:'',speed:2};
 const input=doc(params);input.cards[0].end=24;
 assert.equal(lintOverlay(input).filter(issue=>issue.rule==='quiet-gap').length,0);
 assert.ok(lintOverlay({...input,cards:[{...input.cards[0],params:{...params,cameraMode:'overview'}}]}).some(issue=>issue.rule==='quiet-gap'));
});
