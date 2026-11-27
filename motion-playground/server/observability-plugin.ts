import fs from 'node:fs';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { Observability, masked, observation, observationTraceparent } from './observability.js';
import { evaluateDataset, executeCase } from '../evals/core.mjs';

export function saveEvaluation(telemetry: Observability, report: Record<string, any>) {
  const file = path.join(telemetry.dir, 'reports', report.id + '.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(masked(report, 0, false), null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
export function evaluationReports(telemetry: Observability) {
  return fs.readdirSync(path.join(telemetry.dir, 'reports')).filter(name => /^[\w-]+\.json$/.test(name)).map(name => {
    try { const { results: _results, ...header } = JSON.parse(fs.readFileSync(path.join(telemetry.dir, 'reports', name), 'utf8')); return header; } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
}
function getReport(telemetry: Observability, id: unknown) {
  if (typeof id !== 'string' || !/^[\w-]{36}$/.test(id)) throw new Error('报告标识无效');
  const file = path.join(telemetry.dir, 'reports', id + '.json');
  if (!fs.existsSync(file)) throw new Error('报告不存在');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
export function registerObservability(server: ViteDevServer, telemetry: Observability) {
  let evaluating = false;
  server.middlewares.use('/api/observability', async (req, res) => {
    const reply = (status: number, body: unknown) => { if (!res.destroyed) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)); } };
    try {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') || req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) { reply(403, { error: '仅接受本机工作台的测评与监控操作' }); return; }
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/state') { reply(200, { ...telemetry.state(), reports: evaluationReports(telemetry), feedback: telemetry.records('feedback.jsonl').slice(-200), evaluating, evaluationIsolated: process.env.OVERLAY_EVAL_ISOLATED === '1' }); return; }
      if (req.method === 'GET' && url.pathname === '/report') { reply(200, { report: getReport(telemetry, url.searchParams.get('id')) }); return; }
      if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
      if (!req.headers['content-type']?.includes('application/json')) { reply(415, { error: '请使用 JSON 请求' }); return; }
      let bytes = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const data = Buffer.from(chunk); bytes += data.length; if (bytes > 5_000_000) { reply(413, { error: '数据集过大，请拆分后测评' }); return; } chunks.push(data); }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      if (url.pathname === '/smoke') {
        if (evaluating) { reply(409, { error: '示例测评正在运行' }); return; }
        evaluating = true;
        try {
          const dataset = JSON.parse(fs.readFileSync(path.join(server.config.root, 'evals/datasets/smoke.json'), 'utf8'));
          const report = await observation('evaluation.smoke', { mode: 'smoke', datasetId: dataset.id }, () => evaluateDataset(dataset, { mode: 'smoke', traceId: observationTraceparent()?.split('-')[1] }, (item, options) => observation('evaluation.case', { mode: 'smoke', caseId: item.id, caseName: item.name, role: item.stage }, () => executeCase(item, options))));
          saveEvaluation(telemetry, report); reply(200, { report });
        } finally { evaluating = false; }
        return;
      }
      if (url.pathname === '/feedback') {
        const report = getReport(telemetry, input.reportId);
        if (!report?.results.some((item: { caseId: string }) => item.caseId === input.caseId) || !Number.isInteger(input.score) || input.score < 1 || input.score > 5) throw new Error('请选择有效样本与 1–5 分人工评分');
        telemetry.append({ type: 'feedback', at: new Date().toISOString(), reportId: input.reportId, caseId: input.caseId, rubric: 'overall-v1', score: input.score, comment: String(input.comment ?? '').slice(0, 2000) }, 'feedback.jsonl');
        reply(200, { ok: true }); return;
      }
      reply(404, { error: '测评与监控接口不存在' });
    } catch (error) { reply(400, { error: error instanceof Error ? error.message : '操作失败' }); }
  });
}
