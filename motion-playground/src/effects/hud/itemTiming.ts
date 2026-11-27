import type { CSSProperties } from 'react';
import { parseItemTimes } from '../../overlay/editing-domain.mjs';

/** Timeline values, rather than delayed CSS transitions, make scrubbing and export agree. */
export function itemReveal(value:unknown,elapsedMs:number,index:number,mode:'pin'|'check'):CSSProperties|undefined {
  if (!String(value??'').trim()) return undefined;
  let times:number[];
  try { times=parseItemTimes(value); } catch { return undefined; }
  if (times[index]===undefined) return undefined;
  const u=Math.max(0,Math.min(1,(elapsedMs-times[index])/(mode==='pin'?430:480)));
  const eased=mode==='pin' ? 1+2.70158*(u-1)**3+1.70158*(u-1)**2 : 1-(1-u)**3;
  return {opacity:Math.min(1,u*2),transform:mode==='pin'?`translateY(${-16*(1-eased)}px) scale(${0.68+0.32*eased})`:`translateX(${-20*(1-eased)}px)`,transition:'none',transitionDelay:'0ms'};
}
