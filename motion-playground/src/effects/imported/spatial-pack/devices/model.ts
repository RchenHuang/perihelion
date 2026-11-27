import {phase} from '../basics/model';
export type DeviceRow={name:string;color:string;avatar:string;screen:string;at:number};
export function deviceRows(value:unknown):DeviceRow[]{return String(value??'').split('\n').filter(l=>l.trim()).map(l=>{const a=l.split('|');return{name:a[0]||'角色',color:/^#(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(a[1])?a[1]:'#15bfc0',avatar:a[2]||'',screen:a[3]||'',at:Math.max(0,Number(a[4])||0)};});}
export function deviceGrid(count:number,width:number,columns=0){const cols=Math.max(1,Math.min(count||1,columns>0?Math.round(columns):Math.ceil(Math.sqrt(count*1.6))));const rows=Math.ceil(count/cols);const cellWidth=width/cols;const cellHeight=Math.min(430,740/Math.max(1,rows));return{cols,rows,cellWidth,cellHeight,scale:Math.min(1,cellWidth/470,cellHeight/400)};}
export function deviceMode(time:number,mode:string,cloudAt:number,terminalAt:number,linksAt:number){return mode!=='sequence'?mode:time>=linksAt?'links':time>=terminalAt?'terminal':time>=cloudAt?'cloud':'desks';}
export function terminalLines(value:unknown,time:number,cps:number){return String(value??'').split('\n').filter(l=>l.trim()).map(l=>{const ix=l.indexOf('|');return{at:Math.max(0,Number(l.slice(0,ix))||0),text:ix<0?l:l.slice(ix+1)};}).map(l=>({...l,visible:time>=l.at,shown:Array.from(l.text).slice(0,Math.floor(Math.max(0,time-l.at)*Math.max(1,cps))).join('')}));}
export const deviceEnter=(time:number,at:number)=>phase(time,at,.5);
export function terminalViewport(value:unknown,time:number,cps:number,columns=68,maxRows=7){
 return terminalLines(value,time,cps).flatMap((l,index)=>{
  if(!l.visible)return[];
  const result:{text:string;index:number}[]=[];let text='',width=0;
  for(const ch of Array.from(l.shown)){const w=(ch.codePointAt(0)??0)>255?2:1;if(width+w>columns&&text){result.push({text,index});text='';width=0;}text+=ch;width+=w;}
  result.push({text,index});return result;
 }).slice(-maxRows);
}
