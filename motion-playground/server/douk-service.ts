import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import type { AuthorWorksPage } from '../src/studio/writing-reference-types.js';
import { douyinReferenceUrl, douyinAuthorUrl } from './writing-reference-store.js';

export interface DouKInput { url: string; outputDir: string; signal?: AbortSignal }
export interface DouKResult { path: string; title: string; author: string; sourceUrl: string }
export interface DouKOptions { root?: string; spawn?: typeof spawn; timeoutMs?: number }
export class DouKService {
  readonly root: string;
  private options: DouKOptions;
  constructor(options: DouKOptions = {}) { this.options = options; this.root = options.root ?? process.env.OVERLAY_DOUK_ROOT ?? '/Users/sgant/douyinworkflow/DouK-Downloader'; }
  private python() { return path.join(this.root, '.venv', 'bin', 'python'); }
  status() {
    const available = fs.existsSync(path.join(this.root, 'src/application/main_server.py')) && fs.existsSync(this.python());
    return { available, root: this.root, message: available ? '已找到本机DouK；解析沿用下载器已有登录配置' : '未找到DouK或其Python环境，请设置OVERLAY_DOUK_ROOT' };
  }
  async download(input: DouKInput): Promise<DouKResult> {
    const url = douyinReferenceUrl(input.url); input.signal?.throwIfAborted();
    if (!this.status().available) throw new Error(this.status().message);
    fs.mkdirSync(input.outputDir, { recursive: true, mode: 0o700 }); const output = fs.realpathSync(input.outputDir);
    const result = await this.invoke('douk-reference.py', ['--url', url, '--output', output], input.signal, 10 * 60_000);
    if (typeof result.path !== 'string') throw new Error('下载器没有交付素材路径');
    const actual = fs.realpathSync(result.path), stat = fs.statSync(actual);
    if (!actual.startsWith(output + path.sep) || !stat.isFile() || !stat.size || stat.size > 512 * 1024 * 1024 || !['.mp4', '.mov', '.webm'].includes(path.extname(actual).toLowerCase())) throw new Error('下载素材路径、格式或大小无效');
    return { path: actual, title: String(result.title ?? '参考口播').slice(0, 200), author: String(result.author ?? '').slice(0, 200), sourceUrl: douyinReferenceUrl(result.sourceUrl ?? url) };
  }
  async listAuthor(input: { url: string; cursor?: string; signal?: AbortSignal }): Promise<AuthorWorksPage> {
    const url = douyinAuthorUrl(input.url), cursor = input.cursor ?? '0';
    if (!/^\d{1,20}$/.test(cursor)) throw new Error('作品分页位置无效');
    const raw = await this.invoke('douk-author.py', ['--url', url, '--cursor', cursor], input.signal, 70_000);
    const profileUrl = douyinAuthorUrl(raw.profileUrl);
    if (!Array.isArray(raw.items) || !raw.items.length || raw.items.length > 30 || typeof raw.author !== 'string' || typeof raw.hasMore !== 'boolean' || typeof raw.nextCursor !== 'string' || !/^\d{1,20}$/.test(raw.nextCursor)) throw new Error('DouK作者作品列表格式无效');
    const items = raw.items.map((item: Record<string, unknown>) => {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !/^\d{19}$/.test(item.id) || typeof item.title !== 'string' || !Number.isFinite(item.createdAt) || !Number.isFinite(item.durationSeconds) || Number(item.durationSeconds) < 0 || typeof item.isImagePost !== 'boolean' || typeof item.pinned !== 'boolean') throw new Error('作者作品信息无效');
      return { id: item.id, title: item.title.slice(0, 500), url: 'https://www.douyin.com/video/' + item.id, createdAt: Number(item.createdAt), durationSeconds: Number(item.durationSeconds), isImagePost: item.isImagePost, pinned: item.pinned };
    });
    return { author: raw.author.slice(0, 200), profileUrl, items: [...new Map(items.map(item => [item.id, item])).values()], hasMore: raw.hasMore && raw.nextCursor !== cursor, nextCursor: raw.nextCursor };
  }
  private async invoke(helper: string, args: string[], signal: AbortSignal | undefined, timeoutMs: number) {
    signal?.throwIfAborted(); if (!this.status().available) throw new Error(this.status().message);
    return await new Promise<Record<string, unknown>>((resolve, reject) => {
      const child = (this.options.spawn ?? spawn)(this.python(), [fileURLToPath(new URL('../scripts/' + helper, import.meta.url)), '--root', this.root, ...args], { cwd: this.root, shell: false, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
      let stdout = '', settled = false;
      const stop = () => { if (child.pid && process.platform !== 'win32') { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } } else child.kill('SIGKILL'); };
      const finish = (error?: Error, value?: Record<string, unknown>) => { if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); if (error) reject(error); else resolve(value!); };
      const abort = () => { stop(); finish(new Error('下载已取消，已完成素材保留')); };
      const timer = setTimeout(() => { stop(); finish(new Error('下载超时，请在DouK核对网络后重试')); }, this.options.timeoutMs ?? timeoutMs);
      signal?.addEventListener('abort', abort, { once: true });
      child.stdout.on('data', data => { stdout += data.toString(); if (stdout.length > 256_000) { stop(); finish(new Error('下载器输出异常，已停止')); } });
      child.stderr.resume();
      child.once('error', () => finish(new Error('无法启动本机DouK Python，请检查下载器环境')));
      child.once('close', code => {
        if (settled) return;
        try { const line = stdout.split('\n').findLast(line => line.startsWith('OVERLAY_DOUK_RESULT:')); const value = JSON.parse(line?.slice('OVERLAY_DOUK_RESULT:'.length) ?? '{}'); if (code !== 0 || value.ok !== true) finish(new Error(typeof value.error === 'string' ? value.error.slice(0, 300) : 'DouK未交付视频')); else finish(undefined, value); }
        catch { finish(new Error('下载器未返回有效结果，请检查版本')); }
      });
      if (signal?.aborted) abort();
    });
  }

}
