import {useContext,type CSSProperties} from 'react';
import type {Control,EffectDef,EffectProps} from '../../../types';
import {FxSpeedContext} from '../../../useAnimation';
import {isVideoSrc} from '../../../hud/MediaImg';
import {FrameVideo} from '../../spatial-pack/FrameVideo';
import {importedStyle,numberParam as n,stringParam as s,colorParam as c,useImportedTime,type ImportedParams} from '../../runtime';
import {phase,wobbleAt} from './model';
export function MiniatureMedia({src,time,start=0,clip=0,rate=1,style}:{src:string;time:number;start?:number;clip?:number;rate?:number;style:CSSProperties}){if(!src)return null;return isVideoSrc(src)?<FrameVideo src={src} time={time} start={start} clip={clip} rate={rate} style={style}/>:<img data-motion-image src={src} alt="" style={style}/>}
export function GlassBadge({params,playToken}:EffectProps<ImportedParams>){
 const p={...miniatureGlassBadgeDef.defaults,...params},t=useImportedTime(p,playToken),enter=phase(t,n(p.enterAt,0),n(p.enterDuration,.45)),exit=1-phase(t,n(p.exitAt,99),n(p.exitDuration,.35));
 return <div className="hud miniature-glass-badge" style={importedStyle(p)}><div style={{position:'absolute',left:n(p.x,120),top:n(p.y,110),width:n(p.width,740),opacity:enter*exit,transform:`translateY(${(1-enter)*24}px) scale(${.94+.06*enter})`,transformOrigin:'left top',pointerEvents:'auto'}}>
 <div style={{display:'flex',alignItems:'center',gap:20,padding:'17px 25px 17px 17px',borderRadius:100,border:`${n(p.borderWidth,2)}px solid ${c(p.borderColor,'#f8f2e6')}`,color:c(p.textColor,'#ffffff'),background:`${c(p.glassColor,'#111419')}${Math.round(n(p.opacity,.35,0,1)*255).toString(16).padStart(2,'0')}`,backdropFilter:`blur(${n(p.blur,16)}px)`,boxShadow:'inset 0 3px 5px #ffffff60, inset 0 -3px 5px #00000050, 0 10px 24px #00000030'}}>
 {s(p.avatarSrc)&&<img data-motion-image src={s(p.avatarSrc)} alt="" style={{width:70,height:70,objectFit:'cover',borderRadius:18,border:'3px solid #ffffffcc'}}/>}
 <div style={{minWidth:0}}><div style={{fontSize:n(p.fontSize,38),fontWeight:900,lineHeight:1.2,overflowWrap:'anywhere'}}>{s(p.title)}</div><div style={{fontSize:n(p.subtitleSize,23),letterSpacing:4,color:c(p.secondaryColor,'#c4bfb7'),marginTop:5,fontWeight:750}}>{s(p.subtitle)}</div></div></div>
 {s(p.note)&&<div style={{marginTop:55,color:c(p.noteColor,'#e4e0d6'),fontSize:n(p.noteSize,32),fontWeight:700,whiteSpace:'pre-wrap'}}>{s(p.note)}</div>}
 </div></div>
}
export const miniatureGlassBadgeDef:EffectDef<ImportedParams>={
 id: "miniature-glass-badge",name: "微缩 · 透明玻璃名牌",description: "双行标题与头像胶囊 · 亮边玻璃入场 · 可替换文字与颜色",selfPosition:true,tags:['玻璃虚化'],
 defaults: {title:'我的微缩短片',subtitle:'MADE WITH IMAGINATION',note:'短片计划 · 50 秒 · 8 个镜头',avatarSrc:'/motion-imports/miniature-pack/avatar.svg',x:120,y:110,width:740,fontSize:38,subtitleSize:23,noteSize:32,textColor:'#ffffff',secondaryColor:'#c4bfb7',noteColor:'#e4e0d6',glassColor:'#111419',borderColor:'#f8f2e6',borderWidth:2,opacity:.35,blur:16,enterAt:0,enterDuration:.45,exitAt:99,exitDuration:.35,duration:5},
 controls:[
 {key: "title",label: "主标题",type: "text"},{key: "subtitle",label: "小标题",type: "text"},{key: "note",label: "下方附注",type: "textarea"},{key: "avatarSrc",label: "头像",type: "media",accept:'image/*',noun:'头像'},
 ...[['x','横坐标',-900,1900,1],['y','纵坐标',-500,1050,1],['width','宽度',200,1700,10],['fontSize','标题字号',16,90,1],['subtitleSize','小字字号',10,50,1],['noteSize','附注字号',14,70,1],['opacity','玻璃底色不透明度',0,1,.05],['blur','玻璃虚化',0,40,1],['borderWidth','亮边宽度',0,8,.5],['enterAt','开始秒',0,60,.1],['enterDuration','入场时长',.05,3,.05],['exitAt','退出秒',0,120,.1],['exitDuration','退场时长',.05,3,.05]].map(([key,label,min,max,step])=>({key,label,type:'range',min,max,step})),
 ...[['textColor','标题色'],['secondaryColor','小字色'],['noteColor','附注色'],['glassColor','玻璃底色'],['borderColor','亮边色']].map(([key,label])=>({key,label,type:'color'}))] as Control[],Component:GlassBadge,
 capability:{relations:['title'],description:'头像和双行标题的透明玻璃胶囊，附注可隐藏。',contentKeys:['title','subtitle','note','avatarSrc'],timingKeys:['enterAt','enterDuration','exitAt'],limits:['透明导出保留亮边和半透明底色。玻璃虚化需要背景在同一合成场景中；单独透明素材不能提前虚化尚未叠上的视频。']}
};
export function ImageWobble({params,playToken}:EffectProps<ImportedParams>){
 const p={...miniatureImageWobbleDef.defaults,...params},t=useImportedTime(p,playToken),speed=useContext(FxSpeedContext),a=wobbleAt(t,n(p.amplitude,9),n(p.rotation,1.4),n(p.frequency,.22),n(p.tilt,2.2)),enter=phase(t,n(p.enterAt,0),n(p.enterDuration,.5)),exit=phase(t,n(p.exitAt,99),n(p.exitDuration,.6));
 return <div className="hud miniature-image-wobble" style={importedStyle(p)}><div style={{position:'absolute',inset:0,perspective:n(p.perspective,1800)}}><div data-wobble-time={t} style={{position:'absolute',left:n(p.x,290)+a.x,top:n(p.y,190)+a.y+(1-enter)*50-exit*n(p.exitRise,700),width:n(p.width,1340),height:n(p.height,700),opacity:enter*(1-exit),transform:`rotateX(${a.rotateX}deg) rotateY(${a.rotateY}deg) rotateZ(${a.rotate}deg) scale(${.95+.05*enter})`,borderRadius:n(p.radius,24),overflow:'hidden',border:`${n(p.borderWidth,1)}px solid ${c(p.borderColor,'#d6cbb8')}`,boxShadow:'0 25px 45px #00000060',background:c(p.panelColor,'#26313d'),pointerEvents:'auto'}}><MiniatureMedia src={s(p.mediaSrc)} time={t} start={n(p.__start,0)} clip={n(p.mediaIn,0)} rate={speed} style={{width:'100%',height:'100%',objectFit:p.objectFit==='cover'?'cover':'contain'}}/></div></div></div>
}
export const miniatureImageWobbleDef:EffectDef<ImportedParams>={
 id: "miniature-image-wobble",name: "微缩 · 整图轻晃",description: "任意图片与录屏整体轻晃、浮动和透视摇摆 · 可向上撤场",selfPosition:true,tags:['3D 浮屏'],
 defaults: {mediaSrc:'/motion-imports/miniature-pack/scene.svg',mediaIn:0,objectFit:'contain',x:290,y:190,width:1340,height:700,amplitude:9,rotation:1.4,frequency:.22,tilt:2.2,perspective:1800,radius:24,borderWidth:1,borderColor:'#d6cbb8',panelColor:'#26313d',enterAt:0,enterDuration:.5,exitAt:99,exitDuration:.6,exitRise:700,duration:7},
 controls:[{key: "mediaSrc",label: "图片或录屏",type: "media",accept:'image/*,video/*',noun:'素材'},{key: "objectFit",label: "素材适配",type: "select",options:[{label:'完整显示',value:'contain'},{label:'铺满裁切',value:'cover'}]},
 ...[['mediaIn','录屏起播秒',0,3600,.1],['amplitude','浮动幅度',0,60,1],['rotation','平面摇摆角度',0,12,.1],['tilt','透视摇摆角度',0,15,.1],['frequency','每秒摆动次数',0,2,.01],['perspective','透视距离',800,6000,50],['x','左边位置',-1920,1920,1],['y','顶部位置',-1080,1080,1],['width','宽度',100,1920,10],['height','高度',100,1080,10],['radius','圆角',0,100,1],['borderWidth','边框粗细',0,12,1],['enterAt','入场秒',0,60,.1],['enterDuration','入场时长',.05,4,.05],['exitAt','撤场秒',0,120,.1],['exitDuration','撤场时长',.05,4,.05],['exitRise','向上撤场距离',0,1500,10]].map(([key,label,min,max,step])=>({key,label,type:'range',min,max,step})),{key: "borderColor",label: "边框色",type: "color"},{key: "panelColor",label: "底板色",type: "color"}] as Control[],Component:ImageWobble,
 capability:{relations:['enumeration'],description:'对整张图片或录屏做确定性轻晃、浮动与透视摇摆。',contentKeys:['mediaSrc'],timingKeys:['mediaIn','enterAt','exitAt'],limits:['不会让图片内部人物或物体自动运动；视频静音且由时间轴驱动。']}
};
