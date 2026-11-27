import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { QualityLab, labHash } from './quality-lab.js';
import { compareQualityGate, createGateExport, gateRubricHash, qualityGateHTML, qualityGateJUnit } from './quality-gates.js';
import type { QualityGateExport } from './quality-gates.js';

async function fixture(): Promise<[QualityGateExport, QualityGateExport]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-gate-test-'));
  const lab = new QualityLab({ dir, judge: async () => [{ rubricId: 'clarity', score: 0.7, evidence: 'SYNTHETIC test evaluator: fixed comparison evidence' }, { rubricId: 'relevance', score: 0.6, evidence: 'SYNTHETIC test evaluator: fixed comparison evidence' }] });
  const dataset = lab.createDataset({ name: 'SYNTHETIC test fixture', samples: ['first', 'second'].map(id => ({ id, name: id, taskType: 'writing', projectFamily: id, split: 'validation', snapshot: { data: { brief: id } }, historicalOutput: { approved: true, correct: true }, rules: [{ id: 'authorization', path: 'approved', operator: 'equals', expected: true, critical: true }, { id: 'fact', path: 'correct', operator: 'equals', expected: true, critical: true }], rubrics: [{ id: 'clarity', description: 'Clear organization' }, { id: 'relevance', description: 'Matches the brief' }] })) });
  const started = lab.createExperiment({ datasetId: dataset.id, mode: 'replay', split: 'validation', repetitions: 2 }); await lab.wait(started.id);
  const run = lab.experiment(started.id); run.trials.forEach(trial => { trial.cost = { durationMs: 100 }; });
  const left = createGateExport(run, { gitCommit: 'local-uncommitted', codeVersion: labHash('synthetic-source'), evaluator: { id: 'synthetic-only', version: '1', rubricHash: gateRubricHash(dataset) }, cohort: { modelConfigHash: labHash('no-model'), contextPolicy: 'same-frozen-context', seedPolicy: 'deterministic-replay' } }, 'synthetic');
  const right = structuredClone(left); right.experiment.id = 'candidate'; right.experiment.trials.forEach(trial => { trial.id += '-candidate'; });
  return [left, right];
}
const failed = (report: ReturnType<typeof compareQualityGate>, id: string) => report.criteria.find(item => item.id === id)?.status;

test('paired gate passes an explicitly synthetic fixture and leaves unknown cost/token totals unknown', async () => {
  const [a, b] = await fixture(); const report = compareQualityGate(a, b);
  assert.equal(report.passed, true); assert.equal(report.label, 'synthetic'); assert.equal(report.metrics.pairs, 4);
  assert.equal(report.metrics.costs.candidate.completeTotal, null); assert.equal(report.metrics.tokens.candidate.completeTotal, null);
  assert.equal(report.metrics.dimensions.length, 2); assert.match(report.notes.join(' '), /not evidence of model quality improvement/);
});
test('missing required trial or a duplicate is a failed cohort, with downstream criteria blocked', async () => {
  const [a, b] = await fixture(); b.experiment.trials.pop(); b.experiment.trials.push(structuredClone(b.experiment.trials[0]));
  const report = compareQualityGate(a, b); assert.equal(report.passed, false); assert.equal(failed(report, 'cohort'), 'failed');
  assert.equal(failed(report, 'hard_constraints'), 'blocked'); assert.match(report.criteria.find(item => item.id === 'cohort')!.messages.join(' '), /missing\/duplicate/);
});
test('critical facts and authorization are recomputed; forged stored pass cannot hide a violation', async () => {
  const [a, b] = await fixture(); b.experiment.trials[0].output = { approved: false, correct: true }; b.experiment.trials[0].outputHash = labHash(b.experiment.trials[0].output);
  b.experiment.trials.forEach(trial => trial.judge!.forEach(score => { score.score = 1; }));
  const report = compareQualityGate(a, b); assert.equal(report.passed, false); assert.equal(failed(report, 'hard_constraints'), 'failed');
  assert.equal(report.metrics.criticalFailures.candidate, 1); assert.equal(failed(report, 'quality'), 'blocked');
});
test('missing required rule evidence fails even when its output passes the deterministic rule', async () => {
  const [a, b] = await fixture(); b.experiment.trials[0].rules = [];
  const report = compareQualityGate(a, b); assert.equal(failed(report, 'hard_constraints'), 'failed'); assert.equal(report.metrics.criticalFailures.candidate, 0);
});
test('a single quality regression cannot be averaged away by improvements on other samples/dimensions', async () => {
  const [a, b] = await fixture(); b.experiment.trials.forEach(trial => trial.judge!.forEach(score => { score.score = 1; })); b.experiment.trials[0].judge![0].score = 0.69;
  const report = compareQualityGate(a, b); assert.equal(failed(report, 'quality'), 'failed');
  assert.ok(report.metrics.dimensions.find(item => item.rubricId === 'clarity')!.meanDelta! > 0); assert.ok(report.metrics.dimensions.find(item => item.rubricId === 'clarity')!.worstDelta! < 0);
});
test('missing/duplicate judges and missing required rubric fail coverage rather than score as zero/pass', async () => {
  const [a, b] = await fixture(); b.experiment.trials[0].judge = [{ rubricId: 'clarity', score: 1, evidence: '' }];
  const report = compareQualityGate(a, b, { minimumScores: { 'nonexistent-dimension': 0.5 } });
  assert.equal(failed(report, 'judge_coverage'), 'failed'); assert.equal(failed(report, 'quality'), 'blocked');
  const restored = await fixture(); restored[1].experiment.trials[0].judge!.push(structuredClone(restored[1].experiment.trials[0].judge![0]));
  assert.equal(failed(compareQualityGate(...restored), 'judge_coverage'), 'failed');
});
test('changed evaluator, model cohort, labels, unversioned source and tampered snapshot block comparison', async () => {
  const [a, b] = await fixture(); b.metadata.evaluator.version = 'changed'; assert.equal(failed(compareQualityGate(a, b), 'provenance'), 'failed');
  b.metadata = structuredClone(a.metadata); b.metadata.cohort.modelConfigHash = labHash('different'); assert.equal(failed(compareQualityGate(a, b), 'provenance'), 'failed');
  b.metadata = structuredClone(a.metadata); b.metadata.codeVersion = 'untracked-code'; assert.equal(failed(compareQualityGate(a, b), 'provenance'), 'failed');
  b.metadata = structuredClone(a.metadata); b.label = 'live'; assert.equal(failed(compareQualityGate(a, b), 'provenance'), 'failed');
  b.label = 'synthetic'; (b.experiment.snapshot.samples[0].snapshot.data as { brief: string }).brief = 'tampered'; assert.equal(failed(compareQualityGate(a, b), 'cohort'), 'failed');
  assert.equal(failed(compareQualityGate(a, a, { requireLive: true }), 'provenance'), 'failed');
});
test('coverage/timing gates include failed retry costs and reject missing measurements', async () => {
  const [a, b] = await fixture(); b.experiment.trials[0].attemptCosts = [{ durationMs: 2000, costUsd: 0.1 }];
  const report = compareQualityGate(a, b, { minCostCoverage: 1, minTokenCoverage: 1 });
  assert.equal(failed(report, 'timing'), 'failed'); assert.equal(failed(report, 'cost_coverage'), 'failed'); assert.equal(failed(report, 'token_coverage'), 'failed');
  assert.equal(report.metrics.costs.candidate.knownTotal, 0.1); assert.equal(report.metrics.costs.candidate.completeTotal, null);
  b.experiment.trials[0].cost = undefined; assert.equal(failed(compareQualityGate(a, b), 'timing'), 'failed');
});

test('live comparisons require observed or explicit generator and independent judge model identities', async () => {
  const [a, b] = await fixture();
  for (const value of [a, b]) {
    value.label = 'live'; value.experiment.mode = 'live';
    for (const trial of value.experiment.trials) {
      trial.execution = { mode: 'live', modelConfig: { writer: { provider: 'test-provider', model: 'contract-fixture-model' } }, modelResolution: 'explicit' };
      trial.judgeExecution = { mode: 'live', observedModels: [{ provider: 'test-provider', model: 'contract-fixture-judge' }], modelResolution: 'cli-session-observed' };
    }
  }
  assert.equal(compareQualityGate(a, b, { requireLive: true }).passed, true);
  b.experiment.trials[0].judgeExecution = { modelResolution: 'cli-default-unresolved' };
  assert.equal(failed(compareQualityGate(a, b), 'model_cohort'), 'failed');
  b.experiment.trials[0].judgeExecution = { observedModels: [{ provider: 'test-provider', model: 'different-judge' }] };
  assert.equal(failed(compareQualityGate(a, b), 'model_cohort'), 'failed');
  b.experiment.trials[0].judgeExecution = structuredClone(a.experiment.trials[0].judgeExecution);
  b.experiment.trials[0].execution!.modelResolution = 'cli-default-unresolved';
  assert.equal(failed(compareQualityGate(a, b), 'model_cohort'), 'failed');
});
test('HTML and JUnit escape input text and evidence; standalone report forbids scripts/network', async () => {
  const [a, b] = await fixture(); b.experiment.id = '</pre><script>alert("x")</script>'; b.metadata.evaluator.version = '<img src=x onerror=alert(1)>';
  const report = compareQualityGate(a, b); report.criteria[0].messages.push('untrusted <script>alert("x")</script> & "quote"');
  const html = qualityGateHTML(report); const junit = qualityGateJUnit(report);
  assert.equal(html.includes('<script>'), false); assert.match(html, /&lt;script&gt;/); assert.match(html, /default-src 'none'/);
  assert.equal(junit.includes('<script>'), false); assert.match(junit, /&quot;quote&quot;/); assert.match(junit, /<skipped/);
});
test('CLI emits JSON, standalone HTML and JUnit and exits nonzero on a required-live synthetic gate', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-gate-cli-'));
  const success = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/quality-gate.ts', '--synthetic-fixture', '--out', dir], { encoding: 'utf8' });
  assert.equal(success.status, 0, success.stderr); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).label, 'synthetic');
  for (const file of ['report.json', 'report.html', 'junit.xml']) assert.ok(fs.statSync(path.join(dir, file)).size > 0);
  const failure = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/quality-gate.ts', '--baseline', path.join(dir, 'baseline.synthetic.json'), '--candidate', path.join(dir, 'candidate.synthetic.json'), '--require-live', '--out', path.join(dir, 'failed')], { encoding: 'utf8' });
  assert.equal(failure.status, 1); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'failed/report.json'), 'utf8')).passed, false);
});
