import { useCallback, useEffect, useState } from 'react';
import { studioApi } from './api';
import type { WritingComparison } from './writing-reference-types';
import './WritingComparisonPanel.css';

const armNames = { baseline: '共同资料与本期要求', memory: '增加长期写作经验', reference: '增加参考写法', combined: '增加长期经验与参考写法' };
const contrastNames = { combined: '长期经验＋参考写法', memory: '仅长期写作经验', reference: '仅参考写法' };
function EditingReport({ comparison, busy, save }: { comparison: WritingComparison; busy: boolean; save: (input: Record<string, unknown>) => Promise<void> }) {
  const existing = comparison.editingReport;
  const [side, setSide] = useState<'a' | 'b'>(existing?.side ?? (comparison.vote === 'b' ? 'b' : 'a'));
  const [count, setCount] = useState(existing?.editingCount?.toString() ?? '');
  const [minutes, setMinutes] = useState(existing?.editingMinutes?.toString() ?? '');
  return <details><summary>{existing ? '修改本次改稿记录' : '记录后续改稿情况（可选）'}</summary>
    <p className="wp-muted">实际修改后手动填写，留空表示未记录；这不是自动计时。一次选择不能证明长期效果。</p>
    <div className="wp-form">
      <label>实际修改的稿件<select value={side} onChange={e => setSide(e.target.value as 'a' | 'b')}><option value="a">A 稿</option><option value="b">B 稿</option></select></label>
      <label>修改次数<input type="number" min="0" max="10000" step="1" value={count} onChange={e => setCount(e.target.value)} /></label>
      <label>修改耗时（分钟）<input type="number" min="0" max="10000" step="any" value={minutes} onChange={e => setMinutes(e.target.value)} /></label>
      <button type="button" disabled={busy || (!count.trim() && !minutes.trim()) || Number(count) < 0 || Number(minutes) < 0} onClick={() => void save({ comparisonId: comparison.id, side, ...(count.trim() ? { editingCount: Number(count) } : {}), ...(minutes.trim() ? { editingMinutes: Number(minutes) } : {}) })}>保存改稿记录</button>
    </div>
  </details>;
}
function ComparisonCard({ item: c, busy, run }: { item: WritingComparison; busy: boolean; run: (route: string, input: Record<string, unknown>) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const armLabel = (side: 'a' | 'b') => {
    const arm = side === 'a' ? c.armA : c.armB;
    return arm ? armNames[arm] : c.personalizedSide === side ? armNames.combined : armNames.baseline;
  };
  return <article className="wp-comparison"><header><strong>{new Date(c.createdAt).toLocaleString('zh-CN')}</strong><small>{c.trial ? `第 ${c.trial} 组 · ` : ''}{({ queued: '排队中', running: '生成中', done: '已生成', failed: '未完成', cancelled: '已停止' })[c.status]}</small></header>
    {c.error && <p className="wp-alert is-error" role="alert">{c.error}</p>}
    {c.status === 'done' && <><div className="wp-comparison-pair">{(['a', 'b'] as const).map(side => <details key={side}><summary>{side.toUpperCase()} 稿{c.vote && ` · ${armLabel(side)}`}</summary><p className="wp-script">{c[side]?.script || '没有返回稿件正文'}</p></details>)}</div>
      {c.vote ? <><p className="wp-muted">你的选择：{c.vote === 'tie' ? '差不多' : c.vote.toUpperCase() + ' 稿'}{c.reason ? ' · ' + c.reason : ''}<br />规则 {c.ruleIds?.length ?? 0} 条 · 参考 {c.referenceIds?.length ?? 0} 篇 · 记忆版本 {c.memoryVersion?.slice(0, 12) ?? '未记录'}<br />一次选择作为本次对比结果，后续仍可继续验证。</p>
        <details className="wp-comparison-evidence"><summary>查看这次比较的条件</summary><dl><dt>比较因素</dt><dd>{contrastNames[c.contrast ?? 'combined']}</dd><dt>资料快照</dt><dd>{c.snapshotHash?.slice(0, 20) ?? '旧记录未保存'}</dd><dt>生成版本</dt><dd>{c.promptVersion ?? '未记录'}</dd><dt>模型</dt><dd>{c.modelConfig ? `${c.modelConfig.provider} / ${c.modelConfig.model}` : '旧记录未保存'}</dd></dl></details>
        {c.editingReport && <p className="wp-muted">改稿自报：{c.editingReport.side.toUpperCase()} 稿{c.editingReport.editingCount !== undefined ? ` · ${c.editingReport.editingCount} 次修改` : ''}{c.editingReport.editingMinutes !== undefined ? ` · ${c.editingReport.editingMinutes} 分钟` : ''}</p>}
        <EditingReport comparison={c} busy={busy} save={input => run('writing/compare/editing', input)} />
      </> : <div className="wp-form"><p className="wp-muted">两稿顺序已随机安排，选择后再揭示各自使用的经验。</p><label>选择理由，可留空<input value={reason} maxLength={2000} onChange={e => setReason(e.target.value)} placeholder="具体哪段更自然、哪里需要修改…" /></label><div className="wp-actions">{(['a', 'b', 'tie'] as const).map(vote => <button disabled={busy} key={vote} onClick={() => void run('writing/compare/vote', { comparisonId: c.id, vote, reason })}>{vote === 'tie' ? '差不多' : '更喜欢 ' + vote.toUpperCase() + ' 稿'}</button>)}</div></div>}
    </>}
  </article>;
}
export function WritingComparisonPanel({ projectId, revision, disabled }: { projectId: string; revision: number; disabled: boolean }) {
  const [items, setItems] = useState<WritingComparison[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [contrast, setContrast] = useState<'combined' | 'memory' | 'reference'>('combined');
  const [repetitions, setRepetitions] = useState(1);
  const refresh = useCallback(async () => { try { const r = await studioApi<{ comparisons: WritingComparison[] }>('writing/comparisons?projectId=' + encodeURIComponent(projectId)); setItems(r.comparisons); setError(''); } catch (e) { setError(e instanceof Error ? e.message : '对比读取失败'); } }, [projectId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const pending = items.some(c => ['queued', 'running'].includes(c.status));
  useEffect(() => { if (!pending) return; const timer = setInterval(() => void refresh(), 2000); return () => clearInterval(timer); }, [pending, refresh]);
  const run = async (route: string, input: Record<string, unknown>) => { if (busy) return; setBusy(true); setError(''); try { const r = await studioApi<{ comparisons: WritingComparison[] }>(route, { projectId, ...input }); setItems(r.comparisons); } catch (e) { setError(e instanceof Error ? e.message : '对比未完成'); } finally { setBusy(false); } };
  return <details className="wp-comparisons"><summary>比较经验与参考是否让稿子更合适</summary>
    <p className="wp-muted">固定同一份研究、观点、本期反馈和模型，每组只读两篇。选择后揭示条件，评估额外长期经验或参考写法的收益。</p>
    {error && <p className="wp-alert is-error" role="alert">{error}</p>}
    <div className="wp-comparison-controls"><label>这次比较什么<select disabled={busy || pending} value={contrast} onChange={e => setContrast(e.target.value as typeof contrast)}>{Object.entries(contrastNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>重复组数<select disabled={busy || pending} value={repetitions} onChange={e => setRepetitions(Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option value={n} key={n}>{n} 组 · {n * 2} 篇稿</option>)}</select></label></div>
    <p className="wp-muted">对照稿仍包含共同资料与本期要求；每组调用当前文稿模型两次。多组比较会使用同一份可恢复快照。</p>
    <button type="button" disabled={disabled || busy || pending} onClick={() => void run('writing/compare', { revision, contrast, repetitions })}>{pending ? '正在生成盲选稿…' : `生成 ${repetitions} 组盲选稿 · 调用 ${repetitions * 2} 次`}</button>
    {disabled && <p className="wp-muted">确认本期观点后即可比较。</p>}
    <div aria-live="polite" className="wp-comparison-progress">{pending ? '正在处理，结果会自动更新。你可以先继续其他制作。' : ''}</div>
    {items.map(c => <ComparisonCard key={c.id} item={c} busy={busy} run={run} />)}
  </details>;
}
