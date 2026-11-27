import fs from 'node:fs';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import type { MemoryService } from './memory-service.js';
import type { WorkflowActionInput, WorkflowSaveEditInput } from '../src/workflow/types.js';
import { WorkflowService, type WorkflowOptions } from './workflow-service.js';

export function registerWorkflow(server: ViteDevServer, memory: MemoryService, options: Partial<WorkflowOptions> = {}) {
  const service = new WorkflowService(memory, {
    baseUrl: () => { const address = server.httpServer?.address(); return `http://127.0.0.1:${address && typeof address === 'object' ? address.port : server.config.server.port ?? 5177}`; },
    ...options,
  });
  server.httpServer?.once('close', () => service.close());
  server.middlewares.use('/api/workflow', async (req, res) => {
    const reply = (status: number, body: unknown) => {
      if (res.destroyed) return;
      res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body));
    };
    try {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) { reply(403, { error: '仅支持当前页面的工作流操作' }); return; }
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'GET') {
        if (url.pathname === '/state') { reply(200, service.state()); return; }
        if (url.pathname === '/run') { reply(200, { run: service.get(url.searchParams.get('id') ?? '') }); return; }
        const asset = url.pathname.match(/^\/(evidence|output)\/([\w-]+)\/([^/]+)$/);
        if (asset) {
          const file = asset[1] === 'evidence' ? service.evidenceFile(asset[2], decodeURIComponent(asset[3])) : service.outputFile(asset[2], asset[3]);
          res.setHeader('Content-Type', asset[1] === 'evidence' ? 'image/png' : asset[3] === 'srt' ? 'text/plain; charset=utf-8' : 'video/quicktime');
          res.setHeader('Cache-Control', 'no-store');
          if (asset[1] === 'output') res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`);
          res.setHeader('Content-Length', fs.statSync(file).size);
          const stream = fs.createReadStream(file);
          stream.on('error', () => { if (!res.headersSent) reply(500, { error: '交付文件暂时不可读取' }); else res.destroy(); });
          stream.pipe(res); return;
        }
        reply(404, { error: '工作流接口不存在' }); return;
      }
      if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
      if (!req.headers['content-type']?.includes('application/json')) { reply(415, { error: '请使用JSON请求' }); return; }
      let bytes = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const b = Buffer.from(chunk); bytes += b.length; if (bytes > 5_000_000) { reply(413, { error: '工作流输入过大，请分段处理' }); return; } chunks.push(b); }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
      if (!input || typeof input !== 'object' || Array.isArray(input)) { reply(400, { error: '工作流请求格式无效' }); return; }
      if (url.pathname === '/create') { reply(200, { run: service.create(input) }); return; }
      if (url.pathname === '/action') { reply(200, { run: service.action(input as unknown as WorkflowActionInput) }); return; }
      if (url.pathname === '/save-edit') { reply(200, { run: service.saveEdit(input as unknown as WorkflowSaveEditInput) }); return; }
      reply(404, { error: '工作流接口不存在' });
    } catch (error) { reply(400, { error: error instanceof Error ? error.message : '工作流操作未完成' }); }
  });
  return service;
}
