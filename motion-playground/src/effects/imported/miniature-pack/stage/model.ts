import {phase} from '../basics/model';
const num=(v:unknown,f:number)=>v!==''&&v!==undefined&&Number.isFinite(Number(v))?Number(v):f;
export function parseFrames(value:unknown){return String(value??'').split('\n').filter(l=>l.trim()).map((line,i)=>{const f=line.split('|');return{src:f[0]||'',at:Math.max(0,num(f[1],i*3)),leave:num(f[2],Infinity),x:num(f[3],280),y:num(f[4],150),width:Math.max(32,num(f[5],1360)),height:Math.max(32,num(f[6],760)),clip:Math.max(0,num(f[7],0)),rate:Math.max(.05,num(f[8],1))}})}
export function frameGeometry(time:number,at:number,leave:number,duration:number,direction:string,distance:number){
 const enter=phase(time,at,duration),exit=phase(time,leave,duration);
 const vertical=direction==='vertical';
 return {opacity:enter*(1-exit),x:vertical?0:(1-enter)*distance-exit*distance,y:vertical?(1-enter)*distance-exit*distance:0,scale:direction==='depth'?.88+.12*enter-.12*exit:1,tilt:(1-enter)*-4+exit*4};
}
export function presenterGeometry(t:number,at:number,duration:number,from:{x:number;y:number;size:number},to:{x:number;y:number;size:number}){
 const q=phase(t,at,duration);return{x:from.x+(to.x-from.x)*q,y:from.y+(to.y-from.y)*q,size:from.size+(to.size-from.size)*q,round:q*50,q};
}
