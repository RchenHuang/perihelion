import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { memoryApi } from './api';
import { RELATIONS, type Layer, type MemoryEntry, type EntrySummary, type MemoryState, type RuleData, type ModelProfile, type CatalogItem } from './types';
import { WritingReferencePanel } from '../studio/WritingReferencePanel';
import { WritingMemoryPanel } from '../studio/WritingMemoryPanel';
import './memory.css';

const LAYERS: { id: Layer; title: string; hint: string }[] = [
  { id: 'L0', title: '原始案例', hint: '实际选卡与反馈' }, { id: 'L1', title: '表达规则', hint: '确认后纳入长期习惯' },
  { id: 'L2', title: '场景经验', hint: '按口播关系整理' }, { id: 'L3', title: '个人风格', hint: '已确认规则的概括' },
];
const LABELS: Record<string, string> = { raw: '原始记录', draft: '草稿', candidate: '待确认', confirmed: '已确认', disabled: '已停用', derived: '自动整理' };
const EMPTY_RULE: RuleData = { trigger: '', expression: '', content_relation: 'enumeration', strength: 'prefer', timing_requirement: null, preferred_template_ids: [], avoided_template_ids: [], exceptions: [], reason: null, retention: null };
const errorText = (error: unknown) => error instanceof Error ? error.message : '操作没有完成';

export function MemoryWorkspace({ catalog }: { catalog: CatalogItem[] }) {
  const [domain, setDomain] = useState<'motion' | 'writing' | 'references'>('motion');
  return <div className="memory-domain-workspace"><nav className="memory-domains" aria-label="记忆领域"><button type="button" aria-pressed={domain === 'motion'} onClick={() => setDomain('motion')}>动效记忆</button><button type="button" aria-pressed={domain === 'writing'} onClick={() => setDomain('writing')}>写作记忆</button><button type="button" aria-pressed={domain === 'references'} onClick={() => setDomain('references')}>参考口播</button></nav>{domain === 'motion' ? <MotionMemoryWorkspace catalog={catalog} /> : domain === 'writing' ? <WritingMemoryPanel /> : <div className="wp-memory"><WritingReferencePanel /></div>}</div>;
}

function MotionMemoryWorkspace({ catalog }: { catalog: CatalogItem[] }) {
  const [state, setState] = useState<MemoryState | null>(null);
  const [layer, setLayer] = useState<Layer>('L1');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [entry, setEntry] = useState<MemoryEntry | null>(null);
  const [view, setView] = useState<'detail' | 'graph'>('detail');
  const [notice, setNotice] = useState('');
  const [undoId, setUndoId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const [editor, setEditor] = useState<{ id?: string; revision?: number; rule: RuleData } | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<{ id: string; text: string } | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async () => { try { setState(await memoryApi<MemoryState>('state')); } catch (error) { setNotice(errorText(error)); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!state?.jobs.some(j => j.status === 'running' || j.status === 'queued')) return;
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, [state?.jobs, refresh]);
  useEffect(() => {
    let active = true; setEntry(null);
    if (selectedId) void memoryApi<MemoryEntry>('entry?id=' + encodeURIComponent(selectedId)).then(e => active && setEntry(e)).catch(error => active && setNotice(errorText(error)));
    return () => { active = false; };
  }, [selectedId, state]);
  const entries = useMemo(() => state?.entries ?? [], [state?.entries]);
  const list = entries.filter(e => e.layer === layer && (filter === 'all' || e.status === filter) && (!query.trim() || (e.title + '\n' + e.content).toLowerCase().includes(query.trim().toLowerCase())));
  const messages = useMemo(() => entries.filter(e => e.kind === 'chat').sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [entries]);
  useEffect(() => { const box = chatEnd.current?.parentElement; if (box) box.scrollTop = box.scrollHeight; }, [messages.length, sending]);
  const pick = (e: EntrySummary) => { setSelectedId(e.id); if (e.layer !== layer) { setLayer(e.layer); setFilter('all'); setQuery(''); } };
  const mutate = async (endpoint: string, body: unknown) => {
    setBusy(true); setNotice('');
    try {
      const result = await memoryApi<{ actionId?: string; entry?: MemoryEntry }>(endpoint, body);
      if (result.actionId) setUndoId(result.actionId);
      if (result.entry) pick(result.entry);
      await refresh(); setNotice(endpoint === 'action' && (body as { action?: string }).action === 'undo' ? '已撤销。' : '记忆已保存，场景与风格已同步。');
      return true;
    } catch (error) { setNotice(errorText(error)); return false; }
    finally { setBusy(false); }
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault(); if (!message.trim() || sending) return;
    const text = message.trim(); const id = crypto.randomUUID();
    setSending(true); setPending({ id: 'user:' + id, text }); setMessage(''); setNotice('');
    try { const r = await memoryApi<{ reply: string; actionId: string | null; entryId: string | null }>('chat', { message: text, requestId: id, selectedId, catalog }); if (r.actionId) setUndoId(r.actionId); if (r.entryId) { setSelectedId(r.entryId); setLayer("L1"); setFilter("all"); } }
    catch (error) { setNotice(errorText(error)); setMessage(text); }
    finally { await refresh(); setSending(false); setPending(null); }
  };
  const candidates = entries.filter(e => e.layer === 'L1' && e.status === 'candidate').length;
  const activeModel = state?.profiles.find(p => p.id === state.activeProfileId);

  return <section className="memory-workspace" aria-label="动效记忆">
    <header className="memory-header">
      <div><span className="memory-eyebrow">口播怎样变成画面</span><h1>我的动效记忆<span className="memory-live">本地保存</span></h1><p>记录实际选择，让每一期更接近你的表达习惯。</p></div>
      <div className="memory-header-actions"><button onClick={() => setSettings(true)} className={!activeModel?.hasKey ? 'memory-config-needed' : ''}>模型设置{activeModel?.hasKey ? ` · ${activeModel.name}` : ' · 未配置'}</button><button onClick={() => void refresh()} disabled={busy}>刷新</button><button disabled={busy || !(undoId ?? state?.lastUndoId)} onClick={() => void mutate("action", { action: "undo", actionId: undoId ?? state?.lastUndoId }).then(ok => ok && setUndoId(null))}>撤销最近变更</button><button className="memory-primary" onClick={() => setEditor({ rule: { ...EMPTY_RULE } })}>＋ 添加规则</button></div>
    </header>
    <nav className="memory-layers" aria-label="记忆层级">{LAYERS.map(l => <button key={l.id} className={layer === l.id ? 'is-active' : ''} onClick={() => { setLayer(l.id); setFilter('all'); setSelectedId(''); }}><span className="memory-layer-id">{l.id}</span><span><b>{l.title}</b><small>{l.hint}</small></span><strong>{state?.counts[l.id] ?? '—'}</strong></button>)}</nav>
    {notice && <div className="memory-notice" role="status"><span>{notice}</span>{undoId && <button disabled={busy} onClick={() => void mutate('action', { action: 'undo', actionId: undoId }).then(ok => ok && setUndoId(null))}>撤销刚才的变更</button>}<button aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
    <div className="memory-columns">
      <aside className="memory-browser" aria-label="记忆列表">
        <label className="memory-search"><span>⌕</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索口播、规则或模板" aria-label="搜索记忆" /></label>
        {layer === 'L1' && <div className="memory-filters">{[['all', '全部'], ['confirmed', '已确认'], ['candidate', `待确认 ${candidates}`], ['disabled', '已停用']].map(([v, text]) => <button key={v} className={filter === v ? 'is-active' : ''} onClick={() => setFilter(v)}>{text}</button>)}</div>}
        <div className="memory-list">{!state ? <p className="memory-loading">正在读取本地记忆…</p> : list.length ? list.map(e => <button key={e.id} className={`memory-row ${e.id === selectedId ? 'is-active' : ''}`} onClick={() => pick(e)}><span className={`memory-status status-${e.status}`}>{LABELS[e.status]}</span><b>{e.title}</b><p>{e.content.slice(0, 100)}</p><small>{new Date(e.updatedAt).toLocaleDateString('zh-CN')} · {e.sources.length} 个来源</small></button>) : <div className="memory-list-empty"><b>{query ? '没有找到相关记录' : layer === 'L0' ? '案例从制作中积累' : '这里还没有记忆'}</b><p>{query ? '换一个关键词，或切换层级。' : layer === 'L0' ? '导出 JSON 保存草稿；透明视频成功导出后，保存定稿并学习。' : '先添加一条明确规则，或在右侧聊天里说出你的习惯。'}</p></div>}</div>
        <footer className="memory-browser-footer">{state?.storage.engine ?? 'TencentDB Agent Memory'}<br />候选经验经你确认后才生效。</footer>
      </aside>
      <section className="memory-main" aria-label="记忆详情">
        <div className="memory-detail-toolbar"><span>{entry ? `${entry.layer} / ${LABELS[entry.status]}` : '记忆详情'}</span><div><button className={view === 'detail' ? 'is-active' : ''} onClick={() => setView('detail')}>详情</button><button className={view === 'graph' ? 'is-active' : ''} onClick={() => setView('graph')}>来源关系图</button></div></div>
        <div className="memory-detail-scroll">{!entry ? <div className="memory-welcome"><span className="memory-big-index">L0 → L3</span><h2>从一次选择，<br />到可复用的表达。</h2><p>点击左侧记录，查看它的内容、确认状态与原始来源。规则改变后，场景经验和风格会同步更新。</p><div className="memory-welcome-example"><small>可以从这样的习惯开始</small><button onClick={() => setMessage('记住：以后讲多个并列优势时，跟随口播逐项出现。')}>“多个并列优势，跟随口播逐项出现。” <span>↗</span></button><p>示例只用于填入聊天框，不会自动保存。</p></div></div> : view === 'graph' ? <SourceGraph entry={entry} entries={entries} onPick={pick} /> : <>
          <article className="memory-detail"><span className={`memory-status status-${entry.status}`}>{LABELS[entry.status]}</span><h2>{entry.title}</h2><p className="memory-content">{entry.content}</p>
            {entry.layer === 'L1' && <section className="memory-evidence"><h3>适用范围</h3><p>{entry.data.scope === 'project' ? '只用于这一期制作 · ' + String(entry.data.project_id ?? '') : '后续制作可按条件召回'}{entry.data.valid_until ? ' · 截止 ' + String(entry.data.valid_until) : ''}</p>{entry.proposalKind && <p>候选类型：{({ new: '新经验', refinement: '补充原有经验', correction: '更新建议' } as Record<string,string>)[entry.proposalKind] ?? entry.proposalKind}</p>}{!!entry.conflictsWith?.length && <><p>与已有规则存在冲突提示，请查看原文后编辑本条，明确替代哪一条再确认。</p>{entry.conflictsWith.map(id => { const related = entries.find(item => item.id === id); return <button key={id} disabled={!related} onClick={() => related && pick(related)}>{related?.title ?? id} ↗</button>; })}</>}{typeof entry.data.supersedes === 'string' && <p>替代来源：{entry.data.supersedes}</p>}</section>}
            {entry.layer === 'L1' && <><dl className="memory-facts"><dt>适用口播</dt><dd>{String(entry.data.trigger ?? '—')}</dd><dt>表达方式</dt><dd>{String(entry.data.expression ?? '—')}</dd><dt>要求强度</dt><dd>{{ must: "必须这样做", prefer: "优先这样做", avoid: "避免这样做" }[entry.data.strength as RuleData["strength"]]}</dd><dt>时间习惯</dt><dd>{String(entry.data.timing_requirement ?? '未指定')}</dd><dt>信息关系</dt><dd>{RELATIONS[entry.data.content_relation as keyof typeof RELATIONS] ?? '其他'}</dd><dt>推荐模板</dt><dd>{(entry.data.preferred_template_ids as string[] ?? []).map(id => catalog.find(c => c.id === id)?.name ?? id).join('、') || '不限具体模板'}</dd><dt>避免模板</dt><dd>{(entry.data.avoided_template_ids as string[] ?? []).map(id => catalog.find(c => c.id === id)?.name ?? id).join('、') || '未指定'}</dd><dt>例外</dt><dd>{(entry.data.exceptions as string[] ?? []).join('；') || '未指定'}</dd>{typeof entry.data.reason === "string" && entry.data.reason && <><dt>原因</dt><dd>{String(entry.data.reason)}</dd></>}</dl><div className="memory-rule-actions">
              {entry.status === 'candidate' && <button className="memory-primary" disabled={busy} onClick={() => void mutate('action', { action: 'confirm', id: entry.id, revision: entry.revision })}>确认这条经验</button>}
              <button onClick={() => setEditor({ id: entry.id, revision: entry.revision, rule: { ...EMPTY_RULE, ...entry.data } as RuleData })}>编辑规则</button><button disabled={busy} onClick={() => void mutate('action', { action: entry.status === 'disabled' ? 'enable' : 'disable', id: entry.id, revision: entry.revision })}>{entry.status === 'disabled' ? '启用' : entry.status === 'candidate' ? '不采纳' : '停用'}</button>
            </div></>}
            {(entry.layer === 'L2' || entry.layer === 'L3') && <p className="memory-derived-note">由当前已确认规则整理。要改变这里的内容，可以修改来源规则，或在聊天里说明想调整的习惯。</p>}
            {entry.kind === 'case' && <CaseDetail entry={entry} />}
            <section className="memory-evidence"><h3>来源与依据 <span>{entry.sources.length}</span></h3>{entry.sources.length ? entry.sources.map(id => { const source = entries.find(e => e.id === id); return <button key={id} onClick={() => source && pick(source)} disabled={!source}><span>{source?.layer ?? '—'}</span><div><b>{source?.title ?? '来源暂不可用'}</b><p>{source?.content.slice(0, 160) ?? id}</p></div><i>↗</i></button>; }) : <p>这是原始记录，没有更早的派生来源。</p>}</section>
            <small className="memory-record-meta">版本 {entry.revision} · {new Date(entry.updatedAt).toLocaleString('zh-CN')}</small>
          </article></>}
        </div>
      </section>
      <aside className="memory-chat" aria-label="记忆聊天管理"><header><b>与记忆对话</b><span>{sending ? '正在处理…' : '明确指令立即生效'}</span></header>{selectedId && <div className="memory-chat-context">正在查看 · {entries.find(e => e.id === selectedId)?.title}</div>}
        <div className="memory-chat-messages" aria-live="polite">{!messages.length && <div className="memory-chat-intro"><span>你来决定，<br />哪些经验值得留下。</span><p>可以查询“我的列举习惯是什么”，也可以说“记住这个方法”或“停用当前规则”。每次变更都可撤销。</p></div>}{messages.map(m => <div key={m.id} className={`memory-chat-bubble ${m.title === '你的消息' ? 'is-user' : ''}`}><small>{m.title}</small><p>{m.content}</p></div>)}{pending && !messages.some(m => m.id === pending.id) && <div className="memory-chat-bubble is-user"><small>你的消息</small><p>{pending.text}</p></div>}{sending && <p className="memory-chat-working">正在读取记忆并处理你的指令…</p>}<div ref={chatEnd} /></div>
        <form className="memory-chat-input" onSubmit={send}><label className="sr-only" htmlFor="memory-message">给记忆助手的消息</label><textarea id="memory-message" value={message} onChange={e => setMessage(e.target.value)} placeholder="告诉它你的习惯，或查询已有记忆…" rows={3} onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} /><div><small>⌘ / Ctrl + Enter 发送</small><button className="memory-primary" disabled={sending || !message.trim()}>{sending ? '处理中' : '发送 ↗'}</button></div></form>
      </aside>
    </div>
    {state && state.jobs.length > 0 && <div className="memory-jobs" aria-label="导出学习状态">{state.jobs.slice(0, 3).map(j => <span key={j.id}><i className={'job-' + j.status} />{({ queued: '等待学习', running: '正在学习', waiting_config: '案例已保存，配置模型后学习', done: '学习检查完成', failed: '学习未完成' })[j.status]}{j.error && <small title={j.error}> · {j.error}</small>}{j.status === 'failed' && <button onClick={() => void mutate('retry', { id: j.id })}>重试</button>}</span>)}</div>}
    {settings && <ModelSettings state={state} onClose={() => setSettings(false)} onRefresh={refresh} />}
    {editor && <RuleEditor catalog={catalog} rules={entries.filter(item => item.layer === 'L1' && item.status === 'confirmed' && item.id !== editor.id)} initial={editor.rule} onClose={() => setEditor(null)} busy={busy} onSave={async rule => { if (await mutate('rule', { rule, id: editor.id, revision: editor.revision, catalog })) setEditor(null); }} />}
  </section>;
}

function CaseDetail({ entry }: { entry: MemoryEntry }) {
  const doc = entry.data.final as { cards?: { id: string; kind: string; start: number; end: number; params: Record<string, unknown> }[] } | undefined;
  const catalog = entry.data.catalog as CatalogItem[] ?? [];
  const cues = entry.data.cues as { text: string; start: number; end: number }[] ?? [];
  return <section className="memory-case"><h3>口播与最终选卡</h3>{doc?.cards?.map(c => <div key={c.id}><small>{c.start.toFixed(2)}–{c.end.toFixed(2)} 秒</small><b>{catalog.find(t => t.id === c.kind)?.name ?? c.kind}</b><p>{catalog.find(t => t.id === c.kind)?.description}</p><blockquote>{cues.filter(s => s.start < c.end && s.end > c.start).map(s => s.text).join(' ') || '这段没有关联字幕。'}</blockquote><details><summary>实际参数</summary><pre>{JSON.stringify(c.params, null, 2)}</pre></details></div>)}</section>;
}

function SourceGraph({ entry, entries, onPick }: { entry: MemoryEntry; entries: EntrySummary[]; onPick: (e: EntrySummary) => void }) {
  const relevant = new Map<string, EntrySummary>();
  const visit = (e: EntrySummary) => { if (relevant.has(e.id)) return; relevant.set(e.id, e); for (const id of e.sources) { const s = entries.find(x => x.id === id); if (s) visit(s); } };
  visit(entry);
  const nodes = LAYERS.flatMap((l, column) => [...relevant.values()].filter(e => e.layer === l.id).map((e, row) => ({ e, x: 12 + column * 176, y: 62 + row * 104 })));
  const height = Math.max(270, ...nodes.map(n => n.y + 105));
  return <div className="memory-graph"><h2>这条记忆从哪里来</h2><p>点击节点查看原始内容。这里只显示当前记忆和它的来源，不把候选当成确认规则。</p><div className="memory-graph-scroll"><div className="memory-graph-canvas" style={{ height }}>
    <svg width="704" height={height} aria-hidden="true">{nodes.flatMap(n => n.e.sources.map(id => { const s = nodes.find(x => x.e.id === id); return s ? <path key={n.e.id + id} d={`M${s.x + 150},${s.y + 36} C${s.x + 176},${s.y + 36} ${n.x - 26},${n.y + 36} ${n.x},${n.y + 36}`} /> : null; }))}</svg>
    {LAYERS.map((l, i) => <div key={l.id} className="memory-graph-heading" style={{ left: 12 + i * 176 }}>{l.id}<span>{l.title}</span></div>)}
    {nodes.map(n => <button key={n.e.id} className={`memory-graph-node ${n.e.id === entry.id ? 'is-selected' : ''} status-${n.e.status}`} style={{ left: n.x, top: n.y }} onClick={() => onPick(n.e)}><small>{LABELS[n.e.status]}</small><b>{n.e.title}</b></button>)}
  </div></div><small className="memory-record-meta">实线表示已保存的来源引用。</small></div>;
}

function Modal({ children, title, onClose }: { children: React.ReactNode; title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog className="memory-modal" ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} aria-label={title}><header><h2>{title}</h2><button onClick={onClose} aria-label="关闭">×</button></header>{children}</dialog>;
}
function RuleEditor({ catalog, rules, initial, onSave, onClose, busy }: { catalog: CatalogItem[]; rules: EntrySummary[]; initial: RuleData; onSave: (r: RuleData) => Promise<void>; onClose: () => void; busy: boolean }) {
  const [rule, setRule] = useState(initial);
  return <Modal title="明确一条表达规则" onClose={onClose}><form className="memory-form" onSubmit={e => { e.preventDefault(); void onSave(rule); }}><div className="memory-form-pair"><label>适用范围<select value={rule.scope ?? 'user'} onChange={e => setRule({ ...rule, scope: e.target.value as RuleData['scope'], project_id: e.target.value === 'user' ? undefined : rule.project_id })}><option value="user">后续制作</option><option value="project">只限某期制作</option></select></label>{rule.scope === 'project' && <label>本期制作编号<input required value={rule.project_id ?? ''} onChange={e => setRule({ ...rule, project_id: e.target.value })} /></label>}</div><label>替代已确认的旧规则（可选）<select value={rule.supersedes ?? ''} onChange={e => setRule({ ...rule, supersedes: e.target.value || undefined })}><option value="">保留原有规则</option>{rules.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>什么口播适用<input required value={rule.trigger} onChange={e => setRule({ ...rule, trigger: e.target.value })} placeholder="例如：列举多个并列优势" /></label><label>希望怎样表达<textarea required rows={3} value={rule.expression} onChange={e => setRule({ ...rule, expression: e.target.value })} placeholder="例如：跟随讲述逐项出现" /></label><div className="memory-form-pair"><label>信息关系<select value={rule.content_relation} onChange={e => setRule({ ...rule, content_relation: e.target.value as RuleData['content_relation'] })}>{Object.entries(RELATIONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><label>要求强度<select value={rule.strength} onChange={e => setRule({ ...rule, strength: e.target.value as RuleData['strength'] })}><option value="prefer">优先这样做</option><option value="must">必须这样做</option><option value="avoid">避免这样做</option></select></label></div><div className="memory-form-pair"><label>优先模板（可选）<select multiple value={rule.preferred_template_ids} onChange={e => setRule({ ...rule, preferred_template_ids: [...e.target.selectedOptions].map(o => o.value) })}>{catalog.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>避免模板（可选）<select multiple value={rule.avoided_template_ids} onChange={e => setRule({ ...rule, avoided_template_ids: [...e.target.selectedOptions].map(o => o.value) })}>{catalog.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div><p>不选模板时，仅保存表达习惯。按住 ⌘ / Ctrl 可多选或取消。</p><label>时间习惯（可选）<input value={rule.timing_requirement ?? ''} onChange={e => setRule({ ...rule, timing_requirement: e.target.value || null })} /></label><label>原因（可选）<input value={rule.reason ?? ''} onChange={e => setRule({ ...rule, reason: e.target.value || null })} /></label><label>例外（每行一条）<textarea rows={2} value={rule.exceptions.join('\n')} onChange={e => setRule({ ...rule, exceptions: e.target.value.split('\n').filter(Boolean) })} /></label><p>保存后立即按所选范围生效；可撤销。替代旧规则会保留来源。</p><footer><button type="button" onClick={onClose}>取消</button><button className="memory-primary" disabled={busy}>{busy ? '保存中…' : '保存规则'}</button></footer></form></Modal>;
}
function ModelSettings({ state, onClose, onRefresh }: { state: MemoryState | null; onClose: () => void; onRefresh: () => Promise<void> }) {
  const [form, setForm] = useState({ id: '', name: '', provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: '', apiKey: '', makeActive: true });
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const edit = (p: ModelProfile) => setForm({ ...p, apiKey: '', makeActive: true });
  const save = async (test: boolean) => { setBusy(true); setNotice(''); try { const saved = await memoryApi<Pick<MemoryState, 'profiles' | 'activeProfileId'>>('settings', form); if (!form.id) setForm(f => ({ ...f, id: saved.profiles[saved.profiles.length - 1]?.id ?? '' })); await onRefresh(); if (test) { await memoryApi('test-model', {}); setNotice('连接成功，配置已保存。'); } else setNotice('配置已保存；等待中的学习任务将继续。'); } catch (error) { setNotice(errorText(error)); } finally { setBusy(false); setForm(f => ({ ...f, apiKey: '' })); } };
  return <Modal title="模型设置" onClose={onClose}><div className="memory-models">{state?.profiles.map(p => <button key={p.id} className={state.activeProfileId === p.id ? 'is-active' : ''} onClick={() => edit(p)}><b>{p.name}</b><span>{p.model} · {p.hasKey ? '密钥已保存' : '未填密钥'}</span>{state.activeProfileId === p.id && <small>当前使用</small>}</button>)}{form.id && <button onClick={() => setForm({ id: '', name: '', provider: 'custom', baseUrl: '', model: '', apiKey: '', makeActive: true })}>＋ 新配置</button>}</div><form className="memory-form" onSubmit={e => { e.preventDefault(); void save(false); }}><div className="memory-form-pair"><label>配置名称<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="例如：我的 DeepSeek" /></label><label>服务商<select value={form.provider} onChange={e => { const provider = e.target.value; setForm({ ...form, provider, baseUrl: provider === 'deepseek' ? 'https://api.deepseek.com' : provider === 'minimax' ? 'https://api.minimax.io/v1' : '' }); }}><option value="deepseek">DeepSeek</option><option value="kimi">Kimi</option><option value="qwen">Qwen</option><option value="minimax">MiniMax</option><option value="custom">其他兼容接口</option></select></label></div><label>接口地址<input required type="url" value={form.baseUrl} onChange={e => setForm({ ...form, baseUrl: e.target.value })} placeholder="填写你实际使用的 API Base URL" /></label><label>模型名称<input required value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} placeholder="填写服务商提供的模型 ID" /></label><label>API 密钥<input type="password" autoComplete="off" value={form.apiKey} onChange={e => setForm({ ...form, apiKey: e.target.value })} placeholder={form.id ? '已保存的密钥不显示；留空保留' : '在此填写，不需要发到聊天里'} /></label><label className="memory-checkbox"><input type="checkbox" checked={form.makeActive} onChange={e => setForm({ ...form, makeActive: e.target.checked })} />使用这套配置处理记忆聊天和导出学习</label><p>支持兼容 Chat Completions 的接口。密钥仅保存在本地后端；调用时发送相关记忆与案例文本。</p>{notice && <p role="status" className="memory-settings-notice">{notice}</p>}<footer><button type="button" disabled={busy} onClick={() => void save(true)}>保存并测试连接</button><button className="memory-primary" disabled={busy}>{busy ? '处理中…' : '保存配置'}</button></footer></form></Modal>;
}
