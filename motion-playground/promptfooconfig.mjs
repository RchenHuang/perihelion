import fs from 'node:fs';
import { validateDataset } from './evals/core.mjs';
const dataset = validateDataset(JSON.parse(fs.readFileSync(process.env.OVERLAY_EVAL_DATASET || new URL('./evals/datasets/smoke.json', import.meta.url), 'utf8')));
export default {
  description: 'Overlay 测评框架；默认使用明确标记的预设示例',
  prompts: ['{{case}}'],
  providers: [{ id: 'file://evals/provider.mjs', config: { mode: process.env.OVERLAY_EVAL_MODE ?? 'smoke', base: process.env.OVERLAY_EVAL_BASE ?? 'http://127.0.0.1:5177' } }],
  tests: dataset.cases.map(item => ({ description: item.name, vars: { case: JSON.stringify(item) }, assert: [{ type: 'javascript', value: 'file://evals/assertion.mjs' }] })),
  evaluateOptions: { maxConcurrency: 1, cache: false },
};
