import { useState } from 'react';
import type { StudioProject } from './types';
import './StudioQualityPanel.css';

const statuses: Record<string, string> = { pending: '等待审片', reviewing: '正在审片', repairing: '正在局部返工', passed: '审片通过', needs_attention: '有问题待处理', failed: '审片未完成', cancelled: '审片已停止' };
const checkNames: Record<string, string> = { structure: '方案结构', rules: '规则检查', semantic: '语义保真', visual: '画面可读性', render: '真实关键帧', model: '独立审片', timing: '时间与字幕', content: '内容核对', evidence: '画面证据' };
const frameTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;

export function StudioQualityPanel({ project, onReview, busy = false }: { project: StudioProject; onReview: () => void; busy?: boolean }) {
  const quality = project.motionQuality; const [expandedFrame, setExpandedFrame] = useState('');
  if (!project.plan && !quality) return null;
  const working = quality?.status === 'reviewing' || quality?.status === 'repairing';
  const approval = [...project.approvals].reverse().find(a => a.kind === 'selection');
  const confirmed = approval?.status === 'approved';
  const exported = project.artifacts.some(a => a.kind === 'mov' && a.version === project.contentVersion);
  const stages = [
    { label: '结构检查', state: quality?.structure === 'passed' ? 'done' : 'pending', note: quality?.structure === 'passed' ? '已完成' : '等待检查' },
    { label: '质量审片', state: quality?.status === 'passed' ? 'done' : working ? 'working' : quality && ['needs_attention', 'failed'].includes(quality.status) ? 'attention' : 'pending', note: quality ? statuses[quality.status] ?? quality.status : '尚未审片' },
    { label: '方案确认', state: confirmed ? 'done' : 'pending', note: confirmed ? '当前确认已记录' : approval?.status === 'stale' ? '版本更新，需重确认' : '等你确认方案' },
    { label: '完整交付', state: exported ? 'done' : 'pending', note: exported ? '当前版本已导出' : '尚未导出当前版本' },
  ];
  return <section className="sq-panel" aria-label="动效质量与交付" aria-busy={working}>
    <header><div><span className="st-kicker">QUALITY & DELIVERY</span><h3>动效质量与交付</h3></div><button type="button" disabled={busy || working || !project.plan} onClick={onReview}>{working ? '正在审片…' : quality ? '重新审片' : '开始审片'}</button></header>
    <ol className="sq-stages">{stages.map((stage, index) => <li className={stage.state} key={stage.label}><span className="sq-stage-mark" aria-hidden="true">{stage.state === 'done' ? '✓' : String(index + 1).padStart(2, '0')}</span><div><strong>{stage.label}</strong><small>{stage.note}</small></div></li>)}</ol>
    <div className="sq-summary" aria-live="polite"><span className={'sq-status ' + (quality?.status ?? 'pending')}><i />{quality ? statuses[quality.status] ?? quality.status : '等待建立质量报告'}</span>{quality && <small>方案 v{quality.planRevision}</small>}</div>
    {quality?.message && <p className="sq-message">{quality.message}</p>}
    {!!quality?.pendingProposalId && <p className="sq-attention">审片提出了需要你确认的修改。请在方案确认区域查看具体改动；新版本会重新审片和确认。</p>}
    {!!quality?.issues.length && <details className="sq-report" open><summary>待处理问题 · {quality.issues.length}</summary><ul className="sq-issues">{quality.issues.map(issue => <li key={issue.id} className={issue.level}><span>{issue.level === 'error' ? '需修复' : '需留意'}</span><div><p>{issue.message}</p>{issue.cardId && <small>对应动效 {issue.cardId}</small>}</div></li>)}</ul></details>}
    {!!quality?.checks.length && <details className="sq-report"><summary>检查范围与可用性 · {quality.checks.length}</summary><ul className="sq-checks">{quality.checks.map((check, index) => <li key={check.type + index}><div><strong>{checkNames[check.type] ?? check.type}</strong><span className={check.status === 'checked' ? 'checked' : 'unavailable'}>{check.status === 'checked' ? '已检查' : '未能检查'}</span></div>{check.reason && <p>{check.reason}</p>}</li>)}</ul></details>}
    {!!quality?.frames.length && <details className="sq-report"><summary>真实渲染的画面证据 · {quality.frames.length}</summary><div className="sq-frames">{quality.frames.map(frame => <button type="button" key={frame.id} aria-label={'查看 ' + frameTime(frame.at) + ' 画面证据'} aria-expanded={expandedFrame === frame.id} onClick={() => setExpandedFrame(current => current === frame.id ? '' : frame.id)}><img src={frame.imageUrl} alt={frameTime(frame.at) + ' 的动效关键帧'} loading="lazy" /><span>{frameTime(frame.at)}</span></button>)}</div>{expandedFrame && quality.frames.find(f => f.id === expandedFrame) && <figure className="sq-frame-expanded"><img src={quality.frames.find(f => f.id === expandedFrame)!.imageUrl} alt="选中画面证据的大图" /><figcaption>画面证据 · {frameTime(quality.frames.find(f => f.id === expandedFrame)!.at)}<button type="button" onClick={() => setExpandedFrame('')}>收起大图</button></figcaption></figure>}</details>}
    <p className="sq-footnote">审片结论与人工确认分别绑定方案版本。修改方案后需要重新检查，最终确认仍由你完成。</p>
  </section>;
}
