import { randomUUID } from 'node:crypto';
import type { ViteDevServer } from 'vite';
import type { LabExperiment, LabExperimentInput, LabTaskType } from '../src/observability/lab-types.js';
import { DataPlatform } from './data-platform.js';
import { PlatformJobs } from './platform-jobs.js';
import { PlatformRegistry } from './platform-registry.js';
import { QualityLab } from './quality-lab.js';
import { StudioService } from './studio-service.js';
import { compareQualityGate, createGateExport, qualityGateHTML, qualityGateJUnit } from './quality-gates.js';
import { executePlatformEvaluation } from './platform-lab-bridge.js';
import { validAgentRequest } from './agent-plugin.js';

export interface DataPlatformServices { platform: DataPlatform; jobs: PlatformJobs; registry: PlatformRegistry; lab: QualityLab; studio: StudioService }
export function gateExport(experiment: LabExperiment) {
  if (!experiment.provenance) throw new Error('这份历史实验没有执行时的版本证据，请在当前版本重新运行，不能用当前配置补写历史');
  return createGateExport(experiment, experiment.provenance, experiment.snapshot.sourceModes?.includes('fixture') ? 'synthetic' : experiment.mode === 'live' ? 'live' : 'historical');
}

export function registerDataPlatform(server: Pick<ViteDevServer, 'middlewares'>, services: DataPlatformServices) {
  const { platform, jobs, registry, lab, studio } = services;
  server.middlewares.use('/api/data-platform', async (req, res) => {
    const reply = (status: number, value: unknown) => { if (!res.destroyed) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.end(JSON.stringify(value)); } };
    try {
      if (!validAgentRequest(req)) { reply(403, { error: '仅支持本机当前工作台的数据操作' }); return; }
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'GET') {
        if (url.pathname === '/state') { reply(200, { ...platform.state(), runner: jobs.state(), lab: lab.state(), gates: registry.reports(), runtime: { testMode: process.env.OVERLAY_PLATFORM_TEST_MODE === '1', labDirectory: lab.dir }, captureErrors: [studio.state().dataCaptureError].filter(Boolean) }); return; }
        if (url.pathname === '/task') { reply(200, { task: platform.task(url.searchParams.get('id') ?? '') }); return; }
        if (url.pathname === '/evidence') {
          const id = url.searchParams.get('id') ?? '', evidence = platform.evidenceMetadata(id);
          try { reply(200, { evidence, value: platform.evidence(id) }); }
          catch (error) { reply(200, { evidence, accessError: error instanceof Error ? error.message : '内容不可读取' }); }
          return;
        }
        if (url.pathname === '/release') { reply(200, { release: platform.release(url.searchParams.get('id') ?? '') }); return; }
        if (url.pathname === '/jobs') { reply(200, jobs.state()); return; }
        if (url.pathname === '/lab-state') { reply(200, lab.state()); return; }
        if (url.pathname === '/reports') {
          const report = registry.report(url.searchParams.get('id') ?? '');
          const format = url.searchParams.get('format');
          if (format === 'html' || format === 'junit') { res.setHeader('Content-Type', format === 'html' ? 'text/html; charset=utf-8' : 'application/xml; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="quality-gate-${report.id}.${format === 'html' ? 'html' : 'xml'}"`); res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"); res.end(format === 'html' ? qualityGateHTML(report) : qualityGateJUnit(report)); return; }
          reply(200, { report }); return;
        }
        if (url.pathname === '/experiment-export') { reply(200, gateExport(lab.experiment(url.searchParams.get('id') ?? ''))); return; }
        reply(404, { error: '数据接口不存在' }); return;
      }
      if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
      if (!req.headers['content-type']?.includes('application/json')) { reply(415, { error: '请使用 JSON 请求' }); return; }
      let bytes = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const buffer = Buffer.from(chunk); bytes += buffer.length; if (bytes > 15_000_000) { reply(413, { error: '本次数据过大，请拆分任务' }); return; } chunks.push(buffer); }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('请求必须是对象');
      if (url.pathname === '/curate') { reply(201, { candidate: platform.curate(input) }); return; }
      if (url.pathname === '/annotations') { reply(201, { annotation: platform.annotate(input) }); return; }
      if (url.pathname === '/reviews') { reply(200, { candidate: platform.review(input) }); return; }
      if (url.pathname === '/releases') { reply(201, { release: platform.publish(input) }); return; }
      if (url.pathname === '/retention') { reply(200, { evidence: platform.retain(input) }); return; }
      const retentionRoute = /^\/evidence\/([a-f0-9]{64})\/retention$/.exec(url.pathname);
      if (retentionRoute) { reply(200, { evidence: platform.retain({ ...input, hash: retentionRoute[1] }) }); return; }
      const datasetRoute = /^\/releases\/([\w-]+)\/dataset$/.exec(url.pathname);
      if (datasetRoute) { reply(201, { dataset: registry.dataset(datasetRoute[1], platform, lab) }); return; }
      if (url.pathname === '/capture') {
        const taskType = String(input.taskType) as LabTaskType;
        if (!['writing', 'motion', 'review', 'dispatch'].includes(taskType)) throw new Error('请选择支持的任务类型');
        const snapshot = await lab.capture(String(input.projectId), taskType), project = studio.get(String(input.projectId));
        const output = taskType === 'writing' && project.writing?.drafts.length ? { drafts: project.writing.drafts, script: project.script ?? project.writing.drafts[0].script, candidateCount: project.writing.drafts.length } : taskType !== 'writing' && project.plan ? { doc: project.plan, productionApproval: false } : undefined;
        const task = platform.ingest({ idempotencyKey: String(input.idempotencyKey || randomUUID()), taskId: randomUUID(), projectId: project.id, taskType, mode: 'production', event: 'snapshot.captured', status: 'captured', input: snapshot.data, ...(output ? { output: JSON.parse(JSON.stringify(output)) } : {}), source: { revision: project.contentVersion, purpose: '用户明确捕获的当前输入与当前产物；不是历史执行上下文', origin: 'manual-current-snapshot', historicalInputVerified: false } });
        reply(201, { task }); return;
      }
      if (url.pathname === '/jobs') {
        const datasetId = input.releaseId ? registry.dataset(String(input.releaseId), platform, lab).id : String(input.input?.datasetId ?? input.datasetId ?? '');
        const execution: LabExperimentInput = { ...(input.input ?? input), datasetId };
        delete execution.externalJobId;
        // Lab validates its contract before any work is claimed; only supported fields cross the queue boundary.
        const jobInput = { datasetId, name: execution.name, mode: execution.mode ?? 'replay', split: execution.split ?? 'dev', arms: execution.arms ?? ['combined'], repetitions: execution.repetitions ?? 1, candidateId: execution.candidateId, budget: execution.budget };
        lab.validateExperimentInput(jobInput);
        const job = jobs.enqueue({ kind: 'evaluation', input: jobInput, idempotencyKey: String(input.idempotencyKey || randomUUID()), maxAttempts: input.maxAttempts, maxDurationMs: input.maxDurationMs });
        reply(202, { job }); return;
      }
      const jobRoute = /^\/jobs\/([\w-]+)\/(cancel|resume)$/.exec(url.pathname);
      if (jobRoute) { reply(200, { job: jobRoute[2] === 'cancel' ? jobs.cancel(jobRoute[1]) : jobs.resume(jobRoute[1]) }); return; }
      if (url.pathname === '/worker/start') { reply(200, jobs.start()); return; }
      if (url.pathname === '/worker/stop') { reply(200, jobs.stop()); return; }
      if (url.pathname === '/execute') {
        const job = jobs.get(String(input.jobId)), attempt = job.attempts.at(-1);
        if (job.status !== 'running' || attempt?.fencingToken !== input.fencingToken || !job.leaseExpiresAt || Date.parse(job.leaseExpiresAt) <= Date.now()) throw new Error('工作进程租约无效');
        const controller = new AbortController();
        res.once('close', () => { if (!res.writableEnded) controller.abort(); });
        const heartbeat = () => { const current = jobs.get(job.id); const valid = current.status === 'running' && current.attempts.at(-1)?.fencingToken === input.fencingToken && Date.parse(current.leaseExpiresAt ?? '') > Date.now(); if (!valid) controller.abort(); return valid; };
        const timer = setInterval(heartbeat, 1000); timer.unref();
        try { reply(200, { result: await executePlatformEvaluation(lab, job, { jobId: job.id, attempt: job.attempt, fencingToken: input.fencingToken, remainingDurationMs: job.maxDurationMs - job.elapsedMs, signal: controller.signal, heartbeat, checkpoint: () => {} }) }); }
        finally { clearInterval(timer); }
        return;
      }
      if (url.pathname === '/gates') {
        const baseline = lab.experiment(String(input.baselineExperimentId)), candidate = lab.experiment(String(input.candidateExperimentId));
        if (baseline.id === candidate.id) throw new Error('请选择两次独立运行，不能用同一次实验与自身比较');
        const report = compareQualityGate(gateExport(baseline), gateExport(candidate), input.policy);
        report.id = randomUUID(); reply(201, { report: registry.saveReport(report) }); return;
      }
      reply(404, { error: '数据接口不存在' });
    } catch (error) { reply(400, { error: error instanceof Error ? error.message : '数据操作未完成' }); }
  });
}
