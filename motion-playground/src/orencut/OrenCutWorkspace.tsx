import {useEffect, useMemo, useRef, useState} from 'react';
import catalogJson from './catalog.json';
import './OrenCutWorkspace.css';

interface Clip {
  id: string; slot: string; title: string; group: string; seconds: number;
  fps: number; frames: number; portrait: boolean; window: number[];
  sources: {label: string; file: string; symbol: string}[];
}
const clips: Clip[] = catalogJson;
const groups = [...new Set(clips.map(clip => clip.group))];
const base = '/orencut';
const nativeKind = 'orencut-receipt';

function sourcePath(clip: Clip, file: string) {
  return `motion-playground/public/orencut/src/scenes/${clip.slot}/${file.replace(/^src\//, '')}`;
}

function adaptationPrompt(clip: Clip) {
  return `使用 Overlay Studio 中的 OrenCut ${clip.id} 号场景「${clip.title}」作为动画参考。\n先读 motion-playground/public/orencut/SKILL.md 和 src/catalog.json（OrenCut目录内）。\n预览：motion-playground/public/orencut/previews/${clip.id}.mp4\n原始片段：${clip.portrait ? '1080×1920' : '1920×1080'}，${clip.fps} fps，${clip.frames} 帧，${clip.seconds.toFixed(2)} 秒；源帧区间 [${clip.window.join(', ')}）。\n相关源码：\n${clip.sources.map(s => `- ${sourcePath(clip, s.file)} (${s.symbol})`).join('\n')}\n请结合本期口播和真实素材选择复用方式（内容替换、结构改编或新制）。保持原始场景不变，适配 Overlay Studio 的局部时间轴、可编辑参数、透明或全屏输出。不要把预览视频直接当成可编辑模板；不要沿用原场景的事实数据、标识或第三方素材，除非本期明确提供并核实。预览关键帧并验证时间、素材与可读性后再注册新模板。`;
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* local clipboard fallback */ }
  }
  const input = document.createElement('textarea');
  input.value = text; input.style.position = 'fixed'; input.style.opacity = '0';
  document.body.append(input); input.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { input.remove(); }
}

export function OrenCutWorkspace({onEdit, onAssistant}: {onEdit: (kind: string) => void; onAssistant: () => void}) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');
  const [selectedId, setSelectedId] = useState('10');
  const [status, setStatus] = useState('');
  const [showPrompt, setShowPrompt] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const filtered = useMemo(() => clips.filter(clip => (group === 'all' || clip.group === group) &&
    `${clip.id} ${clip.title} ${clip.group} ${clip.sources.map(s => s.symbol).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())), [query, group]);
  const selected = filtered.find(clip => clip.id === selectedId) ?? filtered[0];
  const editable = selected?.id === '10';
  useEffect(() => {
    const list=listRef.current, item=list?.querySelector<HTMLElement>('.oc-clip.selected');
    if (!list || !item) return;
    const view=list.getBoundingClientRect(), row=item.getBoundingClientRect();
    if(row.top<view.top) list.scrollTop+=row.top-view.top;
    else if(row.bottom>view.bottom) list.scrollTop+=row.bottom-view.bottom;
  }, [selected?.id, group, query]);
  const select = (id: string) => { setSelectedId(id); setStatus(''); setShowPrompt(false); };
  const copy = async () => {
    if (!selected) return;
    const ok = await copyText(adaptationPrompt(selected));
    setStatus(ok ? '已复制，可粘贴给制作助手或其他 Agent。' : '无法复制，请手动复制下方任务。');
    if (!ok) setShowPrompt(true);
  };

  return <main className="oc-workspace" aria-label="OrenCut 场景库">
    <header className="oc-header">
      <div><div className="oc-eyebrow">MOTION ARCHIVE / ORENCUT</div><h1>复杂场景库<span>{clips.length}</span></h1><p>保存完整的视觉叙事：预览原始场景，定位源码，再按本期内容改编。</p></div>
      <div className="oc-header-meta"><span><i/> {clips.length} 个原始场景 · 1 个可编辑模板</span><a href={`${base}/index.html`} target="_blank" rel="noreferrer">独立浏览器 ↗</a><a href={`${base}/SKILL.md`} target="_blank" rel="noreferrer">Agent Skill ↗</a></div>
    </header>
    <div className="oc-body">
      <aside className="oc-library" aria-label="参考场景列表">
        <label className="oc-search"><span>检索场景</span><input value={query} onChange={event => {setQuery(event.target.value);setStatus('');setShowPrompt(false);}} placeholder="搜索 10、滚数、章节…" /></label>
        <label className="oc-filter"><span>分类</span><select value={group} onChange={event => {setGroup(event.target.value);setStatus('');setShowPrompt(false);}}><option value="all">全部场景 ({clips.length})</option>{groups.map(g => <option key={g} value={g}>{g}</option>)}</select></label>
        <div className="oc-list-head"><span>场景目录</span><span>{filtered.length} 项</span></div>
        <div className="oc-list" ref={listRef}>
          {filtered.map(clip => <button key={clip.id} className={`oc-clip ${selected?.id === clip.id ? 'selected' : ''}`} onClick={() => select(clip.id)} aria-pressed={selected?.id === clip.id}>
            <img src={`${base}/previews/${clip.id}.jpg`} alt="" loading="lazy"/><span><small>#{clip.id} · {clip.seconds.toFixed(1)}s · {clip.portrait?'竖屏':'横屏'}</small><strong>{clip.title}</strong>{clip.id === '10' && <em>已接入编辑台</em>}</span>
          </button>)}
          {!filtered.length && <div className="oc-empty">没有匹配的场景。试试“滚数”或“图表”。</div>}
        </div>
      </aside>
      {selected ? <>
        <section className="oc-viewer" aria-label="原始视频预览">
          <div className="oc-viewer-header"><span className="oc-eyebrow">SOURCE PREVIEW / #{selected.id}</span><span>原始片段 · 静音</span></div>
          <div className={`oc-monitor ${selected.portrait ? 'portrait' : ''}`}><video key={selected.id} src={`${base}/previews/${selected.id}.mp4`} poster={`${base}/previews/${selected.id}.jpg`} controls autoPlay loop muted playsInline preload="metadata" aria-label={`OrenCut ${selected.id} 号原始场景`} /></div>
          <div className="oc-caption"><div><div className="oc-kicker">{selected.group}</div><h2>{selected.title}</h2></div><a href={`${base}/previews/${selected.id}.mp4`} target="_blank" rel="noreferrer">打开原片 ↗</a></div>
          <div className="oc-technical"><div><small>时长</small><strong>{selected.seconds.toFixed(2)} s</strong></div><div><small>画幅</small><strong>{selected.portrait ? '9:16' : '16:9'}</strong></div><div><small>帧率</small><strong>{selected.fps} fps</strong></div><div><small>源帧区间</small><strong>{selected.window[0]}–{selected.window[1]}</strong></div></div>
        </section>
        <aside className="oc-detail" aria-label="场景复用">
          <div className="oc-eyebrow">REUSE WORKFLOW</div><h3>如何复用</h3>
          <article className={`oc-mode ${editable ? 'ready' : ''}`}><span className="oc-mode-tag">{editable ? '已参数化' : '待改编'}</span><h4>{editable ? '在编辑台直接使用' : '交给 Agent 改编'}</h4><p>{editable ? '可编辑项目、金额、配色和动画时长，保留账单移动与结论衔接。' : '原始场景仍包含原片文案、媒体和时间结构，需要按本期素材改编后才能成为 Overlay 模板。'}</p>{editable && <button className="oc-primary" onClick={() => onEdit(nativeKind)}>打开可编辑模板 →</button>}</article>
          <article className="oc-mode"><span className="oc-mode-tag">SOURCE</span><h4>定位动效源码</h4><ul className="oc-sources">{selected.sources.map((s,i) => <li key={`${s.file}-${i}`}><a href={`${base}/source/${selected.slot}/${s.file}.html`} target="_blank" rel="noreferrer"><strong>{s.label} ↗</strong><small>{s.symbol}</small></a></li>)}</ul><p>源码与原始预览都保留在本地 OrenCut 目录中。</p></article>
          <button className="oc-primary" onClick={() => void copy()}>复制 Agent 改编任务</button><button className="oc-secondary" onClick={() => setShowPrompt(v=>!v)}>{showPrompt ? '收起任务内容' : '查看任务内容'}</button>{status && <p role="status" className="oc-status">{status}</p>}{showPrompt && <textarea className="oc-prompt" readOnly value={adaptationPrompt(selected)} aria-label="Agent 改编任务" />}
          <button className="oc-secondary" onClick={onAssistant}>前往制作助手 →</button><p className="oc-footnote">原始素材和字体并非全部随库发布。原预览仅用于参考，未标为「已参数化」的场景不会自动进入时间轴。</p>
        </aside>
      </> : <section className="oc-viewer oc-empty-view">没有匹配的场景，请调整检索条件。</section>}
    </div>
  </main>;
}
