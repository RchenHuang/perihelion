import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { AGENT_ROLES } from './types';
import type { AgentSession } from './types';
import '@xterm/xterm/css/xterm.css';

export function AgentTerminal({ session, token, label }: { session: AgentSession; token: string; label?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [connection, setConnection] = useState('连接终端…');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!host.current) return;
    const terminal = new Terminal({ fontFamily: '"SF Mono", Menlo, Consolas, monospace', fontSize: 12, lineHeight: 1.25, cursorBlink: true, scrollback: 8000, allowProposedApi: false, theme: { background: '#141518', foreground: '#eeeae3', cursor: '#e9a477', selectionBackground: '#45413c', black: '#141518', brightBlack: '#a5a4a0', red: '#e88686', green: '#a8cda1', yellow: '#e8c483', blue: '#9abff5', magenta: '#c6a1dc', cyan: '#88c9cd', white: '#e3e5e8' } });
    const fit = new FitAddon(); terminal.loadAddon(fit); terminal.open(host.current);
    let ws: WebSocket | undefined, reconnect: ReturnType<typeof setTimeout> | undefined, alive = true, generation = -1;
    const resize = () => { try { fit.fit(); } catch { return; } if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'resize', cols: Math.max(20, Math.min(300, terminal.cols)), rows: Math.max(5, Math.min(150, terminal.rows)) })); };
    const connect = () => {
      if (!alive) return;
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/agents/terminal?id=${encodeURIComponent(session.id)}&token=${encodeURIComponent(token)}`);
      ws.onopen = () => { if (alive) { setConnection('终端已连接'); setError(''); resize(); } };
      ws.onmessage = event => {
        if (!alive) return;
        const message = JSON.parse(event.data);
        if (message.type === 'error') { setError(message.error); return; }
        if (message.type === 'snapshot' || message.type === 'reset' || generation !== message.generation) { terminal.reset(); generation = message.generation; resize(); }
        if (message.data) terminal.write(message.data);
      };
      ws.onclose = () => { if (alive) { setConnection('连接断开，正在重连…'); reconnect = setTimeout(connect, 2500); } };
      ws.onerror = () => { if (alive) setConnection('连接暂时不可用'); };
    };
    const subscription = terminal.onData(data => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input', data })); });
    const observer = new ResizeObserver(resize); observer.observe(host.current); connect();
    return () => { alive = false; clearTimeout(reconnect); observer.disconnect(); subscription.dispose(); ws?.close(); terminal.dispose(); };
  }, [session.id, token]);
  return <div className="ag-terminal"><div className="ag-terminal-status"><span>{connection}</span><span>{session.pid ? `PID ${session.pid}` : '进程未运行'}</span></div>{error && <div className="ag-terminal-error" role="alert">{error}</div>}<div className="ag-xterm" ref={host} aria-label={(label || AGENT_ROLES.find(role => role.id === session.role)?.name) + '交互终端'} />{!session.pid && <div className="ag-terminal-empty"><span>SESSION / {session.config.runtime.toUpperCase()}</span><p>{session.kind === 'login' ? '登录进程已退出。可重新打开登录入口，或刷新账号状态。' : session.status === 'interrupted' ? '上次运行中断。点击「恢复会话」继续。' : '启动角色后，可在这里直接输入、登录和处理确认提示。'}</p></div>}</div>;
}
