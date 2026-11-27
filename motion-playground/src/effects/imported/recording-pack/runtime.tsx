import {useContext,type ComponentType,type CSSProperties,type ReactNode} from "react";
import type {EffectProps} from "../../types";
import {useImportedTime,numberParam,type ImportedParams} from "../runtime";
import {FxSpeedContext} from "../../useAnimation";
import {FxVideo,isVideoSrc} from "../../hud/MediaImg";
export type PureFrame=ComponentType<{params:ImportedParams;time:number;renderMedia?:()=>ReactNode}>;
export function component(Frame:PureFrame, defaults:ImportedParams, assets:Record<string,string>, mediaKeys:string[]) {
 return function RecordingEffect({params,playToken}:EffectProps<ImportedParams>) {
  const time=useImportedTime(params,playToken), speed=useContext(FxSpeedContext);
  const p:ImportedParams={...defaults,...params};
  for(const key of mediaKeys)if(typeof p[key]==='string'&&assets[String(p[key])])p[key]=assets[String(p[key])];
  const videoKey=mediaKeys.find(key=>isVideoSrc(String(p[key]??'')));
  const src=videoKey?String(p[videoKey]):'';
  if(mediaKeys.includes('mediaSrc')){p.mediaMode=videoKey?'host-video':'image';p.clipStart=numberParam(p.mediaIn,0,0,3600);}
  const cardScale=Number(p.scale)||1;
  const style={position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',transformOrigin:'center',transform:`translate(${Number(p.offsetX)||0}px,${Number(p.offsetY)||0}px) scale(calc(var(--hud-scale,1) / ${cardScale}))`} as CSSProperties;
  const media=videoKey?()=> <FxVideo src={src} tStart={numberParam(params.__start,0)} clipStart={numberParam(p.mediaIn,0,0,3600)} rate={Math.max(.05,speed*numberParam(p.mediaRate,1,.1,4))} loop style={{width:'100%',height:'100%',objectFit:p.objectFit==='contain'?'contain':'cover',objectPosition:`${numberParam(p.focalX,50,0,100)}% ${numberParam(p.focalY,50,0,100)}%`,display:'block'}}/>:undefined;
  return <div className="hud recording-pack" style={style}><div style={{width:'100%',height:'100%','--hud-scale':1} as CSSProperties}>
   {mediaKeys.map(key=>typeof p[key]==='string'&&!isVideoSrc(String(p[key]))&&p[key]?<img data-motion-image key={key} src={String(p[key])} alt="" style={{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}}/>:null)}
   <Frame params={{...p,offsetX:0,offsetY:0}} time={time} renderMedia={media}/>
  </div></div>;
 };
}
