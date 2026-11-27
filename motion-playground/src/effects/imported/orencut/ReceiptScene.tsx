// Adapted from OrenCut Motion10 (MIT), src/scenes/04/full/c/settlement.tsx
// and stage.tsx. Original curve, initial/final receipt positions, staggered
// conclusion and summary timing are retained; narration/episode data is not.
import type {EffectDef, EffectProps} from '../../types';
import {colorParam, importedStyle, numberParam, stringParam, useImportedAssets, useImportedTime, type ImportedParams} from '../runtime';

export interface ReceiptItem {title: string; note: string; amount: number}
export function parseReceiptRows(value: unknown): ReceiptItem[] {
  return stringParam(value).split('\n').flatMap(line => {
    const [title,note,raw] = line.split('|').map(v=>v.trim());
    if (!title || !raw || raw.length>18) return [];
    const amount=Number(raw);
    return Number.isFinite(amount) && amount>=0 ? [{title,note:note??'',amount}] : [];
  }).slice(0,6);
}
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const settle=(f:number,a:number,b:number)=>1-Math.pow(1-clamp((f-a)/(b-a)),3);
function at(f:number,knots:ReadonlyArray<readonly [number,number]>){
  let [pf,pv]=knots[0];if(f<=pf)return pv;
  for(const [nf,nv] of knots.slice(1)){if(f<=nf)return lerp(pv,nv,clamp((f-pf)/(nf-pf)));pf=nf;pv=nv;}return pv;
}
const travelKnots=[[5050,0],[5052,.04],[5055,.22],[5058,.53],[5059,.689],[5061,.79],[5064,.90],[5067,.967],[5071,.995],[5074,1]] as const;
export function receiptFrame(time:number,duration:number,itemCount:number){
  const f=4960+Math.min(279,Math.max(0,time/Math.max(.1,duration)*280));
  const starts=Array.from({length:itemCount},(_,i)=>4962+(itemCount===1?0:i/(itemCount-1)*40));
  return {f,travel:at(f,travelKnots),reveal:starts.map(start=>settle(f,start,start+8)),eyebrow:settle(f,5055,5072),headline:settle(f,5122,5142),stamp:settle(f,5126,5135),summary:at(f,[[5163,0],[5164,.23],[5166,.75],[5169,.93],[5175,1]]),tail:settle(f,5213,5225)};
}
function fit(text:string,maxWidth:number,size:number){
  const units=[...text].reduce((n,c)=>n+(c.charCodeAt(0)>255?1:.56),0);
  return Math.max(16,Math.min(size,maxWidth/Math.max(1,units)));
}
function format(value:number,decimals:number){return value.toLocaleString('en-US',{minimumFractionDigits:decimals,maximumFractionDigits:decimals});}

export function ReceiptFrame({params,time,duration}:{params:ImportedParams;time:number;duration:number}){
  const rows=parseReceiptRows(params.rows),state=receiptFrame(time,duration,rows.length);
  const currency=stringParam(params.currency,'¥').slice(0,8),decimals=Math.round(numberParam(params.decimals,1,0,3));
  const fullTotal=rows.reduce((sum,r)=>sum+r.amount,0),shownTotal=rows.reduce((sum,r,i)=>sum+r.amount*state.reveal[i],0);
  const title=stringParam(params.title),subtitle=stringParam(params.subtitle),conclusion=stringParam(params.conclusion),summary=stringParam(params.summary),source=stringParam(params.source);
  const accent=colorParam(params.accentColor,'#8554e8'),paper=colorParam(params.paperColor,'#ffffff'),background=colorParam(params.backgroundColor,'#fbfbfb');
  const ink=colorParam(params.textColor,'#18181a'),muted=colorParam(params.mutedColor,'#68686c'),summaryColor=colorParam(params.summaryColor,'#18181a');
  const sumText=currency+format(fullTotal,decimals),displayTotal=currency+format(shownTotal,decimals);
  const rowHeight=Math.min(126,506/Math.max(1,rows.length)),rowGap=14,receiptX=544-440*state.travel;
  const titleSize=fit(title,720,36),captionSize=fit(subtitle,720,21),bigSize=fit(sumText,840,150),formula=rows.map(row=>format(row.amount,decimals)).join(' + ')+` = ${sumText}`;
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="100%" height="100%" data-orencut-receipt data-frame={state.f} data-total={fullTotal} style={{display:'block',fontFamily:`${stringParam(params.fontFamily,'PingFang SC')},system-ui,sans-serif`}}>
    {params.showBackground!==false&&<rect width={1920} height={1080} fill={background}/>}
    <g data-receipt style={{filter:'drop-shadow(0 12px 22px #0003)'}} transform={`translate(${receiptX} 124)`}>
      <rect width={831} height={807} rx={26} fill={paper}/>
      <text x={47} y={78} fontSize={titleSize} fontWeight={900} fill={ink}>{title}</text>
      <text x={47} y={111} fontSize={captionSize} fontWeight={600} fill={muted}>{subtitle}</text>
      <path d="M47 138 H785 M47 668 H785" stroke="#cacacd" strokeWidth={1.4} strokeDasharray="5 4"/>
      {rows.map((row,i)=>{const reveal=state.reveal[i];return <g key={i} opacity={reveal} transform={`translate(47 ${158+i*rowHeight+21*(1-reveal)})`}>
        <rect width={738} height={Math.max(40,rowHeight-rowGap)} rx={Math.min(20,rowHeight*.18)} fill={ink} opacity={.045}/>
        <text x={22} y={rowHeight*.5} fontSize={Math.min(22,rowHeight*.22)} fontWeight={700} fill={accent}>{String(i+1).padStart(2,'0')}</text>
        <text x={67} y={rowHeight*.39} fontSize={fit(row.title,440,Math.min(32,rowHeight*.31))} fontWeight={850} fill={ink}>{row.title}</text>
        <text x={67} y={rowHeight*.66} fontSize={fit(row.note,440,Math.min(21,rowHeight*.22))} fontWeight={500} fill={muted}>{row.note}</text>
        <text x={717} y={rowHeight*.55} fontSize={fit(currency+format(row.amount,decimals),200,Math.min(43,rowHeight*.38))} textAnchor="end" fontWeight={800} fill={ink}>{currency+format(row.amount,decimals)}</text>
      </g>;})}
      <text x={47} y={750} fontSize={29} fontWeight={800} fill={muted}>项目合计</text>
      <text x={786} y={750} fontSize={fit(displayTotal,520,65)} fontWeight={900} fill={accent} textAnchor="end">{displayTotal}</text>
      {state.stamp>0&&<g opacity={state.stamp} transform={`translate(766 ${70-17*(1-state.stamp)}) scale(${.73+.27*state.stamp})`}><circle r={42} fill={summaryColor}/><path d="M-16 1 L-4 12 L17 -13" stroke="#fff" strokeWidth={7} fill="none" strokeLinecap="round" strokeLinejoin="round"/></g>}
    </g>
    {state.eyebrow>0&&<g opacity={state.eyebrow} transform={`translate(${34*(1-state.eyebrow)} 0)`}><text x={985} y={194} fontSize={fit(conclusion,850,41)} fontWeight={800} fill={muted}>{conclusion}</text></g>}
    {state.headline>0&&<g aria-label={sumText} opacity={state.headline}><text x={985} y={372-110*(1-state.headline)} fontSize={bigSize} fontWeight={900} fill={accent}>{sumText}</text><text x={985} y={443} fontSize={fit(formula,846,23)} fontWeight={600} fill={muted}>{formula}</text></g>}
    {state.summary>0&&<g opacity={state.summary} transform={`translate(985 ${494+40*(1-state.summary)})`} style={{filter:'drop-shadow(0 12px 20px #0003)'}}>
      <rect width={846} height={258} rx={26} fill={summaryColor}/><text x={43} y={63} fontSize={fit(summary,760,28)} fontWeight={750} fill="#c7c7cd">{summary}</text>
      <text x={43} y={138} fontSize={fit(sumText,760,64)} fontWeight={900} fill="#fff">{sumText}</text>
      {state.tail>0&&<g opacity={state.tail} transform={`translate(0 ${12*(1-state.tail)})`}><path d="M43 165 H804" stroke="#ffffff" strokeOpacity={.18} strokeWidth={1.5}/><text x={43} y={214} fontSize={fit(source,760,27)} fontWeight={600} fill="#d6d6dd">{source}</text></g>}
    </g>}
  </svg>;
}

function OrenCutReceipt({params,playToken}:EffectProps<ImportedParams>){
  const p={...orencutReceiptDef.defaults,...params};
  const start=params.__start,end=params.__end;
  const duration=typeof start==='number'&&typeof end==='number'&&end>start?end-start:numberParam(p.duration,9.33,1,120);
  const time=useImportedTime(p,playToken),assets=useImportedAssets([],'orencut',stringParam(p.fontFamily,'PingFang SC'));
  const lines=stringParam(p.rows).split('\n').filter(line=>line.trim()).length;
  const invalid=lines===0||lines>6||parseReceiptRows(p.rows).length!==lines;
  const error=invalid?'账单需要1–6项，每行填写项目|说明|非负数值。':assets.error;
  return <div className="hud orencut-receipt" style={importedStyle(p)} data-motion-ready={assets.ready&&!error} data-motion-error={error||undefined}>{error?<div role="alert" style={{position:'absolute',left:100,top:100,padding:24,background:'#252529',color:'#fff',fontSize:32,borderRadius:12}}>{error}</div>:<ReceiptFrame params={p} time={time} duration={duration}/>}</div>;
}

export const orencutReceiptDef: EffectDef<ImportedParams> = {
  id: "orencut-receipt",
  name: "OrenCut · 账单与结论",
  description: "连续全画面场景 · 逐项列账、累计数值、账单左移与总结揭示 · 可编辑项目及外观",
  selfPosition:true,
  tags:['逐条落位','滚动计数','取景重构'],
  defaults:{
    title:'AI 资讯单期制作预算',subtitle:'示例数据 · 请用本期真实费用替换',rows:'热点检索与筛选|抓取 / 去重 / 整理来源|1.8\n脚本整理与核对|口播稿 / 事实核对|2.4\n动效与素材制作|证据卡 / 动画片段|3.2\n渲染与文件存储|导出 / 归档|1.1',
    currency:'¥',decimals:1,conclusion:'本期视频的总制作预算',summary:'预算项目合计',source:'演示数据 · 非实际支出',duration:9.33,
    showBackground:true,backgroundColor:'#fbfbfb',paperColor:'#ffffff',textColor:'#18181a',mutedColor:'#68686c',accentColor:'#8554e8',summaryColor:'#18181a',fontFamily:'PingFang SC',localScale:1,offsetX:0,offsetY:0,
  },
  controls:[
    {key:"title",label:"账单标题",type:'text'}, {key:"subtitle",label:"账单说明",type:'text'},
    {key:"rows",label:"账单项目（最多6项）",type:'textarea',rows:5,help:'每行 项目|说明|非负数值。金额自动累加；只填写真实费用或注明是示例。',rowEditor:{itemLabel:'项目',defaultRow:['新项目','说明','0'],fields:[{label:'项目',type:'text'},{label:'说明',type:'text'},{label:'数值',type:'number',min:0,step:.1}]}},
    {key:"currency",label:"单位前缀",type:'text'}, {key:"decimals",label:"小数位",type:'range',min:0,max:3,step:1},
    {key:"conclusion",label:"右侧结论标题",type:'text'}, {key:"summary",label:"总结卡标题",type:'text'}, {key:"source",label:"口径 / 来源说明",type:'text'},
    {key:"duration",label:"场景时长",type:'range',min:4,max:30,step:.1,unit:'s'},
    {key:"showBackground",label:"使用全屏背景",type:'toggle'}, {key:"backgroundColor",label:"背景色",type:'color'},
    {key:"paperColor",label:"账单色",type:'color'}, {key:"textColor",label:"主文字",type:'color'}, {key:"mutedColor",label:"次要文字",type:'color'}, {key:"accentColor",label:"强调色",type:'color'}, {key:"summaryColor",label:"总结卡底色",type:'color'},
    {key:"localScale",label:"整体缩放",type:'range',min:.4,max:1.2,step:.05},{key:"offsetX",label:"水平位置",type:'range',min:-960,max:960,step:1},{key:"offsetY",label:"垂直位置",type:'range',min:-540,max:540,step:1},
  ],
  capability:{visualFamily:'orencut-receipt',relations:['enumeration','comparison'],description:'完整账单叙事场景。先按项出现和累计，整张账单左移，再显示自动合计和总结卡。适合有可相加、同单位的多个真实数值的论点，可填1–6项。',contentKeys:['title','subtitle','rows','currency','decimals','conclusion','summary','source'],timingKeys:['duration'],itemListKey:'rows',usageExamples:[{label:'费用分项合计（示例）',sourceExample:'四项成本分别为1.8、2.4、3.2和1.1元。',expression:'逐项揭示相同单位的成本并自动合计，不使用不同单位或不可相加的指标。',parameterOverrides:{rows:'项目A|示例|1.8\n项目B|示例|2.4\n项目C|示例|3.2\n项目D|示例|1.1',source:'示例数据 · 非实际支出'}}],limits:['只用于同单位、可合法相加的非负数值，禁止把不同模型跑分或单价相加。','rows每行填项目|说明|非负数值，最多6项；可增减和重排，合计自动计算。','默认全屏，适合B-roll或独占画面；需要叠加到口播时可关闭全屏背景，但仍应避免遮挡人物。','默认数字仅为示例，必须替换或保留示例标注。']},
  Component:OrenCutReceipt,
};
