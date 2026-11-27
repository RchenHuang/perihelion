export const clamp=(v:number)=>Math.max(0,Math.min(1,v));
export const ease=(v:number)=>{const t=clamp(v);return t*t*(3-2*t)};
export const phase=(t:number,at:number,duration:number)=>ease((t-at)/Math.max(.001,duration));
export function wobbleAt(t:number,amplitude:number,rotation:number,frequency:number,perspective:number){
 const wave=t*Math.max(0,frequency)*Math.PI*2;
 return {x:amplitude*Math.sin(wave),y:amplitude*.65*Math.sin(wave*.73),rotate:rotation*Math.sin(wave*.91),rotateY:perspective*Math.sin(wave*.63),rotateX:perspective*.5*Math.cos(wave*.77)};
}
