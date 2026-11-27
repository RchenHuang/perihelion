export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const ease = (value: number) => 1 - Math.pow(1 - clamp(value), 3);
export const phase = (time: number, at: number, duration: number) => duration <= 0 ? Number(time >= at) : ease((time - at) / duration);
export function calendarDays(year: number, month: number, manual: boolean, total: number) {
  return manual ? Math.round(clamp(total, 1, 366)) : new Date(Date.UTC(Math.round(clamp(year, 1900, 2200)), Math.round(clamp(month, 1, 12)), 0)).getUTCDate();
}
export function calendarState(time: number, total: number, filled: number, enterAt: number, stagger: number, dotDuration: number) {
  const count = Math.round(clamp(filled, 0, total));
  return Array.from({length: total}, (_, i) => ({lit: i < count, progress: i < count ? phase(time, enterAt + i * Math.max(0, stagger), dotDuration) : 0}));
}
export function foregroundIndex(time: number, fps: number, count: number) {return Math.min(Math.max(0, count - 1), Math.max(0, Math.floor(time * fps + 1e-7)));}
export function titleGeometry(text:string,width:number,size:number,tracking:number){const count=Math.max(1,Array.from(text).length);const spacing=Math.min(Math.max(0,tracking),width/count*.2);return{size:Math.min(size,width/count-spacing),tracking:spacing};}
