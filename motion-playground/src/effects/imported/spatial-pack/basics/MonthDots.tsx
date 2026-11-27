import {useId} from 'react';
import type {EffectDef,EffectProps,Control} from '../../../types';
import {importedStyle,numberParam as n,stringParam as s,useImportedTime,type ImportedParams} from '../../runtime';
import {calendarDays,calendarState,phase} from './model';

export function MonthDots({params,playToken}:EffectProps<ImportedParams>){
 const p={...monthDotsDef.defaults,...params},t=useImportedTime(p,playToken),id=useId().replaceAll(':','');
 const total=calendarDays(n(p.year,2026),n(p.month,1),p.manualTotal===true,n(p.total,31));
 const days=calendarState(t,total,n(p.filled,18),n(p.dotsAt,.3),n(p.stagger,.035),n(p.dotDuration,.28));
 const cols=Math.round(n(p.columns,7,1,31)),rows=Math.ceil(total/cols),width=n(p.width,470,220,1000),height=n(p.height,600,300,950);
 const cell=Math.min((width-90)/Math.max(1,cols-1),(height-250)/Math.max(1,rows-1),n(p.dotGap,56,10,100)),radius=Math.min(n(p.dotRadius,17),cell*.38);
 const y=n(p.y,170),x=n(p.x,1330),enter=phase(t,n(p.enterAt,0),n(p.enterDuration,.45));
 const month=['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'][Math.round(n(p.month,1,1,12))-1];
 const lit=days.filter(d=>d.lit&&d.progress>.75).length;
 return <div className="hud spatial-month" style={importedStyle(p)}><svg width="1920" height="1080" viewBox="0 0 1920 1080"><defs>
  <linearGradient id={id+'glass'} x2="1" y2="1"><stop stopColor={s(p.panelColor)} stopOpacity={n(p.panelOpacity,.85)}/><stop offset="1" stopColor={s(p.panelBottom)} stopOpacity={n(p.panelOpacity,.85)}/></linearGradient>
  <filter id={id+'glow'} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5"/></filter>
 </defs><g opacity={enter} transform={`translate(${x} ${y+(1-enter)*30})`}>
 <rect width={width} height={height} rx={n(p.radius,30)} fill={`url(#${id}glass)`} stroke={s(p.borderColor)} strokeWidth="2"/>
 <text x="43" y="58" fontFamily="ui-monospace,monospace" fill={s(p.mutedColor)} fontSize={n(p.metaSize,22)} fontWeight="700" letterSpacing="3">{p.autoHeading!==false?`${month} · ${p.year}`:s(p.heading)}</text>
 <text x="42" y="125" fill={s(p.textColor)} fontSize={n(p.titleSize,53)} fontWeight="850">{s(p.title)}</text>
 {days.map((d,i)=>{const cx=45+i%cols*cell,cy=200+Math.floor(i/cols)*cell;return <g key={i} data-month-dot={i+1}><circle cx={cx} cy={cy} r={radius} fill={s(p.inactiveColor)}/>{d.lit&&<><circle cx={cx} cy={cy} r={radius+2} fill={s(p.accent)} opacity={d.progress*.6} filter={`url(#${id}glow)`}/><circle cx={cx} cy={cy} r={radius*(.6+.4*d.progress)} fill={s(p.accent)} opacity={d.progress}/></>}</g>})}
 <text x="43" y={height-38} fill={s(p.mutedColor)} fontSize={n(p.footerSize,22)} fontWeight="700" fontFamily="ui-monospace,monospace" letterSpacing="3">{p.countAlong===true?lit:Math.round(n(p.filled,18,0,total))} / {total} {s(p.unit)}</text>
 </g></svg></div>;
}
export const monthDotsDef:EffectDef<ImportedParams>={
 id: "spatial-month-dots", name: "月份点阵进度", description: "月份／天数可编辑 · 光点逐颗点亮 · 深色玻璃月历",selfPosition:true,tags:['逐条落位','玻璃虚化'],
 defaults: {year:2026,month:1,title:'这个月',autoHeading:true,heading:'MONTH / PROGRESS',manualTotal:false,total:31,filled:18,unit:'DAYS',columns:7,countAlong:false,x:1330,y:170,width:470,height:600,dotGap:56,dotRadius:17,radius:30,titleSize:53,metaSize:22,footerSize:22,accent:'#12bcc0',inactiveColor:'#3d424c',textColor:'#f9f6ee',mutedColor:'#b7b8bc',panelColor:'#333538',panelBottom:'#101416',borderColor:'#62656a',panelOpacity:.86,dotsAt:.3,stagger:.035,dotDuration:.28,enterAt:0,enterDuration:.45,duration:4},
 controls:[
 {key: "year",label: "年份",type: "text"},{key: "month",label: "月份（1–12）",type: "text"},{key: "title",label: "中文标题",type: "text"},
 {key: "filled",label: "点亮天数／数量",type: "text"},{key: "manualTotal",label: "手动指定总数",type: "toggle"},{key: "total",label: "手动总数（1–366）",type: "text"},{key: "unit",label: "底部单位",type: "text"},{key: "autoHeading",label: "自动显示英文年月",type: "toggle"},{key: "heading",label: "自定义眉题",type: "text"},{key: "countAlong",label: "底部数字随点亮累计",type: "toggle"},
 ...[['x','水平位置',0,1800,10],['y','垂直位置',0,800,10],['width','卡片宽度',220,1000,10],['height','卡片高度',300,950,10],['columns','每行光点数',1,31,1],['dotGap','光点间隔',10,100,1],['dotRadius','光点半径',3,35,1],['titleSize','标题字号',20,90,1],['metaSize','年月字号',10,40,1],['footerSize','底部字号',10,40,1],['enterDuration','卡片入场时长',0,3,.05],['dotsAt','开始点亮秒',0,60,.1],['stagger','逐点间隔秒',0,.5,.005],['dotDuration','单点显现时长',.01,2,.01],['panelOpacity','玻璃不透明度',0,1,.05]].map(([key,label,min,max,step])=>({key,label,type:'range',min,max,step})),
 ...[['accent','发光强调色'],['inactiveColor','未点亮颜色'],['textColor','标题颜色'],['mutedColor','年月和底注色'],['panelColor','玻璃上方颜色'],['panelBottom','玻璃下方颜色'],['borderColor','边框颜色']].map(([key,label])=>({key,label,type:'color'})),
 ] as Control[],Component:MonthDots,
 capability:{description: "可编辑年月和点亮数量的月份点阵；按月份自动计算天数，可改成手动总量。",relations:['metric'],contentKeys:['year','month','title','filled','total','unit'],timingKeys:['dotsAt','stagger','dotDuration','enterDuration'],limits:['年月自动计算支持闰年，手动总数最多366；默认数字为示意，真实使用填写实际天数。']},
};
