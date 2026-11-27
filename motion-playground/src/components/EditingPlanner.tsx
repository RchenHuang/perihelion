import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parseSrt, type SrtLine } from '../overlay/srt';
import type { OverlayDoc } from '../overlay/types';
import { locateSentence, normalizePlan, planToOverlay, validateSubtitles, type EditingPlan, type CatalogEntry, type PlanSegment } from '../overlay/editing-domain.mjs';
import { memoryApi } from '../memory/api';
import { RELATIONS, type MemoryState } from '../memory/types';
import './EditingPlanner.css';

interface Props { catalog: CatalogEntry[]; srt: SrtLine[] | null; videoDuration:number; overlay:OverlayDoc|null; onClose:()=>void; onMemory:()=>void; onApply:(doc:OverlayDoc,lines:SrtLine[],origin:OverlayDoc)=>void; onSeek:(t:number)=>void; }
const clock = (t:number) => `${Math.floor(t/60)}:${(t%60).toFixed(2).padStart(5,'0')}`;
const toSrt = (lines:SrtLine[]) => lines.map((l,i) => `${i+1}\n${stamp(l.start)} --> ${stamp(l.end)}\n${l.text}`).join('\n\n');
function stamp(t:number) { const n=Math.round(t*1000);return `${String(Math.floor(n/3600000)).padStart(2,'0')}:${String(Math.floor(n/60000)%60).padStart(2,'0')}:${String(Math.floor(n/1000)%60).padStart(2,'0')},${String(n%1000).padStart(3,'0')}`; }

export function EditingPlanner({catalog,srt,videoDuration,overlay,onClose,onMemory,onApply,onSeek}:Props) {
  const [name,setName]=useState(overlay?.projectName || '新一期口播');
  const [text,setText]=useState(toSrt(srt??[]));
  const [duration,setDuration]=useState(String(overlay?.duration || videoDuration || Math.max(0,...(srt??[]).map(l=>l.end))));
  const [fps,setFps]=useState(overlay?.fps??29.97);
  const [notes,setNotes]=useState('');
  const [excluded,setExcluded]=useState<number[]>([]);
  const [sentence,setSentence]=useState('');
  const [plan,setPlan]=useState<EditingPlan|null>(null);
  const [saved,setSaved]=useState<EditingPlan[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const dialog=useRef<HTMLDivElement>(null);
  const lines=plan?.subtitles??parseSrt(text);
  const load=(p:EditingPlan)=>{setPlan(p);setName(p.name);setText(toSrt(p.subtitles));setDuration(String(p.duration));setFps(p.fps);setNotes(p.notes);setExcluded(p.excludedIndices);setSelected([]);setError('');};
  useEffect(()=>{
    let alive=true;
    void Promise.all([memoryApi<MemoryState>('state'),memoryApi<{plans:EditingPlan[]}>('plans')]).then(([state,result])=>{
      if(!alive)return;
      setReady(state.profiles.some(p=>p.id===state.activeProfileId&&p.hasKey));setSaved(result.plans);
      const match=result.plans.find(p=>p.id===overlay?.projectId);if(match&&(!srt?.length||JSON.stringify(match.subtitles)===JSON.stringify(srt)))load(match);
    }).catch(e=>alive&&setError(String(e.message)));
    const prev=document.activeElement as HTMLElement|null;
    dialog.current?.focus();
    return()=>{alive=false;prev?.focus();};
  // A project is loaded once when the workspace opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  const run=async(label:string,action:()=>Promise<void>)=>{setBusy(label);setError('');setMessage('');try{await action();}catch(e){setError(e instanceof Error?e.message:'操作失败');}finally{setBusy('');}};
  const edit=(id:string,patch:Partial<PlanSegment>)=>setPlan(p=>p?{...p,segments:p.segments.map(s=>s.id===id?{...s,...patch,choiceSource:'user'}:s)}:p);
  const setBlank=(next:number[])=>{setExcluded(next);setPlan(p=>p?{...p,excludedIndices:next}:p);};
  const generate=(manual:boolean)=>run(manual?'创建手动方案':'正在读取口播与已确认习惯…',async()=>{
    const subtitles=parseSrt(text);validateSubtitles(subtitles,Number(duration));
    const result=await memoryApi<{plan:EditingPlan}>('plan',{name,subtitles,duration:Number(duration),fps,notes,excludedIndices:excluded,catalog,manual});
    load(result.plan);setSaved(p=>[result.plan,...p]);setMessage('方案已保存。检查逐段选择后，应用到时间轴。');
  });
  const apply=()=>run('正在应用方案…',async()=>{
    if(!plan)return;
    const draft=normalizePlan(plan,{...plan,name,duration:Number(duration),fps,notes,excludedIndices:excluded},catalog);
    const {plan:result}=await memoryApi<{plan:EditingPlan}>('save-plan',{plan:draft,catalog});
    load(result);onApply(planToOverlay(result,catalog),result.subtitles,planToOverlay({...result,segments:result.originalSegments??result.segments},catalog));onClose();
  });
  const merge=()=>{
    if(!plan)return;
    const indexes=plan.segments.flatMap((s,i)=>selected.includes(s.id)?[i]:[]);
    if(indexes.length<2||indexes.some((i,p)=>p>0&&i!==indexes[p-1]+1)){setError('请选择至少两个连续段落，再合并为一个动效段落。');return;}
    const parts=indexes.map(i=>plan.segments[i]);
    const first=parts[0],last=parts.at(-1)!;
    const merged={...first,kind:null,params:{},start:first.start,end:last.end,subtitleIndices:parts.flatMap(s=>s.subtitleIndices),text:parts.map(s=>s.text).join(' '),reason:'手动合并，请选择一个适合整段的动效。',choiceSource:'user' as const};
    setPlan({...plan,segments:[...plan.segments.slice(0,indexes[0]),merged,...plan.segments.slice(indexes.at(-1)!+1)]});setSelected([]);setError('');
  };
  return createPortal(<div className="ep-backdrop"><div className="ep-workspace" role="dialog" aria-modal="true" aria-labelledby="ep-title" tabIndex={-1} ref={dialog} onKeyDown={e=>{
    e.stopPropagation();if(e.key==='Escape'&&!busy){onClose();return;}if(e.key!=='Tab')return;
    const controls=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getClientRects().length);
    const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }}>
    <header className="ep-head"><div><span>整期透明动效</span><h1 id="ep-title">从口播，排到时间轴。</h1></div><div><button disabled={!!busy} onClick={onMemory}>记忆与模型设置</button><button disabled={!!busy} onClick={onClose} aria-label="关闭口播方案">关闭 ×</button></div></header>
    <div className="ep-body"><aside className="ep-inputs"><label>本期名称<input value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>继续已有方案<select value={plan?.id??''} onChange={e=>{const p=saved.find(p=>p.id===e.target.value);if(p)load(p);}}><option value="">选择项目…</option>{saved.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="ep-upload">导入准备好的 SRT<input type="file" accept=".srt" onChange={e=>{const file=e.target.files?.[0];if(file)void run('读取字幕',async()=>{const value=await file.text();const parsed=parseSrt(value);if(!parsed.length)throw new Error('没有读到有效字幕');setText(value);setPlan(null);setExcluded([]);setName(file.name.replace(/\.srt$/i,''));setDuration(String(videoDuration||Math.max(...parsed.map(l=>l.end))));});e.target.value='';}}/></label>
      <label>字幕稿<textarea rows={7} value={text} onChange={e=>{setText(e.target.value);setPlan(null);setExcluded([]);}} placeholder="也可以在这里粘贴完整 SRT"/></label>
      <div className="ep-pair"><label>视频总时长 / 秒<input type="number" min="0.001" max="14400" step="0.001" value={duration} onChange={e=>setDuration(e.target.value)}/></label><label>视频帧率<select value={fps} onChange={e=>setFps(Number(e.target.value))}>{[23.976,24,25,29.97,30,50,59.94,60].map(n=><option key={n}>{n}</option>)}</select></label></div>
      <p className="ep-hint">从 0 秒开始，保留开头、句间和结尾的透明空段。只有 SRT 时，请核对视频总时长。</p>
      <label>本期要求<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="例如：多个要点逐项弹出，出现后保留到段落结束。"/></label>
      <label>这句不做动效<input value={sentence} onChange={e=>setSentence(e.target.value)} placeholder="粘贴一句口播原话"/></label><button disabled={!!busy||!lines.length} onClick={()=>{try{setBlank([...new Set([...excluded,...locateSentence(lines,sentence)])]);setSentence('');setError('');}catch(e){setError(String((e as Error).message));}}}>定位并留空</button>
      <details><summary>逐句留空 · 已选 {excluded.length} 句</summary><div className="ep-cues">{lines.map((l,i)=><label key={i}><input type="checkbox" checked={excluded.includes(i)} onChange={e=>setBlank(e.target.checked?[...excluded,i]:excluded.filter(n=>n!==i))}/><span><small>{clock(l.start)} — {clock(l.end)}</small>{l.text}</span></label>)}</div></details>
      <div className="ep-generate"><button className="ep-primary" disabled={!!busy||!ready} onClick={()=>void generate(false)}>根据口播生成方案</button><button disabled={!!busy} onClick={()=>void generate(true)}>先建手动方案</button></div>{!ready&&<p className="ep-hint">自动选型需要先在「记忆与模型设置」保存模型。手动方案现在就能用。</p>}
    </aside><section className="ep-plan" aria-label="口播方案"><div className="ep-plan-title"><h2>{plan?`${plan.segments.length} 段口播，逐段审阅`:'先看方案，再生成动效'}</h2>{plan&&<button disabled={!!busy||selected.length<2} onClick={merge}>合并选中段落</button>}</div>
      {!plan?<div className="ep-empty"><b>口播 → 信息关系 → 已有动效</b><p>例如「第一、第二、第三」可以合成一段要点动效，每个条目跟随对应口播出现。</p><p>生成方案时会读取你已确认的习惯。没有适合动效的句子可以留空。</p></div>:plan.segments.map((s,index)=>{
        const effect=catalog.find(e=>e.id===s.kind);const blank=s.subtitleIndices.every(i=>excluded.includes(i));
        return <article className="ep-segment" key={s.id}><div className="ep-segment-top"><label className="ep-check"><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(e.target.checked?[...selected,s.id]:selected.filter(id=>id!==s.id))}/><b>{String(index+1).padStart(2,'0')}</b></label><button className="ep-time" onClick={()=>onSeek(s.start)}>{clock(s.start)} — {clock(s.end)}</button><span>{RELATIONS[s.contentType as keyof typeof RELATIONS]??'其他'}</span></div><p className="ep-speech">{s.text}</p>
          <div className="ep-selection"><label>对应动效<select aria-label={`第 ${index+1} 段动效`} disabled={blank||!!busy} value={blank?'':s.kind??''} onChange={e=>edit(s.id,{kind:e.target.value||null,params:{},timingNote:'',memoryIds:[]})}><option value="">透明留空</option>{catalog.map(c=><option key={c.id} value={c.id}>{c.name} · {c.description}</option>)}</select></label><small>{blank?'本句已指定留空，所有动效层都会隐藏。':s.reason}</small></div>
          {!blank&&s.subtitleIndices.some(i=>excluded.includes(i))&&<p className="ep-hint">本段部分句子已指定留空；对应时间内所有动效层隐藏。</p>}{!blank&&s.timingNote&&<p className="ep-timing">{s.timingNote}</p>}{s.memoryIds.length>0&&<small className="ep-hint">参考 {s.memoryIds.length} 条已确认记忆</small>}
          {!blank&&effect&&<details><summary>内容与动效参数</summary><div className="ep-params">{effect.controls.map(c=>{const value=s.params[c.key]??effect.defaults[c.key];const change=(v:unknown)=>edit(s.id,{params:{...s.params,[c.key]:v}});return <label key={c.key}>{c.label}{c.type==='select'?<select value={String(value??'')} onChange={e=>change(e.target.value)}>{c.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:c.type==='toggle'?<input type="checkbox" checked={!!value} onChange={e=>change(e.target.checked)}/>:c.type==='textarea'?<textarea rows={c.rows??3} value={String(value??'')} onChange={e=>change(e.target.value)}/>:<input type={c.type==='range'?'number':c.type==='color'?'color':'text'} min={c.type==='range'?c.min:undefined} max={c.type==='range'?c.max:undefined} step={c.type==='range'?c.step:undefined} value={String(value??'')} onChange={e=>change(c.type==='range'?Number(e.target.value):e.target.value)}/>}</label>;})}</div></details>}
          <label className="ep-feedback">本次修改原因 / 可选<input value={s.feedback} onChange={e=>edit(s.id,{feedback:e.target.value})} placeholder="记录这次为何选它；长期习惯请在记忆页明确保存。"/></label>
        </article>;
      })}
    </section></div><footer className="ep-footer"><div aria-live="polite">{error?<p role="alert" className="ep-error">{error}</p>:<p>{busy||message||(plan?'检查条目内容、出现时间和留空句，再应用到时间轴。':'支持已有动效库；每次方案确认只作用于本期。')}</p>}</div><button className="ep-primary" disabled={!!busy||!plan} onClick={()=>void apply()}>{busy?'处理中…':'确认并应用到时间轴'}</button></footer>
  </div></div>,document.body);
}
