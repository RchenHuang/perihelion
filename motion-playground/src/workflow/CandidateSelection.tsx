import {Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {Canvas} from '../components/Canvas';
import {EFFECTS} from '../effects/registry';
import type {CatalogEntry} from '../overlay/editing-domain.mjs';
import {candidatePreviewDoc, type CandidateCard, type CandidateOption, type CandidatePlan, type CandidateSegment, type VisualStyle} from './candidate-domain';
import type {WorkflowCandidateRevision,WorkflowRun} from './types';
import './CandidateSelection.css';

const clock = (value:number) => `${Math.floor(value/60).toString().padStart(2,'0')}:${(value%60).toFixed(2).padStart(5,'0')}`;
const approachNames = {clear:'清晰表达', variation:'换种呈现', creative:'创意表达'};
const palette:Record<string,string> = {blue:'#589dff',teal:'#35c3cc',violet:'#a18aff',pink:'#f878b0',orange:'#ff744b',red:'#ff6565',green:'#7fd49b',yellow:'#e7c45b'};
const accentColor = (value:string) => palette[value] ?? (/^#[0-9a-f]{3,8}$/i.test(value)?value:palette.blue);

function layerContent(card:CandidateCard) {
  if('role' in card&&typeof card.role==='string'&&card.role.trim())return card.role;
  const fields=['title','term','text','quote','items','steps','lines','chips','banner','label','caption','description'];
  const pieces=fields.flatMap(key=>{
    const value=card.params[key];
    if(typeof value!=='string'||!value.trim())return [];
    const text=key==='chips'?value.split('\n').map(line=>line.split('|').slice(1).join(' · ')).join(' / '):value.replace(/\|/g,' / ').replace(/\*/g,'');
    return [text];
  });
  return pieces.join(' · ').slice(0,110)||'以实际预览为准';
}

interface CandidateBatch { id:string;label:string;options:CandidateOption[];feedback?:string }
function batchesFor(segment:CandidateSegment,revisions:WorkflowCandidateRevision[]):CandidateBatch[] {
  const generated=new Set(revisions.flatMap(revision=>revision.candidateIds??[]));
  const batches:CandidateBatch[]=[];
  const add=(id:string,label:string,options:CandidateOption[],feedback?:string)=>{
    for(let index=0;index<options.length;index+=3)batches.push({id:index?id+'-'+index:id,label:label+(options.length>3?' · '+(index/3+1):''),options:options.slice(index,index+3),feedback});
  };
  add('original','原方案',segment.candidates.filter(candidate=>!generated.has(candidate.id)));
  revisions.forEach((revision,index)=>{
    if(revision.status!=='completed')return;
    add(revision.id,`第${index+1}轮 · 按要求生成`,segment.candidates.filter(candidate=>revision.candidateIds?.includes(candidate.id)),revision.feedback);
  });
  return batches;
}

class PreviewBoundary extends Component<{children:ReactNode;onError?:()=>void}, {error:string}> {
  state = {error:''};
  static getDerivedStateFromError(error:unknown) { return {error:error instanceof Error?error.message:'动效暂时无法预览'}; }
  componentDidCatch() { this.props.onError?.(); }
  render() { return this.state.error?<div className="cs-preview-error" role="alert"><strong>这版暂时无法预览</strong><span>{this.state.error}</span><small>其他候选仍可播放和选择。</small></div>:this.props.children; }
}

export function VisualStyleSelection({options,selectedId,busy,onSelect}:{options:VisualStyle[];selectedId?:string;busy:boolean;onSelect:(id:string)=>void}) {
  return <section className="cs-styles" aria-labelledby="cs-styles-title">
    <div className="cs-section-heading"><div><span className="wf-eyebrow">01 / VISUAL DIRECTION</span><h3 id="cs-styles-title">先定整条视频的风格</h3><p>底色、文字和强调色统一；每段的布局与运动可以变化。</p></div></div>
    <div className="cs-style-grid">{options.map((style,index)=><article className={'cs-style-option'+(selectedId===style.id?' is-selected':'')} key={style.id}>
      <div className={'cs-style-poster '+style.theme} style={{'--cs-style-accent':accentColor(style.accent),'--cs-style-ink':style.inkColor || (style.theme==='light'?'#18191b':'#f4f4f4')} as React.CSSProperties} aria-label={style.name+'配色示意'}>
        <span className="cs-style-index">0{index+1}</span><div className="cs-style-glass"><small>一个文件包</small><strong>画面 · 样式 · 参数</strong><div className="cs-style-demo"><i/><i/><i/></div></div><span className="cs-style-caption">同一风格，多种表达</span>
      </div>
      <div className="cs-style-copy"><h4>{style.name}</h4><p>{style.description}</p><button className="wf-primary" disabled={busy||selectedId===style.id} onClick={()=>onSelect(style.id)}>{selectedId===style.id?'已选择':busy?'处理中…':'用这个风格生成候选 →'}</button></div>
    </article>)}</div>
  </section>;
}

interface Playback { key:string; token:number }

function CandidatePreview({plan,segment,candidate,run,playback,audioRef,busy,onPlay,onStop,onUnavailable}:{
  plan:CandidatePlan;segment:CandidateSegment;candidate:CandidateOption;run:WorkflowRun;
  playback:Playback|null;audioRef:React.RefObject<HTMLAudioElement|null>;busy:boolean;
  onPlay:()=>void;onStop:()=>void;onUnavailable:()=>void;
}) {
  const previewKey = `${segment.id}:${candidate.id}`;
  const playing = playback?.key===previewKey;
  const duration = segment.end-segment.start;
  // 展示完整内容的示意帧；点击播放时重挂真实组件，从本段起点重播。
  const posterAt = segment.end-Math.min(.4,duration*.2);
  const [now,setNow] = useState(posterAt);
  const [videoReady,setVideoReady] = useState(0);
  const [zoomError,setZoomError] = useState('');
  const frameRef=useRef<HTMLDivElement|null>(null);
  const videoRef = useRef<HTMLVideoElement|null>(null);
  const prepared = useMemo(()=>{
    try {
      const doc=candidatePreviewDoc(plan,segment.id,candidate.id,run.input);
      const missing=doc.cards.find(card=>!EFFECTS.some(effect=>effect.id===card.kind));
      if(missing)throw new Error('当前效果库未加载 '+missing.kind);
      return {doc,error:''};
    } catch(error) { return {doc:null,error:error instanceof Error?error.message:'候选资料不完整'}; }
  },[plan,segment.id,candidate.id,run.input]);
  const receiveVideo=useCallback((element:HTMLVideoElement|null)=>{videoRef.current=element;},[]);
  const stopRef=useRef(onStop);stopRef.current=onStop;
  useEffect(()=>{if(prepared.error)onUnavailable();},[prepared.error,onUnavailable]);

  useEffect(()=>{
    if(!playing){setNow(posterAt);return;}
    setNow(segment.start);
    let frame=0;
    const began=performance.now();
    const tick=()=>{
      const audio=audioRef.current;
      const elapsed=audio&&!audio.paused&&!audio.seeking&&audio.currentTime>=segment.start-.05
        ?audio.currentTime:segment.start+(performance.now()-began)/1000;
      if(elapsed>=segment.end){setNow(posterAt);stopRef.current();return;}
      setNow(Math.max(segment.start,Math.min(segment.end,elapsed)));
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return()=>cancelAnimationFrame(frame);
  },[playing,playback?.token,segment.start,segment.end,posterAt,audioRef]);

  useEffect(()=>{
    const video=videoRef.current;
    if(!video)return;
    video.muted=true;
    try{video.currentTime=playing?segment.start:posterAt;}catch{/* metadata may still be loading */}
    if(playing)void video.play().catch(()=>{});else video.pause();
    return()=>video.pause();
  },[playing,playback?.token,segment.start,posterAt,videoReady]);

  useEffect(()=>{
    const video=videoRef.current;
    if(playing&&video&&Math.abs(video.currentTime-now)>.4){try{video.currentTime=now;}catch{/* wait for metadata */}}
  },[playing,now]);

  const doc=prepared.doc;
  const background=run.input.backgroundUrl;
  const image=background&&/\.(png|jpe?g|webp)(?:\?|$)/i.test(background);
  const activeCards=doc?.cards.filter(card=>now>=card.start&&now<card.end&&!(doc.excludedRanges??[]).some(range=>now>=range.start&&now<range.end))??[];
  return <>
    <div className="cs-preview-frame" ref={frameRef}>
      {prepared.error?<div className="cs-preview-error" role="alert"><strong>无法预览</strong><span>{prepared.error}</span></div>:<PreviewBoundary key={`${previewKey}:${playing?playback?.token:'poster'}`} onError={onUnavailable}>
        <Canvas key={`${previewKey}:${playing?playback?.token:'poster'}`} effect={EFFECTS[0]} params={EFFECTS[0].defaults} playToken={playing?playback!.token:1}
          showGuides={false} showPerson={false} videoUrl={background&&!image?background:null} backgroundImageUrl={image?background:null}
          fxScale={1} overlayCards={activeCards} now={now} overlayTheme={doc?.theme} glow={doc?.glow} font={doc?.font} inkColor={doc?.inkColor} accentColor={doc?.accentColor}
          videoMuted animSpeed={playing?1:1000} videoElRef={receiveVideo} onVideoMeta={()=>setVideoReady(value=>value+1)}/>
        {!candidate.cards.length&&<span className="cs-blank-preview">保留背景 · 动效留空</span>}
      </PreviewBoundary>}
      <button className="cs-fullscreen-close" onClick={()=>void document.exitFullscreen().catch(()=>{})}>退出放大 · Esc</button>
    </div>
    <div className="cs-preview-controls"><button disabled={busy||!!prepared.error} onClick={onPlay} aria-label={`播放${candidate.label}`}>{playing?'↻ 从头重播':'▶ 播放这版'}</button>{playing&&<button onClick={onStop}>停止</button>}<button disabled={!!prepared.error} aria-label={`放大${candidate.label}`} onClick={()=>{if(frameRef.current?.requestFullscreen)void frameRef.current.requestFullscreen().catch(()=>setZoomError('当前浏览器不能放大预览。'));else setZoomError('当前浏览器不能放大预览。');}}>放大</button><span>{zoomError||(playing?clock(now-segment.start)+' / '+clock(duration):'示意帧 · 播放查看入场')}</span></div>
  </>;
}

export function CandidateSelection({run,catalog,busy,onSelect,onConfirm,onPlaybackStart,externalPlaybackToken,onRegenerate,onCancelRegeneration,requestPending}:{
  run:WorkflowRun;catalog:CatalogEntry[];busy:boolean;
  onSelect:(segmentId:string,candidateId:string,candidateRevision:number)=>void;
  onConfirm:()=>void;onPlaybackStart?:()=>void;externalPlaybackToken?:number;
  onRegenerate?:(segmentId:string,feedback:string,candidateRevision:number)=>void;
  onCancelRegeneration?:()=>void;requestPending?:boolean;
}) {
  const plan=run.candidatePlan;
  const [expanded,setExpanded]=useState<string|null>(plan?.segments.find(segment=>!segment.selectedCandidateId)?.id??plan?.segments[0]?.id??null);
  const [playback,setPlayback]=useState<Playback|null>(null);
  const [playbackError,setPlaybackError]=useState('');
  const [unavailable,setUnavailable]=useState<Set<string>>(()=>new Set());
  const [batchIds,setBatchIds]=useState<Record<string,string>>({});
  const [feedbackDrafts,setFeedbackDrafts]=useState<Record<string,string>>(()=>{
    try{const value=JSON.parse(sessionStorage.getItem('overlay-candidate-feedback:'+run.id)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter(([,draft])=>typeof draft==='string')) as Record<string,string>:{};}catch{return {};}
  });
  const completedRef=useRef(new Set((run.candidateRevisions??[]).filter(revision=>revision.status==='completed').map(revision=>revision.id)));
  const audioRef=useRef<HTMLAudioElement|null>(null);
  const tokenRef=useRef(0);
  const seekRef=useRef(0);
  const playbackRef=useRef(playback);playbackRef.current=playback;
  const selectedCount=plan?.segments.filter(segment=>!!segment.selectedCandidateId).length??0;
  const allSelected=!!plan?.segments.length&&selectedCount===plan.segments.length;
  const selectionAllowed=['awaiting_selection','ready','needs_attention','completed'].includes(run.status)||!!run.doc&&['failed','cancelled'].includes(run.status);
  const regenerationAllowed=['awaiting_selection','ready','needs_attention','completed','failed','cancelled'].includes(run.status);
  const stop=useCallback(()=>{audioRef.current?.pause();setPlayback(null);},[]);

  useEffect(()=>{stop();setPlaybackError('');},[run.id,plan?.revision,stop]);
  useEffect(()=>{stop();},[externalPlaybackToken,stop]);
  useEffect(()=>{const audio=audioRef.current;return()=>audio?.pause();},[]);
  useEffect(()=>{if(busy)stop();},[busy,stop]);
  useEffect(()=>{try{sessionStorage.setItem('overlay-candidate-feedback:'+run.id,JSON.stringify(feedbackDrafts));}catch{/* 草稿仍保留在当前页面。 */}},[run.id,feedbackDrafts]);
  useEffect(()=>{
    const additions=(run.candidateRevisions??[]).filter(revision=>revision.status==='completed'&&!completedRef.current.has(revision.id));
    if(!additions.length)return;
    additions.forEach(revision=>completedRef.current.add(revision.id));
    setBatchIds(previous=>({...previous,...Object.fromEntries(additions.map(revision=>[revision.segmentId,revision.id]))}));
    stop();
  },[run.candidateRevisions,stop]);
  const play=(segment:CandidateSegment,candidate:CandidateOption)=>{
    setPlaybackError('');onPlaybackStart?.();
    const audio=audioRef.current;
    seekRef.current=segment.start;
    if(audio){
      audio.pause();
      try{audio.currentTime=segment.start;}catch{/* apply after metadata loads */}
      void audio.play().catch(()=>setPlaybackError('口播音频暂时不能播放，动效仍可预览。可以用上方播放器核对声音。'));
    }
    setPlayback({key:`${segment.id}:${candidate.id}`,token:++tokenRef.current});
  };
  const expand=(id:string)=>{stop();setPlaybackError('');setExpanded(value=>value===id?null:id);};
  const choose=(segment:CandidateSegment,candidate:CandidateOption)=>{stop();onSelect(segment.id,candidate.id,plan!.revision);};
  if(!plan)return null;
  return <section className="cs-selection" aria-labelledby="cs-selection-title">
    <audio ref={audioRef} src={run.input.audioUrl} preload="metadata" onLoadedMetadata={()=>{const audio=audioRef.current;if(!audio)return;audio.currentTime=seekRef.current;if(playbackRef.current)void audio.play().catch(()=>setPlaybackError('音频暂时无法播放，动效仍可预览。'));}} onError={()=>setPlaybackError('口播音频无法读取，动效预览仍可使用。')}/>
    <div className="cs-section-heading"><div><span className="wf-eyebrow">02 / CHOOSE THE EXPRESSION</span><h3 id="cs-selection-title">给每段，选一种表达</h3><p>{plan.style.name} · 同一主题的相邻字幕合并比较，补充和过渡可以留空。</p>{!run.input.backgroundUrl&&<p>未导入背景，透明网格用于查看叠加动效，导出时不会出现。</p>}</div><span className="cs-count" aria-live="polite">已选 {selectedCount} / {plan.segments.length} 段</span></div>
    {playbackError&&<p className="cs-playback-error" role="status">{playbackError}</p>}
    {plan.segments.map((segment,index)=>{
      const selected=segment.candidates.find(candidate=>candidate.id===segment.selectedCandidateId);
      const open=expanded===segment.id;
      const revisions=(run.candidateRevisions??[]).filter(revision=>revision.segmentId===segment.id);
      const batches=batchesFor(segment,revisions);
      const batch=batches.find(group=>group.id===batchIds[segment.id])??batches.find(group=>group.options.some(candidate=>candidate.id===segment.selectedCandidateId))??batches[0];
      const latest=revisions.at(-1);
      const running=latest?.status==='running';
      const feedback=feedbackDrafts[segment.id]??latest?.feedback??'';
      const excluded=segment.subtitleIndices.every(index=>run.input.excludedIndices?.includes(index));
      return <article className={'cs-segment'+(selected?' is-selected':'')+(open?' is-open':'')} key={segment.id}>
        <button className="cs-segment-toggle" aria-expanded={open} aria-controls={'cs-options-'+segment.id} onClick={()=>expand(segment.id)}>
          <span className="cs-segment-number">{String(index+1).padStart(2,'0')}</span><span className="cs-segment-title"><strong>{segment.intent||segment.text}</strong><small>{clock(segment.start)} — {clock(segment.end)} · {segment.subtitleIndices.length} 句口播</small></span><span className="cs-chosen">{selected?'已选 · '+selected.label:'待选择'}</span><span aria-hidden="true">{open?'−':'＋'}</span>
        </button>
        {open&&<div className="cs-segment-body" id={'cs-options-'+segment.id}>
          <p className="cs-source"><span>口播</span>{segment.text}</p>{segment.reason&&<p className="cs-reason">{segment.reason}</p>}
          {!!segment.warnings.length&&<div className="cs-warnings">{segment.warnings.map((warning,i)=><p key={i}>{warning}</p>)}</div>}
          {!!selected&&<p className="cs-current-selection">当前已选：<strong>{selected.label}</strong> · 新备选不会自动替换这版</p>}
          {batches.length>1&&<nav className="cs-batch-tabs" aria-label={`第${index+1}段的方案批次`}>{batches.map(group=><button key={group.id} className={batch?.id===group.id?'is-active':''} aria-pressed={batch?.id===group.id} onClick={()=>{stop();setBatchIds(previous=>({...previous,[segment.id]:group.id}));}}>{group.label}{group.options.some(candidate=>candidate.id===segment.selectedCandidateId)&&<span>已选在此</span>}</button>)}</nav>}
          {batch?.feedback&&<p className="cs-batch-feedback"><span>本轮要求</span>{batch.feedback}</p>}
          <div className="cs-candidate-grid">{(batch?.options??[]).map(candidate=>{
            const chosen=candidate.id===segment.selectedCandidateId;
            const effectNames=candidate.cards.map(card=>catalog.find(effect=>effect.id===card.kind)?.name??card.kind);
            return <article className={'cs-option'+(chosen?' is-chosen':'')} key={candidate.id}>
              <header><span className="wf-eyebrow">{approachNames[candidate.approach]}</span>{candidate.id===segment.recommendedCandidateId&&!chosen&&<small>推荐</small>}{chosen&&<small>已选</small>}<h4>{candidate.label}</h4><span className="cs-composition-label">{candidate.cards.length>1?`组合 ${candidate.cards.length} 层`:candidate.cards.length?'单卡':'动效留空'}</span></header>
              <CandidatePreview plan={plan} segment={segment} candidate={candidate} run={run} playback={playback} audioRef={audioRef} busy={busy} onPlay={()=>play(segment,candidate)} onStop={stop} onUnavailable={()=>setUnavailable(previous=>{const key=segment.id+':'+candidate.id;if(previous.has(key))return previous;return new Set([...previous,key]);})}/>
              <div className="cs-option-copy"><p>{candidate.expression}</p><small className="cs-effect-list">{effectNames.length?effectNames.join(' ＋ '):'动效留空'}</small>{candidate.timingNote&&<p className="cs-timing-note">{candidate.timingNote}</p>}
                {!!candidate.cards.length&&<details className="cs-layer-details" open={candidate.cards.length>1}><summary>{candidate.cards.length>1?'每层的内容与出现时间':'内容与出现时间'}</summary><ol>{candidate.cards.map((card,layer)=><li key={card.id}><div><strong>第{layer+1}层 · {effectNames[layer]}</strong><span>{clock(card.start)} — {clock(card.end)}</span></div><p>{layerContent(card)}</p></li>)}</ol></details>}
                {!!candidate.coverage?.length&&<div className="cs-coverage"><span>这版如何回应要求</span><ul>{candidate.coverage.map((item,index)=><li className={item.covered?'is-covered':'is-missing'} key={index}><strong>{item.covered?'已安排':'仍未演示'} · {item.label}</strong><p>{item.detail}</p></li>)}</ul><small>完整审片在选定之后。</small></div>}
                <button className={chosen?'cs-chosen-button':'wf-primary'} disabled={busy||!selectionAllowed||chosen||unavailable.has(segment.id+':'+candidate.id)} onClick={()=>choose(segment,candidate)}>{chosen?'✓ 这段使用此版':busy?'正在保存…':run.status==='awaiting_approval'?'先处理换模板提案':run.doc?'把这段换成此版':'这段用这版'}</button>
              </div>
            </article>;
          })}</div>
          {onRegenerate&&<section className="cs-local-feedback" aria-labelledby={'cs-feedback-label-'+segment.id}>
            <label id={'cs-feedback-label-'+segment.id} htmlFor={'cs-feedback-'+segment.id}>这段想怎么改？</label>
            <textarea id={'cs-feedback-'+segment.id} aria-label={`第${index+1}段修改要求`} value={feedback} maxLength={4000} rows={3} onChange={event=>setFeedbackDrafts(previous=>({...previous,[segment.id]:event.target.value}))} placeholder="例如：标题保留，下方三张卡逐项出现；用玻璃卡片承载短要点，别重复完整字幕。"/>
            <div className="cs-feedback-actions"><p>{excluded?'本段已指定动效留空。':'只重做这段备选，保留整条风格、时间和当前选择。'}</p><button disabled={busy||!regenerationAllowed||excluded||!feedback.trim()} onClick={()=>{stop();onRegenerate(segment.id,feedback.trim(),plan.revision);}}>{running?'本段备选生成中…':'重新生成本段备选 →'}</button></div>
            {latest&&<div className={'cs-revision-status '+latest.status} role={latest.status==='failed'?'alert':'status'}>
              <strong>{latest.status==='running'?'正在按这段的要求生成备选':latest.status==='completed'?'新备选已保存，原选择保持不变':latest.status==='cancelled'?'本段生成已停止，原方案已保留':'本段生成未完成，原方案已保留'}</strong>
              {latest.error&&<p>{latest.error}</p>}{running&&onCancelRegeneration&&<button disabled={requestPending} onClick={onCancelRegeneration}>停止本段生成</button>}
            </div>}
            {revisions.length>1&&<details className="cs-feedback-history"><summary>本段修改记录 · {revisions.length} 轮</summary>{revisions.map((revision,round)=><div key={revision.id}><span>第{round+1}轮 · {({running:'生成中',completed:'已生成',failed:'未完成',cancelled:'已停止'})[revision.status]}</span><p>{revision.feedback}</p></div>)}</details>}
          </section>}
        </div>}
      </article>;
    })}
    {run.status==='awaiting_selection'&&<footer className="cs-confirm"><div><strong>{allSelected?'每段都选好了':'还有 '+(plan.segments.length-selectedCount)+' 段待选择'}</strong><p>选定后一起检查事实、参数和实际画面；选择不会自动启动审片。</p></div><button className="wf-primary" disabled={busy||!allSelected} onClick={()=>{stop();onConfirm();}}>{busy?'处理中…':'开始整条审片 →'}</button></footer>}
    {run.doc&&run.status!=='awaiting_selection'&&<p className="cs-after-selection">更换候选只影响这一段；保存后请重新审片，确认整条视频的效果。</p>}
  </section>;
}
