import { Component, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Canvas } from '../components/Canvas';
import { EFFECTS } from '../effects/registry';
import type { StudioCandidateOption, StudioCandidateSegment, StudioCandidateState } from './candidate-types';
import type { StudioProject } from './types';
import { studioApi } from './api';
import './StudioCandidates.css';

const clock = (value: number) => `${Math.floor(value / 60)}:${(value % 60).toFixed(2).padStart(5, '0')}`;
const name = (kind: string) => EFFECTS.find(effect => effect.id === kind)?.name ?? kind;
const content = (params: Record<string, unknown>) => ['title', 'term', 'def', 'text', 'quote', 'description', 'steps', 'items', 'lines', 'label'].flatMap(key => typeof params[key] === 'string' && params[key] ? [String(params[key]).replace(/\|/g, ' · ')] : []).join(' / ');

class PreviewBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  render() { return this.state.error ? <p role="alert">此组合暂时无法预览，请在编辑台检查。</p> : this.props.children; }
}

function Preview({ project, state, segment, option, playing, token, audio, onPlay, onStop }: {
  project: StudioProject; state: StudioCandidateState; segment: StudioCandidateSegment; option: StudioCandidateOption;
  playing: boolean; token: number; audio: RefObject<HTMLAudioElement | null>; onPlay: () => void; onStop: () => void;
}) {
  const poster = Math.min(segment.end - .1, segment.start + Math.max(.1, (segment.end - segment.start) * .6));
  const [at, setAt] = useState(poster);
  const frame = useRef<HTMLDivElement>(null);
  const [zoomError, setZoomError] = useState('');
  useEffect(() => {
    if (!playing) { setAt(poster); return; }
    let frame = 0;
    const began = performance.now();
    const tick = () => {
      const player = audio.current;
      const next = player && !player.paused && player.currentTime >= segment.start ? player.currentTime : segment.start + (performance.now() - began) / 1000;
      if (next >= segment.end) { onStop(); return; }
      setAt(next); frame = requestAnimationFrame(tick);
    };
    setAt(segment.start); frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, token, segment.start, segment.end, poster, audio, onStop]);
  const cards = [...state.sharedCards, ...option.cards].filter(card => card.start <= at && card.end > at && !(project.plan?.excludedRanges ?? []).some(range => range.start <= at && range.end > at));
  const subtitle = project.plan?.subtitles?.find(cue => cue.start <= at && cue.end > at)?.text;
  return <>
    <div className="stc-preview" ref={frame}><PreviewBoundary key={segment.id + option.id + token}>
      <Canvas key={segment.id + option.id + (playing ? token : 'poster')} effect={EFFECTS[0]} params={EFFECTS[0].defaults} playToken={token + 1}
        showGuides={false} showPerson={false} videoUrl={null} fxScale={1} overlayCards={cards} now={at}
        overlayTheme={project.plan?.theme} glow={project.plan?.glow} font={project.plan?.font} inkColor={project.plan?.inkColor} accentColor={project.plan?.accentColor}
        videoMuted animSpeed={playing ? 1 : 1000} />
      {subtitle && <span className="stc-caption">{subtitle}</span>}
    </PreviewBoundary><button type="button" className="stc-fullscreen-close" onClick={() => void document.exitFullscreen().catch(() => {})}>退出放大 · Esc</button></div>
    <button type="button" className="stc-play" onClick={playing ? onStop : onPlay} aria-label={(playing ? '停止' : '播放') + option.label}>{playing ? '停止预览' : '▶ 播放这版'}</button>
    <button type="button" className="stc-play" aria-label={'放大' + option.label} onClick={() => { if (frame.current?.requestFullscreen) void frame.current.requestFullscreen().catch(() => setZoomError('当前浏览器不能放大预览。')); else setZoomError('当前浏览器不能放大预览。'); }}>放大</button>{zoomError && <p role="status">{zoomError}</p>}
  </>;
}

export function StudioCandidates({ project, requestCloseRef, onProjectChange, onClose }: {
  project: StudioProject; requestCloseRef: RefObject<(() => void) | null>; onProjectChange: (project: StudioProject) => void; onClose: () => void;
}) {
  const [state, setState] = useState<StudioCandidateState>();
  const [segmentId, setSegmentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [playback, setPlayback] = useState('');
  const [token, setToken] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const busy = useRef(false);
  const stopRef = useRef(() => {});
  const stop = () => { audio.current?.pause(); setPlayback(''); };
  stopRef.current = stop;
  const stableStop = useRef(() => stopRef.current()).current;
  useEffect(() => {
    let alive = true; setLoading(true); setError(''); stableStop();
    void studioApi<StudioCandidateState>('candidates?projectId=' + encodeURIComponent(project.id)).then(next => {
      if (!alive) return;
      setState(next); setSegmentId(previous => next.segments.some(segment => segment.id === previous) ? previous : next.segments[0]?.id ?? '');
    }).catch(caught => { if (alive) setError(caught instanceof Error ? caught.message : '分段组合未能加载。'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [project.id, project.contentVersion, stableStop]);
  useEffect(() => {
    requestCloseRef.current = () => { if (!busy.current) { stableStop(); onClose(); } };
    return () => { requestCloseRef.current = null; };
  }, [requestCloseRef, onClose, stableStop]);
  useEffect(() => { const player = audio.current; return () => player?.pause(); }, []);
  const stale = !state || state.version !== project.contentVersion;
  const blocked = project.status === 'thinking' || project.tasks.some(task => ['queued', 'running'].includes(task.status) && task.role !== 'learning');
  const segment = state?.segments.find(item => item.id === segmentId);
  const choose = async (option: StudioCandidateOption) => {
    if (busy.current || loading || stale || blocked || !state || !segment) return;
    busy.current = true; setSaving(true); stableStop(); setError(''); setNotice('');
    try {
      const result = await studioApi<{ project: StudioProject }>('candidates/select', { projectId: project.id, version: state.version, workflowRevision: state.workflowRevision, segmentId: segment.id, candidateId: option.id });
      onProjectChange(result.project); setNotice('本段选择已保存，其他段保持不变。请重新确认选型后导出。');
    } catch (caught) { setError((caught instanceof Error ? caught.message : '本段选择未能保存。') + ' 当前方案仍保留。'); }
    finally { busy.current = false; setSaving(false); }
  };
  const play = async (option: StudioCandidateOption) => {
    stableStop(); if (!segment) return;
    setToken(previous => previous + 1); setPlayback(segment.id + ':' + option.id);
    if (audio.current) { try { audio.current.currentTime = segment.start; await audio.current.play(); } catch { setError('录音暂时不能播放，动效仍可预览。'); } }
  };
  return <div className="st-modal-backdrop"><section className="stc-dialog" role="dialog" aria-modal="true" aria-labelledby="stc-title" tabIndex={-1}>
    <header><div><span className="st-kicker">MOTION COMBINATIONS</span><h2 id="stc-title">逐段选择动效组合</h2><p>基于现有方案精简；新设计的备选可回主聊天区提出要求。</p></div><button type="button" aria-label="关闭分段组合" disabled={saving} onClick={() => requestCloseRef.current?.()}>关闭 ×</button></header>
    <div className="stc-notices" aria-live="polite">{loading && <p>正在读取当前方案…</p>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{blocked && <p>制作任务进行中，完成或停止后可保存选择。</p>}{!loading && state && <p>本段留白会保留字幕与 {state.sharedCards.length} 个共享层。主卡指本段原组合中的第一张卡；精简前可逐层核对内容。</p>}</div>
    {project.audioUrl && <audio ref={audio} src={project.audioUrl} preload="metadata" aria-label="组合预览用原录音" />}
    {state && <div className="stc-body"><nav className="stc-segments" aria-label="选择动效段落">{state.segments.map((item, index) => <button type="button" key={item.id} aria-pressed={item.id === segmentId} onClick={() => { stableStop(); setSegmentId(item.id); }}><span>{String(index + 1).padStart(2, '0')} · {clock(item.start)}—{clock(item.end)}</span><strong>{item.text || item.candidates[0]?.cards.map(card => name(card.kind)).join('、') || '无口播段落'}</strong><small>{item.candidates.find(option => option.id === item.selectedCandidateId)?.label ?? '当前组合'}</small></button>)}</nav>
      <div className="stc-options">{segment ? <><h3>{clock(segment.start)}—{clock(segment.end)}</h3><p className="stc-source">{segment.text}</p><div className="stc-grid">{segment.candidates.map(option => <article key={option.id} className={segment.selectedCandidateId === option.id ? 'is-selected' : ''}><h4>{option.label}<small>{option.cards.length} 张动效</small></h4><Preview project={project} state={state} segment={segment} option={option} playing={playback === segment.id + ':' + option.id} token={token} audio={audio} onPlay={() => void play(option)} onStop={stableStop} />
        <ol className="stc-layers">{option.cards.map(card => <li key={card.id}><strong>{name(card.kind)}</strong><small>{clock(card.start)}—{clock(card.end)}</small><p>{content(card.params) || '详见预览画面'}</p></li>)}</ol>{!option.cards.length && <p className="stc-blank">这一段不加内容动效，保留共享层和字幕。</p>}
        <button type="button" className="st-primary" disabled={saving || loading || stale || blocked || segment.selectedCandidateId === option.id} onClick={() => void choose(option)}>{segment.selectedCandidateId === option.id ? '✓ 当前使用' : saving ? '正在保存…' : '这一段使用此组合'}</button>
      </article>)}</div></> : <p>当前没有可选择的内容动效。共享导航与字幕仍保留。</p>}</div>
    </div>}
    <footer>选择会保存本段方案；整条选型和正式导出仍需分别确认。</footer>
  </section></div>;
}
