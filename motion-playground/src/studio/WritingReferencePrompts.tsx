import type { ReferenceAnalysis, ReferencePromptStage, ReferenceState, ReferenceValidation } from './writing-reference-types';

function PromptStages({ stages }: { stages: (ReferencePromptStage & { status?: 'completed' | 'skipped'; cached?: boolean; reason?: string })[] }) {
  return <div className="wp-prompt-stages">{stages.map((stage, index) => <details key={stage.id} className="wp-prompt-stage">
    <summary><span>{String(index + 1).padStart(2, '0')}</span>{stage.title}</summary>
    {stage.status && <p className="wp-muted">{stage.status === 'skipped' ? '本次已跳过，未调用模型' : stage.cached ? '复用已交付结果' : '本次已执行'}{stage.reason ? ' · ' + stage.reason : ''}</p>}
    <pre className="wp-reference-prompt">{stage.text}</pre>
    {!!stage.sources.length && <ul className="wp-prompt-sources" aria-label={stage.title + '参考来源'}>{stage.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.name} ↗</a></li>)}</ul>}
  </details>)}</div>;
}

export function WritingReferencePrompts({ prompt }: { prompt: ReferenceState['prompt'] }) {
  return <details className="wp-evidence wp-reference-process">
    <summary>查看当前提取流程与提示词</summary>
    <p className="wp-muted">同题普通稿对照 → 提取写法 → 复查 → 跨篇验证。正常流程单篇最多调用模型3次；有其他同作者样本时，再最多调用1次验证。失败按现有上限重试，并复用已交付阶段；写法仍需你选择启用。</p>
    <p className="wp-prompt-version">当前版本 · {prompt.version}</p>
    {prompt.stages?.length ? <PromptStages stages={prompt.stages} /> : <pre className="wp-reference-prompt">{prompt.text}</pre>}
  </details>;
}

export function WritingReferenceAnalysisProcess({ analysis }: { analysis: ReferenceAnalysis }) {
  const pipeline = analysis.pipeline;
  if (!pipeline) return <p className="wp-muted wp-reference-legacy">旧版单轮分析 · {analysis.promptVersion}。原有结果可以继续查看和使用；重新分析后才会采用当前流程。</p>;
  return <div className="wp-analysis-process">
    <p className="wp-prompt-version">本次分析 · {pipeline.version} · {pipeline.sampleCount} 篇样本</p>
    <ol className="wp-analysis-stages" aria-label="本次提取阶段">{pipeline.stages.map(stage => <li key={stage.id} className={'is-' + stage.status}>
      <span>{stage.title}</span><small>{stage.status === 'skipped' ? '已跳过' : stage.cached ? '复用已交付结果' : '已完成'}</small>{stage.reason && <p>{stage.reason}</p>}
    </li>)}</ol>
    {!!pipeline.baseline.baseline && <details className="wp-evidence"><summary>查看同题普通对照稿</summary><p className="wp-muted">主题：{pipeline.baseline.topic}。此稿用于找出参考作者的具体表达差异，不作为新稿事实依据。</p><p className="wp-pre">{pipeline.baseline.baseline}</p></details>}
    <details className="wp-evidence"><summary>查看复查记录 · 淘汰 {pipeline.review.rejected.length} 条候选</summary>
      <p className="wp-muted">保留 {pipeline.review.kept} 条 · 改写 {pipeline.review.revised} 条</p>
      {pipeline.review.rejected.length ? pipeline.review.rejected.map((item, index) => <blockquote key={index}><p>{item.instruction}</p><p className="wp-muted">淘汰原因：{item.reason}</p></blockquote>) : <p className="wp-muted">本次复查没有淘汰候选。</p>}
    </details>
    <details className="wp-evidence"><summary>查看本次实际提示词</summary><p className="wp-muted">以下是本次保存的提示词快照；跳过阶段未调用模型，后续修改当前提示词不会覆盖这份记录。</p><PromptStages stages={pipeline.stages} /></details>
  </div>;
}

const scopeNames: Record<ReferenceValidation['scope'], string> = { single_sample: '单篇依据', tentative: '暂定写法', recurring: '跨篇有依据', conflicting: '存在反例' };
const verdictNames: Record<ReferenceValidation['evidence'][number]['verdict'], string> = { supports: '支持', contradicts: '反例', neutral: '无明确支持' };

export function WritingReferenceValidation({ validation }: { validation: ReferenceValidation }) {
  return <div className="wp-reference-validation">
    <span className={'wp-badge wp-validation-badge is-' + validation.scope}>{scopeNames[validation.scope]}</span><span className="wp-muted">{validation.sampleCount} 篇样本</span>
    {!!validation.evidence.length && <details className="wp-validation-evidence"><summary>查看跨篇依据与反例 · {validation.evidence.length}</summary>{validation.evidence.map((item, index) => <blockquote key={item.referenceId + ':' + index}>
      <small>{verdictNames[item.verdict]} · {item.title}</small><p>{item.quote}</p><p className="wp-muted">{item.reason}</p>
    </blockquote>)}</details>}
  </div>;
}
