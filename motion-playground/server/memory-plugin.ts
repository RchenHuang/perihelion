import type { Plugin } from 'vite';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { PlannerService } from './planner-service.js';
import { registerWorkflow } from './workflow-plugin.js';
import { AgentManager } from './agent-manager.js';
import { registerAgents } from './agent-plugin.js';
import { Observability } from './observability.js';
import { registerObservability } from './observability-plugin.js';
import { registerStudio } from './studio-plugin.js';
import { QualityLab } from './quality-lab.js';
import { registerQualityLab } from './quality-lab-plugin.js';
import { studioLabDependencies } from './studio-lab-bridge.js';
import type { LabComponent } from '../src/observability/lab-types.js';
import { DataPlatform } from './data-platform.js';
import { PlatformJobs } from './platform-jobs.js';
import { PlatformRegistry } from './platform-registry.js';
import { executePlatformEvaluation } from './platform-lab-bridge.js';
import { registerDataPlatform, gateExport } from './data-platform-plugin.js';
import { qualityProvenance } from './quality-provenance.js';
import { compareQualityGate } from './quality-gates.js';
import { randomUUID } from 'node:crypto';

export function memoryPlugin(): Plugin {
  return {
    name: 'overlay-memory',
    configureServer(server) {
      try {
        const telemetry = new Observability(server.config.root);
        registerObservability(server, telemetry);
        server.httpServer?.once('close', () => { void telemetry.close(); });
      } catch {
        server.middlewares.use('/api/observability', (_req, res) => { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: '运行记录服务未启动，请检查本机存储或追踪配置；制作功能仍可使用' })); });
      }
      let service: MemoryService | undefined;
      let startupError: string | undefined;
      try { service = new MemoryService(server.config.root, process.env.OVERLAY_MEMORY_DATA_DIR || path.join(server.config.root, '.memory')); }
      catch (error) { startupError = error instanceof Error ? error.message : '记忆服务启动失败'; }
      server.httpServer?.once('close', () => service?.close());
      if (service) {
        const agents = new AgentManager(path.join(service.store.dir, 'agents'));
        registerAgents(server, agents);
        service.models.agentExecutor = (system, input, options) => agents.executeJson(system, input, options);
        let quality: QualityLab | undefined;
        let platform: DataPlatform | undefined;
        let platformStartupError: string | undefined;
        let registry: PlatformRegistry | undefined;
        const platformDir = path.join(service.store.dir, 'data-platform');
        try { platform = new DataPlatform({ dir: platformDir }); }
        catch (error) { platformStartupError = error instanceof Error ? error.message : '任务数据服务启动失败'; }
        const workflow = registerWorkflow(server, service, { agentMode: true, registerAgents: (id, name) => agents.ensureGroup(id, name), reviewInstructions: () => quality?.active('workflow.review')?.configuration.instructions });
        const studio = registerStudio(server, service, agents, workflow, { onQualityEvent: event => {
          if (!platform) throw new Error(platformStartupError ?? '任务数据服务不可用');
          platform.ingest(event);
        }, qualityPolicy: component => {
          const candidate = quality?.active(component as LabComponent);
          return candidate ? { id: candidate.id, instructions: candidate.configuration.instructions, parameters: candidate.configuration.parameters } : undefined;
        } });
        const qualityDir = path.join(service.store.dir, 'quality-lab');
        const baseUrl = () => { const address = server.httpServer?.address(); return `http://127.0.0.1:${address && typeof address === 'object' ? address.port : server.config.server.port ?? 5177}`; };
        quality = new QualityLab({ dir: qualityDir, ...studioLabDependencies({ studio, agents, dir: qualityDir, baseUrl }), provenance: dataset => qualityProvenance(server.config.root, dataset), datasetAccess: dataset => {
          if (dataset.sourceReleaseId) { if (!platform) throw new Error('发布数据服务不可用'); platform.release(dataset.sourceReleaseId); }
        }, activationGate: (baseline, candidate) => {
          const report = compareQualityGate(gateExport(baseline), gateExport(candidate), { requireLive: true });
          report.id = randomUUID(); registry?.saveReport(report);
          if (!report.passed) throw new Error('版本采用门禁未通过：' + report.criteria.filter(criterion => criterion.status === 'failed').map(criterion => criterion.messages.join('；')).join('；'));
        } });
        registerQualityLab(server, quality);
        if (platform) {
          registry = new PlatformRegistry(platformDir);
          const lab = quality;
          const jobs = new PlatformJobs({ dir: platformDir, executor: (job, context) => executePlatformEvaluation(lab, job, context) });
          registerDataPlatform(server, { platform, jobs, registry, lab, studio });
          if (process.env.OVERLAY_PLATFORM_WORKER !== 'external') jobs.start();
          server.httpServer?.once('close', () => { jobs.close(); registry?.close(); platform?.close(); });
        } else server.middlewares.use('/api/data-platform', (_req, res) => { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: platformStartupError })); });
      }
      server.middlewares.use('/api/memory', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const reply = (code: number, body: unknown) => { if (!res.destroyed) { res.statusCode = code; res.end(JSON.stringify(body)); } };
        try { if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) { reply(403, { error: '仅支持当前页面的记忆操作' }); return; } }
        catch { reply(403, { error: '页面来源无效' }); return; }
        if (!service) { reply(503, { error: startupError }); return; }
        try {
          const url = new URL(req.url ?? '/', 'http://localhost');
          if (req.method === 'GET') {
            if (url.pathname === '/state') reply(200, service.state());
            else if (url.pathname === '/plans') reply(200, {plans:service.store.plans()});
            else if (url.pathname === '/entry') { const e = service.store.get(url.searchParams.get('id') ?? ''); reply(e ? 200 : 404, e ?? { error: '记录不存在' }); }
            else reply(404, { error: '接口不存在' });
            return;
          }
          if (req.method !== 'POST') { reply(405, { error: '请求方法不支持' }); return; }
          if (!req.headers['content-type']?.includes('application/json')) { reply(415, { error: '请使用 JSON 请求' }); return; }
          let bytes = 0; const chunks: Buffer[] = [];
          for await (const chunk of req) { const b = Buffer.from(chunk); bytes += b.length; if (bytes > 5_000_000) { reply(413, { error: '本次案例过大，请分段记录' }); return; } chunks.push(b); }
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
          let result: unknown;
          switch (url.pathname) {
            case '/plan': result = {plan:await new PlannerService(service).create(input)}; break;
            case '/save-plan': result = {plan:new PlannerService(service).save(input)}; break;
            case '/settings': result = service.settings(input); break;
            case '/test-model': result = { reply: await service.models.complete('只回答“连接成功”。', '测试模型连接') }; break;
            case '/rule': result = service.manual(input); break;
            case '/action': result = service.action(input); break;
            case '/chat': result = await service.chat(input); break;
            case '/capture': result = service.capture(input); break;
            case '/retry': service.retry(String(input.id)); result = {}; break;
            default: reply(404, { error: '接口不存在' }); return;
          }
          reply(200, result);
        } catch (error) { reply(400, { error: error instanceof Error ? error.message : '记忆操作失败' }); }
      });
    },
  };
}
