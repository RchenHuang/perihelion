import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { evaluateDataset, executeCase, type EvalCase, type EvalOptions } from '../evals/core.mjs';
import { Observability, observation, observationTraceparent } from '../server/observability.js';
import { saveEvaluation } from '../server/observability-plugin.js';

const { values } = parseArgs({ options: { mode: { type: 'string', default: 'smoke' }, dataset: { type: 'string', default: 'evals/datasets/smoke.json' }, base: { type: 'string', default: 'http://127.0.0.1:5177' }, experiment: { type: 'string', default: 'initial' } } });
const telemetry = new Observability(process.cwd());
try {
  const dataset = JSON.parse(fs.readFileSync(path.resolve(values.dataset!), 'utf8'));
  const options = { mode: values.mode, base: values.base, experiment: values.experiment };
  const report = await observation('evaluation.batch', { mode: values.mode as 'smoke' | 'replay' | 'live', datasetId: dataset.id, experiment: values.experiment }, () => evaluateDataset(dataset, { ...options, traceId: observationTraceparent()?.split('-')[1] }, (item: EvalCase, settings: EvalOptions) => observation('evaluation.case', { mode: values.mode as 'smoke' | 'replay' | 'live', caseId: item.id, caseName: item.name, role: item.stage }, () => executeCase(item, settings))));
  saveEvaluation(telemetry, report);
  console.log(report.notice);
  console.log(`${report.summary.passed}/${report.summary.total} 样本通过；平均规则分 ${(report.summary.meanScore * 100).toFixed(1)}%`);
  console.log('报告：' + path.join(telemetry.dir, 'reports', report.id + '.json'));
  if (report.summary.passed !== report.summary.total) process.exitCode = 1;
} finally { await telemetry.close(); }
