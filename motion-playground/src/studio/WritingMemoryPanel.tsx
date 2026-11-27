import { useCallback, useEffect, useRef, useState } from 'react';
import { studioApi } from './api';
import type { WritingMemoryState, WritingRule } from './writing-types';
import './WritingPanel.css';
import { WritingPromptDetails, WritingCaseDetails } from './WritingEvidenceDetails';

const statusNames: Record<WritingRule['status'], string> = { candidate: '待你确认', confirmed: '正在使用', ignored: '已忽略', disabled: '已停用' };
const audienceNames = { technical: '有一定基础', beginner: '无基础观众', all: '所有观众' };
const scenarioNames = { project_intro: '项目介绍', tutorial: '操作教程', opinion: '观点表达', all: '所有内容' };
const dimensionNames = { structure: '讲解结构', wording: '用词', reasoning: '讲解思路' };
type RulePatch = Pick<WritingRule, 'trigger' | 'expression' | 'audience' | 'scenario' | 'exceptions' | 'reason'>;

export function WritingMemoryPanel({ caseId, refreshKey, compact = false }: { caseId?: string; refreshKey?: string; compact?: boolean }) {
  const [memory, setMemory] = useState<WritingMemoryState>();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<WritingRule>();
  const [undoable, setUndoable] = useState<string[]>([]);
  const alive = useRef(true);
  const busy = useRef(false);
  const refreshVersion = useRef(0);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    const version = ++refreshVersion.current;
    try {
      const result = await studioApi<{ memory: WritingMemoryState }>('writing/memory');
      if (alive.current && version === refreshVersion.current) { setMemory(result.memory); setLoadError(''); }
    } catch (caught) { if (alive.current && version === refreshVersion.current) setLoadError(caught instanceof Error ? caught.message : '写作记忆暂时无法读取。'); }
  }, []);
  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { alive.current = false; window.clearInterval(timer); };
  }, [refresh, refreshKey]);

  const mutate = async (rule: WritingRule, action: 'remember' | 'edit' | 'ignore' | 'disable' | 'restore' | 'undo' | 'replace', patch?: RulePatch, target?: WritingRule) => {
    if (busy.current) return;
    busy.current = true; ++refreshVersion.current; setPending(rule.id); setError(''); setNotice('');
    try {
      const { memory: next } = await studioApi<{ memory: WritingMemoryState }>(action === 'undo' ? 'writing/undo' : 'writing/memory', { ruleId: rule.id, revision: rule.revision, ...(action === 'undo' ? {} : { action, ...(patch ? { patch } : {}), ...(target ? { replaceRuleId: target.id, replaceRevision: target.revision } : {}) }) });
      if (alive.current) {
        setMemory(next); setEditing(undefined);
        setUndoable(previous => action === 'undo' ? previous.filter(id => id !== rule.id) : [...new Set([...previous, rule.id])]);
        setNotice(action === 'undo' ? '已撤回最近变更；关联的替代操作会一起恢复。' : action === 'replace' ? '已采用新经验并停用所选旧经验，可整体撤回。' : action === 'ignore' ? '已忽略，这条经验不会用于写稿。' : action === 'disable' ? '已停用，后续写稿不再使用。' : action === 'restore' && rule.status === 'ignored' ? '已恢复为候选，确认记住后才会用于写稿。' : '已记住，后续会按适用范围使用。');
      }
    } catch (caught) { if (alive.current) setError(caught instanceof Error ? caught.message : '经验没有保存，请重试。'); }
    finally { busy.current = false; if (alive.current) setPending(''); }
  };

  const rules = (memory?.rules ?? []).filter(rule => (!caseId || rule.caseId === caseId) && (filter === 'all' || rule.status === filter) && (!query.trim() || `${rule.trigger}\n${rule.expression}\n${rule.reason}`.toLowerCase().includes(query.trim().toLowerCase())));
  const candidates = memory?.rules.filter(rule => rule.status === 'candidate' && (!caseId || rule.caseId === caseId)).length ?? 0;
  return <section className={'wp-memory' + (compact ? ' is-compact' : '')} aria-label={caseId ? '本期候选写作经验' : '写作记忆'}>
    <header className="wp-section-head"><div><span className="wp-eyebrow">{caseId ? 'AFTER THE FINAL DRAFT' : 'WRITING / MEMORY'}</span><h2>{caseId ? '这一篇，留下哪些经验？' : '我的写作记忆'}</h2><p>只记住你确认的写法。每条经验都保留适用范围和原话来源。</p></div><button type="button" disabled={!!pending} onClick={() => void refresh()}>刷新</button></header>
    {(error || loadError) && <p className="wp-alert is-error" role="alert">{error || loadError}</p>}
    {notice && <p className="wp-alert" role="status">{notice}</p>}
    <div className="wp-memory-tools"><div className="wp-filter" aria-label="按经验状态筛选">{[['all', '全部'], ['candidate', `待确认 ${candidates}`], ['confirmed', '正在使用'], ['disabled', '已停用'], ['ignored', '已忽略']].map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? 'is-active' : ''} onClick={() => setFilter(value)}>{label}</button>)}</div>{!compact && <label className="wp-search"><span className="wp-sr-only">搜索写作经验</span><input placeholder="搜索适用场景或写法" value={query} onChange={event => setQuery(event.target.value)} /></label>}</div>
    {!memory ? <p className="wp-empty" role="status">正在读取本地写作记忆…</p> : !rules.length ? <p className="wp-empty">{caseId ? '本期暂时没有这个状态的写作经验。稿件确认后，会在这里整理少量候选。' : '这里还没有符合条件的经验。完成选稿与修改后，确认稿件即可开始积累。'}</p> : <div className="wp-rule-list">{rules.map(rule => {
      const sourceCase = memory.cases.find(item => item.id === rule.caseId);
      return <article className={'wp-rule status-' + rule.status} key={rule.id}>
        <header><span className={'wp-badge status-' + rule.status}>{statusNames[rule.status]}</span><small>{audienceNames[rule.audience]} · {scenarioNames[rule.scenario]}{rule.dimension ? ` · ${dimensionNames[rule.dimension]}` : ''}</small></header>
        <h3>{rule.expression}</h3><p className="wp-rule-trigger">适用：{rule.trigger}</p>
        {rule.reason && <p className="wp-muted">{rule.reason}</p>}
        {!!rule.exceptions.length && <p className="wp-muted">例外：{rule.exceptions.join('；')}</p>}
        {!!rule.potentialConflicts?.length && <details className="wp-evidence"><summary>相同适用条件有不同写法 · {rule.potentialConflicts.length}</summary><p className="wp-muted">这些写法可能互补，也可能需要更新。请比较原文后决定保留两条，或用本条替代一条旧经验。</p>{rule.potentialConflicts.map(link => { const target = memory.rules.find(item => item.id === link.ruleId); return target && <blockquote key={link.ruleId}><p>{target.expression}</p><small>旧经验版本 {target.revision} · {target.trigger}</small>{rule.status === 'candidate' && <div className="wp-actions"><button disabled={!!pending} onClick={() => void mutate(rule, 'replace', undefined, target)}>采用本条并停用这条旧经验</button></div>}</blockquote>; })}</details>}
        {(rule.supersedes || rule.supersededBy) && <p className="wp-muted">{rule.supersedes ? '由你确认替代旧经验' : '已被新经验替代'} · {rule.supersedes?.ruleId ?? rule.supersededBy?.ruleId}</p>}
        <details className="wp-evidence"><summary>查看来源与修改依据{sourceCase ? ` · ${sourceCase.projectName}` : ''}</summary>{sourceCase && <p className="wp-muted">来源稿件：{sourceCase.finalTitle} · 定稿于 {new Date(sourceCase.approvedAt).toLocaleString('zh-CN')}</p>}{rule.evidence.length ? rule.evidence.map((evidence, index) => <blockquote key={evidence.messageId + ':' + index}><p>{evidence.quote}</p><small>引用的反馈或人工修改片段</small></blockquote>) : <p className="wp-muted">这条规则没有保存引用的反馈片段。</p>}{sourceCase && <WritingCaseDetails caseId={sourceCase.id}/>}<small>规则版本 {rule.revision} · 更新于 {new Date(rule.updatedAt).toLocaleString('zh-CN')}</small></details>
        {editing?.id === rule.id ? <RuleEditor key={editing.id} rule={editing} pending={!!pending} onCancel={() => setEditing(undefined)} onSave={patch => void mutate(editing, 'edit', patch)} /> : <div className="wp-actions">
          {rule.status === 'candidate' && <><button className="wp-primary" disabled={!!pending} onClick={() => void mutate(rule, 'remember')}>{pending === rule.id ? '保存中…' : '记住'}</button><button disabled={!!pending} onClick={() => setEditing(rule)}>编辑后记住</button><button disabled={!!pending} onClick={() => void mutate(rule, 'ignore')}>忽略</button></>}
          {rule.status === 'confirmed' && <><button disabled={!!pending} onClick={() => setEditing(rule)}>编辑经验</button><button disabled={!!pending} onClick={() => void mutate(rule, 'disable')}>停用</button></>}
          {rule.status === 'disabled' && <button disabled={!!pending} onClick={() => void mutate(rule, 'restore')}>重新启用</button>}
          {rule.status === 'ignored' && <button disabled={!!pending} onClick={() => void mutate(rule, 'restore')}>恢复为候选</button>}
          {(undoable.includes(rule.id) || rule.revision > 1) && <button className="wp-quiet" disabled={!!pending} onClick={() => void mutate(rule, 'undo')}>撤回最近变更</button>}
        </div>}
      </article>;
    })}</div>}
    {!compact && memory && <details className="wp-derived"><summary>查看按场景整理的经验与个人风格</summary><p className="wp-muted">以下内容由当前已确认规则整理，停用或撤回后同步更新。</p>{memory.scenes.map(scene => <article key={scene.title}><h3>{scene.title}</h3><p className="wp-pre">{scene.content}</p></article>)}<article><h3>个人表达偏好</h3><p className="wp-pre">{memory.style.content || '还没有足够的已确认经验。'}</p></article></details>}
    {!compact && memory && <details className="wp-derived"><summary>已保存的定稿案例 · {memory.cases.length}</summary>{memory.cases.length ? memory.cases.map(item => <article key={item.id}><h3>{item.projectName}</h3><p>{item.finalTitle}</p><small>{new Date(item.approvedAt).toLocaleString('zh-CN')} · {item.id}</small><WritingCaseDetails caseId={item.id}/></article>) : <p className="wp-muted">确认第一篇稿件后，选稿和修改过程会保存在这里。</p>}</details>}
    {compact && caseId && <WritingCaseDetails caseId={caseId}/>}
    {!compact && <WritingPromptDetails/>}
  </section>;
}

function RuleEditor({ rule, pending, onSave, onCancel }: { rule: WritingRule; pending: boolean; onSave: (patch: RulePatch) => void; onCancel: () => void }) {
  const [form, setForm] = useState<RulePatch>({ trigger: rule.trigger, expression: rule.expression, audience: rule.audience, scenario: rule.scenario, exceptions: rule.exceptions, reason: rule.reason });
  return <form className="wp-form wp-rule-editor" onSubmit={event => { event.preventDefault(); onSave({ ...form, trigger: form.trigger.trim(), expression: form.expression.trim() }); }}><label>什么时候适用<textarea required rows={2} value={form.trigger} onChange={event => setForm({ ...form, trigger: event.target.value })} /></label><label>希望怎样写<textarea required rows={3} value={form.expression} onChange={event => setForm({ ...form, expression: event.target.value })} /></label><div className="wp-form-pair"><label>适用观众<select value={form.audience} onChange={event => setForm({ ...form, audience: event.target.value as RulePatch['audience'] })}>{Object.entries(audienceNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>内容类型<select value={form.scenario} onChange={event => setForm({ ...form, scenario: event.target.value as RulePatch['scenario'] })}>{Object.entries(scenarioNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><label>例外，每行一条<textarea rows={2} value={form.exceptions.join('\n')} onChange={event => setForm({ ...form, exceptions: event.target.value.split('\n').filter(line => line.trim()) })} /></label><label>原因<input value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })} /></label><p className="wp-muted">点击“保存并记住”后，这条经验开始用于后续写稿。</p><div className="wp-actions"><button type="button" disabled={pending} onClick={onCancel}>取消</button><button className="wp-primary" type="submit" disabled={pending || !form.trigger.trim() || !form.expression.trim()}>{pending ? '保存中…' : '保存并记住'}</button></div></form>;
}
