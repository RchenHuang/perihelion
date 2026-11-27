import {useContext,useEffect,useState} from 'react';
import type {EffectDef,EffectProps,Control} from '../../../types';
import {isVideoSrc} from '../../../hud/MediaImg';
import {FrameVideo} from '../FrameVideo';
import {FxSpeedContext} from '../../../useAnimation';
import {importedStyle,numberParam as n,stringParam as s,useImportedTime,type ImportedParams} from '../../runtime';
import {foregroundIndex,phase,titleGeometry} from './model';

export interface CutoutManifest{version:number;fps:number;count:number;duration:number;width:number;height:number;frames:string[];sourceSrc?:string;sourceStart?:number;}
export function PersonFrames({src,time,sourceSrc,start}:{src:string;time:number;sourceSrc:string;start:number}){
 const [state,setState]=useState<{src:string;data?:CutoutManifest;error?:string}>({src:''});
 useEffect(()=>{if(!src)return;const controller=new AbortController();fetch(src,{signal:controller.signal}).then(r=>{if(!r.ok)throw new Error('人物前景清单读取失败');return r.json();}).then((data:CutoutManifest)=>{if(!Array.isArray(data.frames)||!data.frames.length||!(data.fps>0))throw new Error('人物前景清单无有效帧');setState({src,data});}).catch(e=>{if(e.name!=='AbortError')setState({src,error:String(e.message)});});return()=>controller.abort();},[src]);
 if(!src)return null;
 const data=state.src===src?state.data:undefined;
 const mismatch=data&&(data.sourceSrc&&data.sourceSrc!==sourceSrc||typeof data.sourceStart==='number'&&Math.abs(data.sourceStart-start)>.02);
 const error=state.src===src?state.error||(data&&time>data.duration+1/data.fps?'人物前景片段时长不足，请延长分离时长后重新生成':undefined):undefined;
 if(error||mismatch)return <div data-motion-error={error||'素材或起播时间已改变，请重新分离人物'} style={{position:'absolute',top:980,left:70,color:'#ffb8ac',fontSize:26}}>{error||'素材已变化，请重新分离人物前景'}</div>;
 if(!data)return <div data-motion-ready="false"/>;
 return <img data-motion-image data-person-frame={foregroundIndex(time,data.fps,data.frames.length)} src={data.frames[foregroundIndex(time,data.fps,data.frames.length)]} alt="" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover'}}/>;
}
export function BehindTitle({params,playToken}:EffectProps<ImportedParams>){
 const p={...behindTitleDef.defaults,...params},elapsed=useImportedTime(p,playToken),t=typeof p.__t==='number'?elapsed:elapsed%n(p.duration,4,.1),speed=useContext(FxSpeedContext),src=s(p.videoSrc);
 const enter=phase(t,n(p.titleAt,.25),n(p.enterDuration,.5)),out=p.exitAt!==''?1-phase(t,n(p.exitAt,99),n(p.exitDuration,.3)):1;
 const style={position:'absolute' as const,inset:0,width:'100%',height:'100%',objectFit:'cover' as const};
 const titleFit=titleGeometry(s(p.text),n(p.textWidth,1800),n(p.fontSize,290),n(p.tracking,12));
 return <div className="hud spatial-behind-title" style={importedStyle(p)}>
 {src&&p.showVideo!==false&&(isVideoSrc(src)?<FrameVideo src={src} time={t} start={n(p.__start,0)} clip={n(p.mediaIn,0)} rate={speed} fps={n(p.cutoutFps,24)} style={style}/>:<img data-motion-image src={src} alt="" style={style}/>)}
 <div data-behind-title style={{position:'absolute',left:n(p.textX,960),top:n(p.textY,35),width:n(p.textWidth,1800),textAlign:'center',whiteSpace:'pre',transform:`translateX(-50%) translateY(${(1-enter)*n(p.enterDistance,25)}px) scale(${n(p.startScale,1.06)+(1-n(p.startScale,1.06))*enter})`,transformOrigin:'center top',opacity:enter*out,filter:`blur(${(1-enter)*n(p.enterBlur,15)}px)`,fontSize:titleFit.size,fontFamily:s(p.fontFamily,'"PingFang SC",sans-serif'),fontWeight:900,lineHeight:1.12,letterSpacing:titleFit.tracking,color:s(p.textColor)}}>{s(p.text)}</div>
 {src&&s(p.manifestSrc)&&<PersonFrames src={s(p.manifestSrc)} time={t} sourceSrc={src} start={n(p.mediaIn,0)}/>}
 </div>;
}
export const behindTitleDef:EffectDef<ImportedParams>={
 id: "spatial-behind-title",name: "人物身后巨字",description: "超大字虚实入场 · 工作台内分离人物前景 · 字在人后",selfPosition:true,tags:['取景重构','扫过点亮'],
 defaults: {text:'把想法放大',textColor:'#f1ebdb',fontSize:290,textX:960,textY:35,textWidth:1800,tracking:12,fontFamily:'"PingFang SC",sans-serif',titleAt:.25,enterDuration:.5,enterBlur:15,enterDistance:25,startScale:1.06,exitAt:99,exitDuration:.3,videoSrc:'',mediaIn:0,manifestSrc:'',showVideo:true,duration:4,cutoutFps:24},
 controls:[
 {key: "text",label: "巨字内容",type: "text"},{key: "videoSrc",label: "原始人物视频／图片",type: "media",accept: "video/*,image/*",noun: "人物素材",help: "先上传人物素材，设置片段起播和时长，再分离人物前景。素材和人物前景会在这一张卡里自动叠放。"},
 {key: "mediaIn",label: "素材起播秒",type: "range",min:0,max:3600,step:.1},{key: "duration",label: "片段时长（添加到时间轴前设置）",type: "range",min:.2,max:60,step:.1},
 {key: "cutoutFps",label: "人物分离帧率",type: "select",options:[{label: "12帧（快速预览）",value:'12'},{label: "24帧",value:'24'},{label: "30帧",value:'30'},{label: "60帧",value:'60'}]},
 {key: "manifestSrc",label: "人物前景",type: "person-cutout",sourceKey: "videoSrc",startKey: "mediaIn",durationKey: "duration",fpsKey: "cutoutFps"},
 {key: "showVideo",label: "导出包含原始视频背景",type: "toggle"},{key: "textColor",label: "大字颜色",type: "color"},{key: "fontFamily",label: "字体名称",type: "text"},
 ...[['fontSize','大字字号',50,600,1],['textX','大字中心横坐标',0,1920,1],['textY','大字顶部位置',0,850,1],['textWidth','大字最大宽度',300,1920,10],['tracking','字距',0,70,1],['titleAt','巨字入场秒',0,60,.05],['enterDuration','巨字显现时长',0,3,.05],['enterBlur','入场虚化像素',0,50,1],['enterDistance','入场上移距离',0,120,1],['startScale','入场初始大小',.7,1.5,.01],['exitAt','退场开始秒',0,120,.1],['exitDuration','退场时长',0,3,.05]].map(([key,label,min,max,step])=>({key,label,type:'range',min,max,step})),
 ] as Control[],Component:BehindTitle,
 capability:{description: "大字置于人物后方：在工作台内本机生成人物透明PNG序列，合成原始背景、大字、人物前景三层。",relations:['title'],contentKeys:['text','videoSrc','manifestSrc'],timingKeys:['mediaIn','titleAt','enterDuration','exitAt','duration'],limits:['人物分离当前依赖macOS Vision；先选素材并完成分离。细发丝/快速运动可能有边缘误差，需预览确认。换原片或起播时间需重做前景。生成帧率决定人像帧率，不会因提高导出帧率自动补帧。']},
};
