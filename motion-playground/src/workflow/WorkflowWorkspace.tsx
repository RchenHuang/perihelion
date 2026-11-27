import {useEffect,useRef,useState} from 'react';
import type {CatalogEntry} from '../overlay/editing-domain.mjs';
import {parseSrt,type SrtLine} from '../overlay/srt';
import {agentApi} from '../agents/api';
import {type AgentState} from '../agents/types';
import {workflowApi,uploadWorkflowMedia,audioDuration} from './api';
import type {WorkflowAction,WorkflowActionInput,WorkflowRole,WorkflowRun,WorkflowStatus} from './types';
import {CandidateSelection,VisualStyleSelection} from './CandidateSelection';
import './WorkflowWorkspace.css';

const statusNames:Record<WorkflowStatus,string> = {draft:'草稿',queued:'排队中',analyzing:'分析口播',planning:'安排动效',awaiting_style:'等待选择风格',awaiting_selection:'等待逐段选择',reviewing:'独立审片',repairing:'自动返工',awaiting_approval:'等待换模板确认',ready:'可以导出',exporting:'导出中',completed:'已完成',failed:'遇到问题',needs_attention:'需要人工复核',cancelled:'已停止'};
const roles:{id:WorkflowRole;name:string;detail:string}[] = [
  {id:'writer',name:'口播分析',detail:'识别列举、数量和对比；保留原稿'},
  {id:'storyboard',name:'分镜安排',detail:'同一主题生成候选；你逐段选定'},
  {id:'reviewer',name:'独立审片',detail:'检查内容关系和画面证据'},
  {id:'dispatcher',name:'调度返工',detail:'调整参数；换模板交给你确认'},
];
const busyStatuses = new Set<WorkflowStatus>(['queued','analyzing','planning','reviewing','repairing','exporting']);
const time = (n:number) => `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toFixed(2).padStart(5,'0')}`;
const checkNames:Record<string,string> = {'template-parameters':'模板参数','timeline-structure':'时间轴范围','semantic-facts':'原文事实与表达关系','audio-word-alignment':'逐词音频对齐','actual-render-frames':'实际画面抽帧','text-geometry':'文字越界与裁切','background-composition':'背景合成','embedded-video':'动效中的视频窗','full-temporal-review':'完整播放节奏'};
const issueNames:Record<string,string> = {semantic:'语义关系',template:'模板适配',parameter:'内容参数',timing:'出现与变化时间',layout:'画面布局','text-clipping':'文字越界','placeholder-text':'默认示例残留','incomplete-animation':'动画未播完','item-timing':'逐项出现时间','invalid-number':'数值无效','timeline-range':'时间超出范围'};
const date = (s:string) => new Date(s).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const downloadJson = (run:WorkflowRun) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(run.doc,null,2)],{type:'application/json'}));
  const a = document.createElement('a'); a.href=url;a.download=run.name+'-草稿.json';a.click();URL.revokeObjectURL(url);
};

export function WorkflowWorkspace({catalog,onApply,onMemory,onAgents,initialRunId}:{catalog:CatalogEntry[];onApply:(run:WorkflowRun)=>void;onMemory:()=>void;onAgents:(groupId?:string)=>void;initialRunId?:string}) {
  const [runs,setRuns]=useState<WorkflowRun[]>([]);
  const [selected,setSelected]=useState<string|null>(initialRunId??null);
  const [creating,setCreating]=useState(false);
  const [agentState,setAgentState]=useState<AgentState>();
  const [name,setName]=useState('');
  const [script,setScript]=useState('');
  const [notes,setNotes]=useState('');
  const [subtitles,setSubtitles]=useState<SrtLine[]>([]);
  const [srtName,setSrtName]=useState('');
  const [audio,setAudio]=useState<{url:string;name:string;duration:number}|null>(null);
  const [background,setBackground]=useState<{url:string;name:string;image:boolean}|null>(null);
  const [fps,setFps]=useState(30);
  const [excluded,setExcluded]=useState<number[]>([]);
  const [pending,setPending]=useState('');
  const [memoryPending,setMemoryPending]=useState<{id:string;revision:number;until:number}|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [detail,setDetail]=useState<'plan'|'review'|'history'>('plan');
  const [audioPlaybackToken,setAudioPlaybackToken]=useState(0);
  const narrationRef=useRef<HTMLAudioElement|null>(null);
  const run=runs.find(r=>r.id===selected);
  const busy=!!pending||!!(memoryPending&&memoryPending.id===run?.id)||!!(run&&busyStatuses.has(run.status));
  const effectName=(kind?:string|null)=>kind?catalog.find(c=>c.id===kind)?.name||kind:'留空';

  useEffect(()=>{
    let disposed=false;
    let timer:ReturnType<typeof setTimeout>;
    const refresh=async()=>{
      try {
        const result=await workflowApi<{runs:WorkflowRun[]}>('state');
        if(disposed)return;
        setRuns(previous=>{
          const latest=new Map(previous.map(item=>[item.id,item]));
          const next=result.runs.map(item=>(latest.get(item.id)?.revision??0)>item.revision?latest.get(item.id)!:item);
          return [...next,...previous.filter(item=>!next.some(found=>found.id===item.id))];
        });setLoading(false);
        setMemoryPending(wait=>wait&&(Date.now()>=wait.until||result.runs.some(r=>r.id===wait.id&&r.revision>wait.revision))?null:wait);
        setSelected(id=>id||result.runs[0]?.id||null);
      } catch(e) {if(!disposed){setError(e instanceof Error?e.message:'读取制作记录失败');setLoading(false);setMemoryPending(null);}}
      if(!disposed)timer=setTimeout(refresh,2000);
    };
    void refresh();
    void agentApi<AgentState>('state').then(s=>{if(!disposed)setAgentState(s);}).catch(()=>{});
    return()=>{disposed=true;clearTimeout(timer);};
  },[]);

  const upsert=(next:WorkflowRun)=>{setRuns(prev=>[next,...prev.filter(r=>r.id!==next.id)]);setSelected(next.id);};
  const action=async(kind:WorkflowAction,proposalId?:string,fields:Partial<WorkflowActionInput>={})=>{
    if(!run||pending||memoryPending?.id===run.id)return;
    setPending(kind);setError('');
    try{const result=await workflowApi<{run:WorkflowRun}>('action',{...fields,id:run.id,revision:run.revision,action:kind,proposalId});upsert(result.run);if(kind==='retry_memory')setMemoryPending({id:run.id,revision:result.run.revision,until:Date.now()+75000});if(kind==='confirm_selections')setDetail('review');}
    catch(e){setError(e instanceof Error?e.message:'操作失败');}
    finally{setPending('');}
  };
  const importAudio=async(file?:File)=>{
    if(!file)return;setPending('audio');setError('');
    try{const duration=await audioDuration(file);const url=await uploadWorkflowMedia(file);setAudio({url,name:file.name,duration});if(!name)setName(file.name.replace(/\.[^.]+$/,''));}
    catch(e){setError(e instanceof Error?e.message:'音频导入失败');}finally{setPending('');}
  };
  const importSrt=async(file?:File)=>{
    if(!file)return;setError('');
    try{
      const text=await file.text();const parsed=parseSrt(text);
      if(!parsed.length||parsed.length!==(text.match(/-->/g)||[]).length)throw new Error('SRT 有无法解析的字幕块，请在 Buzz 中重新导出标准 SRT');
      if(parsed.some((s,i)=>s.end<=s.start||s.start<0||(i>0&&s.start<parsed[i-1].end-0.001)))throw new Error('字幕时间倒置或重叠，请先修正 SRT');
      setSubtitles(parsed);setSrtName(file.name);setExcluded([]);
      if(!script.trim())setScript(parsed.map(s=>s.text).join('\n'));
    }catch(e){setError(e instanceof Error?e.message:'字幕导入失败');}
  };
  const importBackground=async(file?:File)=>{
    if(!file)return;setPending('background');setError('');
    try{setBackground({url:await uploadWorkflowMedia(file),name:file.name,image:file.type.startsWith('image/')||/\.(png|jpe?g|webp)$/i.test(file.name)});}
    catch(e){setError(e instanceof Error?e.message:'背景导入失败');}finally{setPending('');}
  };
  const create=async()=>{
    if(!audio||!subtitles.length)return;setPending('create');setError('');
    try{
      const result=await workflowApi<{run:WorkflowRun}>('create',{name:name.trim()||'未命名口播',script:script.trim()||subtitles.map(s=>s.text).join('\n'),subtitles,duration:audio.duration,fps,audioUrl:audio.url,backgroundUrl:background?.url,catalog,notes,excludedIndices:excluded,selectionMode:'candidates'});
      upsert(result.run);setCreating(false);setDetail('plan');
    }catch(e){setError(e instanceof Error?e.message:'草稿没有保存');}finally{setPending('');}
  };
  const createCandidateCopy=async()=>{
    if(!run||busy)return;setPending('copy');setError('');
    try{
      const result=await workflowApi<{run:WorkflowRun}>('create',{...run.input,name:(run.name+' · 备选').slice(0,120),catalog,selectionMode:'candidates'});
      upsert(result.run);setDetail('plan');
    }catch(e){setError(e instanceof Error?e.message:'新制作没有保存');}finally{setPending('');}
  };
  const latestReview=run?.reviews.at(-1);
  const pendingProposal=run?.proposals.find(p=>p.status==='pending');
  return <div className="wf-workspace">
    <aside className="wf-sidebar">
      <div className="wf-sidebar-head"><span className="wf-eyebrow">PRODUCTION</span><h1>口播制作</h1><button className="wf-primary" onClick={()=>{setCreating(true);setError('');}}>＋ 新建制作</button></div>
      <div className="wf-run-list" aria-label="制作记录">
        {loading?<p className="wf-muted">正在读取记录…</p>:!runs.length?<p className="wf-muted">第一条视频，从音频和字幕开始。</p>:runs.map(r=><button key={r.id} className={'wf-run'+(!creating&&r.id===selected?' is-selected':'')} onClick={()=>{setSelected(r.id);setCreating(false);setError('');}}><strong>{r.name}</strong><span>{statusNames[r.status]} · {date(r.updatedAt)}</span></button>)}
      </div>
      <div className="wf-sidebar-foot">透明动效 MOV<br/>透明字幕 MOV ＋ SRT<button onClick={()=>onAgents(run?.id)}>Agent 终端与配置 ↗</button><button onClick={onMemory}>记忆设置 ↗</button></div>
    </aside>
    <main className="wf-main">
      {error&&<div className="wf-error" role="alert"><span>{error}</span><button aria-label="关闭错误" onClick={()=>setError('')}>×</button></div>}
      {creating||(!run&&!loading)?<div className="wf-create">
        <header className="wf-header"><div><span className="wf-eyebrow">01 / SOURCE</span><h2>给口播安排画面</h2><p>导入配音和字幕，先选择统一风格，再逐段比较动效候选；选好后一起审片。</p></div></header>
        <div className="wf-source-grid">
          <label className="wf-upload"><span className="wf-eyebrow">AUDIO / 必填</span><strong>{audio?.name||'导入口播音频'}</strong><small>{pending==='audio'?'正在上传…':audio?`${time(audio.duration)} · 已保存`:'WAV、MP3、M4A'}</small><input aria-label="导入口播音频" type="file" accept="audio/*,.wav,.mp3,.m4a,.aac,.flac" disabled={!!pending} onChange={e=>void importAudio(e.target.files?.[0])}/></label>
          <label className="wf-upload"><span className="wf-eyebrow">SUBTITLES / 必填</span><strong>{srtName||'导入 SRT 字幕'}</strong><small>{subtitles.length?`${subtitles.length} 句 · ${time(subtitles.at(-1)!.end)}`:'支持 Buzz 导出的标准 SRT'}</small><input aria-label="导入 SRT 字幕" type="file" accept=".srt" disabled={!!pending} onChange={e=>void importSrt(e.target.files?.[0])}/></label>
          <label className="wf-upload"><span className="wf-eyebrow">BACKGROUND / 可选</span><strong>{background?.name||'导入审片背景'}</strong><small>{pending==='background'?'正在上传…':'真人、AI 视频或静态图片'}</small><input aria-label="导入审片背景" type="file" accept="video/*,image/png,image/jpeg,image/webp,.mov,.mp4" disabled={!!pending} onChange={e=>void importBackground(e.target.files?.[0])}/></label>
        </div>
        {background&&<button className="wf-text-button" onClick={()=>setBackground(null)}>移除背景</button>}
        <div className="wf-form-grid"><label>制作名称<input value={name} onChange={e=>setName(e.target.value)} placeholder="例如：记忆功能介绍" maxLength={120}/></label><label>导出帧率<select value={fps} onChange={e=>setFps(Number(e.target.value))}>{[24,25,29.97,30,50,59.94,60].map(n=><option key={n} value={n}>{n} fps</option>)}</select></label></div>
        <label className="wf-field">定稿口播<textarea value={script} onChange={e=>setScript(e.target.value)} rows={5} placeholder="导入 SRT 后自动填入，也可以粘贴原稿。Agent 保留原文及事实。"/></label>
        <label className="wf-field">本条制作要求<textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2} placeholder="例如：四项功能用四框并列；成本从 100 到 10 用前后对比。"/></label>
        <div className="wf-section-head"><h3>四个独立 CLI 角色</h3><button onClick={()=>onAgents()}>管理角色与终端 ↗</button></div>
        <div className="wf-role-grid">{roles.map((r,i)=>{const session=agentState?.sessions.find(s=>s.groupId==='studio'&&s.role===r.id);return <div key={r.id} className="wf-role"><span className="wf-eyebrow">0{i+1}</span><strong>{r.name}</strong><small>{r.detail}</small><span>{session?.config.runtime==='codex'?'Codex CLI':'Pi CLI'} · 独立会话</span></div>;})}</div>
        <p className="wf-muted">新制作沿用 Agent 管理中的默认团队配置。每期建立独立角色目录，自动交接任务；登录、确认与实时操作在内置终端完成。</p>
        {!!subtitles.length&&<details className="wf-source-cues"><summary>逐句来源与留空设置 · {subtitles.length} 句</summary>{subtitles.map((s,i)=><label key={i}><input type="checkbox" checked={excluded.includes(i)} onChange={e=>setExcluded(p=>e.target.checked?[...p,i]:p.filter(n=>n!==i))}/><span>{time(s.start)} — {time(s.end)}</span><p>{s.text}</p><small>动效留空</small></label>)}</details>}
        <footer className="wf-create-footer"><p>一次生成整条候选，选定后才开始审片；最多自动返工 2 轮。<br/>导出成功才记录学习案例，JSON 只保存草稿。</p><button className="wf-primary" disabled={!!pending||!audio||!subtitles.length} onClick={()=>void create()}>{pending==='create'?'正在保存…':'保存制作草稿 →'}</button></footer>
      </div>:run?<>
        <header className="wf-header"><div><span className="wf-eyebrow">{run.id.slice(-8).toUpperCase()} / REV {run.planRevision}</span><h2>{run.name}</h2><p>{run.input.subtitles.length} 句 · {time(run.input.duration)} · {run.input.fps} fps · 返工 {run.repairRound}/{run.maxRepairRounds}</p></div><span className={'wf-status '+(busy?'is-busy':'')}>{statusNames[run.status]}</span></header>
        <div className="wf-progress" role="status">{roles.map((r,i)=>{const active=(run.status==='analyzing'&&i===0)||(run.status==='planning'&&i===1)||(run.status==='reviewing'&&i===2)||(run.status==='repairing'&&i===3);return <div key={r.id} className={active?'is-active':''}><span>0{i+1}</span><strong>{r.name}</strong><small>{active?'进行中':r.detail}</small></div>;})}</div>
        <div className="wf-action-bar"><p>{run.message}{run.error&&<span className="wf-inline-error">{run.error}</span>}</p><div>
          <button onClick={()=>onAgents(run.id)}>查看本期四个终端 ↗</button>
          {run.status==='draft'&&<button className="wf-primary" disabled={!!pending} onClick={()=>void action('start')}>{run.input.selectionMode==='candidates'?'分析并提出风格 →':'开始制作 →'}</button>}
          {['failed','cancelled','needs_attention'].includes(run.status)&&<button disabled={!!pending} onClick={()=>void action('retry')}>重新审片 / 继续</button>}
          {busyStatuses.has(run.status)&&<button disabled={!!pending} onClick={()=>void action('cancel')}>停止</button>}
          {run.doc&&!busy&&<button onClick={()=>onApply(run)}>在编辑台预览</button>}
          {run.doc&&!busy&&<button onClick={()=>downloadJson(run)}>保存 JSON 草稿</button>}
          {run.input.selectionMode!=='candidates'&&!busy&&<button disabled={!!pending} onClick={()=>void createCandidateCopy()}>用这些素材新建备选制作</button>}
          {run.status==='ready'&&<button className="wf-primary" disabled={!!pending} onClick={()=>void action('export')}>导出两个透明 MOV →</button>}
        </div></div>
        <div className="wf-media-strip"><audio ref={narrationRef} controls src={run.input.audioUrl} preload="metadata" onPlay={()=>setAudioPlaybackToken(value=>value+1)}/>{run.input.backgroundUrl&&<a href={run.input.backgroundUrl} target="_blank" rel="noreferrer">查看审片背景 ↗</a>}<span>原始配音与字幕保持锁定</span></div>
        {run.status==='awaiting_style'&&!!run.styleOptions?.length&&<VisualStyleSelection options={run.styleOptions} selectedId={run.selectedStyleId} busy={busy} onSelect={styleId=>void action('select_style',undefined,{styleId})}/>}
        {run.export&&<div className="wf-output"><div><span className="wf-eyebrow">DELIVERY</span><h3>成片素材已导出</h3><p>{run.export.memoryError?'素材已完成；记忆记录失败：'+run.export.memoryError:'成功导出已记录案例，自动修改不会直接变成你的偏好。'}</p>{run.status==='completed'&&run.export.memoryError&&<button disabled={!!pending||memoryPending?.id===run.id} onClick={()=>void action('retry_memory')}>{pending==='retry_memory'||memoryPending?.id===run.id?'正在记录…':'重试记录学习案例'}</button>}</div><div><a download href={'/api/workflow/output/'+encodeURIComponent(run.id)+'/motion'}>动效 MOV ↓</a>{run.export.subtitleMov&&<a download href={'/api/workflow/output/'+encodeURIComponent(run.id)+'/subtitle'}>字幕 MOV ↓</a>}<a download href={'/api/workflow/output/'+encodeURIComponent(run.id)+'/srt'}>SRT ↓</a></div></div>}
        {!run.export&&run.partialOutput?.motionMov&&<div className="wf-output"><div><h3>动效已完成，剩余交付待继续</h3><p>成功文件已保留；继续后会复用，完整交付完成才记录学习。</p></div><div><a download href={'/api/workflow/output/'+encodeURIComponent(run.id)+'/motion'}>已完成的动效 MOV ↓</a>{run.partialOutput.subtitleMov&&<a download href={'/api/workflow/output/'+encodeURIComponent(run.id)+'/subtitle'}>已完成的字幕 MOV ↓</a>}</div></div>}
        {pendingProposal&&<section className="wf-proposal"><span className="wf-eyebrow">TEMPLATE CHANGE / 待确认</span><h3>调度建议更换动效</h3><p>{pendingProposal.reason}</p>{pendingProposal.patches.map((p,i)=>{const old=run.doc?.cards.find(c=>c.id===p.cardId);return <div className="wf-patch" key={i}><strong>{effectName(old?.kind)} → {effectName(p.kind||old?.kind)}</strong><p>{p.reason}</p>{p.sourceQuotes.map((q,j)=><blockquote key={j}>{q}</blockquote>)}<details><summary>查看这次具体改动</summary><pre>{JSON.stringify({原参数:old?.params,建议参数:p.params,原时间:old?[old.start,old.end]:null,建议时间:[p.start??old?.start,p.end??old?.end]},null,2)}</pre></details></div>;})}<p className="wf-muted">仅应用于当前方案第 {pendingProposal.basePlanRevision} 版，确认后重新审片。</p><div className="wf-buttons"><button className="wf-primary" disabled={busy} onClick={()=>void action('approve',pendingProposal.id)}>确认本次更换</button><button disabled={busy} onClick={()=>void action('reject',pendingProposal.id)}>保留原模板</button></div></section>}
        <nav className="wf-detail-tabs" aria-label="制作详情">{(['plan','review','history'] as const).map(d=><button key={d} className={detail===d?'is-on':''} onClick={()=>setDetail(d)}>{d==='plan'?(run.candidatePlan?'分段选择':'逐句安排'):d==='review'?`审片报告${latestReview?' · '+latestReview.issues.length:''}`:'版本与修改'}</button>)}</nav>
        {detail==='plan'?(run.candidatePlan?<CandidateSelection key={run.id} run={run} catalog={catalog} busy={busy} requestPending={!!pending} onRegenerate={(segmentId,feedback,candidateRevision)=>void action('regenerate_segment',undefined,{segmentId,feedback,candidateRevision})} onCancelRegeneration={()=>void action('cancel')} externalPlaybackToken={audioPlaybackToken} onPlaybackStart={()=>narrationRef.current?.pause()} onSelect={(segmentId,candidateId,candidateRevision)=>void action('select_candidate',undefined,{segmentId,candidateId,candidateRevision})} onConfirm={()=>void action('confirm_selections',undefined,{candidateRevision:run.candidatePlan!.revision})}/>:<div className="wf-plan">{run.doc?run.input.subtitles.map((cue,index)=>{const cards=run.input.excludedIndices?.includes(index)?[]:run.doc!.cards.filter(c=>c.source?.subtitleIndices.includes(index)??(c.start<cue.end&&c.end>cue.start));const segment=run.plan?.segments.find(s=>s.subtitleIndices.includes(index));return <article key={index}><div className="wf-cue-time"><span>{time(cue.start)}</span><span>{time(cue.end)}</span></div><div><p className="wf-cue-text">{cue.text}</p>{cards.length?cards.map(card=><div key={card.id}><strong>{effectName(card.kind)}</strong><small className="wf-muted">　{time(card.start)} — {time(card.end)}{(card.source?.subtitleIndices.length??0)>1?' · 与相邻句共用':''}</small><p className="wf-muted">{card.source?.reason||segment?.reason||'用户安排'}</p></div>):<><strong>动效留空</strong><p className="wf-muted">{run.input.excludedIndices?.includes(index)?'你指定这句保留透明画面。':'当前方案在这句没有安排动效。'}</p></>}{segment?.timingNote&&<small className="wf-inline-error">{segment.timingNote}</small>}</div></article>;}):<div className="wf-empty"><span>01 → 04</span><h3>{run.status==='draft'?'材料已准备好':'正在建立逐句安排'}</h3><p>开始制作后，在这里查看每一句对应的动效和选择依据。</p></div>}</div>):detail==='review'?<div className="wf-reviews">{!latestReview?<p className="wf-muted">独立审片完成后会展示报告与画面证据。</p>:<><h3>{latestReview.summary}</h3><div className="wf-checks">{latestReview.checks.map((c,i)=><div key={i}><span className={c.status==='checked'?'wf-checked':'wf-muted'}>{c.status==='checked'?'已检查':'未检查'} · {checkNames[c.type]||c.type}</span>{c.reason&&<small>{c.reason}</small>}</div>)}</div>{latestReview.issues.map(issue=><article className={'wf-issue '+issue.level} key={issue.id}><span className="wf-eyebrow">{issue.level==='error'?'需要修正':'建议复核'} · {issueNames[issue.type]||issue.type}{issue.at!==undefined?' · '+time(issue.at):''}</span><h4>{issue.message}</h4>{issue.sourceQuotes?.map((q,i)=><blockquote key={i}>{q}</blockquote>)}<small>{issue.verdict==='uncertain'?'证据不足，需人工判断':issue.repair==='template_confirmation'?'更换模板需要确认':issue.repair==='automatic'?'允许自动调整参数与时间':'请结合画面复核'}</small></article>)}{!!latestReview.evidence?.frames.length&&<div className="wf-frames">{latestReview.evidence.frames.map(f=><a key={f.id} href={f.imageUrl} target="_blank" rel="noreferrer"><img loading="lazy" src={f.imageUrl} alt={`审片画面 ${time(f.at)}`}/><span>{time(f.at)} · 实际渲染抽帧</span></a>)}</div>}<p className="wf-muted">抽帧证据用于局部判断；未提供逐词对齐时，音画同步仍需听看复核。</p></>}</div>:<div className="wf-history">{run.history.slice().reverse().map(h=><article key={h.revision}><span className="wf-eyebrow">REV {h.revision} · {date(h.createdAt)}</span><strong>{h.reason}</strong><small>{({user:'你',storyboard:'分镜安排',dispatcher:'调度返工'} as Record<string,string>)[h.actor]||h.actor} · {h.doc.cards.length} 张动效</small></article>)}{!run.history.length&&<p className="wf-muted">生成方案后保留每版快照，可追溯返工与确认。</p>}</div>}
      </>:<p className="wf-muted">正在载入…</p>}
    </main>
  </div>;
}
