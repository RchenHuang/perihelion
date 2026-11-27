import {useEffect,useRef,type CSSProperties} from 'react';
import {FxVideo} from '../../hud/MediaImg';
const exporting=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('export')==='1';
export function localVideoTime(time:number,clip:number,duration:number,loop:boolean){let want=clip+Math.max(0,time);if(loop&&want>duration){const span=Math.max(.1,duration-clip);want=clip+(want-clip)%span;}return Math.max(0,Math.min(want,Math.max(0,duration-.001)));}
/** The motion clock drives video frames too: pausing/rewinding keeps mattes and footage together. */
export function FrameVideo({src,time,clip=0,rate=1,start=0,loop=false,fps,style}:{src:string;time:number;clip?:number;rate?:number;start?:number;loop?:boolean;fps?:number;style:CSSProperties}){
 const ref=useRef<HTMLVideoElement>(null);
 const sync=()=>{const v=ref.current;if(!v||!Number.isFinite(v.duration))return;v.pause();const sample=fps||60;const at=localVideoTime(Math.floor(Math.max(0,time)*sample+1e-7)/sample,clip,v.duration,loop);if(Math.abs(v.currentTime-at)>.005)v.currentTime=at;};
 useEffect(sync,[time,clip,fps,loop,src]);
 if(exporting)return <div data-fx-quantize={fps} style={{display:'contents'}}><FxVideo src={src} tStart={start} clipStart={clip} rate={rate} loop={loop} style={style}/></div>;
 return <video ref={ref} data-fx-video data-t-start={start} data-fx-clip={clip} data-fx-rate={rate} {...(loop?{'data-fx-loop':'1'}:{})} src={src} muted playsInline preload="auto" style={style} onLoadedMetadata={sync} onLoadedData={sync}/>;
}
