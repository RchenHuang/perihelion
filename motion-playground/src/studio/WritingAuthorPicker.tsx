import { useEffect, useRef, useState } from 'react';
import { studioApi } from './api';
import type { AuthorWorksPage, ReferenceState, WritingReference } from './writing-reference-types';
import type { WritingDimension } from './writing-types';
const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
export function WritingAuthorPicker({ projectId, focus, notes, scenario, references, onImported }: {projectId: string; focus: WritingDimension[]; notes: string; scenario: string; references: WritingReference[]; onImported: (state: ReferenceState) => void}) {
  const [url, setUrl] = useState(''), [page, setPage] = useState<AuthorWorksPage>(), [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);
  const read = async (next = false) => {
    if (active.current || busy) return;
    const controller = new AbortController(); active.current = controller; setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/studio/writing/references/author', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Overlay-Agent': '1'}, body: JSON.stringify({projectId, url: next ? page?.profileUrl : url, cursor: next ? page?.nextCursor : '0'}), signal: controller.signal});
      const result = await response.json(); if (!response.ok) throw new Error(result.error || '作者作品未读取完成');
      if (!controller.signal.aborted) { setPage(result); setSelected([]); setNotice('作品列表已读取。本页包含平台返回的置顶作品，尚未下载或调用Pi。'); }
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '作者作品未读取完成'); }
    finally { if (active.current === controller) { active.current = null; setBusy(false); } }
  };
  const importSelected = async () => {
    if (busy || !page?.listId || !selected.length) return;
    setBusy(true); setError(''); setNotice('');
    try { const result = await studioApi<ReferenceState>('writing/references/author/import', {projectId, listId: page.listId, workIds: selected, focus, notes, scenario}); onImported(result); setSelected([]); setNotice('选中作品已加入下方参考库，按顺序下载、转写并分析。完成后逐条选择写法再启用。'); }
    catch (e) { setError(e instanceof Error ? e.message : '参考未能提交'); }
    finally { setBusy(false); }
  };
  return <section className="wp-author-picker" aria-label="按作者选作品">
    <label>作者主页链接或分享文字<textarea rows={2} value={url} maxLength={3000} onChange={e => {setUrl(e.target.value); setPage(undefined); setSelected([]);}} placeholder="粘贴博主主页的分享文字或链接…" disabled={busy} /></label>
    <div className="wp-actions"><small>沿用本机DouK登录配置，每次只读取一页作品。</small><button type="button" disabled={busy || !url.trim()} onClick={() => void read()}>{busy ? '正在处理…' : '读取作者作品'}</button>{active.current && <button type="button" onClick={() => {active.current?.abort(); setNotice('已停止读取，原列表保留。');}}>停止读取</button>}</div>
    {error && <p className="wp-alert is-error" role="alert">{error}</p>}{notice && <p className="wp-alert" role="status">{notice}</p>}
    {page && <><header className="wp-author-heading"><h3>{page.author || '作者作品'} · 本页 {page.items.length} 条</h3><a href={page.profileUrl} target="_blank" rel="noreferrer">查看作者主页 ↗</a></header>
      <div className="wp-author-works">{page.items.map(work => {
        const imported = references.some(r => r.sourceUrl === work.url), unavailable = work.isImagePost || work.durationSeconds <= 0 || work.durationSeconds > 1800;
        return <article key={work.id} className="wp-author-work"><label><input type="checkbox" checked={selected.includes(work.id)} disabled={busy || imported || unavailable || (!selected.includes(work.id) && selected.length >= 3)} onChange={e => setSelected(ids => e.target.checked ? [...ids, work.id] : ids.filter(id => id !== work.id))} /><span>{work.title || '未命名作品'}<small>{work.pinned ? '置顶 · ' : ''}{new Date(work.createdAt * 1000).toLocaleDateString('zh-CN')} · {duration(work.durationSeconds)}{imported ? ' · 已在参考库' : unavailable ? ' · 暂不支持此作品类型或时长' : ''}</small></span></label><a href={work.url} target="_blank" rel="noreferrer">原作品 ↗</a></article>;
      })}</div>
      <div className="wp-actions"><small>每批最多3条，按下方学习重点分析；整批沿用15分钟任务上限，未完成项可单独重试。</small><button className="wp-primary" type="button" disabled={busy || !selected.length || !focus.length} onClick={() => void importSelected()}>加入选中作品 · {selected.length} 条</button>{page.hasMore && <button type="button" disabled={busy} onClick={() => void read(true)}>读取下一页（清空本页勾选）</button>}</div>
    </>}
  </section>;
}
