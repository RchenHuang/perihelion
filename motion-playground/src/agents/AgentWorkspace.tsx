import { useEffect, useState } from 'react';
import { AGENT_ROLES } from './types';
import type { AgentConfig, AgentSession, AgentState, AgentTask, AgentMetadata } from './types';
import type { WorkflowRole } from '../workflow/types';
import { agentApi } from './api';
import { AgentTerminal } from './AgentTerminal';
import { AgentAccounts } from './AgentAccounts';
import { AgentModelPicker } from './AgentModelPicker';
import './AgentWorkspace.css';

const names: Record<AgentSession['status'], string> = { stopped: '未运行', starting: '正在启动', online: '终端在线', working: '任务执行中', interrupted: '等待恢复', error: '进程异常' };
const taskNames: Record<AgentTask['status'], string> = { running: '等待交付', completed: '已提交', failed: '未完成', cancelled: '已停止' };
const clock = (time: string) => new Date(time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });


function AgentSettings({ session, busy, save, metadata }: { session: AgentSession; busy: boolean; save: (config: AgentConfig) => void; metadata?: AgentMetadata }) {
  const [config, setConfig] = useState(session.config);
  useEffect(() => setConfig({ runtime: session.config.runtime, model: session.config.model, provider: session.config.provider }), [session.config.runtime, session.config.model, session.config.provider]);
  const changed = JSON.stringify(config) !== JSON.stringify(session.config);
  return <form className="ag-settings" onSubmit={event => { event.preventDefault(); save(config); }}>
    <label>运行后端<select aria-label="角色运行后端" disabled={busy} value={config.runtime} onChange={event => setConfig({ runtime: event.target.value as AgentConfig['runtime'], provider: '', model: '' })}><option value="pi">Pi CLI</option><option value="codex">Codex CLI</option></select></label>
    <AgentModelPicker key={session.id} config={config} metadata={metadata?.[config.runtime]} disabled={busy} onChange={setConfig} />
    <button type="submit" disabled={busy || !changed}>{session.pid ? '保存并重启此角色' : '保存配置'}</button>
    <p>{session.activeTaskId ? '制作任务执行中，完成后可切换模型。' : session.pid ? '应用新模型会重启此角色；同一后端的会话记录保留。' : '登录和密钥由各自 CLI 管理；可直接在终端操作。'}</p>
  </form>;
}

export function AgentWorkspace({ initialGroupId, onWorkflow }: { initialGroupId?: string; onWorkflow: () => void }) {
  const [state, setState] = useState<AgentState>();
  const [group, setGroup] = useState(initialGroupId ?? 'studio');
  const [role, setRole] = useState<WorkflowRole>('writer');
  const [grid, setGrid] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [metadata, setMetadata] = useState<AgentMetadata>();
  const [accounts, setAccounts] = useState(false);
  useEffect(() => {
    let alive = true, timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try { const next = await agentApi<AgentState>('state'); if (alive) setState(next); }
      catch (error) { if (alive) setError(error instanceof Error ? error.message : '读取 Agent 状态失败'); }
      if (alive) timer = setTimeout(refresh, 1500);
    };
    void refresh(); return () => { alive = false; clearTimeout(timer); };
  }, []);
  const refreshMetadata = async (force = false) => {
    try { setMetadata(await agentApi<AgentMetadata>('metadata' + (force ? '?refresh=1' : ''))); } catch (error) { setError(error instanceof Error ? error.message : '读取模型目录失败'); }
  };
  useEffect(() => { void agentApi<AgentMetadata>('metadata').then(setMetadata).catch(() => {}); }, []);
  const sessions = state?.sessions.filter(session => session.groupId === group) ?? [];
  const selected = sessions.find(session => session.role === role);
  const tasks = state?.tasks.filter(task => task.groupId === group).slice(-30).reverse() ?? [];
  const call = async (route: string, input: unknown) => {
    setPending(route); setError('');
    try { setState(await agentApi<AgentState>(route, input)); }
    catch (error) { setError(error instanceof Error ? error.message : '操作未完成'); }
    finally { setPending(''); }
  };
  const startAll = async () => {
    setPending('all'); setError('');
    try { for (const session of sessions) if (!session.pid) setState(await agentApi<AgentState>('start', { id: session.id, resume: true })); }
    catch (error) { setError(error instanceof Error ? error.message : '启动团队失败'); }
    finally { setPending(''); }
  };
  if (!state) return <main className="ag-loading">{error || '正在连接本机 Agent…'}</main>;
  return <main className="ag-workspace">
    <header className="ag-header"><div><span className="ag-kicker">OVERLAY / AGENT CONTROL</span><h1>四个角色，真实会话。</h1><p>独立终端 · 自动交接 · 随时接手</p></div><div className="ag-header-actions"><select aria-label="选择 Agent 团队" value={group} onChange={event => setGroup(event.target.value)}>{state.groups.map(group => <option value={group.id} key={group.id}>{group.name}</option>)}</select><button onClick={()=>setAccounts(true)}>账号与模型</button><button onClick={onWorkflow}>口播制作 ↗</button><button className="ag-primary" disabled={!!pending} onClick={() => void startAll()}>启动四个角色</button></div></header>
    {error && <div className="ag-error" role="alert"><span>{error}</span><button aria-label="关闭错误" onClick={() => setError('')}>×</button></div>}
    <div className="ag-runtime-strip"><span className="ag-kicker">LOCAL RUNTIMES</span>{(['pi', 'codex'] as const).map(runtime => <span key={runtime}><i className={state.executables[runtime].available ? 'is-online' : ''} />{runtime === 'pi' ? 'Pi' : 'Codex'} <small>{state.executables[runtime].available ? '已检测到' : '尚未安装'}</small></span>)}<span className="ag-strip-note">{group === 'studio' ? '默认配置用于新制作；本团队也可单独启动和交谈。' : '本期独立团队；流程开始时会自动唤起所需角色。'}</span></div>
    <nav className="ag-roles" aria-label="四个协作角色">{AGENT_ROLES.map((item, index) => {
      const session = sessions.find(session => session.role === item.id);
      return <button key={item.id} className={role === item.id ? 'is-selected' : ''} onClick={() => setRole(item.id)}><span className="ag-role-index">0{index + 1}</span><div><strong>{item.name}</strong><small>{item.subtitle}</small></div><span className="ag-role-runtime">{session?.config.runtime.toUpperCase()}<small><i className={session?.pid ? 'is-online' : ''} />{session ? names[session.status] : '未建立'}</small></span></button>;
    })}</nav>
    <section className="ag-console">
      <div className="ag-console-head"><div><span className="ag-kicker">{grid ? 'ALL TERMINALS' : 'LIVE TERMINAL'}</span><strong>{grid ? '四窗总览' : AGENT_ROLES.find(item => item.id === role)?.name}</strong></div><div className="ag-console-buttons"><button className={grid ? 'is-active' : ''} onClick={() => setGrid(value => !value)}>{grid ? '单窗操作' : '四窗总览'}</button>{selected && <><button disabled={!!pending || !!selected.pid} onClick={() => void call('start', { id: selected.id, resume: true })}>{selected.resumeAvailable ? '恢复会话' : '启动角色'}</button><button disabled={!!pending || !!selected.pid} onClick={() => void call('start', { id: selected.id, resume: false })}>新会话</button><button disabled={!!pending || !selected.pid} onClick={() => void call('interrupt', { id: selected.id })}>发送 Ctrl+C</button><button disabled={!!pending || !selected.pid} onClick={() => void call('stop', { id: selected.id })}>停止角色</button></>}</div></div>
      <div className={grid ? 'ag-terminal-grid' : 'ag-terminal-single'}>{(grid ? sessions : selected ? [selected] : []).map(session => <div className="ag-terminal-cell" key={session.id}>{grid && <div className="ag-cell-title">{AGENT_ROLES.find(role => role.id === session.role)?.name}<span>{session.config.runtime.toUpperCase()} · {names[session.status]}</span></div>}<AgentTerminal session={session} token={state.wsToken} /></div>)}</div>
    </section>
    <div className="ag-bottom"><section className="ag-config-panel"><div className="ag-panel-head"><span className="ag-kicker">ROLE SETTINGS</span><h2>{AGENT_ROLES.find(item => item.id === role)?.name}配置</h2></div>{selected && <><AgentSettings metadata={metadata} session={selected} busy={!!pending || !!selected.activeTaskId} save={config => void call('apply-configuration', { id: selected.id, config })} /><details><summary>工作目录与恢复记录</summary><code>{selected.cwd}</code><p>会话代次 {selected.generation} · {selected.resumeAvailable ? '已有可恢复记录' : '尚无会话记录'}</p></details>{selected.error && <p className="ag-error-text">{selected.error}</p>}</>}</section>
      <section className="ag-handoffs"><div className="ag-panel-head"><span className="ag-kicker">HANDOFF LEDGER</span><h2>任务交接<span>{tasks.length.toString().padStart(2, '0')}</span></h2></div>{tasks.length ? <ol>{tasks.map(task => <li key={task.id}><time>{clock(task.createdAt)}</time><div><strong>{AGENT_ROLES.find(role => role.id === task.role)?.name}<span>{task.runtime.toUpperCase()}</span></strong><p>{task.purpose}</p>{task.error && <small>{task.error}</small>}</div><span className={'ag-task-state ' + task.status}>{taskNames[task.status]}</span></li>)}</ol> : <div className="ag-handoff-empty"><span>01 → 02 → 03 ⇄ 04</span><p>制作开始后，任务与交付记录会出现在这里。</p><small>口播分析 → 分镜安排 → 独立审片 → 必要时局部返工</small></div>}</section></div>
    {accounts && <AgentAccounts state={state} metadata={metadata} onState={setState} refresh={()=>void refreshMetadata(true)} onClose={()=>setAccounts(false)} />}
  </main>;
}
