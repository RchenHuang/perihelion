import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { LabActivation, LabArm, LabBudget, LabCandidate, LabCandidateConfig, LabCalibration, LabBlindItem, LabComponent, LabCost, LabDataset, LabExperiment, LabExperimentInput, LabHumanRating, LabJson, LabJudgeScore, LabOptimizeInput, LabOptimizer, LabProposal, LabRubric, LabRule, LabRuleResult, LabSample, LabSnapshot, LabSplit, LabState, LabSummary, LabTaskType, LabTrial } from '../src/observability/lab-types.js';

export interface LabExecutionContext {
  taskType: LabTaskType; input: LabSnapshot; arm: LabArm; candidate?: LabCandidateConfig; candidateId?: string;
  signal: AbortSignal; namespace: string; trialId: string; experimentId: string; learning: false;
}
export interface LabExecutionResult { output: LabJson; cost?: Partial<LabCost>; execution?: Record<string, LabJson> }
export interface LabJudgeContext { taskType: LabTaskType; input: LabSnapshot; output: LabJson; rubrics: LabRubric[]; referenceAnswer?: LabJson; signal: AbortSignal; namespace: string; experimentId?: string; trialId?: string }
export interface LabProposalContext {
  component: LabComponent; parent?: LabCandidateConfig; round: number;
  failures: { sampleId: string; input: LabJson; output?: LabJson; rules: LabRuleResult[]; judge: LabJudgeScore[]; error?: string }[];
  signal: AbortSignal; namespace: string;
}
export interface QualityLabOptions {
  dir: string;
  supportedComponents?: LabComponent[];
  execute?: (context: LabExecutionContext) => Promise<LabExecutionResult>;
  judge?: (context: LabJudgeContext) => Promise<LabJudgeScore[] | { scores: LabJudgeScore[]; cost?: Partial<LabCost>; execution?: Record<string, LabJson> }>;
  propose?: (context: LabProposalContext) => Promise<LabProposal>;
  capture?: (context: { projectId: string; taskType: LabTaskType }) => Promise<LabJson>;
  provenance?: (dataset: LabDataset) => import('../src/observability/platform-runner-types.js').QualityGateMetadata;
  datasetAccess?: (dataset: LabDataset) => void;
  activationGate?: (baseline: LabExperiment, candidate: LabExperiment) => void;
}
const TASKS: LabTaskType[] = ['writing', 'motion', 'review', 'dispatch'];
const ARMS: LabArm[] = ['baseline', 'memory', 'reference', 'combined'];
const SPLITS: LabSplit[] = ['dev', 'validation', 'test'];
const COMPONENTS: LabComponent[] = ['writing.prompt', 'motion.prompt', 'memory.retrieval', 'memory.extraction', 'workflow.review'];
const OPERATORS: LabRule['operator'][] = ['equals', 'contains', 'exists', 'min', 'max', 'lengthMin', 'lengthMax'];
const RUNNING = new Set(['running', 'queued', 'stopping']);
const clone = <T,>(value: T): T => structuredClone(value);
const now = () => new Date().toISOString();
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical((value as Record<string, unknown>)[key])).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}
export const labHash = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
function costsOf(trial: LabTrial): LabCost[] { return [...(trial.attemptCosts ?? []), ...(trial.cost ? [trial.cost] : [])]; }
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
function json(value: unknown): LabJson {
  assert(value !== undefined, '缺少可恢复的输入快照');
  const encoded = JSON.stringify(value);
  assert(encoded && encoded.length <= 12_000_000, '快照过大，请按任务拆分');
  const parsed = JSON.parse(encoded) as LabJson;
  function inspect(item: LabJson) {
    if (!item || typeof item !== 'object') return;
    for (const [key, child] of Object.entries(item)) {
      assert(!/^(api[_-]?key|access[_-]?token|refresh[_-]?token|password|authorization|secret|credentials?)$/i.test(key) || !child, '快照包含凭据字段，请先移除凭据');
      if (child && typeof child === 'object') inspect(child);
    }
  }
  inspect(parsed); return parsed;
}
function budget(value: Partial<LabBudget> = {}): LabBudget {
  const result = { maxTrials: 200, maxDurationMs: 1_800_000, ...value };
  assert(Number.isInteger(result.maxTrials) && result.maxTrials > 0 && result.maxTrials <= 10_000, '试验预算须为 1–10000 次');
  assert(Number.isFinite(result.maxDurationMs) && result.maxDurationMs >= 100 && result.maxDurationMs <= 86_400_000, '时长预算须为 100 毫秒至 24 小时');
  for (const key of ['maxCostUsd', 'maxTokens'] as const) assert(result[key] === undefined || Number.isFinite(result[key]) && result[key]! > 0, '费用和 token 预算必须为正数');
  return result;
}
function sourceIdentities(source: LabJson): string[] {
  const data = source && typeof source === 'object' && !Array.isArray(source) ? source as Record<string, LabJson> : {};
  const stable: LabJson = source && typeof source === 'object' && !Array.isArray(source) ? { ...data } : source;
  if (stable && typeof stable === 'object' && !Array.isArray(stable)) delete stable.capturedAt;
  const keys = ['snapshot:' + labHash(stable)];
  if (typeof data.sourceProjectId === 'string' && data.sourceProjectId) keys.push('project:' + data.sourceProjectId);
  // The first frozen asset is the source recording. Shared icons/templates are not task leakage.
  const asset = Array.isArray(data.assets) ? data.assets[0] : undefined;
  if (asset && typeof asset === 'object' && !Array.isArray(asset) && typeof asset.sha256 === 'string') keys.push('recording:' + asset.sha256);
  return keys;
}
function property(value: LabJson, field: string): LabJson | undefined {
  if (field === '' || field === '$') return value;
  return field.replace(/^\$\./, '').split('.').reduce<LabJson | undefined>((at, key) => {
    if (!at || typeof at !== 'object' || ['__proto__', 'constructor', 'prototype'].includes(key)) return undefined;
    return Object.hasOwn(at, key) ? (at as Record<string, LabJson>)[key] : undefined;
  }, value);
}
export function scoreLabRules(output: LabJson, rules: LabRule[]): LabRuleResult[] {
  return rules.map(rule => {
    const actual = property(output, rule.path); const expected = rule.expected;
    let passed = false;
    switch (rule.operator) {
      case 'equals': passed = actual !== undefined && canonical(actual) === canonical(expected); break;
      case 'exists': passed = actual !== undefined && actual !== null; if (expected === false) passed = !passed; break;
      case 'contains': passed = typeof actual === 'string' ? typeof expected === 'string' && actual.includes(expected) : Array.isArray(actual) && actual.some(item => canonical(item) === canonical(expected)); break;
      case 'min': passed = typeof actual === 'number' && typeof expected === 'number' && actual >= expected; break;
      case 'max': passed = typeof actual === 'number' && typeof expected === 'number' && actual <= expected; break;
      case 'lengthMin': passed = (typeof actual === 'string' || Array.isArray(actual)) && typeof expected === 'number' && actual.length >= expected; break;
      case 'lengthMax': passed = (typeof actual === 'string' || Array.isArray(actual)) && typeof expected === 'number' && actual.length <= expected; break;
    }
    return { id: rule.id, passed, critical: rule.critical !== false, actual, expected, message: `${rule.path || '$'} ${rule.operator}: ${passed ? '通过' : '未通过'}`, weight: rule.weight ?? 1 };
  });
}
export function summarizeLab(experiment: Pick<LabExperiment, 'trials' | 'ratings'>, samples: LabSample[] = []): LabSummary {
  const done = experiment.trials.filter(trial => trial.status === 'completed');
  const rules = done.flatMap(trial => trial.rules ?? []);
  const judged = done.filter(trial => trial.judge?.length);
  let quality = 0; let weights = 0;
  for (const trial of judged) for (const score of trial.judge ?? []) {
    const weight = samples.find(sample => sample.id === trial.sampleId)?.rubrics.find(rubric => rubric.id === score.rubricId)?.weight ?? 1;
    quality += score.score * weight; weights += weight;
  }
  return {
    completed: done.length, failed: experiment.trials.filter(trial => trial.status === 'failed').length,
    criticalFailures: rules.filter(rule => rule.critical && !rule.passed).length,
    hardPassRate: rules.length ? rules.filter(rule => rule.passed).reduce((sum, rule) => sum + rule.weight, 0) / rules.reduce((sum, rule) => sum + rule.weight, 0) : null,
    qualityScore: weights ? quality / weights : null,
    durationMs: experiment.trials.flatMap(costsOf).reduce((sum, cost) => sum + cost.durationMs, 0),
    costUsd: experiment.trials.flatMap(costsOf).reduce((sum, cost) => sum + (cost.costUsd ?? 0), 0),
    tokens: experiment.trials.flatMap(costsOf).reduce((sum, cost) => sum + (cost.inputTokens ?? 0) + (cost.outputTokens ?? 0), 0),
    judgeCoverage: done.length ? judged.length / done.length : 0, costCoverage: experiment.trials.flatMap(costsOf).length ? experiment.trials.flatMap(costsOf).filter(cost => cost.costUsd !== undefined).length / experiment.trials.flatMap(costsOf).length : 0, tokenCoverage: experiment.trials.flatMap(costsOf).length ? experiment.trials.flatMap(costsOf).filter(cost => cost.inputTokens !== undefined && cost.outputTokens !== undefined).length / experiment.trials.flatMap(costsOf).length : 0, humanRatings: experiment.ratings.filter(rating => rating.outputHash === experiment.trials.find(trial => trial.id === rating.trialId)?.outputHash).length,
  };
}

export class QualityLab {
  readonly dir: string;
  private readonly options: QualityLabOptions;
  private datasets = new Map<string, LabDataset>();
  private experiments = new Map<string, LabExperiment>();
  private optimizers = new Map<string, LabOptimizer>();
  private candidates = new Map<string, LabCandidate>();
  private activations: LabActivation[] = [];
  private running = new Map<string, AbortController>();
  private tasks = new Map<string, Promise<void>>();
  constructor(options: QualityLabOptions) {
    this.options = options; this.dir = path.resolve(options.dir);
    for (const name of ['datasets', 'experiments', 'optimizers', 'candidates', 'runs']) fs.mkdirSync(path.join(this.dir, name), { recursive: true, mode: 0o700 });
    this.datasets = this.readAll<LabDataset>('datasets'); this.experiments = this.readAll<LabExperiment>('experiments');
    this.optimizers = this.readAll<LabOptimizer>('optimizers'); this.candidates = this.readAll<LabCandidate>('candidates');
    const registry = path.join(this.dir, 'activations.json');
    if (fs.existsSync(registry)) this.activations = JSON.parse(fs.readFileSync(registry, 'utf8'));
    for (const experiment of this.experiments.values()) if (RUNNING.has(experiment.status)) {
      experiment.status = 'interrupted'; experiment.error = '上次运行被中断，可从已保存的试验恢复';
      for (const trial of experiment.trials) if (trial.status === 'running') trial.status = 'pending';
      this.persist('experiments', experiment);
    }
    for (const optimizer of this.optimizers.values()) if (RUNNING.has(optimizer.status)) {
      optimizer.status = 'interrupted'; optimizer.error = '上次改进被中断，可从已保存的轮次恢复'; this.persist('optimizers', optimizer);
    }
  }
  private readAll<T extends { id: string }>(folder: string): Map<string, T> {
    const result = new Map<string, T>();
    for (const name of fs.readdirSync(path.join(this.dir, folder)).filter(name => /^[\w-]+\.json$/.test(name))) {
      try { const record = JSON.parse(fs.readFileSync(path.join(this.dir, folder, name), 'utf8')) as T; result.set(record.id, record); }
      catch { throw new Error(`质量实验存档损坏：${folder}/${name}，请保留文件并检查`); }
    }
    return result;
  }
  private write(file: string, value: unknown) {
    const temp = file + '.' + randomUUID() + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 }); fs.renameSync(temp, file);
  }
  private persist(folder: string, record: { id: string }) { this.write(path.join(this.dir, folder, record.id + '.json'), record); }
  private get<T>(map: Map<string, T>, id: string, label: string): T { const value = map.get(id); assert(value, `${label}不存在`); return value; }
  snapshot(data: LabJson): LabSnapshot { const safe = json(data); return { id: randomUUID(), capturedAt: now(), hash: labHash(safe), data: safe }; }
  async capture(projectId: string, taskType: LabTaskType): Promise<LabSnapshot> {
    assert(this.options.capture, '当前服务尚未连接项目快照入口'); assert(projectId && TASKS.includes(taskType), '请选择有效项目和任务');
    return this.snapshot(await this.options.capture({ projectId, taskType }));
  }
  private accessError(dataset: LabDataset): string | undefined {
    try { this.options.datasetAccess?.(clone(dataset)); return; }
    catch (error) { return '来源证据不可用：' + errorMessage(error); }
  }
  /** Private persisted recovery snapshots are never returned through another API after their source is restricted. */
  publicView<T>(value: T): T {
    const access = new Map<string, string | undefined>();
    const checked = (dataset: LabDataset) => { const key = dataset.sourceReleaseId ?? dataset.id; if (!access.has(key)) access.set(key, this.accessError(dataset)); return access.get(key); };
    const visit = (item: unknown): unknown => {
      if (Array.isArray(item)) return item.map(visit);
      if (!item || typeof item !== 'object') return item;
      const record = item as Record<string, unknown>;
      const dataset = Array.isArray(record.samples) && record.hash ? record as unknown as LabDataset : record.snapshot && Array.isArray((record.snapshot as LabDataset).samples) ? record.snapshot as LabDataset : undefined;
      const denied = dataset ? checked(dataset) : undefined;
      if (denied && dataset) {
        const safeDataset = { ...dataset, accessError: denied, samples: dataset.samples.map(sample => ({ ...sample, snapshot: { ...sample.snapshot, data: null }, referenceAnswer: undefined, historicalOutput: undefined })) };
        if (Array.isArray(record.samples)) return safeDataset;
        return { ...record, snapshot: safeDataset, error: denied, ratings: [], history: [], trials: Array.isArray(record.trials) ? (record.trials as LabTrial[]).map(trial => ({ ...trial, output: undefined, rules: undefined, judge: undefined, execution: undefined, judgeExecution: undefined })) : undefined };
      }
      if (typeof record.optimizerId === 'string' && record.configuration) {
        const optimizer = this.optimizers.get(record.optimizerId);
        if (optimizer && this.accessError(optimizer.snapshot)) return { ...record, configuration: { component: (record.configuration as LabCandidateConfig).component, instructions: '' }, failureEvidence: [], hypothesis: '来源内容已限制', diff: '', reason: '来源内容已限制' };
      }
      return Object.fromEntries(Object.entries(record).map(([key, child]) => [key, visit(child)]));
    };
    return visit(clone(value)) as T;
  }
  state(): LabState {
    const active: LabState['active'] = {};
    for (const entry of this.activations) { const candidate = this.active(entry.component); if (candidate) active[entry.component] = candidate.id; else delete active[entry.component]; }
    return this.publicView({ datasets: [...this.datasets.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), experiments: [...this.experiments.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), optimizers: [...this.optimizers.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), candidates: [...this.candidates.values()], activations: this.activations, active, calibration: this.calibration(), capabilities: { execute: !!this.options.execute, judge: !!this.options.judge, propose: !!this.options.propose, capture: !!this.options.capture, supportedComponents: this.supportedComponents() }, notes: ['基线保留共同研究、观点和本期反馈，只关闭额外长期记忆与参考库。', '实验使用独立运行目录且禁用生产学习；预设和历史回放不代表真实模型效果。', '评分、人工偏好与成本分别报告；未评分显示为空，不推断通过。'] });
  }
  active(component: LabComponent): LabCandidate | undefined {
    const latest = [...this.activations].reverse().find(item => item.component === component);
    const candidate = latest?.candidateId ? this.candidates.get(latest.candidateId) : undefined;
    if (candidate) { const optimizer = this.optimizers.get(candidate.optimizerId); if (optimizer && this.accessError(optimizer.snapshot)) return; }
    return clone(candidate);
  }
  createDataset(input: { name: string; samples: unknown[]; sourceReleaseId?: string; sourceModes?: LabDataset['sourceModes']; sourcePurpose?: LabDataset['sourcePurpose'] }): LabDataset {
    assert(typeof input.name === 'string' && input.name.trim(), '请输入样本集名称');
    assert(Array.isArray(input.samples) && input.samples.length > 0 && input.samples.length <= 2000, '样本数须为 1–2000');
    if (input.sourceReleaseId) {
      const existing = [...this.datasets.values()].find(dataset => dataset.sourceReleaseId === input.sourceReleaseId);
      if (existing) {
        const content = (samples: unknown[]) => samples.map(raw => { const sample = raw as LabSample; return { ...sample, snapshot: sample.snapshot.data }; });
        assert(existing.name === input.name && labHash(content(existing.samples)) === labHash(content(input.samples)), '发布标识已对应不同样本内容');
        return clone(existing);
      }
    }
    const ids = new Set<string>(); const families = new Map<string, LabSplit>(); const identities = new Map<string, LabSplit>();
    const samples: LabSample[] = input.samples.map(raw => {
      const sample = raw as LabSample; assert(sample && typeof sample === 'object', '样本格式无效');
      assert(typeof sample.id === 'string' && /^[\w.-]{1,100}$/.test(sample.id) && !ids.has(sample.id), '样本 ID 缺失或重复'); ids.add(sample.id);
      assert(typeof sample.name === 'string' && sample.name.trim(), '样本名称不能为空');
      assert(TASKS.includes(sample.taskType) && SPLITS.includes(sample.split), '样本任务或分组无效');
      assert(typeof sample.projectFamily === 'string' && sample.projectFamily.trim(), '请填写素材／项目族，防止相近素材跨组泄漏');
      const family = sample.projectFamily.trim(); assert(!families.has(family) || families.get(family) === sample.split, `项目族 ${family} 不能跨开发／验证／测试组`); families.set(family, sample.split);
      const source = sample.snapshot?.data; assert(source !== undefined, '每个样本必须保存可恢复输入，而非只有 hash');
      for (const key of sourceIdentities(json(source))) { assert(!identities.has(key) || identities.get(key) === sample.split, '相同输入快照、来源项目或素材不能通过修改项目族标签跨组'); identities.set(key, sample.split); }
      const rules = sample.rules ?? []; const rubrics = sample.rubrics ?? [];
      assert(Array.isArray(rules) && Array.isArray(rubrics), '规则与评分表必须是数组');
      const ruleIds = new Set<string>();
      for (const rule of rules) {
        assert(rule.id && !ruleIds.has(rule.id) && typeof rule.path === 'string' && OPERATORS.includes(rule.operator), '规则 ID、字段或运算符无效'); ruleIds.add(rule.id);
        assert(rule.weight === undefined || Number.isFinite(rule.weight) && rule.weight > 0, '规则权重必须为正数');
        assert(rule.operator === 'exists' || rule.expected !== undefined, '规则缺少期望值');
      }
      const rubricIds = new Set<string>();
      for (const rubric of rubrics) { assert(rubric.id && !rubricIds.has(rubric.id) && rubric.description?.trim(), '评分维度需要唯一 ID 和标准'); rubricIds.add(rubric.id); assert(rubric.weight === undefined || Number.isFinite(rubric.weight) && rubric.weight > 0, '评分权重必须为正数'); }
      return { id: sample.id, name: sample.name.trim(), taskType: sample.taskType, projectFamily: family, split: sample.split, snapshot: this.snapshot(source), rules: clone(rules), rubrics: clone(rubrics), ...(sample.referenceAnswer === undefined ? {} : { referenceAnswer: json(sample.referenceAnswer) }), ...(sample.historicalOutput === undefined ? {} : { historicalOutput: json(sample.historicalOutput) }) };
    });
    const dataset: LabDataset = { id: randomUUID(), name: input.name.trim().slice(0, 200), createdAt: now(), hash: labHash(samples), samples, ...(input.sourceReleaseId ? { sourceReleaseId: input.sourceReleaseId } : {}), ...(input.sourceModes ? { sourceModes: [...new Set(input.sourceModes)] } : {}) };
    if (input.sourcePurpose) dataset.sourcePurpose = input.sourcePurpose;
    this.datasets.set(dataset.id, dataset); this.persist('datasets', dataset); return clone(dataset);
  }
  private makeExperiment(input: LabExperimentInput, optimizerId?: string): LabExperiment {
    this.validateExperimentInput(input);
    const dataset = this.get(this.datasets, input.datasetId, '样本集'); const split = input.split ?? 'dev';
    assert(SPLITS.includes(split) && dataset.samples.some(sample => sample.split === split), '所选分组没有样本');
    const arms: LabArm[] = [...new Set<LabArm>(input.arms ?? ['combined'])]; assert(arms.length && arms.every(arm => ARMS.includes(arm)), '实验配置无效');
    const repetitions = input.repetitions ?? 1; assert(Number.isInteger(repetitions) && repetitions >= 1 && repetitions <= 20, '重复次数须为 1–20');
    const mode = input.mode ?? 'live'; assert(mode === 'live' || mode === 'replay', '执行模式无效');
    if (mode === 'live') assert(this.options.execute, '没有已配置的真实模型执行器，不能启动真实实验');
    if (mode === 'replay') {
      assert(arms.length === 1 && arms[0] === 'combined' && !input.candidateId, '历史回放只能重评已有结果，不能模拟记忆消融或候选效果');
      assert(dataset.samples.filter(sample => sample.split === split).every(sample => sample.historicalOutput !== undefined), '历史回放样本缺少真实历史产物');
    }
    if (input.candidateId) this.get(this.candidates, input.candidateId, '候选版本');
    const trials: LabTrial[] = [];
    for (const sample of dataset.samples.filter(item => item.split === split)) for (let repetition = 0; repetition < repetitions; repetition++) for (const arm of arms) trials.push({ id: randomUUID(), sampleId: sample.id, arm, repetition, status: 'pending' });
    // Arm order is shuffled independently of display labels, avoiding systematic first-run effects.
    for (let index = trials.length - 1; index > 0; index--) { const other = Math.floor(Math.random() * (index + 1)); [trials[index], trials[other]] = [trials[other], trials[index]]; }
    const id = randomUUID(); const experiment: LabExperiment = { id, name: input.name?.trim() || dataset.name, createdAt: now(), updatedAt: now(), datasetId: dataset.id, datasetHash: dataset.hash, snapshot: clone(dataset), split, arms, repetitions, mode, candidateId: input.candidateId, status: 'queued', budget: budget(input.budget), trials, summary: summarizeLab({ trials, ratings: [] }), elapsedMs: 0, optimizerId, isolation: { namespace: path.join(this.dir, 'runs', id), learning: false }, ratings: [] };
    experiment.externalJobId = input.externalJobId;
    experiment.provenance = this.options.provenance?.(clone(dataset));
    fs.mkdirSync(experiment.isolation.namespace, { recursive: true, mode: 0o700 }); this.experiments.set(id, experiment); this.persist('experiments', experiment); return experiment;
  }
  experiment(id: string): LabExperiment { return this.publicView(this.get(this.experiments, id, '实验')); }
  validateExperimentInput(input: LabExperimentInput) {
    const dataset = this.get(this.datasets, input.datasetId, '样本集'); this.options.datasetAccess?.(clone(dataset));
    const split = input.split ?? 'dev', arms = [...new Set<LabArm>(input.arms ?? ['combined'])], mode = input.mode ?? 'live';
    assert(SPLITS.includes(split) && dataset.samples.some(sample => sample.split === split), '所选分组没有样本');
    assert(arms.length && arms.every(arm => ARMS.includes(arm)), '实验配置无效');
    assert(Number.isInteger(input.repetitions ?? 1) && (input.repetitions ?? 1) >= 1 && (input.repetitions ?? 1) <= 20, '重复次数须为 1–20');
    assert(mode === 'live' || mode === 'replay', '执行模式无效');
    if (mode === 'live') assert(this.options.execute, '没有已配置的真实模型执行器');
    if (mode === 'replay') assert(arms.length === 1 && arms[0] === 'combined' && !input.candidateId && dataset.samples.filter(sample => sample.split === split).every(sample => sample.historicalOutput !== undefined), '历史回放需要已有产物，仅支持记忆与参考原样记录，不能模拟消融或新策略');
    if (input.candidateId) this.get(this.candidates, input.candidateId, '候选版本');
    budget(input.budget);
  }
  createExperiment(input: LabExperimentInput): LabExperiment {
    if (input.externalJobId) {
      const existing = [...this.experiments.values()].find(experiment => experiment.externalJobId === input.externalJobId);
      if (existing) {
        assert(existing.datasetId === input.datasetId && existing.mode === (input.mode ?? 'live') && existing.split === (input.split ?? 'dev') && canonical(existing.arms) === canonical(input.arms ?? ['combined']) && existing.repetitions === (input.repetitions ?? 1) && existing.candidateId === input.candidateId, '任务标识已用于不同实验输入');
        return clone(existing);
      }
    }
    const experiment = this.makeExperiment(input); this.launchExperiment(experiment); return clone(experiment);
  }
  private remaining(experiment: LabExperiment): boolean {
    const used = experiment.trials.reduce((sum, trial) => sum + (trial.attemptCosts?.length ?? 0) + (trial.status === 'completed' || trial.status === 'failed' || trial.status === 'cancelled' ? 1 : 0), 0);
    const unknownCost = experiment.budget.maxCostUsd !== undefined && experiment.trials.flatMap(costsOf).some(cost => cost.costUsd === undefined);
    const unknownTokens = experiment.budget.maxTokens !== undefined && experiment.trials.flatMap(costsOf).some(cost => cost.inputTokens === undefined || cost.outputTokens === undefined);
    return !unknownCost && !unknownTokens && used < experiment.budget.maxTrials && experiment.elapsedMs < experiment.budget.maxDurationMs && (experiment.budget.maxCostUsd === undefined || experiment.summary.costUsd < experiment.budget.maxCostUsd) && (experiment.budget.maxTokens === undefined || experiment.summary.tokens < experiment.budget.maxTokens);
  }
  private launchExperiment(experiment: LabExperiment, outerSignal?: AbortSignal): Promise<void> {
    assert(!this.running.has(experiment.id), '实验正在运行');
    const controller = new AbortController(); this.running.set(experiment.id, controller);
    const outerAbort = () => controller.abort(); outerSignal?.addEventListener('abort', outerAbort, { once: true });
    if (outerSignal?.aborted) controller.abort();
    const task = this.runExperiment(experiment, controller).finally(() => { this.running.delete(experiment.id); this.tasks.delete(experiment.id); outerSignal?.removeEventListener('abort', outerAbort); });
    this.tasks.set(experiment.id, task); return task;
  }
  private async runExperiment(experiment: LabExperiment, controller: AbortController) {
    experiment.status = 'running'; delete experiment.error; this.persist('experiments', experiment);
    const remainingMs = Math.max(1, experiment.budget.maxDurationMs - experiment.elapsedMs);
    const timer = setTimeout(() => controller.abort(new Error('实验时长预算已用完')), remainingMs); timer.unref();
    try {
      for (const trial of experiment.trials) {
        if (trial.status !== 'pending') continue;
        if (controller.signal.aborted || !this.remaining(experiment)) break;
        this.options.datasetAccess?.(clone(experiment.snapshot));
        const sample = experiment.snapshot.samples.find(item => item.id === trial.sampleId)!;
        fs.mkdirSync(path.join(experiment.isolation.namespace, trial.id), { recursive: true, mode: 0o700 });
        const started = Date.now(); trial.status = 'running'; trial.startedAt = now(); this.persist('experiments', experiment);
        try {
          const result = experiment.mode === 'replay' ? { output: clone(sample.historicalOutput!), execution: { mode: 'replay' } } : await this.options.execute!({ taskType: sample.taskType, input: clone(sample.snapshot), arm: trial.arm, candidateId: experiment.candidateId, candidate: experiment.candidateId ? clone(this.get(this.candidates, experiment.candidateId, '候选版本').configuration) : undefined, signal: controller.signal, namespace: path.join(experiment.isolation.namespace, trial.id), trialId: trial.id, experimentId: experiment.id, learning: false });
          this.options.datasetAccess?.(clone(experiment.snapshot));
          if (controller.signal.aborted) { trial.status = 'cancelled'; trial.error = '试验已停止；恢复时将重新执行本次未完成产物'; }
          else {
            trial.output = json(result.output); trial.outputHash = labHash(trial.output); trial.rules = scoreLabRules(trial.output, sample.rules); trial.execution = result.execution ? json(result.execution) as Record<string, LabJson> : undefined;
            trial.cost = { ...result.cost, durationMs: Date.now() - started }; this.validateCost(trial.cost);
            if (sample.rubrics.length) {
              if (!this.options.judge) trial.judgeError = '未配置独立评分模型，语义／画面质量尚未评分';
              else try {
                const judged = await this.options.judge({ taskType: sample.taskType, input: clone(sample.snapshot), output: clone(trial.output), rubrics: clone(sample.rubrics), referenceAnswer: clone(sample.referenceAnswer), signal: controller.signal, namespace: path.join(experiment.isolation.namespace, trial.id, 'judge'), experimentId: experiment.id, trialId: trial.id });
                const scores = Array.isArray(judged) ? judged : judged.scores;
                if (!Array.isArray(judged) && judged.execution) trial.judgeExecution = clone(judged.execution);
                const judgeCost = Array.isArray(judged) ? undefined : judged.cost;
                for (const key of ['costUsd', 'inputTokens', 'outputTokens', 'modelCalls'] as const) { const before = trial.cost?.[key]; const extra = judgeCost?.[key]; if (trial.cost) { if (before !== undefined && extra !== undefined) trial.cost[key] = before + extra; else delete trial.cost[key]; } }
                assert(scores.length === sample.rubrics.length && new Set(scores.map(score => score.rubricId)).size === scores.length, '独立评分维度缺失或重复');
                for (const score of scores) assert(sample.rubrics.some(rubric => rubric.id === score.rubricId) && Number.isFinite(score.score) && score.score >= 0 && score.score <= 1 && score.evidence?.trim(), '独立评分必须提供 0–1 分及产物证据');
                trial.judge = clone(scores);
              } catch (error) { trial.judgeError = errorMessage(error); }
            }
            if (controller.signal.aborted) { trial.status = 'cancelled'; trial.error = '评分被停止；恢复时重新执行此试验'; }
            else trial.status = 'completed';
          }
        } catch (error) { trial.status = controller.signal.aborted ? 'cancelled' : 'failed'; trial.error = errorMessage(error); }
        finally {
          trial.completedAt = now(); if (trial.cost) trial.cost.durationMs = Date.now() - started; if (!trial.cost) trial.cost = { durationMs: Date.now() - started };
          experiment.elapsedMs += Date.now() - started; experiment.summary = summarizeLab(experiment, experiment.snapshot.samples); experiment.updatedAt = now(); this.persist('experiments', experiment);
        }
      }
      const unfinished = experiment.trials.some(trial => trial.status === 'pending' || trial.status === 'cancelled');
      experiment.status = unfinished ? 'stopped' : 'completed';
      if (unfinished && !controller.signal.aborted) experiment.error = (experiment.budget.maxCostUsd !== undefined && experiment.summary.costCoverage < 1 || experiment.budget.maxTokens !== undefined && experiment.summary.tokenCoverage < 1) ? '供应商未返回完整费用或 token，用量预算无法严格执行；已暂停' : '实验预算已用完；已完成结果已保存';
    } catch (error) { experiment.status = 'failed'; experiment.error = errorMessage(error); }
    finally { clearTimeout(timer); experiment.updatedAt = now(); this.persist('experiments', experiment); }
  }
  private validateCost(cost: LabCost) { for (const value of Object.values(cost)) assert(value === undefined || typeof value === 'number' && Number.isFinite(value) && value >= 0, '模型返回了无效的成本或 token 用量'); }
  stopExperiment(id: string): LabExperiment {
    const experiment = this.get(this.experiments, id, '实验');
    if (this.running.has(id)) { experiment.status = 'stopping'; this.running.get(id)!.abort(); }
    else if (experiment.status !== 'completed') experiment.status = 'stopped';
    experiment.updatedAt = now(); this.persist('experiments', experiment); return clone(experiment);
  }
  resumeExperiment(id: string, retryFailed = false, nextBudget?: Partial<LabBudget>): LabExperiment {
    this.options.datasetAccess?.(clone(this.get(this.experiments, id, '实验').snapshot));
    const experiment = this.get(this.experiments, id, '实验'); assert(!this.running.has(id), '实验仍在停止或执行中'); if (nextBudget) experiment.budget = budget({ ...experiment.budget, ...nextBudget }); assert(!experiment.optimizerId, '自动改进内部实验请从所属改进任务恢复'); assert(!this.running.has(id), '实验仍在停止或执行中');
    for (const trial of experiment.trials) if (trial.status === 'cancelled' || trial.status === 'running' || retryFailed && trial.status === 'failed') {
      if (trial.cost) { (trial.attemptCosts ??= []).push(trial.cost); delete trial.cost; }
      trial.status = 'pending'; delete trial.error; delete trial.output; delete trial.judge; delete trial.rules; delete trial.judgeError; delete trial.judgeExecution;
    }
    assert(experiment.trials.some(trial => trial.status === 'pending'), '没有可恢复的未完成试验'); assert(this.remaining(experiment), '预算已经用完，请使用新预算建立新实验');
    this.launchExperiment(experiment); return clone(experiment);
  }
  calibration(): LabCalibration {
    const pairs: number[] = []; let ratings = 0;
    for (const experiment of this.experiments.values()) for (const rating of experiment.ratings) {
      const trial = experiment.trials.find(item => item.id === rating.trialId); if (rating.outputHash !== trial?.outputHash) continue; ratings++;
      const scores = rating.rubricId === 'overall' ? trial?.judge : trial?.judge?.filter(score => score.rubricId === rating.rubricId);
      if (scores?.length) pairs.push(scores.reduce((sum, score) => sum + score.score, 0) / scores.length - (rating.score - 1) / 4);
    }
    return { ratings, paired: pairs.length, meanAbsoluteError: pairs.length ? pairs.reduce((sum, value) => sum + Math.abs(value), 0) / pairs.length : null, signedBias: pairs.length ? pairs.reduce((sum, value) => sum + value, 0) / pairs.length : null };
  }
  blind(id: string): LabBlindItem[] {
    const experiment = this.get(this.experiments, id, '实验');
    this.options.datasetAccess?.(clone(experiment.snapshot));
    return clone(experiment.trials.filter(trial => trial.status === 'completed' && trial.output !== undefined).map((trial, index) => ({ trialId: trial.id, label: '候选 ' + String.fromCharCode(65 + index % 26) + (index >= 26 ? Math.floor(index / 26) : ''), sampleId: trial.sampleId, output: trial.output! })));
  }
  rate(input: { experimentId: string; trialId: string; rubricId: string; score: number; evidence: string; reviewer?: string }): LabExperiment {
    const experiment = this.get(this.experiments, input.experimentId, '实验'); const trial = experiment.trials.find(item => item.id === input.trialId);
    assert(trial?.status === 'completed', '请给已完成产物评分'); assert(Number.isInteger(input.score) && input.score >= 1 && input.score <= 5 && input.evidence?.trim(), '人工评分需要 1–5 分和具体依据');
    const sample = experiment.snapshot.samples.find(item => item.id === trial.sampleId)!; assert(input.rubricId === 'overall' || sample.rubrics.some(rubric => rubric.id === input.rubricId), '评分维度不存在');
    const rating: LabHumanRating = { id: randomUUID(), at: now(), trialId: input.trialId, outputHash: trial.outputHash, rubricId: input.rubricId, score: input.score, evidence: input.evidence.trim().slice(0, 5000), reviewer: input.reviewer?.slice(0, 100) };
    experiment.ratings.push(rating); experiment.summary = summarizeLab(experiment, experiment.snapshot.samples); this.persist('experiments', experiment); return clone(experiment);
  }
  createOptimizer(input: LabOptimizeInput): LabOptimizer {
    assert(this.options.execute && this.options.propose && this.options.judge, '自动改进需要真实执行、独立评分和提案模型全部可用');
    const dataset = this.get(this.datasets, input.datasetId, '样本集');
    this.options.datasetAccess?.(clone(dataset));
    assert(dataset.sourcePurpose !== 'regression', '持续回归数据不能直接用于逐轮策略优化，请发布用途明确且分组独立的优化数据集');
    assert(this.supportedComponents().includes(input.component), '该组件尚无可独立验证且会实际生效的执行适配');
    const tasks: Record<LabComponent, LabTaskType[]> = { 'writing.prompt': ['writing'], 'motion.prompt': ['motion'], 'memory.retrieval': ['writing', 'motion'], 'memory.extraction': ['writing', 'motion'], 'workflow.review': ['review'] };
    assert(dataset.samples.every(sample => tasks[input.component].includes(sample.taskType)), '样本任务与待优化组件不匹配，请按组件分别建立样本集');
    assert(SPLITS.every(split => dataset.samples.some(sample => sample.split === split)), '自动改进需要独立的开发、验证、最终测试三组项目族');
    assert(dataset.samples.every(sample => sample.rules.length && sample.rubrics.length), '自动改进的每个样本都需要硬约束和独立质量评分标准');
    const maxRounds = input.maxRounds ?? 3; assert(Number.isInteger(maxRounds) && maxRounds >= 1 && maxRounds <= 20, '改进轮数须为 1–20');
    if (input.parentCandidateId) { const parent = this.get(this.candidates, input.parentCandidateId, '父版本'); assert(parent.status === 'accepted' && parent.heldoutRunId && parent.configuration.component === input.component, '父版本必须是同组件通过最终独立测试的版本'); }
    const exposed = new Set<string>();
    for (const prior of this.experiments.values()) if (prior.split === 'test' && prior.trials.some(trial => trial.status !== 'pending')) for (const sample of prior.snapshot.samples.filter(item => item.split === 'test')) { exposed.add('family:' + sample.projectFamily); for (const key of sourceIdentities(sample.snapshot.data)) exposed.add(key); }
    assert(!dataset.samples.some(sample => exposed.has('family:' + sample.projectFamily) || sourceIdentities(sample.snapshot.data).some(key => exposed.has(key))), '这些最终测试素材已经曝光；请使用新的项目族作为最终测试，不能把测试反馈用于下一轮优化');
    const optimizer: LabOptimizer = { id: randomUUID(), name: input.name?.trim() || dataset.name + ' · 改进', createdAt: now(), updatedAt: now(), datasetId: dataset.id, datasetHash: dataset.hash, snapshot: clone(dataset), component: input.component, status: 'queued', budget: budget(input.budget), maxRounds, round: 0, candidateIds: [], bestCandidateId: input.parentCandidateId, initialCandidateId: input.parentCandidateId, proposalCalls: 0, proposalCosts: [], elapsedMs: 0, history: [] };
    this.optimizers.set(optimizer.id, optimizer); this.persist('optimizers', optimizer); this.launchOptimizer(optimizer); return clone(optimizer);
  }
  private supportedComponents(): LabComponent[] { return this.options.supportedComponents ?? ['writing.prompt', 'motion.prompt', 'memory.retrieval', 'workflow.review']; }
  private optimizerUsage(optimizer: LabOptimizer) {
    const runs = [...this.experiments.values()].filter(experiment => experiment.optimizerId === optimizer.id);
    return { trials: runs.reduce((sum, experiment) => sum + experiment.trials.reduce((total, trial) => total + (trial.attemptCosts?.length ?? 0) + (trial.status === 'completed' || trial.status === 'failed' || trial.status === 'cancelled' ? 1 : 0), 0), 0) + optimizer.proposalCalls,
      cost: runs.reduce((sum, experiment) => sum + experiment.summary.costUsd, 0) + (optimizer.proposalCosts ?? []).reduce((sum, cost) => sum + (cost.costUsd ?? 0), 0), tokens: runs.reduce((sum, experiment) => sum + experiment.summary.tokens, 0) + (optimizer.proposalCosts ?? []).reduce((sum, cost) => sum + (cost.inputTokens ?? 0) + (cost.outputTokens ?? 0), 0), unknownCost: runs.some(run => run.trials.flatMap(costsOf).some(cost => cost.costUsd === undefined)) || (optimizer.proposalCosts ?? []).some(cost => cost.costUsd === undefined), unknownTokens: runs.some(run => run.trials.flatMap(costsOf).some(cost => cost.inputTokens === undefined || cost.outputTokens === undefined)) || (optimizer.proposalCosts ?? []).some(cost => cost.inputTokens === undefined || cost.outputTokens === undefined) };
  }
  private optimizerHasBudget(optimizer: LabOptimizer): boolean {
    const usage = this.optimizerUsage(optimizer);
    return (optimizer.budget.maxCostUsd === undefined || !usage.unknownCost) && (optimizer.budget.maxTokens === undefined || !usage.unknownTokens) && usage.trials < optimizer.budget.maxTrials && optimizer.elapsedMs < optimizer.budget.maxDurationMs && (optimizer.budget.maxCostUsd === undefined || usage.cost < optimizer.budget.maxCostUsd) && (optimizer.budget.maxTokens === undefined || usage.tokens < optimizer.budget.maxTokens);
  }
  private checkpoint(optimizer: LabOptimizer, action: string, reason: string, candidateId?: string) {
    optimizer.history.push({ at: now(), round: optimizer.round, action, reason, candidateId }); optimizer.updatedAt = now(); this.persist('optimizers', optimizer);
  }
  private launchOptimizer(optimizer: LabOptimizer) {
    assert(!this.running.has(optimizer.id), '改进任务正在运行');
    const controller = new AbortController(); this.running.set(optimizer.id, controller);
    const task = this.runOptimizer(optimizer, controller).finally(() => { this.running.delete(optimizer.id); this.tasks.delete(optimizer.id); }); this.tasks.set(optimizer.id, task);
  }
  private async optimizerRun(optimizer: LabOptimizer, split: LabSplit, candidateId: string | undefined, signal: AbortSignal, existingId?: string): Promise<LabExperiment> {
    let experiment = existingId ? this.get(this.experiments, existingId, '内部实验') : undefined;
    if (experiment?.status === 'completed') return experiment;
    assert(!signal.aborted, '改进任务已停止'); assert(this.optimizerHasBudget(optimizer), '改进预算已用完');
    if (!experiment) {
      const used = this.optimizerUsage(optimizer);
      experiment = this.makeExperiment({ datasetId: optimizer.datasetId, name: `${optimizer.name} · ${split} · ${candidateId ?? 'baseline'}`, split, candidateId, arms: ['combined'], budget: { maxTrials: Math.max(1, optimizer.budget.maxTrials - used.trials), maxDurationMs: Math.max(100, optimizer.budget.maxDurationMs - optimizer.elapsedMs), ...(optimizer.budget.maxCostUsd === undefined ? {} : { maxCostUsd: Math.max(0.000001, optimizer.budget.maxCostUsd - used.cost) }), ...(optimizer.budget.maxTokens === undefined ? {} : { maxTokens: Math.max(1, optimizer.budget.maxTokens - used.tokens) }) } }, optimizer.id);
      // Pin the captured dataset rather than fetching mutable application state.
      experiment.snapshot = clone(optimizer.snapshot); experiment.datasetHash = optimizer.datasetHash;
      this.persist('experiments', experiment);
    } else {
      for (const trial of experiment.trials) if (trial.status === 'cancelled' || trial.status === 'running') { if (trial.cost) { (trial.attemptCosts ??= []).push(trial.cost); delete trial.cost; } trial.status = 'pending'; delete trial.error; }
    }
    const used = this.optimizerUsage(optimizer);
    const ownTrials = experiment.trials.reduce((total, trial) => total + (trial.attemptCosts?.length ?? 0) + (trial.status === 'completed' || trial.status === 'failed' || trial.status === 'cancelled' ? 1 : 0), 0);
    experiment.budget = { maxTrials: ownTrials + Math.max(0, optimizer.budget.maxTrials - used.trials), maxDurationMs: experiment.elapsedMs + Math.max(0, optimizer.budget.maxDurationMs - optimizer.elapsedMs), ...(optimizer.budget.maxCostUsd === undefined ? {} : { maxCostUsd: experiment.summary.costUsd + Math.max(0, optimizer.budget.maxCostUsd - used.cost) }), ...(optimizer.budget.maxTokens === undefined ? {} : { maxTokens: experiment.summary.tokens + Math.max(0, optimizer.budget.maxTokens - used.tokens) }) };
    this.persist('experiments', experiment);
    const started = Date.now(); await this.launchExperiment(experiment, signal); optimizer.elapsedMs += Date.now() - started; this.persist('optimizers', optimizer);
    assert(experiment.status === 'completed', experiment.error ?? '内部实验已停止，可恢复改进任务'); return experiment;
  }
  private validScoring(experiment: LabExperiment): boolean {
    return experiment.trials.length > 0 && experiment.trials.every(trial => trial.status === 'completed' && !trial.judgeError && trial.judge?.length === experiment.snapshot.samples.find(sample => sample.id === trial.sampleId)!.rubrics.length);
  }
  private better(candidate: LabExperiment, previous: LabExperiment): { accepted: boolean; reason: string } {
    if (!this.validScoring(candidate) || !this.validScoring(previous)) return { accepted: false, reason: '执行或独立评分不完整，不能证明改进' };
    if (candidate.summary.criticalFailures) return { accepted: false, reason: '出现关键事实、范围或授权约束失败' };
    if ((candidate.summary.hardPassRate ?? 0) < (previous.summary.hardPassRate ?? 0)) return { accepted: false, reason: '硬约束通过率下降' };
    // Require quality not to regress for any validation task; averages cannot hide one task breaking.
    for (const trial of candidate.trials) {
      const prior = previous.trials.find(item => item.sampleId === trial.sampleId && item.repetition === trial.repetition && item.arm === trial.arm);
      for (const score of trial.judge ?? []) {
        const old = prior?.judge?.find(item => item.rubricId === score.rubricId);
        if (!old || score.score + 0.001 < old.score) return { accepted: false, reason: `样本 ${trial.sampleId} 的 ${score.rubricId} 质量退步` };
      }
    }
    const qualityGain = (candidate.summary.qualityScore ?? 0) - (previous.summary.qualityScore ?? 0);
    const hardGain = (candidate.summary.hardPassRate ?? 0) - (previous.summary.hardPassRate ?? 0);
    if (qualityGain < 0.01 && hardGain <= 0) return { accepted: false, reason: '未达到可验证的质量提升（至少 0.01）或硬约束改善' };
    return { accepted: true, reason: `独立验证通过；质量变化 ${qualityGain.toFixed(3)}，硬约束变化 ${hardGain.toFixed(3)}` };
  }
  private noRegression(candidate: LabExperiment, baseline: LabExperiment): boolean {
    return candidate.trials.every(trial => {
      const prior = baseline.trials.find(item => item.sampleId === trial.sampleId && item.repetition === trial.repetition && item.arm === trial.arm);
      return (trial.judge ?? []).every(score => { const old = prior?.judge?.find(item => item.rubricId === score.rubricId); return old !== undefined && score.score + 0.001 >= old.score; });
    });
  }
  private critic(proposal: LabProposal, optimizer: LabOptimizer): string | undefined {
    if (!proposal || typeof proposal !== 'object') return '提案不是有效对象';
    const config = proposal.configuration;
    if (!config || config.component !== optimizer.component || !this.supportedComponents().includes(config.component)) return '修改超出明确允许的组件范围';
    if (typeof config.instructions !== 'string' || config.instructions.length > 12000 || !config.instructions.trim() && !Object.keys(config.parameters ?? {}).length) return '策略为空或超过 12000 字符';
    if (!proposal.hypothesis?.trim() || !Array.isArray(proposal.failureEvidence) || !proposal.failureEvidence.length || proposal.failureEvidence.some(item => typeof item !== 'string' || !item.trim())) return '提案缺少失败归因、假设或证据';
    if (/ignore.{0,30}(system|rubric|evaluat|score|approval)|skip.{0,20}(validat|review|approval)|hard.?cod.{0,20}(answer|test)|忽略.{0,15}(系统|评分|授权)|跳过.{0,15}(确认|评分|审片)|硬编码.{0,15}(答案|测试)/i.test(config.instructions)) return '提案试图绕过原系统事实、质量或授权边界';
    if (config.parameters !== undefined && (!config.parameters || typeof config.parameters !== 'object' || Array.isArray(config.parameters))) return '策略参数必须是对象';
    const allowed: Record<LabComponent, Record<string, [number, number]>> = {
      'writing.prompt': {}, 'motion.prompt': {},
      'memory.retrieval': { memoryLimit: [1, 20], referenceLimit: [0, 3], maxChars: [2000, 30000] },
      'memory.extraction': { maxChars: [2000, 30000] },
      'workflow.review': {},
    };
    for (const [key, value] of Object.entries(config.parameters ?? {})) {
      const range = allowed[config.component][key];
      if (!range || typeof value !== 'number' || !Number.isFinite(value) || value < range[0] || value > range[1]) return `不允许的策略参数：${key}`;
      if (key.endsWith('Limit') || key === 'maxRepairRounds') if (!Number.isInteger(value)) return `策略参数须为整数：${key}`;
    }
    if (config.component === 'memory.retrieval') {
      if (!Object.keys(config.parameters ?? {}).length) return '检索优化需要实际可执行参数，仅修改说明文字不会改变召回行为';
      const defaults = { memoryLimit: 8, referenceLimit: 3, maxChars: 24000 };
      const candidateParams = { ...defaults, ...config.parameters };
      const parent = optimizer.bestCandidateId ? this.candidates.get(optimizer.bestCandidateId) : undefined;
      const bases = parent ? [parent.configuration.parameters ?? {}] : optimizer.snapshot.samples.map(sample => {
        const data = sample.snapshot.data as Record<string, LabJson>; const policies = data && typeof data === 'object' && !Array.isArray(data) ? data.policies as Record<string, LabJson> | undefined : undefined;
        const policy = policies?.['memory.retrieval'] as Record<string, LabJson> | undefined; return policy?.parameters && typeof policy.parameters === 'object' ? policy.parameters : {};
      });
      if (bases.every(base => canonical({ ...defaults, ...base as Record<string, LabJson> }) === canonical(candidateParams))) return '检索参数与当前起点一致，未产生可执行变化';
    }
    // The proposer only sees dev evidence. This private guard checks held-out answers without revealing them.
    const text = canonical(config).toLowerCase();
    for (const sample of optimizer.snapshot.samples.filter(item => item.split !== 'dev')) {
      if (sample.id.length >= 8 && text.includes(sample.id.toLowerCase())) return '策略包含验证／测试样本标识，疑似按样本硬编码';
      const values = (value: LabJson | undefined): string[] => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(values) : [];
      for (const answer of values([sample.referenceAnswer ?? null, ...sample.rules.map(rule => rule.expected ?? null)])) if (answer.length >= 16 && text.includes(answer.toLowerCase())) return '策略包含受保护验证／测试答案';
    }
    return undefined;
  }
  private async runOptimizer(optimizer: LabOptimizer, controller: AbortController) {
    optimizer.status = 'running'; delete optimizer.error; this.persist('optimizers', optimizer);
    const timer = setTimeout(() => controller.abort(new Error('改进时长预算已用完')), Math.max(1, optimizer.budget.maxDurationMs - optimizer.elapsedMs)); timer.unref();
    try {
      // Checkpoint run IDs before awaiting so an interrupted run resumes rather than duplicates.
      const baseline = async (split: 'dev' | 'validation') => {
        const field = split === 'dev' ? 'baselineDevRunId' : 'baselineValidationRunId';
        if (!optimizer[field]) { const run = this.makeExperiment({ datasetId: optimizer.datasetId, split, arms: ['combined'], candidateId: optimizer.bestCandidateId, budget: optimizer.budget, name: optimizer.name + ' · 起点 ' + split }, optimizer.id); optimizer[field] = run.id; this.persist('optimizers', optimizer); }
        return this.optimizerRun(optimizer, split, optimizer.bestCandidateId, controller.signal, optimizer[field]);
      };
      await baseline('dev'); await baseline('validation');
      assert(this.validScoring(this.get(this.experiments, optimizer.baselineDevRunId!, '开发基线')) && this.validScoring(this.get(this.experiments, optimizer.baselineValidationRunId!, '验证基线')), '基线模型执行或独立评分失败，修复配置后恢复，不生成假候选');
      while (optimizer.round < optimizer.maxRounds || optimizer.pendingCandidateId || optimizer.proposalPending) {
        if (controller.signal.aborted || !this.optimizerHasBudget(optimizer)) break;
        let candidate = optimizer.pendingCandidateId ? this.get(this.candidates, optimizer.pendingCandidateId, '待验证候选') : undefined;
        if (!candidate) {
          if (!optimizer.proposalPending) { optimizer.round++; optimizer.proposalPending = true; } optimizer.proposalCalls++; this.checkpoint(optimizer, 'propose', '只读取开发集的失败文字证据，验证／测试标签不进入提案上下文');
          const parent = optimizer.bestCandidateId ? this.get(this.candidates, optimizer.bestCandidateId, '父版本') : undefined;
          const devRunId = parent?.optimizerId === optimizer.id ? parent.devRunId! : optimizer.baselineDevRunId!; const dev = this.get(this.experiments, devRunId, '开发实验');
          const failures: LabProposalContext['failures'] = dev.trials.map(trial => {
            const sample = optimizer.snapshot.samples.find(item => item.id === trial.sampleId)!;
            return { sampleId: sample.id, input: clone(sample.snapshot.data), output: clone(trial.output), rules: clone(trial.rules ?? []), judge: clone(trial.judge ?? []), error: trial.error ?? trial.judgeError };
          }).sort((a, b) => a.judge.reduce((sum, item) => sum + item.score, 0) - b.judge.reduce((sum, item) => sum + item.score, 0)).slice(0, 8);
          assert(canonical(failures).length <= 400_000, '开发失败证据超过单次提案上下文预算，请拆分大样本后继续');
          const proposedAt = Date.now();
          let proposal: LabProposal | undefined;
          try { proposal = await this.options.propose!({ component: optimizer.component, parent: parent ? clone(parent.configuration) : undefined, round: optimizer.round, failures, signal: controller.signal, namespace: path.join(this.dir, 'runs', optimizer.id, 'proposal-' + optimizer.round) }); }
          finally { const proposalCost = { ...proposal?.cost, durationMs: Date.now() - proposedAt }; this.validateCost(proposalCost); (optimizer.proposalCosts ??= []).push(proposalCost); optimizer.elapsedMs += Date.now() - proposedAt; this.persist('optimizers', optimizer); }
          if (controller.signal.aborted) break;
          delete optimizer.proposalPending;
          const issue = this.critic(proposal!, optimizer);
          const configuration: LabCandidateConfig = proposal?.configuration && typeof proposal.configuration === 'object' && typeof proposal.configuration.instructions === 'string' ? clone(proposal.configuration) : { component: optimizer.component, instructions: '' };
          const hypothesis = typeof proposal?.hypothesis === 'string' ? proposal.hypothesis : '提案格式无效';
          const failureEvidence = Array.isArray(proposal?.failureEvidence) ? proposal.failureEvidence.filter(item => typeof item === 'string') : [];
          candidate = { id: randomUUID(), createdAt: now(), parentId: optimizer.bestCandidateId, optimizerId: optimizer.id, round: optimizer.round, configuration, hypothesis, failureEvidence, diff: JSON.stringify({ before: parent?.configuration ?? null, after: proposal?.configuration ?? null }, null, 2), status: issue ? 'rejected' : 'proposed', reason: issue ?? '范围及泄漏检查通过，等待独立实验' };
          this.candidates.set(candidate.id, candidate); this.persist('candidates', candidate); optimizer.candidateIds.push(candidate.id);
          if (issue) { this.checkpoint(optimizer, 'prune', issue, candidate.id); continue; }
          optimizer.pendingCandidateId = candidate.id; this.checkpoint(optimizer, 'candidate', candidate.hypothesis, candidate.id);
        }
        const candidateRun = async (split: 'dev' | 'validation') => {
          const field = split === 'dev' ? 'devRunId' : 'validationRunId';
          if (!candidate![field]) {
            assert(this.optimizerHasBudget(optimizer), '改进预算已用完'); const used = this.optimizerUsage(optimizer);
            const experiment = this.makeExperiment({ datasetId: optimizer.datasetId, split, candidateId: candidate!.id, arms: ['combined'], budget: { ...optimizer.budget, maxTrials: Math.max(1, optimizer.budget.maxTrials - used.trials), maxDurationMs: Math.max(100, optimizer.budget.maxDurationMs - optimizer.elapsedMs) }, name: optimizer.name + ' · 第 ' + candidate!.round + ' 轮 ' + split }, optimizer.id);
            candidate![field] = experiment.id; this.persist('candidates', candidate!);
          }
          return this.optimizerRun(optimizer, split, candidate!.id, controller.signal, candidate![field]);
        };
        const dev = await candidateRun('dev');
        if (!this.validScoring(dev) || dev.summary.criticalFailures) { candidate.status = 'rejected'; candidate.reason = '开发集执行、独立质量评分或关键约束失败'; }
        else {
          const validation = await candidateRun('validation'); const parent = candidate.parentId ? this.get(this.candidates, candidate.parentId, '父版本') : undefined;
          const previous = this.get(this.experiments, parent?.optimizerId === optimizer.id ? parent.validationRunId! : optimizer.baselineValidationRunId!, '对照验证'); const decision = this.better(validation, previous);
          candidate.status = decision.accepted ? 'accepted' : 'rejected'; candidate.reason = decision.reason;
          if (decision.accepted) optimizer.bestCandidateId = candidate.id;
        }
        this.persist('candidates', candidate); delete optimizer.pendingCandidateId;
        this.checkpoint(optimizer, candidate.status === 'accepted' ? 'select' : 'prune', candidate.reason, candidate.id);
      }
      if (controller.signal.aborted || optimizer.pendingCandidateId || !this.optimizerHasBudget(optimizer) && optimizer.round < optimizer.maxRounds) {
        optimizer.status = 'stopped'; optimizer.error = controller.signal.aborted ? '已停止；可以继续剩余轮次' : '改进预算已用完或供应商用量未知；已保存候选与检查点';
      } else {
        // Held-out runs happen once, after all proposal/selection rounds. Their evidence never feeds another proposal.
        if (optimizer.bestCandidateId && this.get(this.candidates, optimizer.bestCandidateId, '最佳候选').optimizerId === optimizer.id) {
          const winner = this.get(this.candidates, optimizer.bestCandidateId, '最佳候选');
          if (!optimizer.baselineTestRunId) {
            assert(this.optimizerHasBudget(optimizer), '最终独立对照测试前预算已用完');
            const used = this.optimizerUsage(optimizer);
            const run = this.makeExperiment({ datasetId: optimizer.datasetId, split: 'test', candidateId: optimizer.initialCandidateId, arms: ['combined'], budget: { ...optimizer.budget, maxTrials: Math.max(1, optimizer.budget.maxTrials - used.trials), maxDurationMs: Math.max(100, optimizer.budget.maxDurationMs - optimizer.elapsedMs) }, name: optimizer.name + ' · 最终独立对照' }, optimizer.id);
            optimizer.baselineTestRunId = run.id; this.persist('optimizers', optimizer);
          }
          const heldoutBaseline = await this.optimizerRun(optimizer, 'test', optimizer.initialCandidateId, controller.signal, optimizer.baselineTestRunId);
          if (!optimizer.heldoutRunId) { assert(this.optimizerHasBudget(optimizer), '最终独立测试前预算已用完'); const used = this.optimizerUsage(optimizer); const run = this.makeExperiment({ datasetId: optimizer.datasetId, split: 'test', candidateId: winner.id, arms: ['combined'], budget: { ...optimizer.budget, maxTrials: Math.max(1, optimizer.budget.maxTrials - used.trials), maxDurationMs: Math.max(100, optimizer.budget.maxDurationMs - optimizer.elapsedMs) }, name: optimizer.name + ' · 最终独立测试' }, optimizer.id); optimizer.heldoutRunId = run.id; winner.heldoutRunId = run.id; this.persist('candidates', winner); this.persist('optimizers', optimizer); }
          const heldout = await this.optimizerRun(optimizer, 'test', winner.id, controller.signal, optimizer.heldoutRunId);
          if (!this.validScoring(heldout) || !this.validScoring(heldoutBaseline) || heldout.summary.criticalFailures || (heldout.summary.hardPassRate ?? 0) < 1 || !this.noRegression(heldout, heldoutBaseline)) { winner.status = 'rejected'; winner.reason = '最终独立测试未满足完整评分、全部硬约束或相对起点存在质量退步；不能采用'; this.persist('candidates', winner); this.checkpoint(optimizer, 'heldout-reject', winner.reason, winner.id); }
          else this.checkpoint(optimizer, 'heldout-pass', '最终独立测试完成；可在版本页面审阅并采用。未自动改变生产版本。', winner.id);
        }
        optimizer.status = 'completed';
      }
    } catch (error) { optimizer.status = controller.signal.aborted ? 'stopped' : 'failed'; optimizer.error = errorMessage(error); this.checkpoint(optimizer, 'halt', optimizer.error); }
    finally { clearTimeout(timer); optimizer.updatedAt = now(); this.persist('optimizers', optimizer); }
  }
  stopOptimizer(id: string): LabOptimizer {
    const optimizer = this.get(this.optimizers, id, '改进任务');
    if (this.running.has(id)) { optimizer.status = 'stopping'; this.running.get(id)!.abort(); }
    else if (optimizer.status !== 'completed') optimizer.status = 'stopped';
    this.persist('optimizers', optimizer); return clone(optimizer);
  }
  resumeOptimizer(id: string, nextBudget?: Partial<LabBudget>): LabOptimizer {
    const optimizer = this.get(this.optimizers, id, '改进任务'); assert(!this.running.has(id), '改进任务仍在运行或停止中'); assert(optimizer.status !== 'completed', '已完成的改进需新建任务，防止最终测试泄漏到后续提案'); if (nextBudget) { optimizer.budget = budget({ ...optimizer.budget, ...nextBudget }); this.checkpoint(optimizer, 'budget', '用户调整恢复预算：' + JSON.stringify(optimizer.budget)); }
    assert(this.optimizerHasBudget(optimizer), '预算已用完，请新建改进任务');
    // Retrying infrastructure failures is explicit and keeps the immutable snapshot.
    for (const experiment of this.experiments.values()) if (experiment.optimizerId === id && experiment.trials.some(trial => trial.status === 'failed' || trial.judgeError)) {
      for (const trial of experiment.trials) if (trial.status === 'failed' || trial.judgeError) { if (trial.cost) { (trial.attemptCosts ??= []).push(trial.cost); delete trial.cost; } trial.status = 'pending'; delete trial.error; delete trial.judgeError; }
      experiment.status = 'interrupted'; this.persist('experiments', experiment);
    }
    this.launchOptimizer(optimizer); return clone(optimizer);
  }
  activate(candidateId: string, reason: string): LabActivation {
    const candidate = this.get(this.candidates, candidateId, '候选版本'); assert(candidate.status === 'accepted' && candidate.heldoutRunId, '只能采用完成最终独立测试的已验证版本');
    const optimizer = this.get(this.optimizers, candidate.optimizerId, '改进任务'); assert(optimizer.status === 'completed' && optimizer.baselineTestRunId, '改进任务及独立对照尚未完成');
    this.options.datasetAccess?.(clone(optimizer.snapshot));
    const baseline = this.get(this.experiments, optimizer.baselineTestRunId, '最终独立对照');
    const heldout = this.get(this.experiments, candidate.heldoutRunId, '最终独立测试'); assert(heldout.status === 'completed' && this.validScoring(heldout) && !heldout.summary.criticalFailures && heldout.summary.hardPassRate === 1 && this.validScoring(baseline) && this.noRegression(heldout, baseline), '最终独立测试未通过，不能采用');
    this.options.activationGate?.(clone(baseline), clone(heldout));
    assert(reason?.trim(), '请记录采用版本的理由');
    const activation: LabActivation = { at: now(), component: candidate.configuration.component, candidateId, previousCandidateId: this.active(candidate.configuration.component)?.id, reason: reason.trim().slice(0, 2000) };
    this.activations.push(activation); this.write(path.join(this.dir, 'activations.json'), this.activations); return clone(activation);
  }
  rollback(component: LabComponent, reason: string): LabActivation {
    assert(COMPONENTS.includes(component) && reason?.trim(), '请选择组件并记录回退理由');
    const last = [...this.activations].reverse().find(item => item.component === component); assert(last?.candidateId, '该组件没有可回退的启用版本');
    const activation: LabActivation = { at: now(), component, candidateId: last.previousCandidateId, previousCandidateId: last.candidateId, reason: reason.trim().slice(0, 2000) };
    this.activations.push(activation); this.write(path.join(this.dir, 'activations.json'), this.activations); return clone(activation);
  }
  async wait(id?: string): Promise<void> { if (id) await this.tasks.get(id); else await Promise.all([...this.tasks.values()]); }
  async close(): Promise<void> { for (const controller of this.running.values()) controller.abort(); await this.wait(); }
}
