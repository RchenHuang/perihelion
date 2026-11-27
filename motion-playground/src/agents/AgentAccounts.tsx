import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AgentMetadata, AgentRuntime, AgentState } from './types';
import { agentApi } from './api';
import { AgentTerminal } from './AgentTerminal';

export function AgentAccounts({ state, metadata, modelSettings, onState, refresh, onClose }: { state: AgentState; metadata?: AgentMetadata; modelSettings?: ReactNode; onState: (state: AgentState) => void; refresh: () => void; onClose: () => void }) {
  const [runtime, setRuntime] = useState<AgentRuntime>('pi');
  const [provider, setProvider] = useState('');
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loginSession = state.sessions.find(session => session.id === 'login--' + runtime);
  useEffect(() => { const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !(event.target instanceof HTMLElement && event.target.closest('.ag-xterm'))) onClose(); }; document.addEventListener('keydown', escape); return () => document.removeEventListener('keydown', escape); }, [onClose]);
  const login = async (selected: AgentRuntime, mode: 'browser' | 'device' = 'browser', action: 'login' | 'logout' = 'login') => {
    setPending(selected); setRuntime(selected); setError(''); setNotice('');
    try { onState(await agentApi<AgentState>('login', { runtime: selected, mode, provider: selected === 'pi' ? provider : '', action })); }
    catch (error) { setError(error instanceof Error ? error.message : '登录入口未启动'); }
    finally { setPending(''); }
  };
  const saveKey = async () => {
    if (!key.trim()) return;
    const value = key; setKey(''); setPending('key'); setError('');
    try { await agentApi('login-api-key', { apiKey: value }); setNotice('API Key 已交给 Codex CLI 保存。'); setShowKey(false); refresh(); }
    catch (error) { setError(error instanceof Error ? error.message : 'API Key 登录失败，请重新输入'); }
    finally { setPending(''); }
  };
  const stop = async () => { if (!loginSession) return; try { onState(await agentApi<AgentState>('stop', { id: loginSession.id })); } catch (error) { setError(error instanceof Error ? error.message : '停止登录失败'); } };
  const logoutCodex = async () => { setPending('logout'); setError(''); try { await agentApi('logout', { runtime: 'codex' }); setNotice('Codex 已退出登录。'); refresh(); } catch (error) { setError(error instanceof Error ? error.message : '退出登录失败'); } finally { setPending(''); } };
  return <div className="ag-account-backdrop"><section className="ag-account-dialog" role="dialog" aria-modal="true" aria-labelledby="ag-account-title">
    <header className="ag-account-header"><div><span className="ag-kicker">ACCOUNTS / MODELS</span><h2 id="ag-account-title">账号、登录与模型</h2><p>登录本机 CLI 后，可为协作角色分别配置模型。</p></div><div><button onClick={refresh}>刷新登录与模型</button><button aria-label="关闭账号与模型" onClick={onClose}>关闭</button></div></header>
    {error && <div className="ag-error" role="alert">{error}</div>}{notice && <p role="status" className="ag-account-notice">{notice}</p>}
    {modelSettings}
    <div className="ag-account-cards">{(['pi', 'codex'] as const).map(item => <article key={item} className={runtime === item ? 'is-selected' : ''}>
      <div className="ag-account-title"><strong>{item === 'pi' ? 'Pi' : 'Codex'}</strong><span><i className={metadata?.[item].account.status === 'configured' ? 'is-online' : ''} />{metadata?.[item].account.label ?? '正在读取账号状态…'}</span></div>
      {metadata?.[item].account.email && <p className="ag-account-email">{metadata[item].account.email}</p>}
      <p>{item === 'pi' ? '按服务商登录账号或配置 API Key；可选模型涵盖本机 Pi 的内置和自定义目录。' : '使用 ChatGPT 账号、设备码或 API Key。模型选择来自 Codex CLI 返回的目录。'}</p>
      {item === 'pi' ? <><label className="ag-account-provider">要登录的服务商<select aria-label="Pi 登录服务商" value={provider} onChange={event => setProvider(event.target.value)}><option value="">在 Pi 终端里选择</option>{metadata?.pi.providers.filter(provider=>provider.oauth||provider.apiKey).map(provider => <option value={provider.id} key={provider.id}>{provider.name}{provider.configured ? ' · 已配置' : ''}{provider.oauth ? ' · 支持账号登录' : ''}</option>)}</select></label><div className="ag-account-buttons"><button disabled={!!pending || !state.executables.pi.available} onClick={() => void login('pi')}>打开 Pi 登录 / 配置 Key</button><button disabled={!!pending || !state.executables.pi.available} onClick={() => void login('pi', 'browser', 'logout')}>管理退出登录</button></div></> : <div className="ag-account-buttons"><button disabled={!!pending || !state.executables.codex.available} onClick={() => void login('codex', 'browser')}>浏览器登录</button><button disabled={!!pending || !state.executables.codex.available} onClick={() => void login('codex', 'device')}>设备码登录</button><button disabled={!!pending || !state.executables.codex.available} onClick={() => { setShowKey(value => !value); setRuntime('codex'); }}>API Key 登录</button>{metadata?.codex.account.status === 'configured' && <button disabled={!!pending} onClick={()=>void logoutCodex()}>退出 Codex 登录</button>}</div>}
      {metadata?.[item].warning && <small className="ag-error-text">{metadata[item].warning}</small>}
      <small>{metadata?.[item].models.length ?? '…'} 个目录模型 · 具体调用权限以账号与服务商为准</small>
    </article>)}</div>
    {showKey && <form className="ag-account-key" onSubmit={event => { event.preventDefault(); void saveKey(); }}><label>Codex API Key<input aria-label="Codex API Key" type="password" autoComplete="off" value={key} onChange={event => setKey(event.target.value)} placeholder="仅提交给本机 Codex CLI" /></label><button disabled={!!pending || !key.trim()} type="submit">保存并登录</button><small>提交后清空输入；密钥由 Codex CLI 保存，不回显到模型目录或终端记录。</small></form>}
    {loginSession && <section className="ag-account-terminal"><div className="ag-console-head"><strong>{runtime === 'pi' ? 'Pi 登录终端' : 'Codex 登录终端'}</strong><div><button onClick={refresh}>我已完成，刷新状态</button><button disabled={!loginSession.pid} onClick={() => void stop()}>停止登录</button></div></div><div className="ag-account-terminal-body"><AgentTerminal session={loginSession} token={state.wsToken} label={runtime === 'pi' ? 'Pi 登录' : 'Codex 登录'} /></div></section>}
    <footer className="ag-account-foot"><p>本机 CLI 的登录可供多个角色使用。登录终端独立于制作角色；关闭此窗口后，登录进程仍会保留。</p><p>完成登录后刷新目录，再回到角色配置选择服务商和模型。应用新配置只重启这个角色；制作任务执行中会暂时锁定配置。</p></footer>
  </section></div>;
}
