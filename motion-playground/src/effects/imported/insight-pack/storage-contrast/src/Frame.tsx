import defaults from '../params.default.json';
import {IconGlyph} from './icons';
import './style.css';
type Params=Record<string,unknown>;
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n));
const value=(p:Params,key:string,fallback:number,a=-1e6,b=1e6)=>{const n=Number(p[key]);return clamp(Number.isFinite(n)?n:fallback,a,b)};
const ease=(n:number)=>1-(1-clamp(n))**3;
const text=(v:unknown)=>String(v??'');
const fit=(s:string,size:number,width:number)=>Math.min(size,width/Math.max(1,[...s].reduce((n,ch)=>n+(/[\x00-\x7f]/.test(ch)?.56:1),0)));
function rows(v:unknown){return text(v).split('\n').filter(s=>s.trim()).slice(0,3).map(s=>{const [label='',...rest]=s.split('|');return{label,body:rest.join('|')}})}
function times(v:unknown){return text(v).split(',').map(Number)}
export function Frame({params={},time=0}:{params?:Params;time:number}){
 if(!Number.isFinite(time)||time<0)return null;
 const p:Params={...defaults,...params};
 const width=value(p,'width',660,360,1400),gap=value(p,'columnGap',40,10,150),w=(width-gap)/2,h=value(p,'rowHeight',62,40,110),rowGap=value(p,'rowGap',12,4,40);
 const left=rows(p.leftRows),right=rows(p.rightRows),leftTimes=times(p.leftTimes),rightTimes=times(p.rightTimes),duration=value(p,'enterDuration',.32,.05,3);
 const rootX=p.position==='center'?(1920-width)/2:64,rootY=p.position==='center'?410:180;
 const column=(side:'left'|'right')=>{
  const list=side==='left'?left:right,starts=side==='left'?leftTimes:rightTimes,color=text(side==='left'?p.textColor:p.accent),colX=side==='left'?0:w+gap;
  const at=value(p,side+'At',side==='left'?0:3.55,0,120),phase=ease((time-at)/duration);
  return <g key={side} transform={`translate(${colX} ${(1-phase)*18})`} opacity={phase}>
   <g transform="translate(0 12)"><IconGlyph name={text(p[side+'Icon'])} label={text(p[side+'Title'])} src={text(p[side+'IconSrc'])} color={color} size={30}/></g>
   <text x="44" y="36" fill={color} fontWeight="800" fontSize={fit(text(p[side+'Title']),value(p,'titleSize',36,18,70),w-50)}>{text(p[side+'Title'])}</text>
   {list.map((r,i)=>{
    const start=Number.isFinite(starts[i])?starts[i]:at+i*.5,show=ease((time-start)/duration),y=76+i*(h+rowGap);
    return <g key={i} data-comparison-row={`${side}-${i}`} transform={`translate(0 ${y+(1-show)*14})`} opacity={show}>
     <rect width={w} height={h} rx="10" fill={text(p.panelColor)} fillOpacity={value(p,'panelOpacity',.83,0,1)} stroke={side==='left'?text(p.borderColor):text(p.accent)} strokeOpacity={side==='left'?.75:.35}/>
     <svg x="16" y="0" width="40" height={h} overflow="hidden"><text x="0" y={h/2+9} fontSize={fit(r.label,24,40)} fill={text(p.mutedColor)} fontWeight="700">{r.label}</text></svg>
     <svg x="62" y="0" width={w-76} height={h} overflow="hidden"><text x="0" y={h/2+10} fontSize={fit(r.body,value(p,'bodySize',28,16,56),w-76)} fill={color} fontWeight="800">{r.body}</text></svg>
    </g>;
   })}
  </g>;
 };
 return <svg className="osc-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
  <g transform={`translate(${value(p,'offsetX',0,-1920,1920)} ${value(p,'offsetY',0,-1080,1080)})`}>
   <g transform={`translate(${rootX} ${rootY}) scale(${value(p,'scale',1,.1,4)})`}>
    {Boolean(p.showHeader)&&<g opacity={ease(time/duration)}>
     <rect x="-14" y="-140" width="4" height="44" rx="2" fill={text(p.accent)}/>
     <text x="0" y="-116" fontSize="26" fontWeight="800" letterSpacing="6" fill={text(p.accent)}>{text(p.kicker)}</text>
     <text x="0" y="-78" fontSize="24" fontWeight="700" fill={text(p.textColor)}>{text(p.header)}</text>
    </g>}
    {column('left')}{column('right')}
   </g>
  </g>
 </svg>;
}
