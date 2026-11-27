import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import type { ViteDevServer } from 'vite';
import type { AgentManager } from './agent-manager.js';
import type { WorkflowService } from './workflow-service.js';
import type { MemoryService } from './memory-service.js';
import { StudioService, type StudioOptions } from './studio-service.js';
import { validAgentRequest } from './agent-plugin.js';
import type { StudioAttachment } from '../src/studio/types.js';

export function registerStudio(server: ViteDevServer, memory: MemoryService, agents: AgentManager, workflow: WorkflowService, options: StudioOptions = {}) {
  const studio = new StudioService(server.config.root, agents, workflow, memory, options);
  server.httpServer?.once('close', () => studio.close());
  server.middlewares.use('/api/studio', async (req, res) => {
    const reply = (code: number, value: unknown) => {
      if (res.destroyed) return;
      res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(value));
    };
    if (!validAgentRequest(req)) { reply(403, { error: '制作助手仅支持本机当前工作台' }); return; }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'GET') {
        if (url.pathname === '/state') { reply(200, studio.state()); return; }
        if (url.pathname === '/candidates') { reply(200, studio.candidates(url.searchParams.get('projectId') ?? '')); return; }
        if (url.pathname === '/writing/memory') { reply(200, { memory: studio.memoryState() }); return; }
        if (url.pathname === '/writing/prompt') { reply(200, studio.writingPrompt()); return; }
        if (url.pathname === '/writing/case') { const source = studio.writingMemory.getCase(url.searchParams.get('id') ?? ''); if (!source) throw new Error('写作案例不存在'); reply(200, { case: source }); return; }
        if (url.pathname === '/writing/references/history') { reply(200, { history: studio.referenceStore.history(url.searchParams.get('id') ?? '') }); return; }
        if (url.pathname === '/writing/references') { reply(200, studio.referenceState()); return; }
        if (url.pathname === '/writing/comparisons') { reply(200, studio.comparisons(url.searchParams.get('projectId') ?? '')); return; }
        if (url.pathname === '/writing/reference-media') {
          const file = studio.referenceMedia(url.searchParams.get('id') ?? ''), size = fs.statSync(file).size;
          res.setHeader('Content-Type', 'video/mp4'); res.setHeader('Accept-Ranges', 'bytes');
          const range = req.headers.range;
          if (range) {
            const match = /^bytes=(\d+)-(\d*)$/.exec(range);
            const start = Number(match?.[1]), end = match?.[2] ? Number(match[2]) : size - 1;
            if (!match || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start || end >= size) { res.statusCode = 416; res.setHeader('Content-Range', `bytes */${size}`); res.end(); return; }
            res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`); res.setHeader('Content-Length', end - start + 1);
            const stream = fs.createReadStream(file, { start, end }); stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res);
          } else { res.setHeader('Content-Length', size); const stream = fs.createReadStream(file); stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res); }
          return;
        }
        if (url.pathname === '/project') { reply(200, { project: studio.get(url.searchParams.get('id') ?? '') }); return; }
        if (url.pathname === '/artifact') {
          const file = studio.artifactFile(url.searchParams.get('projectId') ?? '', url.searchParams.get('artifactId') ?? '');
          res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Content-Disposition', 'attachment; filename*=UTF-8' + "''" + encodeURIComponent(path.basename(file)));
          const stream = fs.createReadStream(file); stream.on('error', () => res.destroy()); stream.pipe(res); return;
        }
        reply(404, { error: '制作助手接口不存在' }); return;
      }
      if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
      if (req.headers['x-overlay-agent'] !== '1') { reply(403, { error: '请从当前制作助手页面操作' }); return; }
      if (url.pathname === '/upload') {
        const projectId = url.searchParams.get('projectId') ?? ''; studio.get(projectId);
        const name = [...decodeURIComponent(String(req.headers['x-filename'] ?? ''))].map(char => char === '/' || char === '\\' || char.charCodeAt(0) < 32 ? '_' : char).join('').slice(-160);
        const ext = path.extname(name).toLowerCase();
        const kind = ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.aif', '.aiff', '.wma'].includes(ext) ? 'audio' : ['.mp4', '.mov', '.webm', '.mkv', '.m4v'].includes(ext) ? 'video' : ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? 'image' : undefined;
        if (!kind) throw new Error('请上传音频、参考视频或图片');
        const publicRoot = fs.realpathSync(path.join(server.config.root, 'public'));
        const dir = path.join(publicRoot, '_media', 'studio', projectId);
        fs.mkdirSync(dir, { recursive: true });
        if (!fs.realpathSync(dir).startsWith(publicRoot + path.sep)) throw new Error('素材目录无效');
        const id = randomUUID(), file = path.join(dir, id + ext), temp = file + '.part';
        let bytes = 0;
        const limit = new Transform({ transform(chunk, _encoding, done) { bytes += chunk.length; done(bytes > 512 * 1024 * 1024 ? new Error('素材超过512MB，请先截取需要的片段') : null, chunk); } });
        try {
          await pipeline(req, limit, fs.createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
          if (!bytes) throw new Error('上传文件为空');
          fs.renameSync(temp, file);
          const attachment: StudioAttachment = { id, name, kind, size: bytes, url: '/_media/studio/' + projectId + '/' + id + ext };
          reply(200, { attachment, project: studio.addAttachment(projectId, attachment) });
        } catch (error) { fs.rmSync(temp, { force: true }); throw error; }
        return;
      }
      if (!req.headers['content-type']?.includes('application/json')) { reply(415, { error: '请使用JSON请求' }); return; }
      let bytes = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const buffer = Buffer.from(chunk); bytes += buffer.length; if (bytes > 5_000_000) { reply(413, { error: '方案过大，请分段处理' }); return; } chunks.push(buffer); }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('请求格式无效');
      const id = String(input.projectId ?? '');
      if (url.pathname === '/create') reply(200, { project: studio.create(input) });
      else if (url.pathname === '/message') reply(200, { project: studio.message(id, input.text) });
      else if (url.pathname === '/catalog') reply(200, { project: studio.setCatalog(id, input.catalog) });
      else if (url.pathname === '/director-config') reply(200, { project: studio.configureDirector(id, input.model) });
      else if (url.pathname === '/writing/settings') reply(200, { project: studio.configureWriting(id, input) });
      else if (url.pathname === '/writing/viewpoint') reply(200, { project: studio.confirmWritingViewpoint(id, input) });
      else if (url.pathname === '/writing/select') reply(200, { project: studio.selectWritingDraft(id, input) });
      else if (url.pathname === '/writing/edit') reply(200, { project: studio.editWritingDraft(id, input) });
      else if (url.pathname === '/writing/memory') reply(200, { memory: studio.decideWritingMemory(input) });
      else if (url.pathname === '/writing/undo') reply(200, { memory: studio.undoWritingMemory(input) });
      else if (url.pathname === '/writing/retry') reply(200, { project: studio.retryWritingLearning(id, String(input.caseId)) });
      else if (url.pathname === '/writing/references/author') {
        const controller = new AbortController(); const abort = () => { if (!res.writableEnded) controller.abort(); }; res.once('close', abort);
        try { reply(200, await studio.listAuthor(id, input, controller.signal)); } finally { res.off('close', abort); }
      }
      else if (url.pathname === '/writing/references/author/import') reply(200, studio.importAuthorReferences(id, input));
      else if (url.pathname === '/writing/references/import') reply(200, studio.importReference(id, input));
      else if (url.pathname === '/writing/references/retry') reply(200, studio.retryReference(id, String(input.referenceId)));
      else if (url.pathname === '/writing/references/edit') reply(200, studio.editReference(input));
      else if (url.pathname === '/writing/references/restore') { studio.referenceStore.restore(String(input.referenceId), Number(input.revision), Number(input.targetRevision)); reply(200, studio.referenceState()); }
      else if (url.pathname === '/writing/compare') reply(200, studio.compareWriting(id, input));
      else if (url.pathname === '/writing/compare/vote') reply(200, studio.voteWriting(id, input));
      else if (url.pathname === '/writing/compare/editing') reply(200, studio.reportWritingComparisonEditing(id, input));
      else if (url.pathname === '/motion/review') reply(200, { scheduled: studio.reviewMotion(id), project: studio.get(id) });
      else if (url.pathname === '/approval') reply(200, { project: studio.decide(id, String(input.approvalId), Number(input.version), String(input.decision)) });
      else if (url.pathname === '/cancel') reply(200, { project: studio.cancel(id, typeof input.taskId === 'string' ? input.taskId : undefined) });
      else if (url.pathname === '/transcribe') { studio.transcribe(id, String(input.attachmentId)); reply(200, { project: studio.get(id) }); }
      else if (url.pathname === '/subtitles') reply(200, { project: studio.correctSubtitles(id, input) });
      else if (url.pathname === '/candidates/select') reply(200, { project: studio.selectCandidate(id, input) });
      else if (url.pathname === '/editor-sync') reply(200, { project: studio.editorSync(String(input.workflowRunId)) });
      else reply(404, { error: '制作助手接口不存在' });
    } catch (error) { reply(400, { error: error instanceof Error ? error.message : '制作助手操作未完成' }); }
  });
  return studio;
}
