import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentManager } from './agent-manager.js';
import type { StudioService } from './studio-service.js';
import type { LabJson } from '../src/observability/lab-types.js';
import { independentArtifact, studioLabDependencies } from './studio-lab-bridge.js';
import { labHash } from './quality-lab.js';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-bridge-'));
  const teams: Record<string, unknown>[] = [];
  const calls: { system: string; input: any; options: any }[] = [];
  const agents = { ensureTeam(_id: string, _name: string, configs: Record<string, unknown>) { teams.push(configs); }, executeJson: async (system: string, input: unknown, options: unknown) => {
    calls.push({ system, input, options });
    return system.includes('独立质量评估员') ? { scores: [{ rubricId: 'clarity', score: 0.5, evidence: 'Specific words in the frozen artifact', confidence: 0.8 }] } : { script: 'An actual generated revision', screenNotes: '', verification: 'unchecked' };
  } } as unknown as AgentManager;
  const data = { sourceProjectId: 'source-project', contract: 'revision', capturedAt: '2026-10-30T00:00:00Z', prompts: { writing: 'FROZEN_WRITING_BASE' }, policies: { 'writing.prompt': { component: 'writing.prompt', instructions: 'FROZEN_WRITING_STRATEGY' }, 'memory.retrieval': { component: 'memory.retrieval', instructions: 'description', parameters: { memoryLimit: 1, referenceLimit: 1 } } }, activeVersions: { 'writing.prompt': 'verified-version' }, configs: { writer: { runtime: 'pi', model: 'captured-model', provider: '' }, motion: { runtime: 'codex', model: 'captured-model', provider: '' } }, context: { settings: { audience: 'technical', scenario: 'tutorial' }, research: { sources: [{ title: 'source', location: '/actual-source', notes: 'source evidence' }] }, coreViewpoint: { text: 'confirmed point' }, currentDraft: { id: 'draft-id', title: 'selected', script: 'previous draft', verification: 'self-rated perfect' }, memoryPool: [{ id: 'memory-rule', status: 'confirmed', audience: 'all', scenario: 'all' }], referencePool: [{ id: 'reference-id', text: 'reference evidence' }], review: { verdict: 'perfect' }, feedback: ['current explicit requirement'] } };
  const dependencies = studioLabDependencies({ studio: {} as StudioService, agents, dir, baseUrl: () => 'http://localhost:5177' });
  const snapshot = { id: 'snapshot', hash: labHash(data), capturedAt: data.capturedAt, data: data as unknown as LabJson };
  const namespace = path.join(dir, 'runs', 'experiment', 'trial');
  fs.mkdirSync(namespace, { recursive: true });
  return { dir, data, calls, teams, dependencies, snapshot, namespace };
}

test('bridge uses frozen prompts and other component policies; only target candidate replaces its frozen component', async () => {
  const item = setup(); const signal = new AbortController().signal;
  const result = await item.dependencies.execute!({ taskType: 'writing', input: item.snapshot, arm: 'combined', signal, namespace: item.namespace, trialId: 'trial', experimentId: 'experiment', learning: false });
  assert.match(item.calls[0].system, /FROZEN_WRITING_BASE/); assert.match(item.calls[0].system, /FROZEN_WRITING_STRATEGY/); assert.equal(item.calls[0].input.writingMemory.rules.length, 1); assert.equal(item.calls[0].options.agent.fresh, true);
  assert.equal(result.execution?.promptResolution, 'frozen'); assert.equal(result.execution?.modelResolution, 'explicit');
  await item.dependencies.execute!({ taskType: 'writing', input: item.snapshot, arm: 'combined', candidate: { component: 'writing.prompt', instructions: 'CANDIDATE_STRATEGY' }, signal, namespace: item.namespace, trialId: 'trial', experimentId: 'experiment', learning: false });
  assert.match(item.calls[1].system, /CANDIDATE_STRATEGY/); assert.doesNotMatch(item.calls[1].system, /FROZEN_WRITING_STRATEGY/); assert.equal(item.calls[1].input.writingMemory.rules.length, 1);
});

test('independent judge receives source requirements and artifact without author or business-review self-ratings', async () => {
  const item = setup(); const output = { script: 'actual content', verification: 'perfect', review: { verdict: 'pass', evidence: { frames: [] } }, checks: [{ pass: true }], status: 'passed' };
  const scores = await item.dependencies.judge!({ taskType: 'writing', input: item.snapshot, output, rubrics: [{ id: 'clarity', description: 'clear organization' }], signal: new AbortController().signal, namespace: path.join(item.namespace, 'judge') });
  assert.equal(Array.isArray(scores), false); assert.equal(!Array.isArray(scores) && scores.cost?.modelCalls, 1); const payload = item.calls[0].input; assert.equal('review' in payload.output, false); assert.equal('verification' in payload.output, false); assert.equal('review' in payload.requirements, false); assert.equal('verification' in payload.requirements.currentDraft, false);
  assert.equal(payload.output.script, 'actual content'); assert.equal(item.calls[0].options.agent.fresh, true); assert.deepEqual(independentArtifact(output), { script: 'actual content' });
});

test('independent visual judge rejects cross-trial frames and frozen asset tampering before model execution', async () => {
  const item = setup(); const other = path.join(item.dir, 'runs', 'other-trial'); fs.mkdirSync(other, { recursive: true }); const frame = path.join(other, 'frame.png'); fs.writeFileSync(frame, 'not-an-image');
  await assert.rejects(() => item.dependencies.judge!({ taskType: 'motion', input: item.snapshot, output: { review: { evidence: { frames: [{ id: 'frame', at: 1, path: frame }] } } }, rubrics: [{ id: 'visual', description: '画面' }], signal: new AbortController().signal, namespace: path.join(item.namespace, 'judge') }), /本次隔离实验/);
  const media = path.join(item.dir, 'media'); fs.mkdirSync(media); const asset = path.join(media, 'audio.wav'); fs.writeFileSync(asset, 'tampered');
  item.snapshot.data = { ...item.data, assets: [{ path: asset, sha256: 'original-hash' }] } as unknown as LabJson;
  await assert.rejects(() => item.dependencies.execute!({ taskType: 'writing', input: item.snapshot, arm: 'combined', signal: new AbortController().signal, namespace: item.namespace, trialId: 'trial', experimentId: 'experiment', learning: false }), /指纹不匹配/); assert.equal(item.calls.length, 0);
});

test('isolated execution refuses a symlinked run directory before opening model tools', async () => {
  const item = setup(); const outside = path.join(item.dir, 'outside'); fs.mkdirSync(outside); const linked = path.join(item.dir, 'runs', 'escape'); fs.symlinkSync(outside, linked);
  await assert.rejects(() => item.dependencies.execute!({ taskType: 'writing', input: item.snapshot, arm: 'combined', signal: new AbortController().signal, namespace: path.join(linked, 'trial'), trialId: 'trial', experimentId: 'experiment', learning: false }), /链接跳转/);
  assert.equal(item.calls.length, 0); assert.equal(fs.existsSync(path.join(outside, 'trial')), false);
});


test('captured reviewer/dispatcher models are retained and proposal call usage remains explicitly known', async () => {
  const item = setup();
  Object.assign(item.data.configs, { reviewer: { runtime: 'codex', model: 'captured-reviewer', provider: '' }, dispatcher: { runtime: 'pi', model: 'captured-dispatcher', provider: '' } });
  await item.dependencies.execute!({ taskType: 'writing', input: item.snapshot, arm: 'combined', signal: new AbortController().signal, namespace: item.namespace, trialId: 'trial', experimentId: 'experiment', learning: false });
  assert.equal((item.teams[0].reviewer as { model: string }).model, 'captured-reviewer'); assert.equal((item.teams[0].dispatcher as { model: string }).model, 'captured-dispatcher');
  const proposal = await item.dependencies.propose!({ component: 'writing.prompt', round: 1, failures: [{ sampleId: 'dev-sample', input: item.snapshot.data, rules: [], judge: [] }], signal: new AbortController().signal, namespace: path.join(item.dir, 'runs', 'proposal') });
  assert.equal(proposal.cost?.modelCalls, 1); assert.equal(proposal.cost?.costUsd, undefined); assert.equal(proposal.cost?.inputTokens, undefined);
});
