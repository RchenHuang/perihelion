import type {Plugin} from 'vite';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * POST /api/person-cutout {src,start,duration,fps,maxWidth} -> 202 processing / 200 cached complete.
 * GET /api/person-cutout/:jobId polls progress; DELETE cancels the native process group.
 * A complete manifest contains local PNG frame URLs and source identity/timing metadata.
 */
export interface PersonCutoutInput {src: string; start: number; duration: number; fps: number; maxWidth: number}
export interface PersonCutoutManifest {
  version: 1; fps: number; count: number; duration: number; width: number; height: number; frames: string[];
  sourceSrc: string; sourceStart: number; requestedDuration: number; mediaType: 'image' | 'video';
  requestedMaxWidth?: number; detectedFrames: number; coverageMin: number; coverageMax: number;
}
export interface PersonCutoutJob {
  jobId: string; status: 'processing' | 'complete' | 'failed' | 'cancelled'; progress: number;
  frame: number; total: number; manifestSrc?: string; error?: string;
}
export interface PersonCutoutRun extends PersonCutoutInput {input: string; output: string; signal: AbortSignal; onProgress: (frame: number, total: number) => void}
export type PersonCutoutRunner = (options: PersonCutoutRun) => Promise<void>;
export class CutoutRequestError extends Error {
  status: number;
  constructor(message: string, status = 400) {super(message); this.status = status;}
}
const allowedExtensions = new Set(['.png', '.jpg', '.jpeg', '.heic', '.heif', '.webp', '.tif', '.tiff', '.bmp', '.gif', '.mp4', '.mov', '.m4v', '.webm']);
const inside = (parent: string, file: string) => file.startsWith(`${parent}${path.sep}`);
const reason = (error: unknown) => error instanceof Error ? error.message : '人物前景分离失败';

export function validateCutoutInput(raw: unknown): PersonCutoutInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CutoutRequestError('请提供人物素材和处理区间');
  const p = raw as Record<string, unknown>;
  if (typeof p.src !== 'string' || !p.src.startsWith('/demo/') || p.src.length > 2000 || p.src.includes('#')) throw new CutoutRequestError('请选择已上传的本地人物图片或视频');
  const numeric = (key: string, fallback: number, min: number, max: number) => {
    const value = p[key] === undefined ? fallback : p[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new CutoutRequestError(`${key} 超出支持范围`);
    return value;
  };
  return {src: p.src, start: numeric('start', 0, 0, 86400), duration: numeric('duration', 5, .1, 120), fps: numeric('fps', 12, 1, 60), maxWidth: Math.round(numeric('maxWidth', 960, 320, 1920))};
}

/** Decode once, then check actual filesystem ancestry; URL normalization is not a security boundary. */
export async function resolveCutoutSource(root: string, src: string): Promise<string> {
  let decoded: string;
  try {decoded = decodeURIComponent(src.split('?')[0]);} catch {throw new CutoutRequestError('素材路径编码无效');}
  if (!decoded.startsWith('/demo/') || /[\\\0]/.test(decoded) || decoded.split('/').some(piece => piece === '.' || piece === '..')) throw new CutoutRequestError('素材路径无效');
  if (!allowedExtensions.has(path.extname(decoded).toLowerCase())) throw new CutoutRequestError('请选择常见图片或视频格式，不能处理该文件类型');
  const publicDir = await fs.realpath(path.join(root, 'public'));
  if (!inside(await fs.realpath(root), publicDir)) throw new CutoutRequestError('素材目录不能指向工作台以外');
  const demoDir = await fs.realpath(path.join(root, 'public', 'demo')).catch(() => {throw new CutoutRequestError('请先上传人物素材');});
  if (!inside(publicDir, demoDir)) throw new CutoutRequestError('素材目录不能指向工作台以外');
  const file = await fs.realpath(path.join(publicDir, decoded.slice(1))).catch(() => {throw new CutoutRequestError('人物素材不存在，请重新上传');});
  if (!inside(demoDir, file) || !(await fs.stat(file)).isFile()) throw new CutoutRequestError('素材必须是上传目录内的真实文件');
  return file;
}

function nativeRunner(root: string): PersonCutoutRunner {
  return async options => {
    if (process.platform !== 'darwin') throw new Error('本地人物分离需要 macOS 12 或更新版本');
    const cache = path.join(root, '.cache', 'person-cutout-swift');
    await fs.mkdir(cache, {recursive: true});
    await new Promise<void>((resolve, reject) => {
      const child = spawn('/usr/bin/swift', ['-module-cache-path', cache, path.join(root, 'scripts', 'person-cutout.swift'), '--input', options.input, '--output', options.output,
        '--source-src', options.src, '--start', String(options.start), '--duration', String(options.duration), '--fps', String(options.fps), '--max-width', String(options.maxWidth)], {cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true});
      let pending = '', stderr = '', failure = '';
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      const kill = (signal: NodeJS.Signals) => {if (child.pid) try {process.kill(-child.pid, signal);} catch {try {child.kill(signal);} catch { /* already exited */ }};};
      const abort = () => {kill('SIGTERM'); killTimer = setTimeout(() => kill('SIGKILL'), 1500); killTimer.unref();};
      options.signal.addEventListener('abort', abort, {once: true});
      if (options.signal.aborted) abort();
      child.stdout.on('data', chunk => {
        pending += String(chunk);
        const lines = pending.split('\n'); pending = lines.pop() ?? '';
        for (const line of lines) try {
          const data = JSON.parse(line) as {frame?: number; total?: number; error?: string};
          if (data.error) failure = data.error;
          if (typeof data.frame === 'number' && typeof data.total === 'number') options.onProgress(data.frame, data.total);
        } catch { /* compiler diagnostics and non-protocol lines are ignored */ }
      });
      child.stderr.on('data', chunk => {stderr = (stderr + String(chunk)).slice(-4000);});
      child.once('error', error => {options.signal.removeEventListener('abort', abort); if (killTimer) clearTimeout(killTimer); reject(error);});
      child.once('close', code => {
        options.signal.removeEventListener('abort', abort); if (killTimer) clearTimeout(killTimer);
        if (options.signal.aborted) reject(new Error('人物前景分离已取消'));
        else if (code === 0) resolve();
        else reject(new Error(failure || `本机人物分离失败${stderr ? `：${stderr.slice(-600)}` : ''}`));
      });
    });
  };
}

type InternalJob = {view: PersonCutoutJob; controller: AbortController; settled: boolean};
export class PersonCutoutService {
  private jobs = new Map<string, InternalJob>();
  private runner: PersonCutoutRunner;
  private root: string;
  private startQueue: Promise<void> = Promise.resolve();
  constructor(root: string, options: {runner?: PersonCutoutRunner} = {}) {this.root = root; this.runner = options.runner ?? nativeRunner(root);}
  private async outputDirectory(id: string) {
    const publicDir = await fs.realpath(path.join(this.root, 'public'));
    if (!inside(await fs.realpath(this.root), publicDir)) throw new CutoutRequestError('人物分离输出目录不能指向工作台以外');
    const cache = path.join(publicDir, 'person-cutouts');
    await fs.mkdir(cache, {recursive: true});
    const realCache = await fs.realpath(cache);
    if (!inside(publicDir, realCache)) throw new CutoutRequestError('人物分离输出目录无效');
    const output = path.join(realCache, id);
    await fs.mkdir(output, {recursive: true});
    if (await fs.realpath(output) !== output) throw new CutoutRequestError('人物分离输出目录不能是符号链接');
    return output;
  }
  private async verifyManifest(output: string, id: string, input: PersonCutoutInput): Promise<PersonCutoutManifest> {
    const raw = JSON.parse(await fs.readFile(path.join(output, 'manifest.json'), 'utf8')) as PersonCutoutManifest;
    if (raw.version !== 1 || !Number.isInteger(raw.count) || raw.count < 1 || raw.count > 7200 || !Array.isArray(raw.frames) || raw.frames.length !== raw.count || !(raw.width > 0 && raw.height > 0 && raw.duration > 0 && raw.fps > 0) || !(raw.detectedFrames > 0)) throw new Error('人物分离结果不完整，请重试');
    const prefix = `/person-cutouts/${id}/`;
    const names = raw.frames.map(frame => frame.startsWith(prefix) ? frame.slice(prefix.length) : frame);
    if (names.some(name => !/^frame_\d{6}\.png$/.test(name)) || new Set(names).size !== raw.count) throw new Error('人物透明帧列表无效');
    for (const name of names) {
      const frame = path.join(output, name), stat = await fs.stat(frame);
      if (await fs.realpath(frame) !== frame || !stat.isFile() || stat.size < 24) throw new Error('人物透明帧未完整写入');
      const handle = await fs.open(frame, 'r'), header = Buffer.alloc(26);
      try {await handle.read(header, 0, 26, 0);} finally {await handle.close();}
      if (!header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || ![4, 6].includes(header[25])) throw new Error('人物帧缺少 PNG 透明通道');
    }
    return {...raw, frames: names.map(name => prefix + name), sourceSrc: input.src, sourceStart: input.start, requestedDuration: input.duration, requestedMaxWidth: input.maxWidth};
  }
  async start(raw: unknown): Promise<PersonCutoutJob> {
    const previous = this.startQueue; let release: () => void = () => {};
    this.startQueue = new Promise<void>(resolve => {release = resolve;});
    await previous;
    try {return await this.startSerial(raw);} finally {release();}
  }
  private async startSerial(raw: unknown): Promise<PersonCutoutJob> {
    const input = validateCutoutInput(raw), file = await resolveCutoutSource(this.root, input.src), stat = await fs.stat(file);
    const id = createHash('sha256').update(JSON.stringify({version: 1, ...input, file, size: stat.size, mtime: stat.mtimeMs})).digest('hex').slice(0, 24);
    const previous = this.jobs.get(id);
    if (previous && !previous.settled) return {...previous.view};
    const output = await this.outputDirectory(id);
    try {
      const cached = await this.verifyManifest(output, id, input);
      await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify(cached, null, 2));
      const view: PersonCutoutJob = {jobId: id, status: 'complete', progress: 1, frame: cached.count, total: cached.count, manifestSrc: `/person-cutouts/${id}/manifest.json`};
      this.jobs.set(id, {view, controller: new AbortController(), settled: true});
      return {...view};
    } catch { /* no complete cache */ }
    if ([...this.jobs.values()].some(job => !job.settled)) throw new CutoutRequestError('已有一段人物素材正在分离，请等待或先取消当前任务', 409);
    await fs.rm(output, {recursive: true, force: true}); await fs.mkdir(output, {recursive: true});
    const job: InternalJob = {view: {jobId: id, status: 'processing', progress: 0, frame: 0, total: Math.ceil(input.duration * input.fps)}, controller: new AbortController(), settled: false};
    this.jobs.set(id, job);
    void this.runner({...input, input: file, output, signal: job.controller.signal, onProgress: (frame, total) => {
      if (job.view.status !== 'processing' || !Number.isFinite(frame) || !Number.isFinite(total) || total <= 0) return;
      job.view.frame = Math.max(0, Math.floor(frame)); job.view.total = Math.floor(total); job.view.progress = Math.max(job.view.progress, Math.min(.99, frame / total));
    }}).then(async () => {
      if (job.controller.signal.aborted) throw new Error('人物前景分离已取消');
      const manifest = await this.verifyManifest(output, id, input);
      const temp = path.join(output, 'manifest.json.tmp');
      await fs.writeFile(temp, JSON.stringify(manifest, null, 2)); await fs.rename(temp, path.join(output, 'manifest.json'));
      if (job.controller.signal.aborted) throw new Error('人物前景分离已取消');
      job.view = {jobId: id, status: 'complete', progress: 1, frame: manifest.count, total: manifest.count, manifestSrc: `/person-cutouts/${id}/manifest.json`};
    }).catch(async error => {
      job.view = {...job.view, status: job.controller.signal.aborted ? 'cancelled' : 'failed', error: reason(error)};
      delete job.view.manifestSrc;
      await fs.rm(output, {recursive: true, force: true}).catch(() => {});
    }).finally(() => {job.settled = true;});
    return {...job.view};
  }
  get(id: string): PersonCutoutJob | undefined {const job = this.jobs.get(id); return job ? {...job.view} : undefined;}
  cancel(id: string): PersonCutoutJob | undefined {
    const job = this.jobs.get(id);
    if (job && !job.settled) {job.controller.abort(); job.view = {...job.view, status: 'cancelled', error: '人物前景分离已取消'};}
    return job ? {...job.view} : undefined;
  }
  close() {for (const job of this.jobs.values()) if (!job.settled) job.controller.abort();}
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of req) {const buffer = Buffer.from(chunk); length += buffer.length; if (length > 8192) throw new CutoutRequestError('人物分离参数过大', 413); chunks.push(buffer);}
  try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw new CutoutRequestError('人物分离参数不是有效 JSON');}
}
export function personCutoutPlugin(options: {runner?: PersonCutoutRunner} = {}): Plugin {
  return {name: 'overlay-person-cutout', configureServer(server) {
    const service = new PersonCutoutService(server.config.root, options);
    server.httpServer?.once('close', () => service.close());
    // Generated media is excluded from source watching. Serve it directly so newly
    // created frames work without waiting for Vite's public-file inventory to refresh.
    server.middlewares.use('/person-cutouts', async (req: IncomingMessage, res: ServerResponse) => {
      const route = (req.url ?? '').split('?')[0];
      if (!/^\/[a-f0-9]{24}\/(manifest\.json|frame_\d{6}\.png)$/.test(route) || !['GET', 'HEAD'].includes(req.method ?? '')) {res.statusCode = 404; res.end(); return;}
      try {
        const publicRoot = await fs.realpath(path.join(server.config.root, 'public'));
        const base = await fs.realpath(path.join(publicRoot, 'person-cutouts'));
        const file = await fs.realpath(path.join(base, route.slice(1)));
        if (!inside(publicRoot, base) || !inside(base, file)) throw new Error('Invalid generated media path');
        const data = await fs.readFile(file);
        res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json; charset=utf-8' : 'image/png');
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200; res.end(req.method === 'HEAD' ? undefined : data);
      } catch {res.statusCode = 404; res.end();}
    });
    server.middlewares.use('/api/person-cutout', async (req: IncomingMessage, res: ServerResponse) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
      const reply = (status: number, data: unknown) => {if (!res.destroyed) {res.statusCode = status; res.end(JSON.stringify(data));}};
      try {
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new CutoutRequestError('仅允许当前工作台发起人物分离', 403);
        const route = (req.url ?? '/').split('?')[0] || '/';
        if (req.method === 'POST' && route === '/') {
          if (!req.headers['content-type']?.includes('application/json')) throw new CutoutRequestError('请使用 JSON 参数', 415);
          const job = await service.start(await readBody(req)); reply(job.status === 'complete' ? 200 : 202, job); return;
        }
        const id = route.slice(1);
        if (!/^[a-f0-9]{24}$/.test(id)) {reply(404, {error: '人物分离任务不存在'}); return;}
        const job = req.method === 'DELETE' ? service.cancel(id) : req.method === 'GET' ? service.get(id) : undefined;
        if (req.method !== 'DELETE' && req.method !== 'GET') reply(405, {error: '不支持的请求方法'});
        else reply(job ? 200 : 404, job ?? {error: '人物分离任务不存在'});
      } catch (error) {reply(error instanceof CutoutRequestError ? error.status : 500, {error: reason(error)});}
    });
  }};
}
