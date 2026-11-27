import fs from 'node:fs';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import type { LabComponent, LabExperimentInput, LabOptimizeInput, LabTaskType } from '../src/observability/lab-types.js';
import { QualityLab } from './quality-lab.js';

export function qualityLabAsset(lab: QualityLab, name: string) {
  if (!/^[a-f0-9]{64}\.[a-z0-9]{1,12}$/.test(name)) throw new Error('素材标识无效');
  const root = fs.realpathSync(path.join(lab.dir, 'media')), target = fs.realpathSync(path.join(root, name));
  const stat = fs.statSync(target);
  if (!target.startsWith(root + path.sep) || !stat.isFile()) throw new Error('素材不在冻结目录内');
  const types: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', woff: 'font/woff', woff2: 'font/woff2' };
  return { file: target, size: stat.size, mime: types[name.split('.').at(-1)!] ?? 'application/octet-stream' };
}

export function registerQualityLab(server: ViteDevServer, lab: QualityLab) {
  server.middlewares.use('/api/quality-lab', async (req, res) => {
    const reply = (status: number, value: unknown) => { if (!res.destroyed) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(lab.publicView(value))); } };
    try {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') || req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) { reply(403, { error: '仅接受本机工作台的实验操作' }); return; }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const assetPath = /^\/assets\/([^/]+)$/.exec(url.pathname);
      if (assetPath && (req.method === 'GET' || req.method === 'HEAD')) {
        let asset: ReturnType<typeof qualityLabAsset>;
        try { asset = qualityLabAsset(lab, assetPath[1]); } catch { reply(404, { error: '冻结素材不存在' }); return; }
        res.setHeader('Content-Type', asset.mime); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox"); res.setHeader('Accept-Ranges', 'bytes'); res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        let start = 0; let end = asset.size - 1;
        if (req.headers.range) {
          const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
          if (!range || !range[1] && !range[2]) { res.statusCode = 416; res.setHeader('Content-Range', 'bytes */' + asset.size); res.end(); return; }
          if (range[1]) { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), end) : end; }
          else start = Math.max(0, asset.size - Number(range[2]));
          if (start > end || start >= asset.size || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) { res.statusCode = 416; res.setHeader('Content-Range', 'bytes */' + asset.size); res.end(); return; }
          res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${asset.size}`);
        }
        res.setHeader('Content-Length', Math.max(0, end - start + 1));
        if (req.method === 'HEAD' || !asset.size) { res.end(); return; }
        const stream = fs.createReadStream(asset.file, { start, end }); stream.on('error', () => res.destroy()); stream.pipe(res); return;
      }
      if (req.method === 'GET' && url.pathname === '/state') { reply(200, lab.state()); return; }
      if (req.method === 'GET' && url.pathname === '/experiment') { reply(200, { experiment: lab.experiment(url.searchParams.get('id') ?? '') }); return; }
      if (req.method === 'GET' && url.pathname === '/blind') { reply(200, { items: lab.blind(url.searchParams.get('experimentId') ?? '') }); return; }
      if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
      if (!req.headers['content-type']?.includes('application/json')) { reply(415, { error: '请使用 JSON 请求' }); return; }
      let size = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const data = Buffer.from(chunk); size += data.length; if (size > 15_000_000) { reply(413, { error: '样本集过大，请拆分保存' }); return; } chunks.push(data); }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      if (url.pathname === '/capture') { reply(200, { snapshot: await lab.capture(String(input.projectId ?? ''), input.taskType as LabTaskType) }); return; }
      if (url.pathname === '/datasets') { reply(201, { dataset: lab.createDataset(input) }); return; }
      if (url.pathname === '/experiments') { reply(202, { experiment: lab.createExperiment(input as LabExperimentInput) }); return; }
      if (url.pathname === '/optimizers') { reply(202, { optimizer: lab.createOptimizer(input as LabOptimizeInput) }); return; }
      if (url.pathname === '/ratings') { reply(200, { experiment: lab.rate(input) }); return; }
      if (url.pathname === '/activate') { reply(200, { activation: lab.activate(input.candidateId, input.reason) }); return; }
      if (url.pathname === '/rollback') { reply(200, { activation: lab.rollback(input.component as LabComponent, input.reason) }); return; }
      const action = /^\/(experiments|optimizers)\/([\w-]+)\/(stop|resume)$/.exec(url.pathname);
      if (action) {
        const [, kind, id, command] = action;
        if (kind === 'experiments') reply(200, { experiment: command === 'stop' ? lab.stopExperiment(id) : lab.resumeExperiment(id, input.retryFailed === true, input.budget) });
        else reply(200, { optimizer: command === 'stop' ? lab.stopOptimizer(id) : lab.resumeOptimizer(id, input.budget) });
        return;
      }
      reply(404, { error: '质量实验接口不存在' });
    } catch (error) { reply(400, { error: error instanceof Error ? error.message : '质量实验操作失败' }); }
  });
  server.httpServer?.once('close', () => { void lab.close(); });
}
