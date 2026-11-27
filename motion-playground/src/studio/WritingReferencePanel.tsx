import { useCallback, useEffect, useState } from 'react';
import { studioApi } from './api';
import type { ReferenceState, WritingReference } from './writing-reference-types';
import type { WritingDimension } from './writing-types';
import './WritingPanel.css';
import { WritingAuthorPicker } from './WritingAuthorPicker';
import { WritingReferenceAnalysisProcess, WritingReferencePrompts, WritingReferenceValidation } from './WritingReferencePrompts';

const dimensions: Record<WritingDimension, string> = { structure: '讲解结构', wording: '用词', reasoning: '讲解思路' };
const statuses = { queued: '等待处理', downloading: '正在下载', transcribing: '本地转写中', analyzing: '分析写法中', ready: '可查看', failed: '需要处理' };
const roleNames: Record<string, string> = { opening: '开场', explanation: '解释', example: '举例', argument: '论证', transition: '转折', ending: '收尾' };
export function WritingReferencePanel({ projectId, compact = false }: { projectId?: string; compact?: boolean }) {
  const [state, setState] = useState<ReferenceState>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'link' | 'text' | 'author'>('link'), [url, setUrl] = useState(''), [transcript, setTranscript] = useState('');
  const [title, setTitle] = useState(''), [author, setAuthor] = useState(''), [notes, setNotes] = useState(''), [scenario, setScenario] = useState('all');
  const [focus, setFocus] = useState<WritingDimension[]>(['structure', 'wording', 'reasoning']);
  const refresh = useCallback(async () => { try { setState(await studioApi<ReferenceState>('writing/references')); } catch (e) { setError(e instanceof Error ? e.message : '参考库暂时无法读取'); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const pending = state?.references.some(r => !['ready', 'failed'].includes(r.status));
  useEffect(() => { if (!pending) return; const timer = setInterval(() => void refresh(), 2000); return () => clearInterval(timer); }, [pending, refresh]);
  const run = async (route: string, input: Record<string, unknown>) => {
    if (busy) return false; setBusy(true); setError(''); setNotice('');
    try { setState(await studioApi<ReferenceState>(route, { projectId, ...input })); return true; }
    catch (e) { setError(e instanceof Error ? e.message : '参考操作未完成'); return false; }
    finally { setBusy(false); }
  };
  return <section className={'wp-references' + (compact ? ' is-compact' : '')} aria-label="参考口播库">
    <header className="wp-section-head"><div><h2>参考口播库</h2><p>保留原文与来源，选择想借鉴的写法。启用后用于后续写稿。</p></div><button type="button" disabled={busy} onClick={() => void refresh()}>刷新参考</button></header>
    {error && <p className="wp-alert is-error" role="alert">{error}</p>}{notice && <p className="wp-alert" role="status">{notice}</p>}
    {state?.prompt && <WritingReferencePrompts prompt={state.prompt} />}
    {projectId ? <details className="wp-reference-import" open={!state?.references.length}><summary>＋ 添加参考口播</summary><form className="wp-form" onSubmit={event => { event.preventDefault(); if (mode === 'author') return; void run('writing/references/import', { title: title || '参考口播', author, notes, scenario, focus, ...(mode === 'link' ? { url } : { transcript }) }).then(ok => { if (ok) { setUrl(''); setTranscript(''); setTitle(''); setNotice('参考已加入。下载、转写与分析进度会在下方显示；完成后请选择要采用的写法。'); } }); }}>
      <div className="wp-filter"><button type="button" aria-pressed={mode === 'author'} className={mode === 'author' ? 'is-active' : ''} onClick={() => setMode('author')}>按作者选作品</button><button type="button" aria-pressed={mode === 'link'} className={mode === 'link' ? 'is-active' : ''} onClick={() => setMode('link')}>DouK链接下载</button><button type="button" aria-pressed={mode === 'text'} className={mode === 'text' ? 'is-active' : ''} onClick={() => setMode('text')}>已有口播文字 / 字幕</button></div>
      {mode === 'author' ? <WritingAuthorPicker projectId={projectId} focus={focus} notes={notes} scenario={scenario} references={state?.references ?? []} onImported={setState} /> : mode === 'link' ? <><label>抖音作品链接或分享文字<textarea required rows={2} value={url} onChange={e => setUrl(e.target.value)} placeholder="粘贴单条视频的分享链接…" /></label><p className="wp-muted">{state?.downloader.message ?? '正在检查本机下载器…'} · 下载后由本地Buzz转写，再调用文稿Pi分析。</p></> : <><label>口播文字或SRT<textarea required rows={7} value={transcript} onChange={e => setTranscript(e.target.value)} /></label><label className="wp-file-label">从TXT / SRT读取<input type="file" accept=".txt,.srt,text/plain" onChange={e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 400_000) { setError('文字文件过大，请先分段'); return; } void file.text().then(value => { setTranscript(value); if (!title) setTitle(file.name); }); }} /></label></>}
      {mode !== 'author' && <div className="wp-form-pair"><label>名称，可留空<input value={title} maxLength={200} onChange={e => setTitle(e.target.value)} /></label><label>博主名字，可留空<input value={author} maxLength={200} onChange={e => setAuthor(e.target.value)} /></label></div>}
      <label>参考场景<select value={scenario} onChange={e => setScenario(e.target.value)}><option value="all">通用讲解</option><option value="project_intro">项目介绍</option><option value="tutorial">实操教程</option><option value="opinion">观点表达</option></select></label>
      <fieldset className="wp-dimensions"><legend>重点想学什么</legend>{Object.entries(dimensions).map(([key, label]) => <label key={key}><input type="checkbox" checked={focus.includes(key as WritingDimension)} onChange={e => setFocus(f => e.target.checked ? [...f, key as WritingDimension] : f.filter(x => x !== key))} />{label}</label>)}</fieldset>
      <label>喜欢哪里、有哪些不想照搬，可留空<textarea rows={2} value={notes} maxLength={3000} onChange={e => setNotes(e.target.value)} /></label>
      {mode !== 'author' && <div className="wp-actions"><small>分析会调用当前文稿Pi。新增写法完成后由你选择启用。</small><button className="wp-primary" disabled={busy || !focus.length || (mode === 'link' ? !url.trim() || state?.downloader.available === false : !transcript.trim())}>{busy ? '正在提交…' : '加入并分析写法'}</button></div>}
    </form></details> : <p className="wp-muted">在「制作助手 → 写稿工作区」中添加参考。这里可以选择、启用或停用已有参考。</p>}
    {!state ? <p className="wp-empty">正在读取参考库…</p> : !state.references.length ? <p className="wp-empty">还没有参考口播。可以从一条你认可的作品开始。</p> : <div className="wp-reference-list">{state.references.map(r => <ReferenceCard key={r.id} reference={r} projectId={projectId} busy={busy} run={run} refresh={refresh} onError={setError} />)}</div>}
  </section>;
}
function ReferenceCard({ reference: r, projectId, busy, run, refresh, onError }: { reference: WritingReference; projectId?: string; busy: boolean; run: (route: string, input: Record<string, unknown>) => Promise<boolean>; refresh: () => Promise<void>; onError: (text: string) => void }) {
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState('');
  const [history, setHistory] = useState<{revision:number;title:string;active:boolean;updatedAt:string;techniqueCount:number}[]>();
  const working = !['ready', 'failed'].includes(r.status);
  return <article className={'wp-reference-card' + (r.active ? ' is-active' : '')}>
    <header><div><h3>{r.title}</h3><small>{r.author || '未填写作者'} · {statuses[r.status]} · {r.active ? '后续写稿正在参考' : '尚未启用'} · v{r.revision}</small></div></header>
    {r.sourceUrl && <a href={r.sourceUrl} target="_blank" rel="noreferrer">查看原作品 ↗</a>}{r.error && <p className="wp-alert is-error">{r.error}</p>}{r.notes && <p className="wp-muted">你的参考说明：{r.notes}</p>}
    {r.mediaUrl && <details className="wp-evidence"><summary>查看原视频</summary><video src={r.mediaUrl} controls preload="none" /></details>}
    {!!r.transcript && <details className="wp-evidence"><summary>查看或校对口播原文</summary><p className="wp-muted">校对后需重新分析，当前参考写法会暂停使用。</p>{editing ? <div className="wp-form"><textarea aria-label={'校对参考口播：' + r.title} rows={12} value={draft} onChange={e => setDraft(e.target.value)} /><div className="wp-actions"><button disabled={busy} onClick={() => setEditing(false)}>取消校对</button><button disabled={busy || !draft.trim()} onClick={() => void run('writing/references/edit', { referenceId: r.id, revision: r.revision, transcript: draft }).then(ok => { if (ok) setEditing(false); })}>保存校对文字</button></div></div> : <><p className="wp-pre">{r.transcript}</p><button disabled={working || busy} onClick={() => { setDraft(r.srt ?? r.transcript); setEditing(true); }}>校对这篇口播</button></>}</details>}
    {r.analysis && <><p className="wp-pre">{r.analysis.summary}</p><WritingReferenceAnalysisProcess analysis={r.analysis} /><details className="wp-evidence"><summary>讲解顺序与原文片段 · {r.analysis.segments.length}</summary>{r.analysis.segments.map((s, i) => <blockquote key={i}><small>{roleNames[s.role]}{s.start !== undefined ? ` · ${s.start.toFixed(1)}—${s.end?.toFixed(1)}秒` : ''}</small><p>{s.quote}</p><p>{s.explanation}</p></blockquote>)}</details>
      <div className="wp-reference-techniques"><p className="wp-muted">勾选想借鉴的写法，再启用本篇参考。</p>{r.analysis.techniques.map(t => <div key={t.id} className="wp-technique"><label><input type="checkbox" disabled={busy || working || r.status !== 'ready'} checked={r.selectedTechniqueIds.includes(t.id)} onChange={e => { const next = e.target.checked ? [...r.selectedTechniqueIds, t.id] : r.selectedTechniqueIds.filter(id => id !== t.id); void run('writing/references/edit', { referenceId: r.id, revision: r.revision, selectedTechniqueIds: next, active: r.active && next.length > 0 }); }} /><span><small>{dimensions[t.dimension]}</small>{t.instruction}</span></label>{t.validation && <WritingReferenceValidation validation={t.validation} />}<p>适用：{t.when}{t.exceptions ? ' · 例外：' + t.exceptions : ''}</p>{t.contrast && <p>与普通写法的区别：{t.contrast}</p>}<details><summary>原文依据</summary><blockquote>{t.quote}</blockquote></details></div>)}</div>
      <div className="wp-actions"><small>纯文本分析主要用于结构、用词和讲解思路。</small><button disabled={busy || working || r.status !== 'ready' || !r.selectedTechniqueIds.length} className={!r.active ? 'wp-primary' : ''} onClick={() => void run('writing/references/edit', { referenceId: r.id, revision: r.revision, selectedTechniqueIds: r.selectedTechniqueIds, active: !r.active })}>{r.active ? '暂停参考这篇' : '启用所选写法'}</button></div></>}
    <details className="wp-evidence" onToggle={e=>{if(e.currentTarget.open)void studioApi<{history:NonNullable<typeof history>}>('writing/references/history?id='+encodeURIComponent(r.id)).then(x=>setHistory(x.history)).catch(e=>onError(e instanceof Error?e.message:'版本读取失败'));}}><summary>查看历史版本与恢复</summary>{history?.length?history.map(h=><div className="wp-actions" key={h.revision}><small>v{h.revision} · {new Date(h.updatedAt).toLocaleString('zh-CN')} · {h.techniqueCount} 条写法 · {h.active?'启用':'未启用'}</small><button disabled={busy||working} onClick={()=>void run('writing/references/restore',{referenceId:r.id,revision:r.revision,targetRevision:h.revision})}>恢复v{h.revision}</button></div>):<p className="wp-muted">还没有可恢复的已完成版本。</p>}</details>
    {projectId && <div className="wp-actions">{!working && <button disabled={busy} onClick={() => void run('writing/references/retry', { referenceId: r.id })}>{r.status === 'failed' ? '重试处理' : '重新分析写法'}</button>}{working && r.taskProjectId === projectId && r.taskId && <button disabled={busy} onClick={() => { void studioApi('cancel', { projectId, taskId: r.taskId }).then(refresh).catch(e => onError(e instanceof Error ? e.message : '未能停止')); }}>停止参考学习</button>}</div>}
  </article>;
}
