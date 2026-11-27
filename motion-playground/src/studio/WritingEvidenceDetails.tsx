import { useState } from 'react';
import { studioApi } from './api';
import type { WritingCase } from './writing-types';
export function WritingPromptDetails() {
  const [prompt, setPrompt] = useState<{ version: string; text: string }>(), [error, setError] = useState('');
  return <details className="wp-derived" onToggle={e => { if (e.currentTarget.open && !prompt) void studioApi<{ version: string; text: string }>('writing/prompt').then(setPrompt).catch(e => setError(e instanceof Error ? e.message : '提示词暂时无法读取')); }}><summary>查看经验提取方式与提示词原文</summary><p className="wp-muted">提取重点是结构、用词和讲解思路。候选经验需引用真实反馈或修改片段，确认后才会使用。</p>{error && <p className="wp-alert is-error">{error}</p>}{prompt ? <><small>Overlay 自定义提示词 · 版本 {prompt.version}</small><pre className="wp-reference-prompt">{prompt.text}</pre></> : <p className="wp-muted">正在读取…</p>}</details>;
}
export function WritingCaseDetails({ caseId }: { caseId: string }) {
  const [source, setSource] = useState<WritingCase>(), [error, setError] = useState('');
  return <details className="wp-evidence" onToggle={e => { if (e.currentTarget.open && !source) void studioApi<{ case: WritingCase }>('writing/case?id=' + encodeURIComponent(caseId)).then(x => setSource(x.case)).catch(e => setError(e instanceof Error ? e.message : '案例暂时无法读取')); }}><summary>查看本篇选稿与修改依据</summary>{error && <p className="wp-alert is-error">{error}</p>}{source ? <>
    <p className="wp-muted">{source.drafts.length} 个稿件版本 · {source.feedback.length} 条反馈 · {source.selections?.length ?? 0} 次选择{source.learningPromptVersion ? ' · 提取提示词 ' + source.learningPromptVersion : ''}</p>
    {source.selections?.map(s => <article key={s.id}><p>在 {s.candidateIds.length} 篇候选中选择一篇；{s.reason || '没有填写明确理由'}</p><small>{s.reasonTags.map(t => ({ structure: '讲解结构', wording: '用词', reasoning: '讲解思路' })[t]).join('、') || '没有指定侧重'}</small></article>)}
    {source.feedback.map(f => <article key={f.id}><small>{f.kind === 'manual_edit' ? '人工修改片段' : f.kind === 'selection_reason' ? '选择理由' : '讨论反馈'} · {f.scope === 'this_script' ? '仅本期，不提炼长期规则' : f.scope === 'long_term' ? '希望以后也这样写' : '适用范围待判断'}</small>{f.edit ? <>{!!f.feedbackReasons?.length && <p>修改原因：{f.feedbackReasons.map(reason => ({ too_generic: '太空泛', not_my_voice: '不像我说话', order: '解释顺序不对', factual_error: '事实有误' })[reason]).join('、')}</p>}{f.note && <p>{f.note}</p>}{f.edit.hunks.map((h, i) => <div key={i} className="wp-edit-hunk">{h.before && <blockquote><small>修改前</small><p>{h.before}</p></blockquote>}{h.after && <blockquote><small>修改后</small><p>{h.after}</p></blockquote>}</div>)}</> : <p className="wp-pre">{f.text}</p>}</article>)}
    {!source.selections?.length && <p className="wp-muted">早期案例可能没有结构化选择或修改差分，原始稿件与反馈仍保留。</p>}
  </> : <p className="wp-muted">正在读取案例…</p>}</details>;
}
