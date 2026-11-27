import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, RefObject } from 'react';
import { AgentTerminal } from '../agents/AgentTerminal';
import { AgentAccounts } from '../agents/AgentAccounts';
import { AgentModelPicker } from '../agents/AgentModelPicker';
import { agentApi } from '../agents/api';
import type { AgentConfig, AgentMetadata, AgentSession, AgentState } from '../agents/types';
import { workflowApi } from '../workflow/api';
import { parseSrt } from '../overlay/srt';
import type { WorkflowRun } from '../workflow/types';
import type { StudioApproval, StudioProject, StudioState, StudioTask, StudioWorker } from './types';
import { StudioQualityPanel } from './StudioQualityPanel';
import { studioApi, uploadStudioMedia } from './api';
import { WritingPanel } from './WritingPanel';
import { StudioCandidates } from './StudioCandidates';
import '../agents/AgentWorkspace.css';
import './StudioWorkspace.css';

const projectStatus: Record<StudioProject['status'], string> = { idle: '等待你的下一步', thinking: '总管正在思考', working: '任务进行中', awaiting_approval: '等你确认', error: '需要处理' };
const taskStatus: Record<StudioTask['status'], string> = { queued: '等待执行', running: '正在执行', completed: '已交付', failed: '未完成', cancelled: '已停止' };
const roleNames: Record<StudioTask['role'], string> = { writer: '文稿 Pi', motion: '动效 Codex', icon: '图标绘制', transcription: '录音转字幕', export: '透明 MOV 导出', learning: '写作经验整理', reference: '参考口播学习', comparison: '写作记忆对比', review: '动效审片与修复' };
const approvalNames: Record<StudioApproval['status'], string> = { pending: '待确认', approved: '已确认', rejected: '已退回', stale: '版本已更新' };
const sessionStatus: Record<AgentSession['status'], string> = { stopped: '未启动', starting: '正在启动', online: '终端在线', working: '执行中', interrupted: '等待恢复', error: '需要处理' };
const time = (value: string) => new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
const fileSize = (value: number) => value < 1024 * 1024 ? `${Math.max(1, Math.round(value / 1024))} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`;

const subtitleTime = (value: number) => {
  const millis = Math.round(value * 1000);
  return `${Math.floor(millis / 3_600_000).toString().padStart(2, '0')}:${Math.floor(millis / 60_000 % 60).toString().padStart(2, '0')}:${Math.floor(millis / 1000 % 60).toString().padStart(2, '0')}.${(millis % 1000).toString().padStart(3, '0')}`;
};

function SubtitleEditor({ project, requestCloseRef, onSaved, onClose }: { project: StudioProject; requestCloseRef: RefObject<(() => void) | null>; onSaved: (project: StudioProject) => void; onClose: () => void }) {
  const snapshot = (source: StudioProject) => ({ version: source.contentVersion, srt: source.srt ?? '', audioUrl: source.audioUrl, cues: parseSrt(source.srt ?? '') });
  const [base, setBase] = useState(() => snapshot(project));
  const [texts, setTexts] = useState(() => base.cues.map(cue => cue.text));
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadConfirm, setReloadConfirm] = useState(false);
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [playbackError, setPlaybackError] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const saveBusy = useRef(false);
  const continueButton = useRef<HTMLButtonElement>(null);
  const changed = texts.filter((value, index) => value.trim() !== base.cues[index]?.text).length;
  const empty = texts.some(value => !value.trim());
  const stale = project.contentVersion !== base.version || project.srt !== base.srt;
  const blockers = project.tasks.filter(task => ['writer', 'transcription', 'export'].includes(task.role) && ['queued', 'running'].includes(task.status));
  const blocked = project.status === 'thinking' ? '总管正在处理消息，请等待本轮结束后保存字幕。' : blockers.length ? `${[...new Set(blockers.map(task => roleNames[task.role]))].join('、')}任务尚未结束，请等待完成或停止后再保存字幕。` : '';
  useEffect(() => {
    requestCloseRef.current = () => {
      if (saveBusy.current || reloading) return;
      if (changed) setCloseConfirm(true); else onClose();
    };
    return () => { requestCloseRef.current = null; };
  }, [requestCloseRef, changed, reloading, onClose]);
  useEffect(() => {
    if (!closeConfirm) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    continueButton.current?.focus({ preventScroll: true });
    return () => { if(previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [closeConfirm]);
  const reload = async () => {
    if (saving || reloading) return;
    setReloading(true); setError(''); setNotice('');
    try {
      const { project: latest } = await studioApi<{ project: StudioProject }>('project?id=' + encodeURIComponent(project.id));
      const next = snapshot(latest); setBase(next); setTexts(next.cues.map(cue => cue.text));
      onSaved(latest); setReloadConfirm(false); setCloseConfirm(false); setPlaybackError(''); setNotice('已载入最新字幕，可以继续校对。');
    } catch (caught) { setError(caught instanceof Error ? caught.message : '最新字幕未能载入，原修改仍保留。'); }
    finally { setReloading(false); }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saveBusy.current || reloading || blocked || stale || empty || !changed || !base.cues.length) return;
    saveBusy.current = true; setSaving(true); setCloseConfirm(false); setError(''); setNotice('');
    try {
      const { project: nextProject } = await studioApi<{ project: StudioProject }>('subtitles', { projectId: project.id, version: base.version, texts: texts.map(value => value.trim()) });
      const next = snapshot(nextProject); setBase(next); setTexts(next.cues.map(cue => cue.text));
      onSaved(nextProject); setReloadConfirm(false); setNotice('字幕已保存，时间与现有动效已保留。请重新确认方案后导出。');
    } catch (caught) {
      setError((caught instanceof Error ? caught.message : '字幕未能保存。') + ' 你的修改仍保留在此窗口；如版本已更新，请重新载入最新字幕后再校对。');
    } finally { saveBusy.current = false; setSaving(false); }
  };
  const listen = async (start: number) => {
    if (!audio.current) return;
    setPlaybackError('');
    try { audio.current.currentTime = start; await audio.current.play(); }
    catch { setPlaybackError('音频暂未能播放，请使用播放器重试，或检查本地录音是否仍可访问。'); }
  };
  return <div className="st-modal-backdrop"><section className="st-subtitle-dialog" role="dialog" aria-modal="true" aria-labelledby="st-subtitle-title" tabIndex={-1}>
    <header><div><span className="st-kicker">SUBTITLE PROOFREADING</span><h2 id="st-subtitle-title">校对字幕</h2><p>{project.name} · 共 {base.cues.length} 条</p></div><button type="button" aria-label="关闭字幕校对" disabled={saving || reloading} onClick={() => requestCloseRef.current?.()}>关闭 ×</button></header>
    <form onSubmit={event => void save(event)}>
      <div className="st-subtitle-intro"><p>仅改文字，保留时间和现有动效，保存后重新确认方案。</p>{base.audioUrl ? <audio ref={audio} src={base.audioUrl} controls preload="metadata" aria-label="校对用原录音" onError={() => setPlaybackError('录音无法加载，请检查本地文件是否仍可访问。')} /> : <small>本项目没有可播放的录音，仍可校对文字。</small>}{playbackError && <p className="st-subtitle-warning" role="status">{playbackError}</p>}</div>
      <div className="st-subtitle-feedback" aria-live="polite">{blocked && <p className="st-subtitle-warning">{blocked}</p>}{stale && <p className="st-subtitle-warning">项目已有新版本；你的草稿保持不变。请先重新载入最新字幕，确认后继续修改。</p>}{error && <p className="st-subtitle-error" role="alert">{error}</p>}{notice && <p className="st-subtitle-notice" role="status">{notice}</p>}{empty && <p className="st-subtitle-error">字幕文字不能为空，请补全空白条目后保存。</p>}</div>
      <ol className="st-subtitle-list">{base.cues.map((cue, index) => <li key={index} className={texts[index]?.trim() !== cue.text ? 'is-edited' : ''}><div className="st-subtitle-cue-head"><span className="st-subtitle-number">{String(index + 1).padStart(2, '0')}</span><span className="st-subtitle-timing" aria-label={'第 ' + (index + 1) + ' 条时间，不可修改'}>{subtitleTime(cue.start)} <span>→</span> {subtitleTime(cue.end)}</span><button type="button" disabled={!base.audioUrl} aria-label={'从第 ' + (index + 1) + ' 条开始播放录音'} onClick={() => void listen(cue.start)}>听这一句 ↗</button></div><label className="st-sr-only" htmlFor={'st-subtitle-' + index}>第 {index + 1} 条字幕文字</label><textarea id={'st-subtitle-' + index} rows={2} value={texts[index] ?? ''} disabled={saving || reloading} aria-invalid={!texts[index]?.trim()} onChange={event => { const value = event.target.value; setTexts(previous => previous.map((item, position) => position === index ? value : item)); setNotice(''); }} /></li>)}</ol>
      {!base.cues.length && <p className="st-subtitle-error">没有可编辑的有效字幕，请先生成 SRT。</p>}
      {reloadConfirm && <div className="st-subtitle-reload-confirm"><p>重新载入会丢弃此窗口中尚未保存的 {changed} 条修改。</p><div><button type="button" disabled={reloading} onClick={() => setReloadConfirm(false)}>保留草稿</button><button type="button" disabled={reloading} onClick={() => void reload()}>{reloading ? '正在载入…' : '丢弃草稿并载入'}</button></div></div>}
      {closeConfirm && <div className="st-subtitle-close-confirm" role="alert"><p>还有 {changed} 条字幕修改未保存，关闭会丢失这些修改。</p><div><button ref={continueButton} type="button" onClick={() => setCloseConfirm(false)}>继续校对</button><button type="button" disabled={saving || reloading} onClick={() => { if(!saveBusy.current && !reloading) onClose(); }}>放弃修改并关闭</button></div></div>}
      <footer><div><strong>已修改 {changed} 条</strong><small>时间与字幕条数保持不变</small></div><div><button type="button" disabled={saving || reloading} onClick={() => { if (changed) setReloadConfirm(true); else void reload(); }}>{reloading ? '正在载入…' : '重新载入最新字幕'}</button><button className="st-primary" type="submit" disabled={saving || reloading || !!blocked || stale || empty || !changed || !base.cues.length}>{saving ? '正在保存…' : '保存字幕修改'}</button></div></footer>
    </form>
  </section></div>;
}

function WorkerSettings({ session, metadata, disabled, onSave }: { session: AgentSession; metadata?: AgentMetadata; disabled: boolean; onSave: (config: AgentConfig) => void }) {
  const [config, setConfig] = useState(session.config);
  useEffect(() => setConfig({ runtime: session.config.runtime, model: session.config.model, provider: session.config.provider }), [session.id, session.config.runtime, session.config.model, session.config.provider]);
  const changed = config.model !== session.config.model || config.provider !== session.config.provider;
  return <form className="st-worker-settings" onSubmit={event => { event.preventDefault(); onSave(config); }}>
    <AgentModelPicker config={config} metadata={metadata?.[session.config.runtime]} disabled={disabled} onChange={setConfig} />
    {metadata?.[session.config.runtime].warning && <p className="st-model-warning">{metadata[session.config.runtime].warning}</p>}
    <button disabled={disabled || !changed} type="submit">{session.pid ? '保存并重启' : '保存配置'}</button>
    <small>{disabled ? '当前操作结束后可修改配置；任务执行期间保持锁定。' : '登录与密钥由本机 CLI 管理。修改模型不会改变角色职责。'}</small>
  </form>;
}

function DirectorSettings({ project, metadata, disabled, onSave }: { project: StudioProject; metadata?: AgentMetadata; disabled: boolean; onSave: (model: string) => void }) {
  const [config, setConfig] = useState<AgentConfig>({ runtime: 'codex', model: project.directorModel ?? '', provider: '' });
  useEffect(() => setConfig({ runtime: 'codex', model: project.directorModel ?? '', provider: '' }), [project.id, project.directorModel]);
  return <form className="st-director-settings" onSubmit={event => { event.preventDefault(); onSave(config.model.trim()); }}>
    <AgentModelPicker config={config} metadata={metadata?.codex} disabled={disabled} onChange={setConfig} />
    {metadata?.codex.warning && <p className="st-model-warning">{metadata.codex.warning}</p>}
    <button className="st-primary" type="submit" disabled={disabled || config.model.trim() === (project.directorModel ?? '')}>保存总管模型</button>
    <small>{project.status === 'thinking' ? '总管正在回复，停止或完成本轮后可切换模型。' : '留空沿用本机 Codex 配置。保存后从下一轮对话使用，保留当前会话。'}</small>
  </form>;
}

export function StudioWorkspace({ catalog, initialProjectId, initialRunId, unsavedRunId, onResumeEditor, onApply }: { catalog: unknown[]; initialProjectId?: string; initialRunId?: string; unsavedRunId?: string; onResumeEditor?: () => void; onApply: (run: WorkflowRun) => void }) {
  const [state, setState] = useState<StudioState>();
  const [selectedId, setSelectedId] = useState(initialProjectId ?? '');
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const [terminalRole, setTerminalRole] = useState<StudioWorker>();
  const [accounts, setAccounts] = useState(false);
  const [metadata, setMetadata] = useState<AgentMetadata>();
  const [modelNotice, setModelNotice] = useState('');
  const [scriptOpen, setScriptOpen] = useState(false);
  const [subtitleOpen, setSubtitleOpen] = useState(false);
  const [candidatesOpen, setCandidatesOpen] = useState(false);
  const candidatesCloseRequest = useRef<(() => void) | null>(null);
  const subtitleCloseRequest = useRef<(() => void) | null>(null);
  const [workspaceView, setWorkspaceView] = useState<'discussion' | 'writing'>('discussion');
  const messagesEnd = useRef<HTMLDivElement>(null);
  const messagesPane = useRef<HTMLDivElement>(null);
  const followMessages = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const initialSelectionDone = useRef(false);
  const catalogSent = useRef(new Map<string, string>());
  const catalogSignature = JSON.stringify(catalog);
  const project = state?.projects.find(item => item.id === selectedId);
  const editorUnsaved = !!unsavedRunId && project?.workflowRunId === unsavedRunId;

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const next = await studioApi<StudioState>('state');
        if (alive) {
          setState(previous => ({ ...next, projects: next.projects.map(item => {
            const old = previous?.projects.find(existing => existing.id === item.id);
            return old && old.revision > item.revision ? old : item;
          }) }));
          setConnectionError('');
        }
      } catch (caught) { if (alive) setConnectionError(caught instanceof Error ? caught.message : '暂时无法连接制作助手。'); }
      if (alive) timer = setTimeout(refresh, 1200);
    };
    void refresh();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!state || initialSelectionDone.current) return;
    const target = state.projects.find(item => item.id === initialProjectId || (!!initialRunId && item.workflowRunId === initialRunId));
    setSelectedId(target?.id ?? state.projects[0]?.id ?? '');
    initialSelectionDone.current = true;
  }, [state, initialProjectId, initialRunId]);

  useEffect(() => {
    if (!project || catalogSent.current.get(project.id) === catalogSignature) return;
    const projectId = project.id;
    catalogSent.current.set(projectId, catalogSignature);
    void studioApi('catalog', { projectId, catalog }).catch(caught => {
      if (catalogSent.current.get(projectId) === catalogSignature) catalogSent.current.delete(projectId);
      setError(caught instanceof Error ? caught.message : '模板目录同步失败。');
    });
  }, [project, catalog, catalogSignature]);

  const latestMessage = project?.messages.at(-1);
  useEffect(() => {
    if (followMessages.current) messagesEnd.current?.scrollIntoView({ block: 'end', behavior: 'instant' });
  }, [latestMessage?.id, latestMessage?.text, selectedId, workspaceView]);
  useEffect(() => { setScriptOpen(false); setSubtitleOpen(false); setCandidatesOpen(false); followMessages.current = true; setDraft(''); setWorkspaceView('discussion'); }, [selectedId]);
  useEffect(() => {
    if (!terminalRole && !accounts && !scriptOpen && !subtitleOpen && !candidatesOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const dialog = document.querySelector<HTMLElement>('.st-workspace [role="dialog"]');
    if (!dialog) return;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex]:not([tabindex="-1"])')).filter(element => element.getClientRects().length > 0);
    const focusStart = () => (dialog.querySelector<HTMLElement>('[data-st-dialog-close], [aria-label^="关闭"]') ?? focusable()[0] ?? dialog).focus({ preventScroll: true });
    focusStart();
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && !(event.target instanceof HTMLElement && event.target.closest('.ag-xterm'))) {
        const items = focusable();
        const first = items[0], last = items.at(-1);
        if (!first) { event.preventDefault(); dialog.focus(); }
        else if (!dialog.contains(document.activeElement) || (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
          event.preventDefault(); (event.shiftKey ? last! : first).focus();
        }
      }
      if (event.key !== 'Escape' || (event.target instanceof HTMLElement && event.target.closest('.ag-xterm'))) return;
      if(subtitleOpen){event.preventDefault();subtitleCloseRequest.current?.();return;}
      if(candidatesOpen){event.preventDefault();candidatesCloseRequest.current?.();return;}
      setTerminalRole(undefined); setAccounts(false); setScriptOpen(false); setSubtitleOpen(false);
    };
    const keepFocus = (event: FocusEvent) => { if (event.target instanceof Node && !dialog.contains(event.target)) focusStart(); };
    document.addEventListener('keydown', close, true);
    document.addEventListener('focusin', keepFocus);
    return () => {
      document.removeEventListener('keydown', close, true); document.removeEventListener('focusin', keepFocus);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [terminalRole, accounts, scriptOpen, subtitleOpen, candidatesOpen]);

  const updateProject = (next: StudioProject) => setState(previous => previous ? { ...previous, projects: previous.projects.some(item => item.id === next.id) ? previous.projects.map(item => item.id === next.id && item.revision <= next.revision ? next : item) : [next, ...previous.projects] } : previous);
  const createProject = async (name: string) => {
    const result = await studioApi<{ project: StudioProject }>('create', { name: name.trim() || '新的口播制作', catalog });
    updateProject(result.project); setSelectedId(result.project.id); setCreating(false); setNewName('');
    catalogSent.current.set(result.project.id, catalogSignature);
    return result.project;
  };
  const action = async (key: string, run: () => Promise<void>) => {
    if (pending) return false;
    setPending(key); setError('');
    try { await run(); return true; } catch (caught) { setError(caught instanceof Error ? caught.message : '操作没有完成。'); return false; }
    finally { setPending(''); }
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || pending) return;
    const text = draft.trim();
    void action('message', async () => {
      const target = project ?? await createProject(text.slice(0, 20));
      const result = await studioApi<{ project: StudioProject }>('message', { projectId: target.id, text });
      updateProject(result.project); setDraft(''); followMessages.current = true;
    });
  };
  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    void action('upload', async () => {
      const target = project ?? await createProject('新的口播制作');
      for (const file of files) updateProject((await uploadStudioMedia(target.id, file)).project);
    });
  };
  const decide = (approval: StudioApproval, decision: 'approve' | 'reject') => {
    if (!project) return;
    void action(approval.id, async () => updateProject((await studioApi<{ project: StudioProject }>('approval', { projectId: project.id, approvalId: approval.id, version: approval.version, decision })).project));
  };
  const openEditor = () => {
    if (!project?.workflowRunId) return;
    void action('editor', async () => {
      const { run } = await workflowApi<{ run: WorkflowRun }>('run?id=' + encodeURIComponent(project.workflowRunId!));
      if (!run.doc) throw new Error('当前方案还未生成，请先让总管提出选型方案。');
      onApply(run);
    });
  };
  const refreshMetadata = () => { void agentApi<AgentMetadata>('metadata?refresh=1').then(setMetadata).catch(caught => setError(caught instanceof Error ? caught.message : '模型目录读取失败。')); };
  const setAgentState = (agents: AgentState) => setState(previous => previous ? { ...previous, agents } : previous);
  const worker = (role: StudioWorker) => state?.agents.sessions.find(item => item.id === `${project?.id ?? 'studio-coordinator'}--${role}`);
  const workerBusy = (member: AgentSession) => !!pending || !!member.activeTaskId || member.status === 'working' || member.status === 'starting';
  const saveWorkerModel = async (member: AgentSession, config: AgentConfig) => {
    setModelNotice('');
    if(await action('worker-config:' + member.id, async () => setAgentState(await agentApi<AgentState>('apply-configuration', { id: member.id, config })))) setModelNotice(`${roleNames[member.role as StudioWorker]}模型已保存。${project ? '仅对当前制作生效。' : member.role === 'motion' ? '新制作的动效和总管初始模型将继承此配置；已有制作不变。' : '新制作的文稿角色将继承此配置；已有制作不变。'}`);
  };
  const saveDirectorModel = async (model: string) => {
    if(!project)return;
    setModelNotice('');
    if(await action('director-config', async () => updateProject((await studioApi<{ project: StudioProject }>('director-config', { projectId: project.id, model })).project))) setModelNotice('总 Codex 模型已保存，仅对当前制作生效，从下一轮对话开始使用。');
  };
  const openWorker = (role: StudioWorker) => { setError(''); setModelNotice(''); setTerminalRole(role); refreshMetadata(); };
  const session = terminalRole ? worker(terminalRole) : undefined;
  const pendingApprovals = project?.approvals.filter(item => item.status === 'pending') ?? [];
  const activeTasks = project?.tasks.filter(item => item.status === 'queued' || item.status === 'running') ?? [];

  if (!state) return <main className="st-loading" role="status"><span className="st-kicker">OVERLAY / PRODUCTION</span><h1>制作助手</h1><p>{connectionError || '正在连接本机制作服务…'}</p></main>;

  return <main className="st-workspace">
    <aside className="st-projects" aria-label="制作项目">
      <div className="st-projects-head"><span className="st-kicker">OVERLAY / PRODUCTION</span><h1>制作助手</h1><button className="st-new" onClick={() => setCreating(value => !value)} aria-expanded={creating}>＋ 新建制作</button></div>
      {creating && <form className="st-create" onSubmit={event => { event.preventDefault(); void action('create', async () => { await createProject(newName); }); }}><label htmlFor="st-project-name">制作名称</label><input id="st-project-name" autoFocus value={newName} onChange={event => setNewName(event.target.value)} placeholder="这期想讲什么？" maxLength={120} /><div><button type="button" onClick={() => setCreating(false)}>取消</button><button className="st-primary" disabled={!!pending} type="submit">创建</button></div></form>}
      <nav className="st-project-list" aria-label="制作列表">{state.projects.length ? state.projects.map(item => <button key={item.id} className={item.id === selectedId ? 'is-selected' : ''} onClick={() => { setSelectedId(item.id); setError(''); }} aria-current={item.id === selectedId ? 'page' : undefined}><strong>{item.name}</strong><span><i className={'st-dot ' + item.status} />{projectStatus[item.status]}</span><small>{new Date(item.updatedAt).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })}</small></button>) : <p className="st-list-empty">每期内容独立保存。<br />从一个想法或参考视频开始。</p>}</nav>
      <div className="st-projects-foot"><button onClick={() => { setError(''); setModelNotice(''); setAccounts(true); refreshMetadata(); }}>账号与模型 <span>↗</span></button><p>总 Codex · 文稿 Pi · 动效 Codex</p><small>额外付费前需要你的确认</small></div>
    </aside>

    <section className="st-conversation" aria-label="与总管对话">
      <header className="st-chat-header"><div><span className="st-kicker">COORDINATOR / CODEX</span><h2>{project?.name ?? '把想法，做成画面。'}</h2></div><div className="st-chat-tools">{project?.srt && <button type="button" className="st-chat-subtitles" disabled={editorUnsaved} onClick={() => setSubtitleOpen(true)}>校对字幕</button>}<span className={'st-project-status ' + (project?.status ?? 'idle')}><i className={'st-dot ' + (project?.status ?? 'idle')} />{project ? projectStatus[project.status] : '准备开始'}</span></div></header>
      {project && <nav className="st-view-tabs" aria-label="本期讨论与写稿"><button type="button" aria-pressed={workspaceView === 'discussion'} onClick={() => setWorkspaceView('discussion')}>讨论内容</button><button type="button" aria-pressed={workspaceView === 'writing'} onClick={() => setWorkspaceView('writing')}>写稿工作区{project.writing?.activeBatchId && <span>{project.writing.drafts.filter(item => item.batchId === project.writing?.activeBatchId && !project.writing.drafts.some(child => child.parentDraftId === item.id)).length}</span>}</button><small>研究 → 观点 → 选稿 → 学习</small></nav>}
      {editorUnsaved && <div className="st-error" role="status"><span>编辑台还有未保存或未同步的修改。先保存后，再校对字幕或选择组合。</span><button onClick={onResumeEditor}>返回编辑台保存</button></div>}
      {(error || connectionError || project?.error) && <div className="st-error" role="alert"><span>{error || connectionError || project?.error}</span>{error && <button aria-label="关闭提示" onClick={() => setError('')}>×</button>}</div>}
      <div className="st-messages" hidden={workspaceView !== 'discussion'} ref={messagesPane} onScroll={() => { const pane = messagesPane.current; if (pane) followMessages.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 100; }} role="log" aria-label="制作对话" aria-relevant="additions text">
        {!project?.messages.length && <div className="st-welcome"><span className="st-kicker">ONE CONVERSATION. A COMPLETE PRODUCTION.</span><h3>先说说，<br />这期你想表达什么。</h3><p>一起写稿、从参考视频提取动效，再把录音变成字幕。<br />选型和正式导出，都由你确认。</p><div className="st-starters"><button onClick={() => setDraft('帮我写一份口播稿，主题是：')}>从写稿开始 <span>↗</span></button><button onClick={() => fileInput.current?.click()}>上传参考视频 <span>＋</span></button></div></div>}
        {project?.messages.map(message => <article className={'st-message ' + message.role} key={message.id}><div className="st-message-by"><strong>{message.role === 'user' ? '你' : message.role === 'assistant' ? '总 Codex' : '工作台'}</strong><time>{time(message.createdAt)}</time>{message.streaming && <span className="st-generating">正在回复<span>…</span></span>}</div><div className="st-message-text">{message.text || (message.streaming ? '正在整理…' : '')}</div></article>)}
        <div ref={messagesEnd} />
      </div>
      <form className="st-composer" hidden={workspaceView !== 'discussion'} onSubmit={send}>
        <input hidden ref={fileInput} type="file" multiple accept="audio/*,video/*,image/*,.wav,.mp3,.m4a,.flac,.ogg,.mp4,.mov,.webm" onChange={upload} />
        <label className="st-sr-only" htmlFor="st-message">给总 Codex 的消息</label><textarea id="st-message" value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder={project ? '继续讨论、修改要求，或让总管安排下一步…' : '告诉我主题、素材或你想做的动效…'} rows={3} />
        <div className="st-composer-actions"><button type="button" className="st-attach" disabled={!!pending} onClick={() => fileInput.current?.click()}>{pending === 'upload' ? '正在上传…' : '＋ 录音 / 参考素材'}</button><span>Enter 发送 · Shift + Enter 换行</span>{project && (project.status === 'thinking' || activeTasks.length > 0) && <button type="button" disabled={!!pending} onClick={() => void action('cancel', async () => updateProject((await studioApi<{ project: StudioProject }>('cancel', { projectId: project.id })).project))}>停止</button>}<button className="st-primary st-send" type="submit" disabled={!!pending || !draft.trim()}>{pending === 'message' ? '发送中…' : '发送 ↑'}</button></div>
      </form>
      {project && <div className="st-writing-pane" hidden={workspaceView !== 'writing'}><WritingPanel key={project.id} project={project} disabled={!!pending} onProjectChange={updateProject} onDiscuss={() => { setWorkspaceView('discussion'); window.requestAnimationFrame(() => document.getElementById('st-message')?.focus()); }} /></div>}
    </section>

    <aside className="st-production" aria-label="本期制作状态">
      <section className="st-panel st-team"><header><span className="st-kicker">YOUR TEAM</span><span className="st-subtle">专业角色</span></header>{(['writer', 'motion', ...(worker('icon') ? ['icon'] : [])] as StudioWorker[]).map(role => { const member = worker(role); return <button className="st-worker" key={role} onClick={() => openWorker(role)}><span className={'st-worker-mark ' + role}>{role === 'writer' ? 'Pi' : 'Cx'}</span><span><strong>{roleNames[role]}</strong><small>{role === 'writer' ? '写稿 · 修改 · 定稿' : role === 'icon' ? '按口播绘制 · 自动替换图标' : '参考视频 · 动效提取 · 入库'}</small></span><span className="st-worker-state"><i className={'st-dot ' + (member?.status === 'working' ? 'working' : member?.pid ? 'online' : 'idle')} />{member ? sessionStatus[member.status] : '等待任务'}<small>打开终端 ↗</small></span></button>; })}{project && <details className="st-director-config" onToggle={event => { if (event.currentTarget.open && !metadata) refreshMetadata(); }}><summary>总 Codex 模型设置<span>{project.directorModel || '沿用本机配置'}</span></summary><DirectorSettings key={project.id} project={project} metadata={metadata} disabled={!!pending || project.status === 'thinking'} onSave={model => void saveDirectorModel(model)} /></details>}</section>
      {pendingApprovals.length > 0 && <section className="st-panel st-approvals"><header><span className="st-kicker">YOUR DECISION</span><span className="st-count">{pendingApprovals.length}</span></header>{pendingApprovals.map(approval => <article className="st-approval" key={approval.id}><span className="st-approval-kind">{approval.kind === 'script' ? '稿件确认' : approval.kind === 'selection' ? '动效选型' : approval.kind === 'export' ? '正式导出' : '额外授权'}</span><h3>{approval.title}</h3><p>{approval.summary}</p>{approval.kind === 'script' && project?.script && <button className="st-text-button" onClick={() => setScriptOpen(true)}>查看完整稿件 ↗</button>}{approval.doc && <details><summary>查看方案 · {approval.doc.cards.length} 个动效</summary><ul className="st-plan-list">{approval.doc.cards.map(card => <li key={card.id}><span>{card.start.toFixed(1)}–{card.end.toFixed(1)}s</span><strong>{card.kind}</strong></li>)}</ul></details>}<div className="st-approval-actions"><button disabled={!!pending} onClick={() => decide(approval, 'reject')}>退回修改</button><button className="st-primary" disabled={!!pending} onClick={() => decide(approval, 'approve')}>{pending === approval.id ? '处理中…' : approval.kind === 'export' ? '确认并导出' : '确认'}</button></div></article>)}</section>}
      <section className="st-panel st-progress"><header><span className="st-kicker">PRODUCTION</span><span className="st-subtle">当前进度</span></header><div className="st-progress-steps"><span className={project?.script ? 'is-done' : ''}><b>01</b>稿件{project?.scriptApproved && <small>已确认</small>}</span><span className={'st-subtitle-step ' + (project?.srt ? 'is-done' : '')}><b>02</b>声音 / SRT{project?.srt && <button className="st-subtitle-entry" type="button" disabled={editorUnsaved} onClick={() => setSubtitleOpen(true)}>校对字幕 ↗</button>}</span><span className={project?.plan ? 'is-done' : ''}><b>03</b>动效方案</span><span className={project?.artifacts.some(item => item.kind === 'mov') ? 'is-done' : ''}><b>04</b>透明导出</span></div>{project?.script && <button className="st-summary-link" onClick={() => setScriptOpen(true)}>查看当前稿件 <span>↗</span></button>}{project?.workflowRunId && <button className="st-summary-link" disabled={!!pending || editorUnsaved} onClick={() => setCandidatesOpen(true)}>逐段选择动效组合 <span>↗</span></button>}{project?.workflowRunId && <button className="st-summary-link" disabled={!!pending} onClick={openEditor}>{pending === 'editor' ? '正在打开…' : '在编辑台查看方案'} <span>↗</span></button>}</section>
      {project?.workflowRunId && <StudioQualityPanel project={project} busy={!!pending || editorUnsaved || activeTasks.some(task => task.role === 'review')} onReview={() => void action('motion-review', async () => updateProject((await studioApi<{ project: StudioProject }>('motion/review', { projectId: project.id })).project))} />}
      <section className="st-panel st-assets"><header><span className="st-kicker">SOURCE MATERIAL</span><span className="st-subtle">录音与参考</span></header>{project?.attachments.length ? project.attachments.map(attachment => <article key={attachment.id}><div><span className="st-file-type">{attachment.kind === 'audio' ? 'AUDIO' : attachment.kind === 'video' ? 'VIDEO' : 'IMAGE'}</span><a href={attachment.url} target="_blank" rel="noreferrer">{attachment.name}</a><small>{fileSize(attachment.size)}</small></div>{attachment.kind === 'audio' && <><audio controls preload="none" src={attachment.url} /><button disabled={!!pending || !state.buzz.available || activeTasks.some(task => task.role === 'transcription')} onClick={() => void action(attachment.id, async () => updateProject((await studioApi<{ project: StudioProject }>('transcribe', { projectId: project!.id, attachmentId: attachment.id })).project))}>{activeTasks.some(task => task.role === 'transcription') ? '正在生成字幕…' : '用 Buzz 生成 SRT'}</button></>}</article>) : <p className="st-empty-note">上传你的录音或想提取的参考视频。</p>}<p className={'st-local-status ' + (!state.buzz.available ? 'unavailable' : '')}><i className={'st-dot ' + (state.buzz.available ? 'online' : 'idle')} />{state.buzz.available ? 'Buzz 本地转写可用' : 'Buzz 尚未就绪'}{!state.buzz.available && <small>{state.buzz.message || '请在本机安装 Buzz 并配置命令行入口。上传的录音会保留，配置完成后可生成字幕。'}</small>}</p>{!state.skill.available && <p className="st-local-status unavailable">动效提取 skill 暂不可用，请检查本机安装。</p>}</section>
      {!!project?.tasks.length && <section className="st-panel st-tasks"><header><span className="st-kicker">TASK ACTIVITY</span><span className="st-subtle">{activeTasks.length ? `${activeTasks.length} 项进行中` : '交接记录'}</span></header><ol>{project.tasks.slice(-8).reverse().map(task => <li key={task.id}><i className={'st-dot ' + task.status} /><div><strong>{roleNames[task.role]}<span>{taskStatus[task.status]}</span></strong><p>{task.purpose}</p>{task.summary && <small>{task.summary}</small>}{task.error && <small className="st-task-error">{task.error}</small>}<time>{time(task.createdAt)}{task.attempt > 1 ? ` · 第 ${task.attempt} 次尝试` : ''}</time></div>{(task.status === 'running' || task.status === 'queued') && <button className="st-task-cancel" aria-label={'停止' + roleNames[task.role]} disabled={!!pending} onClick={() => void action(task.id, async () => updateProject((await studioApi<{ project: StudioProject }>('cancel', { projectId: project.id, taskId: task.id })).project))}>停止</button>}</li>)}</ol></section>}
      {!!project?.artifacts.length && <section className="st-panel st-artifacts"><header><span className="st-kicker">DELIVERABLES</span><span className="st-subtle">产物</span></header>{project.artifacts.slice().reverse().map(artifact => <article key={artifact.id}><span className="st-file-type">{artifact.kind === 'subtitle_mov' ? '字幕 MOV' : artifact.kind.toUpperCase()}</span><strong>{artifact.name}</strong>{artifact.url ? <a href={artifact.url} download>下载 ↓</a> : artifact.text ? <details><summary>预览文本</summary><pre>{artifact.text}</pre></details> : <small>本地产物已记录</small>}</article>)}</section>}
      {!!project?.approvals.some(item => item.status !== 'pending') && <details className="st-decision-history"><summary>确认记录</summary>{project.approvals.filter(item => item.status !== 'pending').slice(-6).reverse().map(item => <div key={item.id}><span>{item.title}</span><small>{approvalNames[item.status]}</small></div>)}</details>}
      <p className="st-resource-note">单任务超时 {Math.round(state.limits.timeoutMs / 60000)} 分钟 · 最多重试 {state.limits.maxRetries} 次</p>
    </aside>

    {candidatesOpen && project && <StudioCandidates key={project.id} project={project} requestCloseRef={candidatesCloseRequest} onProjectChange={updateProject} onClose={() => setCandidatesOpen(false)} />}
    {subtitleOpen && project && <SubtitleEditor key={project.id} project={project} requestCloseRef={subtitleCloseRequest} onSaved={updateProject} onClose={() => setSubtitleOpen(false)} />}
    {terminalRole && <div className="st-modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setTerminalRole(undefined); }}><section className="st-terminal-dialog" role="dialog" aria-modal="true" aria-labelledby="st-terminal-title"><header><div><span className="st-kicker">LIVE WORKSPACE</span><h2 id="st-terminal-title">{roleNames[terminalRole]}</h2></div><div className="st-terminal-actions">{session && <><button disabled={!!pending || !!session.pid} onClick={() => void action('start-worker', async () => setAgentState(await agentApi<AgentState>('start', { id: session.id, resume: true })))}>{session.resumeAvailable ? '恢复会话' : '启动终端'}</button><button disabled={!!pending || !session.pid || !!session.activeTaskId} onClick={() => void action('stop-worker', async () => setAgentState(await agentApi<AgentState>('stop', { id: session.id })))}>停止终端</button></>}<button onClick={() => setTerminalRole(undefined)} aria-label="关闭子 agent 终端">关闭 ×</button></div></header>{session ? <><div className="st-terminal-body"><AgentTerminal session={session} token={state.agents.wsToken} label={roleNames[terminalRole]} /></div>{error && <div className="st-model-error" role="alert">{error}</div>}{modelNotice && <p className="st-model-notice" role="status">{modelNotice}</p>}<WorkerSettings key={session.id} session={session} metadata={metadata} disabled={workerBusy(session)} onSave={config => void saveWorkerModel(session, config)} /></> : <p className="st-terminal-unavailable">角色尚未建立。新建制作并派发任务后，终端会出现在这里。</p>}<p className="st-terminal-note">这里显示真实运行输出；交付结果通过工作台校验后才进入本期制作。任务执行中，请通过主聊天区提出调整。</p></section></div>}
    {scriptOpen && project?.script && <div className="st-modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setScriptOpen(false); }}><section className="st-script-dialog" role="dialog" aria-modal="true" aria-labelledby="st-script-title"><header><div><span className="st-kicker">CURRENT SCRIPT</span><h2 id="st-script-title">当前稿件</h2></div><button onClick={() => setScriptOpen(false)} aria-label="关闭稿件">关闭 ×</button></header><div className="st-script-text">{project.script}</div><footer>{project.scriptApproved ? '这版稿件已确认。继续修改后需要重新确认。' : '可回到主聊天区提出修改，或在待确认卡中确认这版稿件。'}</footer></section></div>}
    {accounts && <AgentAccounts state={state.agents} metadata={metadata} onState={setAgentState} refresh={refreshMetadata} onClose={() => setAccounts(false)} modelSettings={<section className="st-account-models" aria-labelledby="st-account-models-title">
      <header><div><span className="st-kicker">ROLE MODELS</span><h3 id="st-account-models-title">为三个角色选择模型</h3></div><span className="st-model-scope">{project ? `当前制作：${project.name}` : '新制作默认配置'}</span></header>
      <p className="st-model-scope-note">{project ? '下面的保存仅影响当前制作，各角色独立配置。总管下一轮使用新模型；已启动的子角色保存后会重启，执行中暂时锁定。' : '文稿和动效默认配置会被新制作继承，已有制作不变。新制作的总 Codex 初始模型跟随动效 Codex 默认配置；创建制作后可单独修改。'}</p>
      {error && <div className="st-model-error" role="alert">{error}</div>}{modelNotice && <p className="st-model-notice" role="status">{modelNotice}</p>}
      <div className="st-account-model-grid">
        <article className="st-model-card" aria-labelledby="st-director-model-title"><header><span className="st-worker-mark motion">Cx</span><div><h4 id="st-director-model-title">总 Codex</h4><p>持续对话 · 分工与确认</p></div></header>{project ? <DirectorSettings key={project.id} project={project} metadata={metadata} disabled={!!pending || project.status === 'thinking'} onSave={model => void saveDirectorModel(model)} /> : <p className="st-model-unavailable">请先新建制作，再为总 Codex 选择独立模型。此处没有独立的总管默认配置。</p>}</article>
        {(['writer', 'motion', ...(worker('icon') ? ['icon'] : [])] as StudioWorker[]).map(role => { const member=worker(role); return <article className="st-model-card" key={member?.id ?? role} aria-labelledby={'st-account-' + role + '-title'}><header><span className={'st-worker-mark ' + role}>{member?.config.runtime === 'pi' ? 'Pi' : 'Cx'}</span><div><h4 id={'st-account-' + role + '-title'}>{roleNames[role]}</h4><p>{role === 'writer' ? '口播写稿 · 修改与定稿' : role === 'icon' ? 'SVG 图标绘制 · 自动替换' : '参考视频 · 动效提取与入库'}</p></div><small>{member?.config.runtime.toUpperCase()}</small></header>{member ? <WorkerSettings key={member.id} session={member} metadata={metadata} disabled={workerBusy(member)} onSave={config => void saveWorkerModel(member,config)} /> : <p className="st-model-unavailable">{project ? '当前制作的角色配置尚未就绪，请刷新状态后重试。' : '默认角色配置尚未就绪，请刷新状态后重试。'}</p>}</article>; })}
      </div>
    </section>} />}
  </main>;
}
