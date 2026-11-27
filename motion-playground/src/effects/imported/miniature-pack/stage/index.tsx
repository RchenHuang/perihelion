import {useContext} from 'react';
import type {Control,EffectDef,EffectProps} from '../../../types';
import {FxSpeedContext} from '../../../useAnimation';
import {importedStyle,numberParam as n,stringParam as s,colorParam as c,useImportedTime,type ImportedParams} from '../../runtime';
import {PersonFrames} from '../../spatial-pack/basics/BehindTitle';
import {MiniatureMedia} from '../basics';
import {phase} from '../basics/model';
import {parseFrames,frameGeometry,presenterGeometry} from './model';
export function MiniatureFrameScene({params,playToken}:EffectProps<ImportedParams>){
 const p={...miniatureFrameSceneDef.defaults,...params},t=useImportedTime(p,playToken),speed=useContext(FxSpeedContext),frames=parseFrames(p.frames),push=phase(t,n(p.pushAt,99),n(p.pushDuration,1)),zoom=1+(n(p.pushZoom,1.2)-1)*push;
 const labels=s(p.labels).split('\n').filter(l=>l.trim()).map(l=>l.split('|'));
 const pos=presenterGeometry(t,n(p.presenterMoveAt,1),n(p.presenterMoveDuration,.9),{x:n(p.presenterStartX,960),y:n(p.presenterStartY,720),size:n(p.presenterStartSize,800)},{x:n(p.presenterX,1720),y:n(p.presenterY,150),size:n(p.presenterSize,170)});
 const ink=c(p.textColor,'#15171b'),paper=c(p.paperColor,'#f4efe5'),gold=c(p.accentColor,'#ae8944');
 return <div className="hud miniature-frame-scene" style={importedStyle(p)} data-frame-scene-time={t}>
 <div style={{position:'absolute',inset:0,perspective:n(p.perspective,2200)}}>
 {frames.map((f,i)=>{const g=frameGeometry(t,f.at,f.leave,n(p.transitionDuration,.7),s(p.transition,'depth'),n(p.transitionDistance,600));return <div key={i} data-miniature-frame={i} style={{position:'absolute',left:f.x+g.x,top:f.y+g.y,width:f.width,height:f.height,opacity:g.opacity,transform:`translate(${(960-f.x-f.width/2)*(zoom-1)}px,${(540-f.y-f.height/2)*(zoom-1)}px) scale(${g.scale*zoom}) rotateY(${n(p.tiltY,-5)*(1-push)+g.tilt}deg) rotateZ(${n(p.tiltZ,-1)*(1-push)}deg)`,transformOrigin:'center',pointerEvents:'auto'}}>
 <div style={{position:'absolute',inset:0,padding:n(p.borderWidth,16),borderRadius:n(p.radius,24),background:paper,boxShadow:'0 8px 0 #b9b0a1, 0 28px 50px #00000050',overflow:'hidden'}}><MiniatureMedia src={f.src} time={Math.max(0,t-f.at)*f.rate} start={n(p.__start,0)+f.at/speed} clip={f.clip} rate={speed*f.rate} style={{width:'100%',height:'100%',objectFit:p.objectFit==='cover'?'cover':'contain',borderRadius:Math.max(0,n(p.radius,24)-n(p.borderWidth,16)),background:c(p.contentColor,'#e4dece')}}/></div>
 </div>})}
 </div>
 {labels.map(([at,end,text,x,y,kind],i)=>{const a=phase(t,n(at,0),.3)*(1-phase(t,n(end,99),.25));return <div key={i} data-drag-row-key="labels" data-drag-row-index={i} data-drag-row-x="3" data-drag-row-y="4" data-drag-factor="1" style={{position:'absolute',left:n(x,120),top:n(y,120),opacity:a,transform:`translateY(${(1-a)*18}px)`,pointerEvents:'auto',maxWidth:900,color:kind==='gold'?ink:paper,background:kind==='gold'?gold:c(p.labelColor,'#26313d'),padding:'12px 24px',borderRadius:kind==='gold'?50:16,fontWeight:850,fontSize:n(p.labelSize,34),boxShadow:'0 8px 0 #00000030',whiteSpace:'pre-wrap'}}>{text}</div>})}
 {p.showPresenter===true&&s(p.presenterSrc)&&<div data-presenter-q={pos.q} style={{position:'absolute',left:pos.x-pos.size/2,top:pos.y-pos.size/2,width:pos.size,height:pos.size,borderRadius:`${s(p.presenterMode)==='circle'?50:pos.round}%`,overflow:'hidden',pointerEvents:'auto',border:pos.q>.9?`2px solid ${paper}`:undefined}}>
 {s(p.presenterManifestSrc)?<PersonFrames src={s(p.presenterManifestSrc)} time={t} sourceSrc={s(p.presenterSrc)} start={n(p.presenterIn,0)}/>:<MiniatureMedia src={s(p.presenterSrc)} time={t} start={n(p.__start,0)} clip={n(p.presenterIn,0)} rate={speed} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}
 </div>}
 </div>
}
export const miniatureFrameSceneDef:EffectDef<ImportedParams>={
 id: "miniature-frame-scene",name: "微缩 · 画框衔接与画中画",description: "纸边图片换景、标签介绍和录屏推近 · 人物前景缩到角落头像",selfPosition:true,tags:['3D 浮屏','取景重构'],
 defaults: {
 frames:'/motion-imports/miniature-pack/scene.svg|0|3.6|350|190|1220|700|0|1\n/motion-imports/miniature-pack/views.svg|3.6||350|190|1220|700|0|1',
 labels:'.4|3.6|☼ 台灯＝太阳|710|70|gold\n1|3.6|← 书山在左|70|500|dark\n1.7|3.6|大楼在右 →|1580|500|dark\n4|99|正面 · 侧面 · 背面|640|70|gold\n5|99|唯一的红色 · 主角身份|665|900|dark',
 transition:'depth',transitionDuration:.7,transitionDistance:600,pushAt:99,pushDuration:1,pushZoom:1.2,tiltY:-5,tiltZ:-1,perspective:2200,borderWidth:16,radius:24,objectFit:'contain',paperColor:'#f4efe5',contentColor:'#e4dece',textColor:'#15171b',accentColor:'#ae8944',labelColor:'#26313d',labelSize:34,
 showPresenter:false,presenterSrc:'/motion-imports/miniature-pack/avatar.svg',presenterIn:0,presenterManifestSrc:'',presenterMode:'circle',presenterMoveAt:1,presenterMoveDuration:.9,presenterStartX:960,presenterStartY:720,presenterStartSize:800,presenterX:1720,presenterY:150,presenterSize:170,cutoutFps:24,duration:7,
 },
 controls:[
 {key: "frames",label: "画框素材（可增减与排序）",type: "textarea",rows:4,help:'每行：素材|入场秒|退场秒（空=保留）|X|Y|宽|高|视频起播秒|视频倍速。时间相对本卡开始。替换截图后内部文字随图片保留。',rowEditor:{itemLabel:'画框',defaultRow:['/motion-imports/miniature-pack/scene.svg','4','','350','190','1220','700','0','1'],fields:[{label:'图片或录屏',type:'media',accept:'image/*,video/*'},{label:'入场秒',type:'number'},{label:'退场秒',type:'number'},{label:'左边X',type:'number',min:-3840,step:1},{label:'顶部Y',type:'number',min:-2160,step:1},{label:'宽度',type:'number',min:32,step:1},{label:'高度',type:'number',min:32,step:1},{label:'视频起播秒',type:'number'},{label:'视频倍速',type:'number',min:.05,step:.05}]}},
 {key: "labels",label: "介绍标签（可直接拖动）",type: "textarea",rows:5,rowEditor:{itemLabel:'标签',defaultRow:['2','','新标签','200','400','dark'],fields:[{label:'出现秒',type:'number'},{label:'退场秒',type:'number'},{label:'文字',type:'text'},{label:'X',type:'number',min:-1920,step:1},{label:'Y',type:'number',min:-1080,step:1},{label:'样式',type:'select',options:[{label:'深色标签',value:'dark'},{label:'金色胶囊',value:'gold'}]}]}},
 {key: "transition",label: "画框衔接方式",type: "select",options:[{label:'向后淡出／新图推进',value:'depth'},{label:'向上出场／下方进入',value:'vertical'},{label:'左右接力',value:'horizontal'}]},
 {key: "objectFit",label: "画面适配",type: "select",options:[{label:'完整显示',value:'contain'},{label:'铺满裁切',value:'cover'}]},
 {key: "showPresenter",label: "显示人物画中画",type: "toggle"},{key: "presenterSrc",label: "人物图片／视频",type: "media",accept:'image/*,video/*',noun:'人物素材',help:'透明人物图片可直接用；普通视频先完成下方人物分离，才能得到人物从录屏前景缩到角落的效果。'},
 {key: "presenterMode",label: "人物样式",type: "select",options:[{label:'始终圆形',value:'circle'},{label:'透明前景逐渐缩成圆形',value:'cutout'}]},
 {key: "presenterManifestSrc",label: "分离人物前景",type: "person-cutout",sourceKey:'presenterSrc',startKey:'presenterIn',durationKey:'duration',fpsKey:'cutoutFps'},
 {key: "cutoutFps",label: "人物分离帧率",type: "select",options:[{label:'12帧',value:'12'},{label:'24帧',value:'24'},{label:'30帧',value:'30'}]},
 ...[['transitionDuration','换景时长',.05,4,.05],['transitionDistance','换景移动距离',0,1600,10],['pushAt','镜头推近秒',0,120,.1],['pushDuration','推近时长',.1,8,.1],['pushZoom','推近倍率',1,2.5,.01],['tiltY','窗口透视角度',-25,25,.5],['tiltZ','窗口倾斜',-10,10,.1],['borderWidth','纸边宽度',0,40,1],['radius','画框圆角',0,80,1],['labelSize','标签字号',14,80,1],['presenterIn','人物素材起播秒',0,3600,.1],['duration','片段时长',.2,120,.1],['presenterMoveAt','人物开始缩小秒',0,120,.1],['presenterMoveDuration','人物缩小时长',.1,5,.1],['presenterStartX','人物初始中心X',0,1920,1],['presenterStartY','人物初始中心Y',0,1080,1],['presenterStartSize','人物初始大小',100,1600,10],['presenterX','人物结束中心X',0,1920,1],['presenterY','人物结束中心Y',0,1080,1],['presenterSize','角落头像大小',50,600,5]].map(([key,label,min,max,step])=>({key,label,type:'range',min,max,step})),
 ...[['paperColor','纸边色'],['contentColor','素材留白底色'],['textColor','金牌文字色'],['accentColor','金牌色'],['labelColor','深色标签底色']].map(([key,label])=>({key,label,type:'color'}))
 ] as Control[],Component:MiniatureFrameScene,
 capability:{description:'任意数量纸框图片或录屏接力换景、可拖动标签、镜头推进与人物前景缩角落。',relations:['process'],contentKeys:['frames','labels','presenterSrc'],timingKeys:['frames','labels','pushAt','presenterMoveAt'],itemListKey:'frames',limits:['人物透明前景需先完成本机人物分离或自行提供透明素材。角色多视图需分别提供，组件不从单图生成其他视角。截图内部文字不能单独编辑。']}
};
