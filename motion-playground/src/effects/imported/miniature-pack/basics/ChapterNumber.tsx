import type {Control,EffectDef,EffectProps} from '../../../types';
import {BehindTitle,behindTitleDef} from '../../spatial-pack/basics/BehindTitle';
import {importedStyle,numberParam as n,stringParam as s,colorParam as c,useImportedTime,type ImportedParams} from '../../runtime';
import {phase} from './model';
export function MiniatureChapterNumber({params,playToken}:EffectProps<ImportedParams>){
 const p={...miniatureChapterNumberDef.defaults,...params},elapsed=useImportedTime(p,playToken),t=typeof p.__t==='number'?elapsed:elapsed%n(p.duration,3,.1),a=phase(t,n(p.labelAt,.45),.4)*(1-phase(t,n(p.exitAt,99),n(p.exitDuration,.4)));
 return <><BehindTitle params={p} playToken={playToken}/><div className="hud miniature-chapter-label" style={importedStyle(p)}><div style={{position:'absolute',left:n(p.labelX,1380),top:n(p.labelY,650),maxWidth:480,opacity:a,transform:`translateY(${(1-a)*20}px)`,pointerEvents:'auto',color:c(p.labelColor,'#f4efe5')}}><div style={{fontSize:n(p.labelSize,70),fontWeight:900,lineHeight:1.2,overflowWrap:'anywhere'}}>{s(p.sideTitle)}</div><div style={{fontSize:n(p.subtitleSize,32),fontWeight:750,marginTop:12,opacity:.8}}>{s(p.sideSubtitle)}</div></div></div></>
}
export const miniatureChapterNumberDef:EffectDef<ImportedParams>={
 id: "miniature-chapter-number",name: "微缩 · 人物身后巨大序号",description: "可改任意数字与侧标题 · 复用工作台人物分离 · 巨字虚实入场",selfPosition:true,tags:['取景重构','扫过点亮'],
 defaults: {...behindTitleDef.defaults,text:'1',fontSize:760,textX:620,textY:70,textWidth:1000,tracking:0,offsetX:0,enterDuration:.45,enterBlur:20,startScale:1.1,sideTitle:'第一步',sideSubtitle:'章节说明',labelAt:.45,labelX:1380,labelY:650,labelSize:70,subtitleSize:32,labelColor:'#f4efe5',duration:3},
 controls:[{key: "sideTitle",label: "侧边标题",type: "text"},{key: "sideSubtitle",label: "侧边副题",type: "text"},{key: "labelColor",label: "侧标题颜色",type: "color"},...behindTitleDef.controls.map(control=>control.key==='fontSize'&&control.type==='range'?{...control,max:1000}:control),
 ...[['labelAt','侧标题出现秒',0,60,.1],['labelX','侧标题X',0,2200,1],['labelY','侧标题Y',0,1080,1],['labelSize','侧标题字号',20,120,1],['subtitleSize','侧副题字号',12,70,1]].map(([key,label,min,max,step])=>({key,label,type:'range',min,max,step}))] as Control[],Component:MiniatureChapterNumber,
 capability:{relations:['title'],description:'任意章节数字与侧标题，继承本机人物透明前景分离。',contentKeys:['text','sideTitle','sideSubtitle','videoSrc','manifestSrc'],timingKeys:['titleAt','labelAt','exitAt','mediaIn'],limits:['字在人后需上传人物素材并完成本机人物分离。默认不包含原片人物；透明导出可只保留字与人物前景。']}
};
