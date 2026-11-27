import type { IncomingMessage } from 'node:http';
import type { ViteDevServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import type { AgentManager } from './agent-manager.js';
import { AgentCatalog } from './agent-catalog.js';
import type { AgentRuntime } from '../src/agents/types.js';

export function validAgentRequest(req: IncomingMessage, websocket = false) {
  const host = req.headers.host;
  if (!host) return false;
  try {
    const url = new URL('http://' + host);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return false;
    if (req.socket.remoteAddress && !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return false;
    if (websocket && !req.headers.origin) return false;
    if (req.headers.origin && new URL(req.headers.origin).host !== host) return false;
    if (req.headers['sec-fetch-site'] === 'cross-site') return false;
    return true;
  } catch { return false; }
}

export function registerAgents(server: ViteDevServer, manager: AgentManager) {
  const catalog = new AgentCatalog({ dir: manager.dir, executable: runtime => manager.executable(runtime) });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 70000 });
  const send = (ws: WebSocket, body: unknown) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(body)); };
  const terminals = new Map<WebSocket, string>();
  const onTerminal = (event: { id: string; generation: number; data: string }) => { for (const [ws, id] of terminals) if (id === event.id) send(ws, { type: 'data', ...event }); };
  const onReset = (event: { id: string; generation: number }) => { for (const [ws, id] of terminals) if (id === event.id) send(ws, { type: 'reset', ...event }); };
  manager.on('terminal', onTerminal); manager.on('reset', onReset);
  server.httpServer?.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/agents/terminal') return;
    if (!validAgentRequest(req, true) || url.searchParams.get('token') !== manager.wsToken) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
    const id = url.searchParams.get('id') ?? '';
    try { manager.backlog(id); } catch { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => {
      terminals.set(ws, id); send(ws, { type: 'snapshot', ...manager.backlog(id) });
      ws.on('message', raw => {
        try {
          const input = JSON.parse(raw.toString());
          if (input.type === 'input') manager.write(id, input.data);
          else if (input.type === 'resize') manager.resize(id, input.cols, input.rows);
          else throw new Error('终端消息类型无效');
        } catch (error) { send(ws, { type: 'error', error: error instanceof Error ? error.message : '终端操作失败' }); }
      });
      ws.on('close', () => terminals.delete(ws));
      ws.on('error', () => { terminals.delete(ws); ws.close(); });
    });
  });
  server.middlewares.use('/api/agents', async (req, res) => {
    const reply = (code: number, value: unknown) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(value)); };
    if (!validAgentRequest(req)) { reply(403, { error: 'Agent 管理仅支持本机当前工作台' }); return; }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/state') { reply(200, manager.state()); return; }
      if (req.method === 'GET' && url.pathname === '/metadata') { const force = url.searchParams.get('refresh') === '1'; if (force) catalog.invalidate(); reply(200, await catalog.metadata(force)); return; }
      if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
      if (req.headers['x-overlay-agent'] !== '1' || !req.headers['content-type']?.includes('application/json')) { reply(403, { error: '请从 Agent 管理页面操作' }); return; }
      let size = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const buffer = Buffer.from(chunk); size += buffer.length; if (size > 100000) { reply(413, { error: '请求过大' }); return; } chunks.push(buffer); }
      const input = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      const id = String(input.id ?? '');
      if (url.pathname === '/configure') reply(200, manager.configure(id, input.config));
      else if (url.pathname === '/apply-configuration') reply(200, manager.applyConfiguration(id, input.config));
      else if (url.pathname === '/login') { const state = manager.openLogin(input.runtime as AgentRuntime, input.mode, String(input.provider ?? ''), input.action ?? 'login'); catalog.invalidate(); reply(200, state); }
      else if (url.pathname === '/logout') { if (input.runtime !== 'codex') throw new Error('Pi 请在退出登录终端选择服务商'); await catalog.codexLogout(); reply(200, { ok: true }); }
      else if (url.pathname === '/login-api-key') { await catalog.codexApiKey(String(input.apiKey ?? '')); reply(200, { ok: true }); }
      else if (url.pathname === '/start') reply(200, manager.start(id, input.resume !== false));
      else if (url.pathname === '/stop') reply(200, manager.stop(id));
      else if (url.pathname === '/interrupt') { manager.write(id, '\x03'); reply(200, manager.state()); }
      else reply(404, { error: 'Agent 接口不存在' });
    } catch (error) { reply(400, { error: error instanceof Error ? error.message : 'Agent 操作未完成' }); }
  });
  const close = () => { manager.off('terminal', onTerminal); manager.off('reset', onReset); for (const ws of terminals.keys()) ws.close(); wss.close(); manager.close(); };
  server.httpServer?.once('close', close);
  return close;
}
