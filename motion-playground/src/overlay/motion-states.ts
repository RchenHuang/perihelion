/** 已有卡片的颜色、位置和大小变化；时刻按真实口播时间轴，不随动画倍速重定时。 */
export interface MotionState { atMs: number; durationMs?: number; accentColor?: string; offsetX?: number; offsetY?: number; scale?: number }
const keys = ['atMs','durationMs','accentColor','offsetX','offsetY','scale'];
export function parseMotionStates(value: unknown): MotionState[] {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string' || value.length > 6000) throw new Error('动作状态须为有限长度的JSON文字');
  let raw: unknown;try {raw=JSON.parse(value);}catch {throw new Error('动作状态JSON格式不正确');}
  if (!Array.isArray(raw) || raw.length > 32) throw new Error('动作状态最多32项');
  return raw.map((s,i) => {
    if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).some(k=>!keys.includes(k)) || !Number.isFinite(s.atMs) || s.atMs<0 || s.atMs>14400000 || i>0 && s.atMs<raw[i-1].atMs) throw new Error('动作时刻须递增且字段只包含颜色、位置和大小');
    if (s.durationMs!==undefined && (!Number.isFinite(s.durationMs) || s.durationMs<0 || s.durationMs>5000)) throw new Error('动作过渡时长应为0–5000毫秒');
    if (s.accentColor!==undefined && (typeof s.accentColor!=='string' || !/^#[\da-f]{6}$/i.test(s.accentColor))) throw new Error('动作颜色须为六位HEX');
    for (const [key,min,max] of [['offsetX',-700,700],['offsetY',-450,450],['scale',.4,3]] as const) if(s[key]!==undefined && (!Number.isFinite(s[key]) || s[key]<min || s[key]>max)) throw new Error('动作位置或大小超出范围');
    if (!['accentColor','offsetX','offsetY','scale'].some(k=>s[k]!==undefined)) throw new Error('动作状态缺少实际变化');
    return {...s} as MotionState;
  });
}
const mixColor=(a:string,b:string,p:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-p)+parseInt(b.slice(i,i+2),16)*p).toString(16).padStart(2,'0')).join('');
function directColor(params:Record<string,unknown>,kind:string) {
  const color=params.accentColor;if(typeof color!=='string'||!/^#[\da-f]{6}$/i.test(color))return params;
  if(kind==='vector-applications')return {...params,accent:color};
  if(kind==='full-chain')return {...params,topicColor:color,row1Color:color,row2Color:color,row3Color:color};
  if(kind==='market-evidence')return {...params,chartTitleColor:color,chartPositiveColor:color,rows:String(params.rows??'').split('\n').map(row=>{const values=row.split('|');if(values.length>=5)values[4]=color;return values.join('|');}).join('\n')};
  return params;
}
export function resolveMotionParams(params: Record<string,unknown>, elapsedMs:number,kind=''): Record<string,unknown> {
  let states: MotionState[];try {states=parseMotionStates(params.motionStates);}catch {return params;}
  if (!states.length) return directColor(params,kind);
  const result={...params};
  for (const state of states) {
    if (elapsedMs<state.atMs) break;
    const p=state.durationMs?Math.min(1,Math.max(0,(elapsedMs-state.atMs)/state.durationMs)):1;
    for (const key of ['offsetX','offsetY','scale'] as const) if(state[key]!==undefined){const before=Number(result[key] ?? (key==='scale'?1:0));result[key]=before+(state[key]!-before)*p;}
    if(state.accentColor!==undefined){const previous=typeof result.accentColor==='string' && /^#[\da-f]{6}$/i.test(result.accentColor)?result.accentColor:state.accentColor;result.accentColor=mixColor(previous,state.accentColor,p);}
  }
  return directColor(result,kind);
}
export function motionAccentVars(value: unknown): Record<string,string> {
  if(typeof value!=='string'||!/^#[\da-f]{6}$/i.test(value))return {};
  return Object.fromEntries(['blue','alert','orange','teal','violet','pink','lav','green'].map(name=>['--hud-'+name+'-doc',value]));
}
