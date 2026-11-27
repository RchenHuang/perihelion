import fs from 'node:fs';
import path from 'node:path';
import { labHash, scoreLabRules, summarizeLab } from '../server/quality-lab.js';
import { compareQualityGate, createGateExport, gateRubricHash, qualityGateHTML, qualityGateJUnit } from '../server/quality-gates.js';
import type { QualityGateExport, QualityGatePolicy } from '../server/quality-gates.js';
import type { LabDataset, LabExperiment, LabSample, LabTrial } from '../src/observability/lab-types.js';

/** Deterministic, visibly synthetic gate exercise. It never invokes or claims to measure a model. */
function syntheticFixture(): [QualityGateExport, QualityGateExport] {
  const data = { brief: 'Synthetic CI fixture: preserve factual and approval fields', source: 'synthetic-fixture-only' };
  const sample: LabSample = { id: 'synthetic-writing', name: 'Synthetic gate fixture', taskType: 'writing', projectFamily: 'synthetic-ci', split: 'validation', snapshot: { id: 'fixture-snapshot', capturedAt: '2026-01-01T00:00:00.000Z', hash: labHash(data), data }, rules: [{ id: 'approval', path: 'approved', operator: 'equals', expected: true, critical: true }], rubrics: [{ id: 'clarity', description: 'Synthetic rubric; no real model measurement' }] };
  const dataset: LabDataset = { id: 'synthetic-dataset', name: 'SYNTHETIC engineering fixture', createdAt: sample.snapshot.capturedAt, hash: labHash([sample]), samples: [sample] };
  const make = (id: string) => {
    const output = { approved: true, text: 'SYNTHETIC fixture output' };
    const trial: LabTrial = { id: id + '-trial', sampleId: sample.id, arm: 'combined', repetition: 0, status: 'completed', output, outputHash: labHash(output), rules: scoreLabRules(output, sample.rules), judge: [{ rubricId: 'clarity', score: 0.75, evidence: 'SYNTHETIC predeclared fixture score; not a model judge result' }], cost: { durationMs: 100 }, execution: { mode: 'replay', fixture: true } };
    const run: LabExperiment = { id, name: 'SYNTHETIC fixture', createdAt: dataset.createdAt, updatedAt: dataset.createdAt, datasetId: dataset.id, datasetHash: dataset.hash, snapshot: dataset, split: 'validation', arms: ['combined'], repetitions: 1, mode: 'replay', status: 'completed', budget: { maxTrials: 1, maxDurationMs: 1000 }, trials: [trial], summary: summarizeLab({ trials: [trial], ratings: [] }), elapsedMs: 100, isolation: { namespace: 'synthetic-ci', learning: false }, ratings: [] };
    return createGateExport(run, { gitCommit: 'local-uncommitted', codeVersion: labHash('synthetic-ci-fixture-v1'), evaluator: { id: 'synthetic-fixture', version: '1', rubricHash: gateRubricHash(dataset) }, cohort: { modelConfigHash: labHash('NO MODEL USED'), contextPolicy: 'synthetic-only', seedPolicy: 'deterministic' } }, 'synthetic');
  };
  return [make('synthetic-baseline'), make('synthetic-candidate')];
}
function read<T>(file: string): T { if (fs.statSync(file).size > 50_000_000) throw new Error('Gate input exceeds 50 MB'); return JSON.parse(fs.readFileSync(file, 'utf8')) as T; }
const args = process.argv.slice(2);
function option(name: string): string | undefined { const index = args.indexOf(name); if (index < 0) return undefined; const value = args[index + 1]; if (!value || value.startsWith('--')) throw new Error('Missing value for ' + name); return value; }
async function main() {
  if (args.includes('--help')) { console.log('Usage: node --import tsx scripts/quality-gate.ts --baseline baseline.json --candidate candidate.json [--policy policy.json] [--require-live] --out reports/gate\nEngineering exercise: --synthetic-fixture --out reports/synthetic-gate'); return; }
  const known = new Set(['--baseline', '--candidate', '--policy', '--out', '--require-live', '--synthetic-fixture']);
  for (const arg of args.filter(value => value.startsWith('--'))) if (!known.has(arg)) throw new Error('Unknown option ' + arg);
  const output = path.resolve(option('--out') ?? 'reports/quality-gate'); fs.mkdirSync(output, { recursive: true });
  const fixture = args.includes('--synthetic-fixture');
  if (fixture && (option('--baseline') || option('--candidate'))) throw new Error('Synthetic fixture cannot be combined with real exports');
  const baselineFile = option('--baseline'); const candidateFile = option('--candidate');
  if (!fixture && (!baselineFile || !candidateFile)) throw new Error('Both --baseline and --candidate versioned exports are required');
  const [baseline, candidate] = fixture ? syntheticFixture() : [read<QualityGateExport>(baselineFile!), read<QualityGateExport>(candidateFile!)];
  const policyFile = option('--policy'); const policy = policyFile ? read<QualityGatePolicy>(policyFile) : {};
  if (args.includes('--require-live')) policy.requireLive = true;
  const report = compareQualityGate(baseline, candidate, policy);
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'junit.xml'), qualityGateJUnit(report));
  fs.writeFileSync(path.join(output, 'report.html'), qualityGateHTML(report));
  if (fixture) {
    fs.writeFileSync(path.join(output, 'baseline.synthetic.json'), JSON.stringify(baseline, null, 2) + '\n');
    fs.writeFileSync(path.join(output, 'candidate.synthetic.json'), JSON.stringify(candidate, null, 2) + '\n');
  }
  console.log(`${report.passed ? 'PASS' : 'FAIL'} (${report.label}); ${report.metrics.pairs} paired trials; reports: ${output}`);
  if (!report.passed) { for (const item of report.criteria.filter(item => item.status !== 'passed')) console.error(`${item.id}: ${item.status} — ${item.messages.join('; ')}`); process.exitCode = 1; }
}
await main().catch(error => { console.error('Quality gate input/configuration error: ' + (error instanceof Error ? error.message : String(error))); process.exitCode = 2; });
