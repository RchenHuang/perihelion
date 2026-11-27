import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { codexProxyArgs } from './codex-chat.js';
import type { AgentMetadata, AgentModelOption, AgentProviderOption, AgentRuntime, AgentRuntimeMetadata } from '../src/agents/types.js';

const text = (value: unknown, max = 200) => typeof value === 'string' && value.length <= max && ![...value].some(char => char.charCodeAt(0) < 32) ? value : '';
const obj = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const empty = (runtime: AgentRuntime): AgentRuntimeMetadata => ({ runtime, models: [], providers: [], account: { status: 'unknown', label: '尚未读取' }, fetchedAt: new Date().toISOString() });
export function sanitizePiMetadata(raw: unknown): AgentRuntimeMetadata {
  if (!obj(raw) || !Array.isArray(raw.models) || !Array.isArray(raw.providers)) throw new Error('Pi 模型目录格式无效');
  const providers: AgentProviderOption[] = raw.providers.slice(0, 200).filter(obj).flatMap(provider => {
    const id = text(provider.id); return id ? [{ id, name: text(provider.name) || id, configured: provider.configured === true, oauth: provider.oauth === true, apiKey: provider.apiKey === true }] : [];
  });
  const models: AgentModelOption[] = raw.models.slice(0, 5000).filter(obj).flatMap(model => {
    const id = text(model.id), provider = text(model.provider); return id && provider ? [{ id, provider, name: text(model.name) || id, ...(typeof model.supportsImages === 'boolean' ? { supportsImages: model.supportsImages } : {}), ...(typeof model.contextWindow === 'number' && Number.isFinite(model.contextWindow) ? { contextWindow: model.contextWindow } : {}), configured: providers.some(p => p.id === provider && p.configured) }] : [];
  });
  const count = providers.filter(provider => provider.configured).length;
  return { ...empty('pi'), providers, models, account: { status: count ? 'configured' : 'signed_out', label: count ? `${count} 个服务商已配置` : '尚未登录或配置服务商' } };
}
export function sanitizeCodexMetadata(accountRaw: unknown, modelsRaw: unknown): AgentRuntimeMetadata {
  const account = obj(accountRaw) && obj(accountRaw.account) ? accountRaw.account : undefined;
  const models: AgentModelOption[] = (Array.isArray(modelsRaw) ? modelsRaw : []).filter(obj).flatMap(model => {
    const id = text(model.model) || text(model.id); return id ? [{ id, provider: 'codex', name: text(model.displayName) || id, ...(Array.isArray(model.inputModalities) ? { supportsImages: model.inputModalities.includes('image') } : {}), isDefault: model.isDefault === true, configured: !!account }] : [];
  });
  const type = text(account?.type), plan = text(account?.planType);
  const label = type === 'chatgpt' ? 'ChatGPT' + (plan ? ' · ' + plan : '') : type === 'apiKey' ? 'API Key 已配置' : account ? 'CLI 账号已配置' : obj(accountRaw) && accountRaw.requiresOpenaiAuth === false ? '使用 CLI 的外部服务配置' : '尚未登录';
  return { ...empty('codex'), models, account: { status: account ? 'configured' : obj(accountRaw) && accountRaw.requiresOpenaiAuth === false ? 'unknown' : 'signed_out', label, ...(text(account?.email) ? { email: text(account?.email) } : {}) } };
}

export interface CatalogOptions { executable: (runtime: AgentRuntime) => string | undefined; dir: string; piSdk?: string; codexCache?: string }
export class AgentCatalog {
  private options: CatalogOptions;
  private cache?: AgentMetadata;
  private refreshed = 0;
  private pending?: Promise<AgentMetadata>;
  private generation = 0;
  private pendingGeneration = 0;
  constructor(options: CatalogOptions) { this.options = options; }
  invalidate() { this.refreshed = 0; this.generation++; }
  async metadata(force = false): Promise<AgentMetadata> {
    if (this.pending) return this.pendingGeneration === this.generation ? this.pending : this.pending.then(() => this.metadata(true));
    if (!force && this.cache && Date.now() - this.refreshed < 30000) return this.cache;
    const generation = this.generation; this.pendingGeneration = generation;
    this.pending = Promise.allSettled([this.pi(), this.codex()]).then(results => {
      const value = {} as AgentMetadata;
      for (const [index, runtime] of (['pi', 'codex'] as const).entries()) {
        const result = results[index];
        value[runtime] = result.status === 'fulfilled' ? result.value : { ...(this.cache?.[runtime] ?? empty(runtime)), stale: true, warning: result.reason instanceof Error ? result.reason.message : '读取 CLI 状态失败' };
      }
      this.cache = value; this.refreshed = generation === this.generation ? Date.now() : 0; return value;
    }).finally(() => { this.pending = undefined; });
    return this.pending;
  }
  private sdk() {
    if (this.options.piSdk) return this.options.piSdk;
    const executable = this.options.executable('pi');
    const candidates = [path.join(os.homedir(), '.npm-global/lib/node_modules'), '/opt/homebrew/lib/node_modules', '/usr/local/lib/node_modules'];
    if (executable) {
      try {
        const resolved = fs.realpathSync(executable);
        if (resolved.endsWith('/dist/bundle/cli.js')) return path.resolve(path.dirname(resolved), '../index.js');
        const script = fs.statSync(resolved).size < 32000 ? fs.readFileSync(resolved, 'utf8') : '';
        const match = script.match(/(\/[^\s"']+\/node_modules\/(?:@earendil-works|@mariozechner)\/pi-coding-agent)\/dist\//);
        if (match && fs.existsSync(path.join(match[1], 'dist/index.js'))) return path.join(match[1], 'dist/index.js');
      } catch { /* conventional global install below */ }
    }
    for (const root of candidates) for (const vendor of ['@earendil-works', '@mariozechner']) {
      const file = path.join(root, vendor, 'pi-coding-agent/dist/index.js'); if (fs.existsSync(file)) return file;
    }
    throw new Error('未找到本机 Pi SDK，请确认 Pi CLI 安装完整；仍可手动填写模型');
  }
  private run(file: string, args: string[], stdin?: string, statusOnly = false): Promise<string> {
    return new Promise((resolve, reject) => {
      const invocationArgs = file === this.options.executable('codex') ? [...codexProxyArgs(), ...args] : args;
      const child = spawn(file, invocationArgs, { cwd: this.options.dir, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PI_OFFLINE: '1' } });
      let output = ''; const timeout = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('CLI 状态读取超时，请确认本机 CLI 配置')); }, 15000);
      child.stdout.on('data', data => { output += data.toString(); if (output.length > 4_000_000) { child.kill(); reject(new Error('CLI 模型目录过大')); } });
      child.stderr.on('data', data => { if (statusOnly) output += data.toString(); });
      child.on('error', () => { clearTimeout(timeout); reject(new Error('无法启动本机 CLI')); });
      child.on('close', code => { clearTimeout(timeout); if (code === 0 || (statusOnly && code === 1)) resolve(output); else reject(new Error('CLI 操作未完成，请在登录终端核对配置')); });
      child.stdin.end(stdin);
      child.stdin.on('error', () => { clearTimeout(timeout); child.kill(); reject(new Error('CLI 输入通道已关闭')); });
    });
  }
  private async pi() {
    if (!this.options.executable('pi')) throw new Error('尚未安装 Pi CLI');
    const helper = fileURLToPath(new URL('../scripts/pi-model-metadata.mjs', import.meta.url));
    const output = await this.run(process.execPath, [helper, this.sdk()]);
    const line = output.split('\n').find(line => line.startsWith('OVERLAY_PI_METADATA:'));
    if (!line) throw new Error('本机 Pi 版本暂不支持目录读取；仍可手动填写模型');
    return sanitizePiMetadata(JSON.parse(line.slice('OVERLAY_PI_METADATA:'.length)));
  }
  private async codex(): Promise<AgentRuntimeMetadata> {
    const executable = this.options.executable('codex');
    if (!executable) throw new Error('尚未安装 Codex CLI');
    return new Promise((resolve, reject) => {
      const child = spawn(executable, ['app-server', ...codexProxyArgs()], { cwd: this.options.dir, stdio: ['pipe', 'pipe', 'pipe'] });
      let buffer = '', sequence = 0, settled = false, accountRaw: unknown;
      const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
      const finish = (error?: Error, value?: AgentRuntimeMetadata) => {
        if (settled) return; settled = true; clearTimeout(timeout); child.stdin.end(); child.kill();
        if (error) {
          const cached = this.codexCachedModels();
          const previous = this.cache?.codex.models.map(model => ({ id: model.id, displayName: model.name, ...(typeof model.supportsImages === 'boolean' ? { inputModalities: model.supportsImages ? ['text', 'image'] : ['text'] } : {}) }));
          const models = previous?.length ? previous : cached;
          if (accountRaw) {
            const fallback = sanitizeCodexMetadata(accountRaw, models);
            fallback.stale = true; fallback.warning = 'CLI 刷新未完成，显示已有模型目录；登录状态可重试刷新。'; resolve(fallback);
          } else {
            void this.run(executable, ['login', 'status'], undefined, true).then(output => {
              const fallback = sanitizeCodexMetadata(undefined, models);
              fallback.account = /Logged in.*ChatGPT/i.test(output) ? { status: 'configured', label: 'ChatGPT · CLI 已登录' } : /Logged in.*API key/i.test(output) ? { status: 'configured', label: 'API Key 已配置' } : /not logged in/i.test(output) ? { status: 'signed_out', label: '尚未登录' } : { status: 'unknown', label: '登录状态尚未读取' };
              fallback.stale = true; fallback.warning = '模型目录刷新未完成，显示本机已有目录。';
              if (models.length || fallback.account.status !== 'unknown') resolve(fallback); else reject(error);
            }).catch(() => { if (models.length) resolve({ ...sanitizeCodexMetadata(undefined, models), account: { status: 'unknown', label: '登录状态尚未读取' }, stale: true, warning: 'CLI 刷新未完成，显示本机已有目录。' }); else reject(error); });
          }
        } else resolve(value!);
      };
      const timeout = setTimeout(() => finish(new Error('Codex 账号或模型目录读取超时；可以在登录终端核对')), 15000);
      const request = (method: string, params: unknown) => new Promise<unknown>((resolve, reject) => { const id = ++sequence; waiting.set(id, { resolve, reject }); child.stdin.write(JSON.stringify({ id, method, params }) + '\n'); });
      child.stdout.on('data', data => {
        buffer += data.toString(); if (buffer.length > 4_000_000) { finish(new Error('Codex 目录响应过大')); return; }
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1);
          try { const value = JSON.parse(line), pending = waiting.get(value.id); if (!pending) continue; waiting.delete(value.id); if (value.error) pending.reject(new Error('Codex 账号或模型目录读取失败')); else pending.resolve(value.result); } catch { /* non-protocol diagnostic */ }
        }
      });
      child.stderr.on('data', () => {});
      child.stdin.on('error', () => finish(new Error('Codex 目录通道已关闭')));
      child.on('error', () => finish(new Error('无法启动 Codex CLI')));
      child.on('close', () => { if (!settled) finish(new Error('Codex 目录服务提前退出')); });
      void (async () => {
        await request('initialize', { clientInfo: { name: 'overlay_studio', title: 'Overlay Studio', version: '1.1.1' }, capabilities: { experimentalApi: false } });
        child.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
        const account = await request('account/read', { refreshToken: false }); accountRaw = account;
        const models: unknown[] = []; let cursor: string | null = null;
        for (let page = 0; page < 20; page++) {
          const raw = await request('model/list', { limit: 100, includeHidden: false, ...(cursor ? { cursor } : {}) });
          if (!obj(raw) || !Array.isArray(raw.data)) throw new Error('Codex 模型目录格式无效');
          models.push(...raw.data); cursor = typeof raw.nextCursor === 'string' ? raw.nextCursor : null;
          if (!cursor) break;
        }
        finish(undefined, sanitizeCodexMetadata(account, models));
      })().catch(() => finish(new Error('Codex 账号或模型目录读取失败，请确认 CLI 版本与登录')));
    });
  }
  private codexCachedModels(): unknown[] {
    try {
      const file = this.options.codexCache ?? path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json');
      if (!fs.existsSync(file) || fs.statSync(file).size > 4_000_000) return [];
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!obj(raw) || !Array.isArray(raw.models)) return [];
      return raw.models.filter(obj).filter(model => !model.visibility || model.visibility === 'list').map(model => ({ id: text(model.slug) || text(model.id), displayName: text(model.display_name) || text(model.displayName), inputModalities: model.input_modalities ?? model.inputModalities }));
    } catch { return []; }
  }
  async codexApiKey(key: string) {
    if (!key.trim() || key.length > 10000 || /[\r\n]/.test(key)) throw new Error('请填写有效 API Key');
    const executable = this.options.executable('codex'); if (!executable) throw new Error('尚未安装 Codex CLI');
    // stdin only: the key is never in argv, the terminal buffer, or returned metadata.
    await this.run(executable, ['login', '--with-api-key'], key.trim() + '\n'); this.invalidate();
  }
  async codexLogout() {
    const executable = this.options.executable('codex'); if (!executable) throw new Error('尚未安装 Codex CLI');
    await this.run(executable, ['logout']); this.invalidate();
  }
}
