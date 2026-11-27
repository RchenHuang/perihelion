import {type ComponentType,type CSSProperties} from 'react';
import type {EffectProps} from '../../types';
import {useImportedTime,numberParam,type ImportedParams} from '../runtime';
export type PureFrame=ComponentType<{params:ImportedParams;time:number}>;
export function component(Frame:PureFrame,defaults:ImportedParams,mediaKeys:string[]){
 return function InsightEffect({params,playToken}:EffectProps<ImportedParams>){
  const time=useImportedTime(params,playToken),p={...defaults,...params};
  const cardScale=numberParam(p.scale,1,.1,4);
  const style={position:'absolute',inset:0,pointerEvents:'none',transformOrigin:'center',transform:`translate(${numberParam(p.offsetX,0)}px,${numberParam(p.offsetY,0)}px) scale(calc(var(--hud-scale,1) / ${cardScale}))`} as CSSProperties;
  return <div className="hud insight-pack" style={style}><div style={{width:'100%',height:'100%','--hud-scale':1} as CSSProperties}>
   {mediaKeys.map(key=>typeof p[key]==='string'&&p[key]?<img key={key} data-motion-image src={String(p[key])} alt="" style={{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}}/>:null)}
   <Frame params={{...p,offsetX:0,offsetY:0}} time={time}/>
  </div></div>;
 };
}
