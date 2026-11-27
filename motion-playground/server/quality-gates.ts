import { createHash } from 'node:crypto';
import type { LabDataset, LabExperiment, LabJson, LabSample, LabTrial } from '../src/observability/lab-types.js';
import type { QualityGateCoverage, QualityGateExport, QualityGateMetadata, QualityGatePolicy, QualityGateReport } from '../src/observability/platform-runner-types.js';
import { labHash, scoreLabRules } from './quality-lab.js';
export type { QualityGateExport, QualityGateMetadata, QualityGatePolicy, QualityGateReport, QualityGateCriterion, QualityGateCoverage } from '../src/observability/platform-runner-types.js';
const isHash = (value: unknown) => typeof value === 'string' && /^[a-f\d]{64}$/i.test(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const key = (trial: Pick<LabTrial, 'sampleId' | 'arm' | 'repetition'>) => JSON.stringify([trial.sampleId, trial.arm, trial.repetition]);
const escape = (value: unknown) => String(value).replace(/[&<>"']/g, value => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[value]!);
export const gateRubricHash = (dataset: LabDataset) => labHash(dataset.samples.map(sample => ({ id: sample.id, rules: sample.rules, rubrics: sample.rubrics })));
export function createGateExport(experiment: LabExperiment, metadata: QualityGateMetadata, label: QualityGateExport['label']): QualityGateExport {
  return structuredClone({ schemaVersion: 1, label, experiment, metadata });
}
function coverage(trials: LabTrial[], type: 'cost' | 'tokens'): QualityGateCoverage {
  const entries = trials.flatMap(trial => [...(trial.attemptCosts ?? []), ...(trial.cost ? [trial.cost] : [undefined])]);
  const values = entries.flatMap(cost => type === 'cost' ? finite(cost?.costUsd) && cost.costUsd >= 0 ? [cost.costUsd] : [] : finite(cost?.inputTokens) && cost.inputTokens >= 0 && finite(cost?.outputTokens) && cost.outputTokens >= 0 ? [cost.inputTokens + cost.outputTokens] : []);
  const knownTotal = values.reduce((sum, value) => sum + value, 0);
  return { known: values.length, total: entries.length, coverage: entries.length ? values.length / entries.length : 0, knownTotal, completeTotal: entries.length && entries.length === values.length ? knownTotal : null };
}
function expectedKeys(run: LabExperiment): string[] {
  return run.snapshot.samples.filter(sample => sample.split === run.split).flatMap(sample => run.arms.flatMap(arm => Array.from({ length: run.repetitions }, (_, repetition) => key({ sampleId: sample.id, arm, repetition }))));
}
function validScore(trial: LabTrial, rubricId: string) {
  const values = trial.judge?.filter(score => score.rubricId === rubricId) ?? [];
  return values.length === 1 && finite(values[0].score) && values[0].score >= 0 && values[0].score <= 1 && typeof values[0].evidence === 'string' && values[0].evidence.trim() ? values[0] : undefined;
}
function modelIdentity(execution: Record<string, LabJson> | undefined): string | undefined {
  if (!execution) return undefined;
  const model = (value: LabJson) => value && typeof value === 'object' && !Array.isArray(value) && text(value.model) ? JSON.stringify([typeof value.provider === 'string' ? value.provider : '', value.model]) : undefined;
  const observed = Array.isArray(execution.observedModels) ? execution.observedModels.map(model) : [];
  if (observed.length && observed.every(Boolean)) return labHash([...new Set(observed)].sort());
  if (execution.modelResolution === 'cli-default-unresolved') return undefined;
  const config = execution.modelConfig;
  const configs = config && typeof config === 'object' && !Array.isArray(config) ? text(config.model) ? [config] : Object.values(config) : [];
  const explicit = configs.map(model);
  return explicit.length && explicit.every(Boolean) ? labHash([...new Set(explicit)].sort()) : undefined;
}

/** Fail closed on missing provenance/results. Rules are recomputed independently of the stored reviewer verdict. */
export function compareQualityGate(baseline: QualityGateExport, candidate: QualityGateExport, inputPolicy: QualityGatePolicy = {}): QualityGateReport {
  const policy: Required<QualityGatePolicy> = { minPairs: 1, minJudgeCoverage: 1, minCostCoverage: 0, minTokenCoverage: 0, maxQualityDrop: 0, maxMeanDurationRatio: 1.25, minimumScores: {}, requireLive: false, ...inputPolicy };
  if (!Number.isInteger(policy.minPairs) || policy.minPairs < 1 || policy.minPairs > 100_000) throw new Error('minPairs must be a positive integer');
  for (const threshold of [policy.minJudgeCoverage, policy.minCostCoverage, policy.minTokenCoverage, policy.maxQualityDrop, ...Object.values(policy.minimumScores)]) if (!finite(threshold) || threshold < 0 || threshold > 1) throw new Error('Coverage and score thresholds must be in [0,1]');
  if (!finite(policy.maxMeanDurationRatio) || policy.maxMeanDurationRatio <= 0) throw new Error('Timing ratio must be positive');
  if (!baseline?.experiment?.snapshot?.samples || !candidate?.experiment?.snapshot?.samples) throw new Error('Expected versioned Lab experiment exports');
  const a = baseline.experiment; const b = candidate.experiment;
  const report: QualityGateReport = {
    schemaVersion: 1, id: createHash('sha256').update(JSON.stringify([a.id, b.id, policy])).digest('hex').slice(0, 20), createdAt: new Date().toISOString(), passed: false,
    label: candidate.label, baselineId: a.id, candidateId: b.id, datasetHash: b.datasetHash, policy, criteria: [],
    metrics: { pairs: 0, criticalFailures: { baseline: 0, candidate: 0 }, dimensions: [], timing: { baselineMeanMs: null, candidateMeanMs: null, ratio: null }, costs: { baseline: coverage(a.trials, 'cost'), candidate: coverage(b.trials, 'cost') }, tokens: { baseline: coverage(a.trials, 'tokens'), candidate: coverage(b.trials, 'tokens') }, humanRatings: { baseline: a.ratings?.filter(rating => rating.outputHash === a.trials.find(trial => trial.id === rating.trialId)?.outputHash).length ?? 0, candidate: b.ratings?.filter(rating => rating.outputHash === b.trials.find(trial => trial.id === rating.trialId)?.outputHash).length ?? 0 } },
    notes: ['All paired samples/arms/repetitions are compared; hard failures and every quality dimension have independent gates.', 'Unknown cost/token values remain unknown. Human preferences are reported separately and do not replace independent judging.', candidate.label === 'live' ? 'Live model results; provenance and coverage remain required.' : 'Synthetic or historical replay validates engineering only; it is not evidence of model quality improvement.'],
  };
  const criterion = (id: string, name: string, dependsOn: string[], evaluate: () => string[]) => {
    const blocked = dependsOn.filter(dependency => report.criteria.find(item => item.id === dependency)?.status !== 'passed');
    const messages = blocked.length ? ['Blocked by: ' + blocked.join(', ')] : evaluate();
    report.criteria.push({ id, name, dependsOn, status: blocked.length ? 'blocked' : messages.length ? 'failed' : 'passed', messages });
  };
  criterion('provenance', 'Version and evaluator provenance', [], () => {
    const errors: string[] = [];
    for (const [label, value] of [['baseline', baseline], ['candidate', candidate]] as const) {
      const metadata = value.metadata;
      if (value.schemaVersion !== 1) errors.push(`${label}: unsupported export schema`);
      if (!['synthetic', 'historical', 'live'].includes(value.label)) errors.push(`${label}: missing result label`);
      if (!metadata || !(/^[a-f\d]{40}([a-f\d]{24})?$/i.test(metadata.gitCommit ?? '') || metadata.gitCommit === 'local-uncommitted' && text(metadata.codeVersion) && isHash(metadata.codeVersion.replace(/^sha256:/, ''))) || !text(metadata.codeVersion)) errors.push(`${label}: missing Git commit/code version (local-uncommitted requires a source SHA-256)`);
      if (!text(metadata?.evaluator?.id) || !text(metadata?.evaluator?.version) || !isHash(metadata?.evaluator?.rubricHash)) errors.push(`${label}: missing evaluator identity/version/rubric hash`);
      if (!isHash(metadata?.cohort?.modelConfigHash) || !text(metadata?.cohort?.contextPolicy) || !text(metadata?.cohort?.seedPolicy)) errors.push(`${label}: missing controlled model/context/seed metadata`);
      if (value.label === 'live' && value.experiment.mode !== 'live' || value.label !== 'live' && value.experiment.mode !== 'replay') errors.push(`${label}: execution mode and evidence label disagree`);
      if (policy.requireLive && value.label !== 'live') errors.push(`${label}: this release requires live model evidence`);
      if (metadata?.evaluator?.rubricHash !== gateRubricHash(value.experiment.snapshot)) errors.push(`${label}: evaluator rubric hash does not match immutable rules/rubrics`);
    }
    if (baseline.label !== candidate.label) errors.push('Synthetic/historical/live evidence cannot be mixed');
    if (baseline.metadata && candidate.metadata) {
      if (labHash(baseline.metadata.evaluator) !== labHash(candidate.metadata.evaluator)) errors.push('Evaluator identity/version/rubric changed between runs');
      if (labHash(baseline.metadata.cohort) !== labHash(candidate.metadata.cohort)) errors.push('Model/context/seed cohort changed between runs');
      if ((baseline.metadata.datasetReleaseId ?? '') !== (candidate.metadata.datasetReleaseId ?? '')) errors.push('Dataset release versions differ');
    }
    return errors;
  });
  criterion('cohort', 'Immutable paired cohort', ['provenance'], () => {
    const errors: string[] = [];
    for (const [label, run] of [['baseline', a], ['candidate', b]] as const) {
      if (run.datasetHash !== run.snapshot.hash || labHash(run.snapshot.samples) !== run.datasetHash) errors.push(`${label}: dataset content/hash mismatch`);
      for (const sample of run.snapshot.samples) if (sample.snapshot.hash !== labHash(sample.snapshot.data)) errors.push(`${label}: input snapshot ${sample.id} content/hash mismatch`);
      if (!Number.isInteger(run.repetitions) || run.repetitions < 1 || run.repetitions > 20 || !run.arms.length || new Set(run.arms).size !== run.arms.length) errors.push(`${label}: invalid trial grid`);
    }
    if (a.datasetHash !== b.datasetHash || labHash(a.snapshot) !== labHash(b.snapshot)) errors.push('Runs must use the same immutable dataset snapshot');
    if (a.split !== b.split || a.repetitions !== b.repetitions || labHash([...a.arms].sort()) !== labHash([...b.arms].sort())) errors.push('Split, arms and repetitions must match');
    const expected = expectedKeys(a); const expectedSet = new Set(expected);
    if (expected.length < policy.minPairs) errors.push(`Expected ${expected.length} pairs, require ${policy.minPairs}`);
    for (const [label, run] of [['baseline', a], ['candidate', b]] as const) {
      const counts = new Map<string, number>(); for (const trial of run.trials) counts.set(key(trial), (counts.get(key(trial)) ?? 0) + 1);
      for (const trialKey of expected) if (counts.get(trialKey) !== 1) errors.push(`${label}: missing/duplicate required trial ${trialKey}`);
      for (const trialKey of counts.keys()) if (!expectedSet.has(trialKey)) errors.push(`${label}: unexpected trial ${trialKey}`);
    }
    report.metrics.pairs = expected.length; return errors;
  });
  criterion('execution', 'Completed output evidence', ['cohort'], () => {
    const errors: string[] = [];
    for (const [label, run] of [['baseline', a], ['candidate', b]] as const) {
      if (run.status !== 'completed') errors.push(`${label}: experiment is ${run.status}`);
      if (run.isolation.learning !== false) errors.push(`${label}: experimental learning must be disabled`);
      for (const trial of run.trials) {
        if (trial.status !== 'completed' || trial.output === undefined || trial.outputHash !== labHash(trial.output)) errors.push(`${label} ${key(trial)}: missing completed, hash-verified output`);
        if (candidate.label === 'live' && trial.execution?.mode !== 'live') errors.push(`${label} ${key(trial)}: missing live execution evidence`);
      }
    }
    return errors;
  });
  criterion('hard_constraints', 'Critical facts, authorization and required rule evidence', ['execution'], () => {
    const errors: string[] = [];
    for (const [label, run] of [['baseline', a], ['candidate', b]] as const) for (const trial of run.trials) {
      const sample = run.snapshot.samples.find(sample => sample.id === trial.sampleId)!;
      for (const actual of scoreLabRules(trial.output!, sample.rules)) {
        const stored = trial.rules?.filter(rule => rule.id === actual.id) ?? [];
        if (stored.length !== 1 || stored[0].critical !== actual.critical || stored[0].passed !== actual.passed) errors.push(`${label} ${key(trial)}: missing or inconsistent required rule ${actual.id}`);
        if (actual.critical && !actual.passed) { report.metrics.criticalFailures[label]++; errors.push(`${label} ${key(trial)}: critical rule ${actual.id} failed`); }
      }
    }
    return errors;
  });
  criterion('model_cohort', 'Observed generator and independent evaluator models', ['execution'], () => {
    if (candidate.label !== 'live') return [];
    const errors: string[] = []; const other = new Map(b.trials.map(trial => [key(trial), trial]));
    for (const trial of a.trials) {
      const paired = other.get(key(trial))!;
      for (const [kind, left, right] of [['generator', trial.execution, paired.execution], ['independent evaluator', trial.judgeExecution, paired.judgeExecution]] as const) {
        const baselineModel = modelIdentity(left); const candidateModel = modelIdentity(right);
        if (!baselineModel || !candidateModel) errors.push(`${key(trial)}: unresolved ${kind} model; freeze explicit configuration or record observed CLI-session models`);
        else if (baselineModel !== candidateModel) errors.push(`${key(trial)}: actual ${kind} models differ between paired runs`);
      }
    }
    return errors;
  });
  const dimensions = new Map<string, { sample: LabSample; baseline: LabTrial; candidate: LabTrial }[]>();
  if (report.criteria.find(item => item.id === 'execution')?.status === 'passed') {
    const other = new Map(b.trials.map(trial => [key(trial), trial]));
    for (const trial of a.trials) {
      const sample = a.snapshot.samples.find(sample => sample.id === trial.sampleId)!;
      for (const rubric of sample.rubrics) dimensions.set(rubric.id, [...(dimensions.get(rubric.id) ?? []), { sample, baseline: trial, candidate: other.get(key(trial))! }]);
    }
  }
  criterion('judge_coverage', 'Independent dimension scoring coverage', ['execution'], () => {
    const errors: string[] = [];
    if (!dimensions.size) errors.push('No independent quality rubric exists for this cohort');
    for (const [rubricId, pairs] of dimensions) {
      const judged = pairs.flatMap(pair => { const left = validScore(pair.baseline, rubricId); const right = validScore(pair.candidate, rubricId); return left && right ? [{ left: left.score, right: right.score }] : []; });
      const coverage = judged.length / pairs.length;
      report.metrics.dimensions.push({ rubricId, pairs: judged.length, coverage, baselineMean: mean(judged.map(pair => pair.left)), candidateMean: mean(judged.map(pair => pair.right)), meanDelta: mean(judged.map(pair => pair.right - pair.left)), worstDelta: judged.length ? Math.min(...judged.map(pair => pair.right - pair.left)) : null });
      if (!judged.length || coverage < policy.minJudgeCoverage) errors.push(`${rubricId}: paired independent scoring coverage ${coverage}, require ${policy.minJudgeCoverage}`);
    }
    for (const rubricId of Object.keys(policy.minimumScores)) if (!dimensions.has(rubricId)) errors.push(`${rubricId}: required quality dimension is missing`);
    return errors;
  });
  criterion('quality', 'Every paired quality dimension', ['hard_constraints', 'judge_coverage', 'model_cohort'], () => {
    const errors: string[] = [];
    for (const [rubricId, pairs] of dimensions) for (const pair of pairs) {
      const left = validScore(pair.baseline, rubricId); const right = validScore(pair.candidate, rubricId); if (!left || !right) continue;
      if (right.score + policy.maxQualityDrop + 1e-12 < left.score) errors.push(`${key(pair.candidate)} ${rubricId}: ${left.score} → ${right.score} exceeds allowed drop ${policy.maxQualityDrop}`);
      if (right.score < (policy.minimumScores[rubricId] ?? 0)) errors.push(`${key(pair.candidate)} ${rubricId}: below minimum ${policy.minimumScores[rubricId]}`);
    }
    return errors;
  });
  criterion('timing', 'Execution latency budget', ['execution'], () => {
    const errors: string[] = [];
    const durations = (run: LabExperiment) => run.trials.flatMap(trial => { const costs = [...(trial.attemptCosts ?? []), ...(trial.cost ? [trial.cost] : [])]; return trial.cost && costs.every(cost => finite(cost.durationMs) && cost.durationMs >= 0) ? [costs.reduce((sum, cost) => sum + cost.durationMs, 0)] : []; });
    const left = durations(a); const right = durations(b);
    if (left.length !== a.trials.length || right.length !== b.trials.length) errors.push('Missing duration evidence; unknown durations are not zero');
    const baselineMeanMs = mean(left); const candidateMeanMs = mean(right); const ratio = baselineMeanMs !== null && candidateMeanMs !== null ? baselineMeanMs === 0 ? candidateMeanMs === 0 ? 1 : null : candidateMeanMs / baselineMeanMs : null;
    report.metrics.timing = { baselineMeanMs, candidateMeanMs, ratio };
    if (ratio === null) errors.push('Duration ratio cannot be determined'); else if (ratio > policy.maxMeanDurationRatio) errors.push(`Duration ratio ${ratio} exceeds ${policy.maxMeanDurationRatio}`);
    return errors;
  });
  criterion('cost_coverage', 'Known financial cost coverage', ['execution'], () => (['baseline', 'candidate'] as const).filter(label => report.metrics.costs[label].coverage < policy.minCostCoverage).map(label => `${label}: known cost coverage ${report.metrics.costs[label].coverage}, require ${policy.minCostCoverage}`));
  criterion('token_coverage', 'Known token coverage', ['execution'], () => (['baseline', 'candidate'] as const).filter(label => report.metrics.tokens[label].coverage < policy.minTokenCoverage).map(label => `${label}: known token coverage ${report.metrics.tokens[label].coverage}, require ${policy.minTokenCoverage}`));
  report.passed = report.criteria.every(item => item.status === 'passed'); return report;
}

export function qualityGateJUnit(report: QualityGateReport): string {
  const failed = report.criteria.filter(item => item.status === 'failed').length; const blocked = report.criteria.filter(item => item.status === 'blocked').length;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites><testsuite name="Overlay quality gate (${escape(report.label)})" tests="${report.criteria.length}" failures="${failed}" skipped="${blocked}">${report.criteria.map(item => `<testcase classname="quality-gate" name="${escape(item.name)}">${item.status === 'failed' ? `<failure message="${escape(item.messages.join('; '))}">${escape(item.messages.join('\n'))}</failure>` : item.status === 'blocked' ? `<skipped message="${escape(item.messages.join('; '))}"/>` : ''}</testcase>`).join('')}</testsuite></testsuites>\n`;
}
export function qualityGateHTML(report: QualityGateReport): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Overlay quality gate</title><style>body{font:16px/1.6 system-ui;max-width:1100px;margin:48px auto;padding:0 24px;color:#202735;background:#f7f8fa}table{border-collapse:collapse;width:100%;background:white}th,td{border:1px solid #d9dde5;padding:12px;text-align:left;vertical-align:top}pre{white-space:pre-wrap;overflow-wrap:anywhere}.passed{color:#147748}.failed{color:#b22c34}.blocked{color:#735c18}small{color:#586275}</style><h1>Quality gate: ${report.passed ? 'PASS' : 'FAIL'}</h1><p>Evidence: <strong>${escape(report.label)}</strong> · ${escape(report.createdAt)}</p><p>Baseline ${escape(report.baselineId)} → candidate ${escape(report.candidateId)}</p><table><thead><tr><th>Criterion</th><th>Result</th><th>Evidence</th></tr></thead><tbody>${report.criteria.map(item => `<tr><td>${escape(item.name)}<br><small>Requires: ${escape(item.dependsOn.join(', ') || 'none')}</small></td><td class="${escape(item.status)}">${escape(item.status)}</td><td><pre>${escape(item.messages.join('\n') || 'All required evidence passed')}</pre></td></tr>`).join('')}</tbody></table><h2>Separate metrics</h2><pre>${escape(JSON.stringify(report.metrics, null, 2))}</pre><h2>Interpretation</h2><ul>${report.notes.map(note => `<li>${escape(note)}</li>`).join('')}</ul></html>\n`;
}
