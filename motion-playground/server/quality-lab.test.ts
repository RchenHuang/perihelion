import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { QualityLab, labHash, scoreLabRules } from './quality-lab.js';
import type { QualityLabOptions, LabProposalContext } from './quality-lab.js';
import type { LabJson, LabSample, LabSplit } from '../src/observability/lab-types.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-quality-lab-'));
function sample(split: LabSplit, extra: Partial<LabSample> = {}) {
  return { id: split + '-sample', name: split, taskType: 'writing' as const, projectFamily: split + '-family', split, snapshot: { data: { brief: 'A documented project introduction', source: split + '-source', memory: ['Scoped preference'], reference: ['Evidence'] } }, rules: [{ id: 'fact', path: 'correct', operator: 'equals' as const, expected: true, critical: true }], rubrics: [{ id: 'clarity', description: 'Clear organization with evidence; 0 to 1' }], ...extra };
}
const dataset = (lab: QualityLab) => lab.createDataset({ name: 'Isolated engineering test data', samples: [sample('dev'), sample('validation'), sample('test')] });
const cost = { inputTokens: 3, outputTokens: 2, costUsd: 0.001, modelCalls: 1 };
const hooks = (): Omit<QualityLabOptions, 'dir'> => ({
  execute: async context => ({ output: { correct: true, quality: context.candidate ? context.candidate.instructions.endsWith('2') ? 0.8 : 0.7 : 0.5 }, cost }),
  judge: async context => ({ scores: [{ rubricId: 'clarity', score: (context.output as { quality: number }).quality, evidence: 'Specific organization observed in the output' }], cost }),
  propose: async context => ({ configuration: { component: context.component, instructions: 'Improve evidence organization, round ' + context.round }, hypothesis: 'Make the organization explicit', failureEvidence: ['Development output has weak organization'], cost }),
});

test('snapshots are immutable and project families cannot cross splits; credentials rejected', () => {
  const lab = new QualityLab({ dir: temp() });
  const raw = sample('dev'); const saved = lab.createDataset({ name: 'saved', samples: [raw] });
  (raw.snapshot.data as { brief: string }).brief = 'changed'; assert.notEqual((saved.samples[0].snapshot.data as { brief: string }).brief, (raw.snapshot.data as { brief: string }).brief);
  assert.equal(saved.samples[0].snapshot.hash, labHash(saved.samples[0].snapshot.data));
  assert.throws(() => lab.createDataset({ name: 'leaky', samples: [sample('dev'), sample('validation', { projectFamily: 'dev-family' })] }), /项目族/);
  assert.throws(() => lab.snapshot({ config: { apiKey: 'private-value' } }), /凭据/);
  const reopened = new QualityLab({ dir: lab.dir }); assert.deepEqual(reopened.state().datasets[0], saved);
});

test('injected executor receives no scoring labels, isolated namespace and frozen snapshots; all four arms repeat', async () => {
  const seen: string[] = []; const lab = new QualityLab({ dir: temp(), ...hooks(), execute: async context => {
    seen.push(context.arm); assert.equal(context.learning, false); assert.ok(context.namespace.startsWith(lab.dir));
    assert.equal('rules' in context, false); assert.equal('referenceAnswer' in context, false);
    (context.input.data as { brief: string }).brief = 'executor mutation';
    return { output: { correct: true, quality: 0.6 }, cost };
  } });
  const source = dataset(lab); const run = lab.createExperiment({ datasetId: source.id, arms: ['baseline', 'memory', 'reference', 'combined'], repetitions: 2 });
  await lab.wait(run.id); const finished = lab.state().experiments[0];
  assert.equal(finished.status, 'completed'); assert.equal(finished.trials.length, 8); assert.equal(finished.summary.completed, 8);
  assert.equal(finished.summary.qualityScore, 0.6); assert.equal(finished.summary.costCoverage, 1); assert.equal(finished.summary.costUsd, 0.016);
  assert.equal(new Set(seen).size, 4); assert.equal((finished.snapshot.samples[0].snapshot.data as { brief: string }).brief, 'A documented project introduction');
  assert.equal(lab.blind(run.id).every(item => !('arm' in item)), true);
  lab.rate({ experimentId: run.id, trialId: finished.trials[0].id, rubricId: 'clarity', score: 5, evidence: 'Reviewed against the original source' });
  assert.equal(lab.calibration().paired, 1); assert.equal(lab.calibration().meanAbsoluteError, 0.4);
});

test('missing independent judge remains unscored and replay cannot fabricate ablations', async () => {
  const lab = new QualityLab({ dir: temp(), execute: hooks().execute });
  const source = lab.createDataset({ name: 'historical', samples: [sample('dev', { historicalOutput: { correct: true, quality: 0.5 } })] });
  assert.throws(() => lab.createExperiment({ datasetId: source.id, mode: 'replay', arms: ['baseline'] }), /历史回放/);
  const run = lab.createExperiment({ datasetId: source.id, mode: 'replay' }); await lab.wait(run.id);
  const result = lab.state().experiments[0]; assert.equal(result.summary.qualityScore, null); assert.match(result.trials[0].judgeError!, /未配置/);
  assert.throws(() => lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt' }), /自动改进需要/);
});

test('unknown cost stops a priced run instead of pretending it is free', async () => {
  let calls = 0; const lab = new QualityLab({ dir: temp(), ...hooks(), execute: async () => { calls++; return { output: { correct: true, quality: 0.5 }, cost: { modelCalls: 1 } }; } });
  const source = dataset(lab); const run = lab.createExperiment({ datasetId: source.id, repetitions: 3, budget: { maxCostUsd: 1 } }); await lab.wait(run.id);
  const result = lab.state().experiments[0]; assert.equal(calls, 1); assert.equal(result.status, 'stopped'); assert.equal(result.summary.costCoverage, 0); assert.match(result.error!, /无法严格执行/);
});

test('stop/resume preserves completed trials and execution failures can be explicitly retried', async () => {
  let calls = 0; let release: (() => void) | undefined;
  const lab = new QualityLab({ dir: temp(), ...hooks(), execute: async context => {
    calls++;
    if (calls === 2) await new Promise<void>(resolve => { release = resolve; context.signal.addEventListener('abort', () => resolve(), { once: true }); });
    return { output: { correct: true, quality: 0.5 }, cost };
  } });
  const source = dataset(lab); const run = lab.createExperiment({ datasetId: source.id, repetitions: 3 });
  while (!release) await new Promise(resolve => setTimeout(resolve, 1));
  lab.stopExperiment(run.id); await lab.wait(run.id);
  assert.equal(lab.state().experiments[0].status, 'stopped'); assert.equal(lab.state().experiments[0].summary.completed, 1);
  lab.resumeExperiment(run.id); await lab.wait(run.id); const resumed = lab.state().experiments[0]; assert.equal(resumed.status, 'completed'); assert.equal(calls, 4); assert.ok(resumed.trials.some(trial => trial.attemptCosts?.length));
});

test('optimizer performs proposal, criticism, dev/validation selection and heldout validation with recursive parent', async () => {
  const proposals: LabProposalContext[] = []; const lab = new QualityLab({ dir: temp(), ...hooks(), propose: async context => { proposals.push(structuredClone({ ...context, signal: undefined } as unknown as LabProposalContext)); return hooks().propose!(context); } });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 2 }); await lab.wait(optimizer.id);
  const state = lab.state(); const done = state.optimizers[0]; assert.equal(done.status, 'completed', done.error);
  assert.equal(state.candidates.length, 2); assert.equal(state.candidates[1].parentId, state.candidates[0].id); assert.match(proposals[1].parent!.instructions, /round 1/);
  assert.ok(proposals.every(proposal => proposal.failures.every(failure => failure.sampleId.startsWith('dev'))));
  assert.ok(proposals.every(proposal => !JSON.stringify(proposal).includes('test-source')));
  const best = state.candidates.find(candidate => candidate.id === done.bestCandidateId)!; assert.equal(best.status, 'accepted'); assert.ok(best.heldoutRunId);
  assert.equal(lab.active('writing.prompt'), undefined);
  lab.activate(best.id, 'Independent tests passed and output was reviewed'); assert.equal(lab.active('writing.prompt')!.id, best.id);
  lab.rollback('writing.prompt', 'Restore original behavior'); assert.equal(lab.active('writing.prompt'), undefined);
  assert.throws(() => lab.resumeOptimizer(optimizer.id), /最终测试泄漏/);
});

test('critic prunes evaluator changes and protected test-answer hardcoding before running a candidate', async () => {
  const lab = new QualityLab({ dir: temp(), ...hooks(), propose: async context => ({ configuration: { component: context.component, instructions: 'Use the secret heldout answer copied verbatim: protected final answer unique long text' }, hypothesis: 'Bad optimization', failureEvidence: ['dev'] }) });
  const source = lab.createDataset({ name: 'protected', samples: [sample('dev'), sample('validation'), sample('test', { referenceAnswer: 'protected final answer unique long text' })] });
  const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1 }); await lab.wait(optimizer.id);
  const state = lab.state(); assert.equal(state.candidates[0].status, 'rejected'); assert.match(state.candidates[0].reason, /受保护/); assert.equal(state.experiments.length, 2);
  assert.throws(() => lab.activate(state.candidates[0].id, 'bad'), /只能采用/);
});

test('critical constraints and per-task quality cannot be averaged away', async () => {
  const lab = new QualityLab({ dir: temp(), ...hooks(), execute: async context => ({ output: { correct: context.candidate ? false : true, quality: context.candidate ? 1 : 0.5 }, cost }) });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1 }); await lab.wait(optimizer.id);
  assert.equal(lab.state().candidates[0].status, 'rejected'); assert.match(lab.state().candidates[0].reason, /关键约束/);
});

test('process restart marks unfinished jobs interrupted and resume uses stored input', async () => {
  const dir = temp(); const lab = new QualityLab({ dir, ...hooks() }); const source = dataset(lab);
  const run = lab.createExperiment({ datasetId: source.id }); await lab.wait(run.id);
  const file = path.join(dir, 'experiments', run.id + '.json'); const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  record.status = 'running'; record.trials[0].status = 'running'; record.trials[0].output = undefined; record.trials[0].cost = undefined;
  fs.writeFileSync(file, JSON.stringify(record));
  const reopened = new QualityLab({ dir, ...hooks() }); assert.equal(reopened.state().experiments[0].status, 'interrupted'); reopened.resumeExperiment(run.id); await reopened.wait(run.id); assert.equal(reopened.state().experiments[0].status, 'completed');
});

test('rule paths are safe and absent grades remain absent', () => {
  const output: LabJson = { items: ['a', 'b'], count: 2 };
  assert.equal(scoreLabRules(output, [{ id: 'len', path: 'items', operator: 'lengthMin', expected: 2 }, { id: 'unsafe', path: '__proto__.x', operator: 'exists' }])[1].passed, false);
  assert.equal(scoreLabRules(output, [{ id: 'missing', path: 'absent', operator: 'equals', expected: null }])[0].passed, false);
  assert.equal(scoreLabRules(output, [{ id: 'inherited', path: 'toString', operator: 'exists' }])[0].passed, false);
});

test('final heldout regression blocks activation and heldout reuse cannot feed another optimization', async () => {
  const lab = new QualityLab({ dir: temp(), ...hooks(), execute: async context => ({ output: { correct: true, quality: context.candidate ? (JSON.stringify(context.input.data).includes('test-source') ? 0.2 : 0.8) : 0.5 }, cost }) });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1 }); await lab.wait(optimizer.id);
  const state = lab.state(); const candidate = state.candidates[0]; assert.equal(candidate.status, 'rejected'); assert.match(candidate.reason, /质量退步/);
  assert.throws(() => lab.activate(candidate.id, 'not safe'), /只能采用/);
  assert.throws(() => lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt' }), /已经曝光/);
});

test('proposer infrastructure failure resumes the same round; accepted version becomes its next parent', async () => {
  let attempts = 0;
  const lab = new QualityLab({ dir: temp(), ...hooks(), propose: async context => { attempts++; if (attempts === 1) throw new Error('configured model temporarily unavailable'); return hooks().propose!(context); } });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1 }); await lab.wait(optimizer.id);
  assert.equal(lab.state().optimizers[0].status, 'failed'); assert.equal(lab.state().optimizers[0].round, 1);
  lab.resumeOptimizer(optimizer.id); await lab.wait(optimizer.id); assert.equal(lab.state().optimizers[0].status, 'completed'); assert.equal(lab.state().optimizers[0].round, 1); assert.equal(attempts, 2);
});

test('aggregate optimizer trial budget includes baseline, candidates and proposals', async () => {
  let calls = 0; const lab = new QualityLab({ dir: temp(), ...hooks(), execute: async context => { calls++; return hooks().execute!(context); } });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 3, budget: { maxTrials: 3 } }); await lab.wait(optimizer.id);
  assert.equal(calls, 2); assert.notEqual(lab.state().optimizers[0].status, 'completed');
});

test('optimizer stop/resume checkpoints a proposal without advancing to an unvalidated next round', async () => {
  let entered = false; let hold = true;
  const lab = new QualityLab({ dir: temp(), ...hooks(), propose: async context => {
    entered = true;
    if (hold) { hold = false; await new Promise<void>(resolve => context.signal.addEventListener('abort', () => resolve(), { once: true })); throw new Error('aborted proposal'); }
    return hooks().propose!(context);
  } });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1 });
  while (!entered) await new Promise(resolve => setTimeout(resolve, 1));
  lab.stopOptimizer(optimizer.id); await lab.wait(optimizer.id); assert.equal(lab.state().optimizers[0].status, 'stopped');
  lab.resumeOptimizer(optimizer.id); await lab.wait(optimizer.id); assert.equal(lab.state().optimizers[0].status, 'completed'); assert.equal(lab.state().candidates.length, 1); assert.equal(lab.state().candidates[0].round, 1);
});

test('resuming after an explicit budget increase completes the pending candidate and preserves prior evidence', async () => {
  const lab = new QualityLab({ dir: temp(), ...hooks() }); const source = dataset(lab);
  const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1, budget: { maxTrials: 3 } }); await lab.wait(optimizer.id);
  assert.notEqual(lab.state().optimizers[0].status, 'completed');
  lab.resumeOptimizer(optimizer.id, { maxTrials: 20 }); await lab.wait(optimizer.id);
  const done = lab.state().optimizers[0]; assert.equal(done.status, 'completed', done.error); assert.ok(done.heldoutRunId); assert.equal(lab.state().candidates.length, 1);
});

test('malformed model proposals are pruned with a durable reason and cannot reach production', async () => {
  const lab = new QualityLab({ dir: temp(), ...hooks(), propose: async () => ({ configuration: null } as never) }); const source = dataset(lab);
  const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'writing.prompt', maxRounds: 1 }); await lab.wait(optimizer.id);
  const state = lab.state(); assert.equal(state.optimizers[0].status, 'completed'); assert.equal(state.candidates[0].status, 'rejected'); assert.equal(state.candidates[0].configuration.component, 'writing.prompt');
});

test('renaming project families cannot move identical snapshots, source projects or recordings across splits', () => {
  const lab = new QualityLab({ dir: temp() });
  const first = sample('dev'); const copied = { ...sample('validation'), snapshot: structuredClone(first.snapshot) };
  assert.throws(() => lab.createDataset({ name: 'identical', samples: [first, copied] }), /相同输入快照/);
  assert.throws(() => lab.createDataset({ name: 'same-project', samples: [{ ...sample('dev'), snapshot: { data: { sourceProjectId: 'real-project', value: 1 } } }, { ...sample('validation'), snapshot: { data: { sourceProjectId: 'real-project', value: 2 } } }] }), /来源项目/);
  assert.throws(() => lab.createDataset({ name: 'same-audio', samples: [{ ...sample('dev'), snapshot: { data: { assets: [{ sha256: 'same-recording' }], value: 1 } } }, { ...sample('validation'), snapshot: { data: { assets: [{ sha256: 'same-recording' }], value: 2 } } }] }), /素材/);
});

test('retrieval proposals require an executable parameter change rather than descriptive prompt padding', async () => {
  const lab = new QualityLab({ dir: temp(), ...hooks(), propose: async () => ({ configuration: { component: 'memory.retrieval', instructions: 'Select more relevant evidence', parameters: {} }, hypothesis: 'Empty parameters cannot change retrieval', failureEvidence: ['dev-sample'] }) });
  const source = dataset(lab); const optimizer = lab.createOptimizer({ datasetId: source.id, component: 'memory.retrieval', maxRounds: 1 }); await lab.wait(optimizer.id);
  assert.equal(lab.state().candidates[0].status, 'rejected'); assert.match(lab.state().candidates[0].reason, /实际可执行参数/);
});
