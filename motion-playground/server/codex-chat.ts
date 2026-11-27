import { spawn as spawnProcess } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';

// Verified against `codex app-server generate-json-schema --experimental`.
// Dynamic tools belong to the thread; turn/start cannot replace their schema.
export interface DynamicToolSpec {
  type?: 'function';
  name: string;
  description: string;
  inputSchema: unknown;
}
export interface CodexApprovalRequest { id: string | number; method: string; params: Record<string, unknown> }
export interface CodexToolResult {
  success: boolean;
  contentItems: Array<{ type: 'inputText'; text: string } | { type: 'inputImage'; imageUrl: string } | { type: 'inputAudio'; audioUrl: string }>;
}
export type CodexToolHandler = (name: string, args: unknown, signal?: AbortSignal) => Promise<unknown>;
export type CodexSpawn = (executable: string, args: string[], options: {
  cwd: string; env: NodeJS.ProcessEnv; stdio: ['pipe', 'pipe', 'pipe'];
}) => ChildProcessWithoutNullStreams;
export interface CodexChatOptions {
  cwd: string;
  executable?: string;
  model?: string;
  threadId?: string;
  instructions?: string;
  onText?: (text: string, delta: string) => void;
  onEvent?: (method: string, params: unknown) => void;
  onApproval?: (request: CodexApprovalRequest) => Promise<'accept' | 'decline'>;
  spawn?: CodexSpawn;
  requestTimeoutMs?: number;
  turnTimeoutMs?: number;
}
interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}
interface ActiveTurn {
  id?: string;
  messages: Map<string, string>;
  tools: Set<string>;
  handler: CodexToolHandler;
  controller: AbortController;
  calls: Map<string, { signature: string; result: Promise<unknown> }>;
  early: Array<{ method: string; params: Record<string, unknown> }>;
  resolve: (value: { threadId: string; text: string }) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  cleanup: () => void;
  stopped: Promise<void>;
  stop: () => void;
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const error = (value: unknown, fallback: string) => new Error(value instanceof Error ? value.message : object(value) && typeof value.message === 'string' ? value.message : fallback);
/** Use the user's macOS system route when no explicit process proxy was selected.
 * Supported by the installed CLI and codex-rs/http-client/src/outbound_proxy.rs.
 * This is an invocation override; no address, credentials, or global config changes.
 */
export function codexProxyArgs(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string[] {
  const explicitProxy = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy'].some(key => Boolean(env[key]));
  return platform === 'darwin' && !explicitProxy ? ['-c', 'features.respect_system_proxy=true'] : [];
}
const safeConfig = {
  mcp_servers: {}, web_search: 'disabled',
  // Some account models require this host even for a client-owned dynamic tool.
  // It transports calls; the local allowlist and approval policy remain enforced.
  'features.code_mode_host': true,
  ...Object.fromEntries(['shell_tool', 'unified_exec', 'multi_agent', 'multi_agent_v2', 'apps', 'plugins', 'browser_use', 'computer_use', 'image_generation', 'request_permissions_tool', 'code_mode', 'goals', 'sleep_tool', 'worktrees', 'workspace_dependencies', 'skill_search'].map(name => [`features.${name}`, false])),
};

export class CodexChatClient {
  private readonly options: CodexChatOptions;
  private child?: ChildProcessWithoutNullStreams;
  private ready?: Promise<void>;
  private starting?: Promise<string>;
  private sequence = 0;
  private buffer = '';
  private terminalError?: Error;
  private waiting = new Map<number, PendingRequest>();
  private current?: ActiveTurn;
  private thread?: string;
  private registeredTools?: string;
  private closed = false;

  constructor(options: CodexChatOptions) { this.options = options; }
  get threadId() { return this.thread ?? this.options.threadId; }

  async start(threadId = this.options.threadId, tools: DynamicToolSpec[] = []): Promise<string> {
    if (this.closed) throw new Error('Codex 聊天已关闭');
    if (this.terminalError) throw this.terminalError;
    const specs = this.toolSpecs(tools), signature = JSON.stringify(specs);
    if (this.thread) {
      if (threadId && threadId !== this.thread) throw new Error('不能在同一客户端切换 Codex 会话');
      if (this.registeredTools !== undefined && signature !== this.registeredTools) throw new Error('Codex 会话工具已注册；更换工具需要新建会话');
      return this.thread;
    }
    if (this.starting) return this.starting;
    this.starting = (async () => {
      await this.initialize();
      const result = await this.request(threadId ? 'thread/resume' : 'thread/start', {
        ...(threadId ? { threadId, excludeTurns: true } : { dynamicTools: specs }),
        cwd: this.options.cwd, sandbox: 'read-only', approvalPolicy: 'on-request', approvalsReviewer: 'user',
        config: safeConfig,
        ...(this.options.model ? { model: this.options.model } : {}),
        ...(this.options.instructions ? { developerInstructions: this.options.instructions } : {}),
      });
      if (!object(result) || !object(result.thread) || typeof result.thread.id !== 'string' || !result.thread.id) throw new Error('Codex 未返回有效会话');
      this.thread = result.thread.id;
      // Resume restores tool schemas persisted by app-server. The supplied list
      // remains the local execution allowlist, including for older threads.
      this.registeredTools = signature;
      return this.thread;
    })().finally(() => { this.starting = undefined; });
    return this.starting;
  }

  resume(threadId: string, tools: DynamicToolSpec[] = []) { return this.start(threadId, tools); }

  turn(text: string, tools: DynamicToolSpec[], handleTool: CodexToolHandler, signal?: AbortSignal): Promise<{ threadId: string; text: string }> {
    if (!text.trim()) return Promise.reject(new Error('请输入消息'));
    if (this.current) return Promise.reject(new Error('Codex 仍在处理上一条消息'));
    if (signal?.aborted) return Promise.reject(new Error('Codex 对话已取消'));
    return new Promise((resolve, reject) => {
      const abort = () => { void this.interrupt().catch(() => {}); };
      let stop!: () => void;
      const stopped = new Promise<void>(complete => { stop = complete; });
      const active: ActiveTurn = {
        messages: new Map(), tools: new Set(tools.map(tool => tool.name)), handler: handleTool,
        controller: new AbortController(), calls: new Map(), early: [], resolve, reject,
        timer: setTimeout(() => { this.fail(new Error('Codex 对话超时')); }, this.options.turnTimeoutMs ?? 180_000),
        cleanup: () => signal?.removeEventListener('abort', abort), stopped, stop,
      };
      this.current = active;
      signal?.addEventListener('abort', abort, { once: true });
      void (async () => {
        const threadId = await this.start(this.threadId, tools);
        if (this.current !== active) return;
        const result = await this.request('turn/start', {
          threadId, input: [{ type: 'text', text }],
          approvalPolicy: 'on-request', approvalsReviewer: 'user',
          sandboxPolicy: { type: 'readOnly', networkAccess: false }, environments: [],
          ...(this.options.model ? { model: this.options.model } : {}),
        });
        if (this.current !== active) return;
        if (!object(result) || !object(result.turn) || typeof result.turn.id !== 'string') throw new Error('Codex 未返回有效轮次');
        active.id = result.turn.id;
        for (const queued of active.early.splice(0)) this.notification(queued.method, queued.params);
        if (result.turn.status && result.turn.status !== 'inProgress') this.complete(result.turn);
      })().catch(reason => { if (this.current === active) this.finish(error(reason, 'Codex 对话失败')); });
    });
  }

  async interrupt(): Promise<void> {
    const active = this.current;
    if (!active) return;
    active.controller.abort();
    // If turn/start has not returned, kill the transport. Otherwise it could
    // start producing side effects after the UI already reported cancellation.
    if (!active.id || !this.thread) { this.fail(new Error('Codex 对话已取消')); return; }
    try { await this.request('turn/interrupt', { threadId: this.thread, turnId: active.id }); }
    catch (reason) { this.fail(error(reason, 'Codex 取消失败')); throw reason; }
    // The request acknowledgement is not the cancellation completion. Keep the
    // turn occupied until turn/completed; close if that confirmation never comes.
    if (this.current === active) {
      clearTimeout(active.timer);
      active.timer = setTimeout(() => this.fail(new Error('Codex 取消确认超时')), this.options.requestTimeoutMs ?? 20_000);
    }
    await active.stopped;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.fail(new Error('Codex 聊天已关闭'));
  }

  private toolSpecs(tools: DynamicToolSpec[]) {
    const names = new Set<string>();
    return tools.map(tool => {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(tool.name) || names.has(tool.name)) throw new Error('Codex 工具名称无效或重复');
      names.add(tool.name);
      return { type: 'function' as const, name: tool.name, description: tool.description, inputSchema: tool.inputSchema };
    });
  }

  private initialize(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const env = { ...process.env };
      for (const name of Object.keys(env)) if (/^CODEX_(?:THREAD|SESSION|TURN|PARENT|INTERNAL|APP_SERVER)/.test(name)) delete env[name];
      const args = ['app-server', ...codexProxyArgs(env), '-c', 'sandbox_mode="read-only"', '-c', 'approval_policy="on-request"', '-c', 'approvals_reviewer="user"', '-c', 'web_search="disabled"', '-c', 'mcp_servers={}'];
      for (const [name, value] of Object.entries(safeConfig)) if (name.startsWith('features.')) args.push('-c', `${name}=${value}`);
      this.child = (this.options.spawn ?? ((file, argv, opts) => spawnProcess(file, argv, opts)))(this.options.executable ?? 'codex', args, { cwd: this.options.cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
      this.child.stdout.setEncoding('utf8');
      this.child.stdout.on('data', (data: string) => this.read(data));
      // Diagnostics are consumed but never forwarded: CLI stderr can contain
      // configuration details unrelated to this product's conversation.
      this.child.stderr.on('data', () => {});
      this.child.stdin.on('error', () => this.fail(new Error('Codex 输入通道已关闭')));
      this.child.on('error', () => this.fail(new Error('无法启动 Codex CLI')));
      this.child.on('close', () => this.fail(new Error('Codex 聊天服务已退出')));
      await this.request('initialize', { clientInfo: { name: 'overlay_studio_coordinator', title: 'Overlay Studio', version: '1.1.1' }, capabilities: { experimentalApi: true } });
      this.write({ method: 'initialized', params: {} });
    })().catch(reason => { const failure = error(reason, 'Codex 初始化失败'); this.fail(failure); throw failure; });
    return this.ready;
  }

  private request(method: string, params: unknown): Promise<unknown> {
    if (this.terminalError) return Promise.reject(this.terminalError);
    return new Promise((resolve, reject) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => this.fail(new Error(`Codex 请求超时：${method}`)), this.options.requestTimeoutMs ?? 20_000);
      this.waiting.set(id, { resolve, reject, timer });
      try { this.write({ id, method, params }); }
      catch (reason) { this.fail(error(reason, 'Codex 输入通道已关闭')); }
    });
  }
  private write(value: unknown) {
    if (this.terminalError) throw this.terminalError;
    if (!this.child?.stdin.writable) throw new Error('Codex 输入通道未连接');
    this.child.stdin.write(JSON.stringify(value) + '\n');
  }
  private read(data: string) {
    this.buffer += data;
    if (this.buffer.length > 8_000_000) { this.fail(new Error('Codex 响应超过大小限制')); return; }
    let newline: number;
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline); this.buffer = this.buffer.slice(newline + 1);
      if (!line.trim()) continue;
      let value: unknown;
      try { value = JSON.parse(line); } catch { this.fail(new Error('Codex 返回了无效协议数据')); return; }
      if (!object(value)) continue;
      if (typeof value.method === 'string') {
        if (typeof value.id === 'number' || typeof value.id === 'string') void this.serverRequest(value.id, value.method, value.params).catch(reason => this.fail(error(reason, 'Codex 工具响应失败')));
        else this.notification(value.method, object(value.params) ? value.params : {});
      } else if (typeof value.id === 'number') {
        const pending = this.waiting.get(value.id);
        if (pending) {
          this.waiting.delete(value.id); clearTimeout(pending.timer);
          if (value.error) pending.reject(error(value.error, 'Codex 请求失败')); else pending.resolve(value.result);
        }
      }
    }
  }
  private notification(method: string, params: Record<string, unknown>) {
    this.emit(method, params);
    const active = this.current;
    if (!active || params.threadId !== this.thread) return;
    if (method === 'turn/started' && object(params.turn) && typeof params.turn.id === 'string') active.id ??= params.turn.id;
    const turnId = object(params.turn) ? params.turn.id : params.turnId;
    if (!active.id) {
      if (['item/agentMessage/delta', 'item/completed', 'turn/completed'].includes(method)) active.early.push({ method, params });
      return;
    }
    if (turnId !== active.id) return;
    if (method === 'item/agentMessage/delta' && typeof params.delta === 'string' && typeof params.itemId === 'string') {
      active.messages.set(params.itemId, (active.messages.get(params.itemId) ?? '') + params.delta);
      this.text(active, params.delta);
    }
    if (method === 'item/completed' && object(params.item) && params.item.type === 'agentMessage' && typeof params.item.text === 'string' && typeof params.item.id === 'string') {
      const previous = active.messages.get(params.item.id) ?? '';
      active.messages.set(params.item.id, params.item.text);
      if (previous !== params.item.text) this.text(active, params.item.text.startsWith(previous) ? params.item.text.slice(previous.length) : '');
    }
    if (method === 'turn/completed' && object(params.turn)) this.complete(params.turn);
  }
  private complete(turn: Record<string, unknown>) {
    if (!this.current || this.current.id !== turn.id) return;
    if (turn.status !== 'completed') { this.finish(error(turn.error, turn.status === 'interrupted' ? 'Codex 对话已取消' : 'Codex 对话失败')); return; }
    if (Array.isArray(turn.items)) for (const item of turn.items) if (object(item) && item.type === 'agentMessage' && typeof item.id === 'string' && typeof item.text === 'string') this.current.messages.set(item.id, item.text);
    this.finish();
  }
  private text(active: ActiveTurn, delta: string) {
    try { this.options.onText?.([...active.messages.values()].join('\n\n'), delta); } catch { /* UI observers cannot change protocol delivery. */ }
  }
  private emit(method: string, params: unknown) { try { this.options.onEvent?.(method, params); } catch { /* UI observers are isolated. */ } }
  private async serverRequest(id: string | number, method: string, raw: unknown) {
    const params = object(raw) ? raw : {};
    if (method === 'item/tool/call') {
      const active = this.current;
      if (!active || params.threadId !== this.thread || params.turnId !== active.id || active.controller.signal.aborted || typeof params.tool !== 'string' || !active.tools.has(params.tool) || params.namespace) {
        this.write({ id, result: { success: false, contentItems: [{ type: 'inputText', text: '工具不在当前任务授权范围内，或任务已经结束。' }] } }); return;
      }
      if (typeof params.callId !== 'string') { this.write({ id, error: { code: -32602, message: 'Missing callId' } }); return; }
      const signature = JSON.stringify({ tool: params.tool, arguments: params.arguments });
      let call = active.calls.get(params.callId);
      if (call && call.signature !== signature) {
        this.write({ id, result: { success: false, contentItems: [{ type: 'inputText', text: '重复 callId 的工具或参数不一致。' }] } }); return;
      }
      if (!call) {
        call = { signature, result: Promise.resolve().then(() => {
          if (this.current !== active || active.controller.signal.aborted) throw new Error('任务已经取消');
          return active.handler(params.tool as string, params.arguments, active.controller.signal);
        }) };
        active.calls.set(params.callId, call);
      }
      try {
        const output = await call.result;
        if (this.current !== active || active.controller.signal.aborted) return;
        const structured = object(output) && typeof output.success === 'boolean' && Array.isArray(output.contentItems) && output.contentItems.every(item => object(item) && (item.type === 'inputText' && typeof item.text === 'string' || item.type === 'inputImage' && typeof item.imageUrl === 'string' || item.type === 'inputAudio' && typeof item.audioUrl === 'string'));
        this.write({ id, result: structured ? { success: output.success, contentItems: output.contentItems } : { success: true, contentItems: [{ type: 'inputText', text: typeof output === 'string' ? output : JSON.stringify(output ?? null) }] } });
      } catch (reason) {
        if (this.current !== active || active.controller.signal.aborted) return;
        this.write({ id, result: { success: false, contentItems: [{ type: 'inputText', text: error(reason, '工具执行失败').message }] } });
      }
      return;
    }
    if (['item/commandExecution/requestApproval', 'item/fileChange/requestApproval', 'execCommandApproval', 'applyPatchApproval'].includes(method)) {
      const active = this.current;
      let decision: 'accept' | 'decline' = 'decline';
      if (active && params.threadId === this.thread && params.turnId === active.id && !active.controller.signal.aborted && this.options.onApproval) {
        try { decision = await this.options.onApproval({ id, method, params }); } catch { /* Fail closed. */ }
      }
      if (decision !== 'accept' || this.current !== active || active?.controller.signal.aborted) decision = 'decline';
      const legacyDecision = decision === 'accept' ? 'approved' : { denied: { rejection: 'Overlay Studio 未批准此操作。' } };
      this.write({ id, result: { decision: method === 'execCommandApproval' || method === 'applyPatchApproval' ? legacyDecision : decision } });
      return;
    }
    if (method === 'item/permissions/requestApproval') { this.write({ id, result: { permissions: {}, scope: 'turn' } }); return; }
    if (method === 'mcpServer/elicitation/request') { this.write({ id, result: { action: 'decline', content: null } }); return; }
    if (method === 'item/tool/requestUserInput') { this.write({ id, result: { answers: {} } }); return; }
    this.write({ id, error: { code: -32601, message: 'Unsupported server request' } });
  }
  private finish(reason?: Error) {
    const active = this.current;
    if (!active) return;
    this.current = undefined; clearTimeout(active.timer); active.cleanup(); active.controller.abort();
    active.stop();
    if (reason) active.reject(reason); else active.resolve({ threadId: this.thread!, text: [...active.messages.values()].join('\n\n') });
  }
  private fail(reason: Error) {
    if (this.terminalError) return;
    this.terminalError = reason;
    for (const pending of this.waiting.values()) { clearTimeout(pending.timer); pending.reject(reason); }
    this.waiting.clear(); this.finish(reason);
    this.child?.stdin.end(); this.child?.kill();
    const child = this.child;
    if (child) { const kill = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 500); kill.unref(); }
  }
}
