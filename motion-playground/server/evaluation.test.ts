import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { evaluateDataset, validateDataset, scoreCase, runLive, type EvalCase } from '../evals/core.mjs';

const dataset = JSON.parse(fs.readFileSync(new URL('../evals/datasets/smoke.json', import.meta.url), 'utf8'));
test('规则失败降低评分；缺失字段不能被 not-contains 错判为通过', () => {
  const item = dataset.cases[0];
  assert.equal(scoreCase(item, { analysis: { quote: '累计90%' } }).passed, false);
  assert.equal(scoreCase({ ...item, checks: [{ name: '无伪造引用', path: 'missing', op: 'not-contains', value: 'fake' }] }, {}).passed, false);
  assert.equal(scoreCase(item, {}).score, 0);
});
test('数据集拒绝重复样本、不合法操作和原型字段', () => {
  assert.throws(() => validateDataset({ ...dataset, cases: [dataset.cases[0], dataset.cases[0]] }));
  for (const change of [{ op: 'execute-code' }, { path: '__proto__.value' }, { weight: -1 }]) assert.throws(() => validateDataset({ ...dataset, cases: [{ ...dataset.cases[0], checks: [{ ...dataset.cases[0].checks[0], ...change }] }] }));
});
test('示例报告明确标记用途；执行错误留下失败样本并继续其他样本', async () => {
  const report = await evaluateDataset(dataset, { mode: 'smoke' });
  assert.equal(report.summary.total, 6); assert.equal(report.summary.passed, 6);
  assert.match(report.notice, /不代表 Agent/);
  const failed = await evaluateDataset(dataset, { mode: 'smoke' }, async (item: EvalCase) => { if (item.id === dataset.cases[0].id) throw new Error('failed output'); return item.smokeOutput; });
  assert.equal(failed.summary.passed, 5); assert.equal(failed.results[0].error, 'failed output');
});
test('真实批量测评拒绝远端服务和未隔离的日常服务', async t => {
  await assert.rejects(runLive(dataset.cases[0], 'https://example.com'), /本机/);
  const server = http.createServer((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ evaluationIsolated: false })); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const address = server.address() as {port: number};
  await assert.rejects(runLive(dataset.cases[0], 'http://127.0.0.1:' + address.port), /独立实验/);
});
test('真实工作流接入按样本明确选择，并用当前候选版本确认', async t => {
  const requests: Record<string, any>[] = [];
  const run: Record<string, any> = { id: 'run-fixture', revision: 1, status: 'draft', candidatePlan: { revision: 9, segments: [{ id: 'seg-0', candidates: [{ id: 'candidate-0' }] }] }, styleOptions: [{ id: 'style-0' }] };
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/observability/state') { res.end(JSON.stringify({ evaluationIsolated: true })); return; }
    if (req.url === '/api/memory/state') { res.end(JSON.stringify({ entries: [] })); return; }
    if (req.method === 'POST') {
      let text = ''; for await (const part of req) text += part;
      const body = JSON.parse(text); requests.push(body);
      if (req.url === '/api/workflow/create') run.evaluation = body.evaluation;
      else {
        if (body.action === 'start') run.status = 'awaiting_style';
        if (body.action === 'select_style') run.status = 'awaiting_selection';
        if (body.action === 'confirm_selections') { assert.equal(body.candidateRevision, 9); run.status = 'ready'; }
        run.revision++;
      }
    }
    res.end(JSON.stringify({ run }));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const output = await runLive({ ...dataset.cases[0], input: { audioUrl: '/_media/input.wav', catalog: [] }, selection: { styleIndex: 0, candidateIndex: 0 } }, 'http://127.0.0.1:' + (server.address() as {port: number}).port, 5000);
  assert.equal(output.status, 'ready'); assert.equal(output.evaluation.initialMemoryHash.length, 64);
  assert.deepEqual(requests.slice(1).map(item => item.action), ['start','select_style','select_candidate','confirm_selections']);
});
