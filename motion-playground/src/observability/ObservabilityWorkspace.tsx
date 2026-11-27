import { useEffect, useState } from 'react';
import './ObservabilityWorkspace.css';
import { QualityLab } from './QualityLab';
import { DataPlatform } from './DataPlatform';

type SpanRow = { spanId: string; traceId: string; parentSpanId?: string; name: string; runId?: string; role?: string; mode: string; status: string; startedAt: string; durationMs?: number; attributes: Record<string, unknown> };
type Result = { caseId: string; name: string; stage: string; passed: boolean; score: number; error?: string; output: unknown; checks: { name: string; pass: boolean; actual: unknown; value?: unknown }[] };
type Report = { id: string; traceId?: string; createdAt: string; datasetId: string; datasetHash: string; experiment: string; mode: string; notice: string; summary: { total: number; passed: number; meanScore: number }; results: Result[] };
type State = { spans: SpanRow[]; events: { name: string; at: string; runId?: string; status?: string }[]; reports: Omit<Report, 'results'>[]; feedback: { reportId: string; caseId: string; score: number; comment: string }[]; summary: { total: number; running: number; failed: number; successRate: number | null; p95Ms: number | null }; langfuseEnabled: boolean; writeError: string | null; window: string };
const statusText: Record<string, string> = { completed: '已完成', failed: '失败', running: '执行中', cancelled: '已取消', interrupted: '已中断' };
const modeText: Record<string, string> = { production: '实际运行', live: '真实测评', smoke: '框架示例', replay: '历史回放' };
const labels: Record<string, string> = { 'workflow.run': '制作流程', 'workflow.export': '交付导出', 'workflow.regenerate': '局部重新生成', 'workflow.approve': '确认后返工', 'workflow.retry_memory': '补存记忆', 'agent.writer': '口播分析', 'agent.storyboard': '分镜生成', 'agent.reviewer': '独立审片', 'agent.dispatcher': '局部返工', 'memory.recall': '读取记忆', 'memory.learn': '学习候选规则', 'memory.chat': '记忆管理', 'model.api': '模型请求', 'review.pipeline': '审片流程', 'review.rules': '规则检查', 'render.evidence': '渲染画面证据', 'export.render': '透明图层渲染', 'evaluation.smoke': '框架示例测评', 'evaluation.batch': '批量测评', 'evaluation.case': '单样本测评' };
const title = (row?: SpanRow) => row ? String(row.attributes['overlay.caseName'] ?? labels[row.name] ?? row.name) : '';
const duration = (value?: number | null) => value == null ? '—' : value < 1000 ? Math.round(value) + ' ms' : (value / 1000).toFixed(1) + ' s';
const stamp = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false });
const percent = (value: number | null) => value == null ? '—' : (value * 100).toFixed(1) + '%';
async function api(route: string, body?: unknown) {
  const response = await fetch('/api/observability/' + route, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '本机服务暂时不可用');
  return data;
}
function download(report: Report) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = 'overlay-evaluation-' + report.id + '.json'; link.click(); URL.revokeObjectURL(url);
}

const iconPaths = {
  trace: 'M4 5h5v5H4z M15 14h5v5h-5z M9 7h5a3 3 0 0 1 3 3v4 M6.5 10v7h8.5',
  clock: 'M12 8v4l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  check: 'M8 12l3 3 5-6 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  refresh: 'M20 7v5h-5 M4 17v-5h5 M6 7a7 7 0 0 1 12-1l2 3 M4 15l2 3a7 7 0 0 0 12-1',
  play: 'M9 5l10 7-10 7Z',
  download: 'M12 3v12 m-5-5 5 5 5-5 M4 16v5h16v-5',
  arrow: 'M4 12h16 m-6-6 6 6-6 6',
  report: 'M6 3h9l4 4v14H6Z M14 3v5h5 M9 12h7 M9 16h5',
  info: 'M12 11v6 M12 7h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
};
function Icon({ name }: { name: keyof typeof iconPaths }) {
  return <svg className="ob-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={iconPaths[name]} /></svg>;
}

export function ObservabilityWorkspace() {
  const [state, setState] = useState<State>();
  const [view, setView] = useState<'runs' | 'reports' | 'lab' | 'data'>('runs');
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [score, setScore] = useState('3');
  const [comment, setComment] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = async () => { try { setState(await api('state')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : '读取失败'); } };
  useEffect(() => { let live = true; const read = async () => { try { const data = await api('state'); if (live) { setState(data); setError(''); } } catch (e) { if (live) setError(e instanceof Error ? e.message : '读取失败'); } }; void read(); const timer = setInterval(() => void read(), 3000); return () => { live = false; clearInterval(timer); }; }, []);
  const runSmoke = async () => { setBusy(true); try { const { report } = await api('smoke', {}); await refresh(); setView('reports'); setSelected(report.id); } catch (e) { setError(e instanceof Error ? e.message : '示例未完成'); } finally { setBusy(false); } };
  const rows = (state?.spans ?? []).filter(row => mode === 'all' || row.mode === mode);
  const span = rows.find(row => row.spanId === selected) ?? rows[0];
  const header = state?.reports.find(report => report.id === selected) ?? state?.reports[0];
  const [report, setReport] = useState<Report>();
  useEffect(() => { let live = true; if (header?.id) { void api('report?id=' + encodeURIComponent(header.id)).then(data => { if (live) setReport(data.report); }).catch(e => { if (live) setError(e.message); }); } else setReport(undefined); return () => { live = false; }; }, [header?.id]);
  const [caseId, setCaseId] = useState('');
  const result = report?.results.find(item => item.caseId === caseId) ?? report?.results[0];
  const runId = result?.output && typeof result.output === 'object' ? (result.output as {id?: unknown}).id : undefined;
  const linkedSpan = (typeof runId === 'string' ? state?.spans.find(row => row.runId === runId) : undefined) ?? state?.spans.find(row => report?.traceId && row.traceId === report.traceId && row.attributes['overlay.caseId'] === result?.caseId);
  const save = async () => { if (!report || !result) return; setBusy(true); try { await api('feedback', { reportId: report.id, caseId: result.caseId, score: Number(score), comment }); setNotice('人工评分已保存'); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : '评分保存失败'); } finally { setBusy(false); } };
  return <main className="ob-workspace">
    <div className="ob-container">
      <header className="ob-header">
        <div className="ob-heading">
          <div className="ob-eyebrow"><span className="ob-brandmark"><Icon name="trace" /></span><span>OVERLAY <span className="ob-eyebrow-divider">/</span> QUALITY LAB</span></div>
          <h1>测评与监控<span className="ob-title-dot" aria-hidden="true">.</span></h1>
          <p>看清每次执行，把问题变成可复现的测试。</p>
        </div>
        <div className="ob-header-tools">
          <span className="ob-local"><i />本机记录<span>每 3 秒更新</span></span>
          <div className="ob-actions">
            <button className="ob-refresh" onClick={() => void refresh()}><Icon name="refresh" />刷新</button>
            <button className="ob-primary" disabled={busy} onClick={() => void runSmoke()}><Icon name="play" />{busy ? '正在执行…' : '运行框架示例'}</button>
          </div>
        </div>
      </header>
      {error && <p className="ob-error" role="alert">{error}</p>}
      {state?.writeError && <p className="ob-error" role="alert">运行记录写入异常：{state.writeError}</p>}
      <section className="ob-metrics" aria-label="运行概览" aria-busy={!state}>
        {[
          { name: '已记录执行环节', value: state?.summary.total ?? '—', note: '仅实际制作，实验单独统计', icon: 'trace' as const },
          { name: '执行中', value: state?.summary.running ?? '—', note: '当前正在处理的环节', icon: 'activity' as const },
          { name: '环节成功率', value: percent(state?.summary.successRate ?? null), note: '取消、中断和示例不计入', icon: 'check' as const },
          { name: 'P95 环节耗时', value: duration(state?.summary.p95Ms), note: '统计已完成或失败的环节', icon: 'clock' as const },
        ].map(metric => <div className="ob-metric" key={metric.name}>
          <div className="ob-metric-label"><span>{metric.name}</span><Icon name={metric.icon} /></div>
          <strong>{metric.value}</strong><small>{metric.note}</small>
        </div>)}
      </section>
      <div className="ob-window"><span>{state?.window ?? '等待运行记录…'}</span><span className="ob-integration"><i />{state?.langfuseEnabled ? 'Langfuse 已连接' : '本机存储 · Langfuse 可选接入'}</span></div>
      <nav className="ob-tabs" aria-label="测评与监控视图">
        <button aria-pressed={view === 'runs'} onClick={() => { setView('runs'); setSelected(''); }}><Icon name="trace" />运行记录 <small>{state?.spans.length ?? 0}</small></button>
        <button aria-pressed={view === 'reports'} onClick={() => { setView('reports'); setSelected(''); }}><Icon name="report" />测评报告 <small>{state?.reports.length ?? 0}</small></button>
        <button aria-pressed={view === 'data'} onClick={() => { setView('data'); setSelected(''); }}><Icon name="check" />数据与回归</button>
        <button aria-pressed={view === 'lab'} onClick={() => { setView('lab'); setSelected(''); }}><Icon name="activity" />实验与改进</button>
        <span className="ob-tabs-caption">{view === 'runs' ? '追踪执行，定位问题' : view === 'reports' ? '固定输入，比较结果' : view === 'data' ? '真实任务，持续回归' : '用证据选择下一版能力'}</span>
      </nav>
      {view === 'data' ? <DataPlatform onOpenLab={() => setView('lab')} /> : view === 'lab' ? <QualityLab /> : !state && !error ? <div className="ob-loading" role="status"><div /><div /><div /><span>正在读取本机记录…</span></div> : view === 'runs' ? <>
        <div className="ob-section-title">
          <div><span className="ob-section-index">01</span><h2>执行过程</h2></div>
          <label>记录来源 <select value={mode} onChange={e => { setMode(e.target.value); setSelected(''); }}><option value="all">全部记录</option><option value="production">实际运行</option><option value="smoke">框架示例</option><option value="live">真实测评</option><option value="replay">历史回放</option></select></label>
        </div>
        {rows.length ? <div className="ob-split">
          <aside className="ob-list" aria-label="执行记录列表">
            <div className="ob-list-heading"><span>最近执行</span><small>{rows.length} 条记录</small></div>
            {rows.map(row => <button className={span?.spanId === row.spanId ? 'is-selected' : ''} aria-pressed={span?.spanId === row.spanId} key={row.spanId} onClick={() => setSelected(row.spanId)}>
              <div><strong>{title(row)}</strong><span className={'ob-status ' + row.status}><i />{statusText[row.status] ?? row.status}</span></div>
              <small>{modeText[row.mode] ?? row.mode}<span>·</span>{duration(row.durationMs)}</small><time>{stamp(row.startedAt)}</time>
            </button>)}
          </aside>
          <section className="ob-detail" aria-label="执行详情">
            <div className="ob-detail-heading"><div><span className="ob-kicker">EXECUTION DETAIL</span><h2>{title(span)}</h2></div><span className={'ob-status ' + span?.status}><i />{statusText[span?.status ?? '']}</span></div>
            <dl className="ob-metadata"><dt>制作 ID</dt><dd>{span?.runId ?? '独立执行'}</dd><dt>链路 ID</dt><dd>{span?.traceId}</dd><dt>执行角色</dt><dd>{span?.role ?? '业务流程'}</dd><dt>环节耗时</dt><dd>{duration(span?.durationMs)}</dd></dl>
            {span?.status === 'failed' && <p className="ob-error">失败原因：{String(span.attributes['langfuse.observation.status_message'] ?? '查看交付结果与状态记录')}</p>}
            <div className="ob-subheading"><h3>同一条执行链路</h3><span>点击环节查看详情</span></div>
            <div className="ob-chain">{state?.spans.filter(row => row.traceId === span?.traceId).reverse().map((row, index) => <button className={(row.parentSpanId ? 'is-child ' : '') + (row.spanId === span?.spanId ? 'is-current' : '')} aria-pressed={row.spanId === span?.spanId} key={row.spanId} onClick={() => setSelected(row.spanId)}>
              <span className="ob-chain-node"><i className={row.status} /></span><span className="ob-chain-title"><small>{String(index + 1).padStart(2, '0')}</small>{title(row)}</span><small className="ob-chain-duration">{duration(row.durationMs)}</small>
            </button>)}</div>
            <details><summary><Icon name="report" />输入、输出与记录字段</summary><pre>{JSON.stringify(span?.attributes, null, 2)}</pre></details>
          </section>
        </div> : <section className="ob-empty">
          <div className="ob-empty-art" aria-hidden="true"><span><Icon name="trace" /></span><i /><span><Icon name="activity" /></span><i /><span><Icon name="check" /></span></div>
          <span className="ob-kicker">READY TO TRACE</span><h2>{mode === 'all' ? '从一次执行开始' : '还没有这类执行记录'}</h2>
          <p>制作、审片、返工和导出时会自动生成记录。先运行框架示例，即可体验从执行链路到测评报告的完整过程。</p>
          <button className="ob-primary" onClick={() => void runSmoke()} disabled={busy}><Icon name="play" />{busy ? '正在执行…' : '运行框架示例'}</button><small>使用预设数据，不调用模型</small>
        </section>}
        {!!state?.events.length && <details className="ob-events"><summary><Icon name="activity" />流程状态变化</summary>{state.events.filter(event => event.name === 'workflow.status').slice(0, 20).map((event, index) => <p key={index}><time>{stamp(event.at)}</time><span>{event.runId?.slice(0, 8)}</span><strong>{event.status}</strong></p>)}</details>}
      </> : <>
        <div className="ob-section-title"><div><span className="ob-section-index">02</span><h2>批量测评报告</h2></div><span>规则评分与人工评分分别保留</span></div>
        {report ? <div className="ob-split ob-report-split">
          <aside className="ob-list" aria-label="测评报告列表">
            <div className="ob-list-heading"><span>实验记录</span><small>{state?.reports.length ?? 0} 份报告</small></div>
            {state?.reports.map(item => <button className={report.id === item.id ? 'is-selected' : ''} aria-pressed={report.id === item.id} key={item.id} onClick={() => { setSelected(item.id); setCaseId(''); setNotice(''); }}>
              <div><strong>{modeText[item.mode] ?? item.mode}</strong><span className="ob-list-score">{item.summary.passed}<small>/{item.summary.total}</small></span></div>
              <small className="ob-dataset-name">{item.datasetId}</small><time>{stamp(item.createdAt)}</time>
            </button>)}
          </aside>
          <section className="ob-detail" aria-label="测评报告详情">
            <div className="ob-report-heading"><div><span className="ob-kicker">EVALUATION REPORT</span><h2>{modeText[report.mode] ?? report.mode}</h2></div><button onClick={() => download(report)}><Icon name="download" />下载报告</button></div>
            <p className="ob-notice"><Icon name="info" /><span>{report.notice}</span></p>
            <dl className="ob-report-stats"><div><dt>规则通过</dt><dd>{report.summary.passed}<span> / {report.summary.total}</span></dd></div><div><dt>规则平均分</dt><dd>{percent(report.summary.meanScore)}</dd></div><div className="ob-experiment"><dt>实验名称</dt><dd>{report.experiment}</dd></div></dl>
            <div className="ob-subheading"><h3>样本结果</h3><span>{report.results.length} 个样本</span></div>
            <div className="ob-results">{report.results.map((item, index) => <button key={item.caseId} aria-pressed={result?.caseId === item.caseId} onClick={() => { setCaseId(item.caseId); setNotice(''); }}>
              <span className="ob-case-number">{String(index + 1).padStart(2, '0')}</span><span>{item.name}</span><strong className={item.passed ? 'completed' : 'failed'}>{item.passed ? '通过' : '未通过'}</strong>
            </button>)}</div>
            {result && <section className="ob-case-detail" aria-label="样本详情">
              <div className="ob-subheading"><h3>{result.name}</h3>{linkedSpan && <button className="ob-link-button" onClick={() => { setView('runs'); setMode('all'); setSelected(linkedSpan.spanId); }}>查看对应执行记录<Icon name="arrow" /></button>}</div>
              {result.error && <p className="ob-error">{result.error}</p>}
              <ul className="ob-checks">{result.checks.map(check => <li key={check.name}><span><span className={'ob-check-symbol ' + (check.pass ? 'completed' : 'failed')}>{check.pass ? '✓' : '×'}</span>{check.name}</span><code>{JSON.stringify(check.actual)}</code></li>)}</ul>
              <details><summary><Icon name="report" />查看交付结果</summary><pre>{JSON.stringify(result.output, null, 2)}</pre></details>
              <div className="ob-feedback">
                <div className="ob-subheading"><h3>人工评分</h3><span>HUMAN REVIEW</span></div><p>1 分：不可用 · 3 分：需修改 · 5 分：可直接采用。框架示例评分仅用于熟悉操作。</p>
                <label className="ob-score-field">整体评分 <select value={score} onChange={e => setScore(e.target.value)}>{[1,2,3,4,5].map(value => <option key={value} value={value}>{value} 分</option>)}</select></label>
                <label>评分依据<textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="记录具体问题、证据或采用理由" /></label>
                <div className="ob-feedback-actions"><button disabled={busy} onClick={() => void save()}>保存人工评分</button>{notice && <span role="status"><Icon name="check" />{notice}</span>}</div>
                {state?.feedback.filter(item => item.reportId === report.id && item.caseId === result.caseId).slice(-3).map((item, index) => <p className="ob-saved-feedback" key={index}><strong>{item.score} 分</strong><span>{item.comment || '未填写依据'}</span></p>)}
              </div>
            </section>}
          </section>
        </div> : <section className="ob-empty">
          <div className="ob-empty-art" aria-hidden="true"><span><Icon name="report" /></span><i /><span><Icon name="check" /></span><i /><span><Icon name="trace" /></span></div>
          <span className="ob-kicker">READY TO EVALUATE</span><h2>先跑通测评，再积累真实样本</h2><p>首批预设示例用于验证评分、记录和报告。框架已支持示例、历史回放和真实工作流测评。</p>
          <button className="ob-primary" onClick={() => void runSmoke()} disabled={busy}><Icon name="play" />{busy ? '正在执行…' : '运行框架示例'}</button><small>使用预设数据，不调用模型</small>
        </section>}
      </>}
      <footer className="ob-footer"><span className="ob-footer-mark"><Icon name="report" /></span><div><strong>每次改进，都可以追溯</strong><p>在「实验与改进」固定真实任务、比较长期经验和参考写法，再通过独立样本验证候选版本。生产与实验记录分别保留。</p><span>数据格式与操作说明 <code>OBSERVABILITY_GUIDE.md</code></span></div><span className="ob-footer-label">RECORD → EVALUATE → IMPROVE</span></footer>
    </div>
  </main>;
}
