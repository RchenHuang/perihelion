import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { Observability, observation, observationTraceparent, masked } from './observability.js';
import { Models } from './model.js';
import { MemoryService } from './memory-service.js';
import { WorkflowService } from './workflow-service.js';
import { registerObservability, saveEvaluation } from './observability-plugin.js';
import type { ViteDevServer } from 'vite';
import type { CatalogEntry, EditingPlan } from '../src/overlay/editing-domain.mjs';

test('追踪实际异步执行、模型用量、取消、脱敏与监控接口', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-observability-test-'));
  const telemetry = new Observability(root);
  t.after(async () => { await telemetry.close(); fs.rmSync(root, { recursive: true, force: true }); });
  await t.test('并行执行各自成链，子调用继承制作标识，取消单独统计', async () => {
    await Promise.all(['video-a','video-b'].map(runId => observation('workflow.test', { runId }, async () => {
      await new Promise(resolve => setTimeout(resolve, 5));
      return observation('agent.writer', { role: 'writer', input: { apiKey: 'test-key', image: 'data:image/png;base64,AAAA' } }, () => { assert.match(observationTraceparent()!, /^00-[a-f0-9]{32}-[a-f0-9]{16}-01$/); return { ok: true }; });
    })));
    await assert.rejects(observation('cancelled.task', {}, async () => { throw new DOMException('已取消', 'AbortError'); }));
    const state = telemetry.state(), first = state.spans.filter(row => row.runId === 'video-a');
    assert.equal(first.length, 2); assert.equal(new Set(first.map(row => row.traceId)).size, 1);
    assert.notEqual(first[0].traceId, state.spans.find(row => row.runId === 'video-b')!.traceId);
    assert.equal(state.spans.find(row => row.name === 'cancelled.task')!.status, 'cancelled');
    const journal = fs.readFileSync(path.join(telemetry.dir, 'traces.jsonl'), 'utf8');
    assert.doesNotMatch(journal, /test-key|base64,AAAA/); assert.equal(state.summary.failed, 0);
    assert.equal((masked({ authorization: 'Bearer secret', nested: { password: 'test' } }) as any).authorization, '[credential omitted]');
  });
  await t.test('模型 API 原始用量保留；密钥和请求认证不进入运行记录', async () => {
    const server = http.createServer((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: 'done' } }], usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 } })); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const models = new Models(root);
      models.save({ name: 'test', model: 'fixture-model', baseUrl: 'http://127.0.0.1:' + (server.address() as {port:number}).port, apiKey: 'private-test-key' });
      assert.equal(await models.complete('test', {}), 'done');
      const row = telemetry.state().spans.find(row => row.name === 'model.api')!;
      assert.equal(row.attributes['overlay.model'], 'fixture-model');
      assert.equal(JSON.parse(row.attributes['overlay.tokenUsage']).total_tokens, 15);
      assert.doesNotMatch(fs.readFileSync(path.join(telemetry.dir, 'traces.jsonl'), 'utf8'), /private-test-key/);
    } finally { server.close(); }
  });
  await t.test('真实 WorkflowService 后台失败进入完整链路，保留业务错误', async () => {
    fs.mkdirSync(path.join(root,'public/_media'), { recursive: true }); fs.writeFileSync(path.join(root,'public/_media/audio.wav'),'fixture');
    const memory = new MemoryService(root);
    memory.models.json = async () => { throw new Error('fixture writer failure'); };
    const catalog: CatalogEntry[] = [{ id:'card-a',name:'Card',group:'test',description:'test',tags:[],defaults:{ title:'' },controls:[{ key:'title',label:'标题',type:'text' }] }];
    const workflow = new WorkflowService(memory, { baseUrl:'http://127.0.0.1:5177', mediaValidator:async()=>{}, planner: async()=>({} as EditingPlan) });
    try {
      const run = workflow.create({ name:'失败样本',script:'原文',subtitles:[{start:0,end:2,text:'原文'}],duration:2,fps:25,audioUrl:'/_media/audio.wav',catalog });
      workflow.action({id:run.id,revision:run.revision,action:'start'}); await workflow.idle(run.id);
      assert.equal(workflow.get(run.id).status,'failed');
      const row = telemetry.state().spans.find(row => row.runId === run.id && row.name === 'workflow.run')!;
      assert.equal(row.status,'failed'); assert.equal(telemetry.state().events.find(row => row.runId === run.id)?.status,'failed');
    } finally { workflow.close();memory.close(); }
  });
  await t.test('HTTP 示例报告与人工反馈持久化；跨站请求被拒绝', async () => {
    const routes: ((req: http.IncomingMessage,res: http.ServerResponse)=>void)[] = [];
    registerObservability({ config:{root:path.resolve('.')} ,middlewares:{use:(_prefix:string,handler:any)=>routes.push(handler)} } as unknown as ViteDevServer,telemetry);
    const server = http.createServer((req,res)=>{ req.url=req.url?.replace('/api/observability',''); routes[0](req,res); });
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
    try {
      const rejected=await fetch(base+'/api/observability/smoke',{method:'POST',headers:{Origin:'http://evil.test','Content-Type':'application/json'},body:'{}'});assert.equal(rejected.status,403);
      const response=await fetch(base+'/api/observability/smoke',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}); const {report}=await response.json() as any;
      assert.equal(report.summary.passed,6);
      const bulk = { ...report, id: randomUUID(), results: Array.from({length: 70}, (_, index) => ({...report.results[0], caseId: 'bulk-' + index})) };
      saveEvaluation(telemetry, bulk);
      const stored = await (await fetch(base+'/api/observability/report?id='+bulk.id)).json() as any;
      assert.equal(stored.report.results.length, 70);
      const state = await (await fetch(base+'/api/observability/state')).json() as any;
      assert.equal(state.reports.find((item:any)=>item.id===bulk.id).results,undefined);
      const saved=await fetch(base+'/api/observability/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reportId:report.id,caseId:report.results[0].caseId,score:4,comment:'标注测试'})});assert.equal(saved.status,200);
      assert.equal(telemetry.records('feedback.jsonl').at(-1)!.score,4);
    } finally { server.close(); }
  });
  await t.test('记录存储失败不改变业务结果', () => {
    fs.renameSync(telemetry.dir,telemetry.dir+'.saved');
    try { assert.equal(observation('storage.failure',{},()=>42),42); assert.ok(telemetry.state().writeError); }
    finally { fs.renameSync(telemetry.dir+'.saved',telemetry.dir); }
  });
  await t.test('服务关闭后重新初始化仍能记录，旧 journal 不影响新会话', async () => {
    const next = new Observability(root);
    await telemetry.close();
    try { assert.equal(observation('service.restarted', {}, () => 7), 7); assert.ok(next.state().spans.some(row => row.name === 'service.restarted')); }
    finally { await next.close(); }
  });
});
