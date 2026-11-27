import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { AgentManager } from './agent-manager.js';
import type { AgentConfig } from '../src/agents/types.js';
import type { StudioService } from './studio-service.js';
import { MemoryService } from './memory-service.js';
import { WorkflowService } from './workflow-service.js';
import type { WorkflowDoc } from '../src/workflow/types.js';
import type { LabCandidateConfig, LabJson, LabJudgeScore, LabProposal } from '../src/observability/lab-types.js';
import type { LabExecutionContext, LabJudgeContext, LabProposalContext, QualityLabOptions } from './quality-lab.js';
import { DRAFT_SYSTEM, draftResults } from './writing-contract.js';
import { MOTION_SYSTEM, QUALITY_JUDGE_SYSTEM, IMPROVEMENT_SYSTEM } from './quality-prompts.js';
import { DISPATCHER_PROMPT, REVIEWER_PROMPT } from './workflow-prompts.js';
import { writingContext, motionContext } from './context-retrieval.js';
import { observation } from './observability.js';

const record = (value: unknown): Record<string, any> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('样本缺少完整业务快照，请从现有制作捕获');
  return value as Record<string, any>;
};
const json = (value: unknown): LabJson => JSON.parse(JSON.stringify(value));
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex');
const componentPolicy = (data: Record<string, any>, candidate: LabCandidateConfig | undefined, component: LabCandidateConfig['component']): LabCandidateConfig | undefined => {
  if (candidate?.component === component) return candidate;
  const frozen = data.policies?.[component];
  return frozen && frozen.component === component ? frozen as LabCandidateConfig : undefined;
};
const frozenPrompt = (data: Record<string, any>, key: string, fallback: string): string => typeof data.prompts?.[key] === 'string' && data.prompts[key].trim() ? data.prompts[key] : fallback;
/** An evaluator sees the artifact, never business-review verdicts or generator self-ratings. */
export function independentArtifact(output: LabJson): LabJson {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return output;
  const artifact = structuredClone(output);
  for (const key of ['review', 'checks', 'status', 'verification', 'repairRound']) delete artifact[key];
  if (artifact.currentDraft && typeof artifact.currentDraft === 'object' && !Array.isArray(artifact.currentDraft)) { const draft = { ...artifact.currentDraft }; delete draft.verification; artifact.currentDraft = draft; }
  if (Array.isArray(artifact.drafts)) artifact.drafts = artifact.drafts.map(draft => {
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return draft;
    const clean = { ...draft }; delete clean.verification; return clean;
  });
  return artifact;
}
const systemWith = (base: string, candidate?: LabCandidateConfig) => candidate?.instructions ? base + '\n经过实验验证前仅用于本次隔离执行的追加策略（保留以上契约）：\n' + candidate.instructions : base;

export function studioLabDependencies(options: { studio: StudioService; agents: AgentManager; dir: string; baseUrl: () => string }): Pick<QualityLabOptions, 'execute' | 'judge' | 'propose' | 'capture' | 'supportedComponents'> {
  const { agents } = options;
  function team(namespace: string, data: Record<string, any>) {
    const configs = record(data.configs), writer = configs.writer as AgentConfig, motion = (configs.motion ?? configs.writer) as AgentConfig;
    if (!writer || !['pi', 'codex'].includes(writer.runtime) || !motion || !['pi', 'codex'].includes(motion.runtime)) throw new Error('快照缺少明确的角色运行配置');
    const reviewer = (configs.reviewer ?? motion) as AgentConfig, dispatcher = (configs.dispatcher ?? motion) as AgentConfig;
    const group = 'quality-' + createHash('sha256').update(namespace).digest('hex').slice(0, 36);
    agents.ensureTeam(group, '隔离质量实验', { writer, motion, storyboard: motion, reviewer, dispatcher });
    return { group, writer, motion, reviewer, dispatcher };
  }
  function checkNamespace(namespace: string) {
    const target = path.resolve(namespace), root = path.resolve(options.dir, 'runs'), allowed = root + path.sep;
    if (!target.startsWith(allowed)) throw new Error('实验执行位置必须在独立实验目录内');
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    let current = root;
    for (const part of path.relative(root, target).split(path.sep)) {
      current = path.join(current, part);
      if (fs.existsSync(current)) { const stat = fs.lstatSync(current); if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('实验目录不允许使用链接跳转'); }
      else fs.mkdirSync(current, { mode: 0o700 });
    }
    if (!fs.realpathSync(target).startsWith(fs.realpathSync(root) + path.sep)) throw new Error('实验目录超出隔离范围');
    return target;
  }
  const execute = async (request: LabExecutionContext) => {
    const dir = checkNamespace(request.namespace), data = record(request.input.data), { group, writer, motion, reviewer, dispatcher } = team(dir, data);
    const started = Date.now(); let modelCalls = 0;
    const candidate = request.candidate;
    const executeAgent: AgentManager['executeJson'] = async (system, input, callOptions) => {
      modelCalls++;
      return agents.executeJson(system, input, { ...callOptions, execution: { ...callOptions.execution, taskType: request.taskType + '.' + (request.taskType === 'writing' ? record(input).phase ?? 'generate' : callOptions.agent?.role ?? 'execute'), mode: 'live', experimentId: request.experimentId, trialId: request.trialId, candidateId: request.candidateId, snapshotHash: request.input.hash }, agent: { ...callOptions.agent!, fresh: true } });
    };
    return observation('evaluation.studio.' + request.taskType, { mode: 'live', taskType: request.taskType, experimentId: request.experimentId, trialId: request.trialId, snapshotHash: request.input.hash }, async () => {
      const input = record(data.context);
      if (Array.isArray(data.assets) && data.assets.length) {
        const mediaRoot = fs.realpathSync(path.join(options.dir, 'media')) + path.sep;
        for (const asset of data.assets) if (!asset?.path || !asset.sha256 || !fs.existsSync(asset.path) || !fs.realpathSync(asset.path).startsWith(mediaRoot) || hash(fs.readFileSync(asset.path)) !== asset.sha256) throw new Error('素材快照来源或内容指纹不匹配');
      }
      let output: unknown;
      if (request.taskType === 'writing') {
        if (!input.research?.sources?.length || !input.coreViewpoint?.text) throw new Error('写稿快照必须包含研究来源和已确认核心观点');
        const context = writingContext(input, request.arm, componentPolicy(data, candidate, 'memory.retrieval'));
        const system = systemWith(frozenPrompt(data, 'writing', DRAFT_SYSTEM), componentPolicy(data, candidate, 'writing.prompt'));
        const parent = data.contract === 'revision' ? context.currentDraft : undefined;
        const raw = await executeAgent(system, { ...context, phase: parent ? 'revision' : 'draft' }, { signal: request.signal, agent: { groupId: group, role: 'writer', purpose: '隔离写稿实验' } });
        const drafts = draftResults(raw, parent, context.research.sources, context.writingMemory.rules.map((rule: { id: string }) => rule.id));
        output = { drafts, script: drafts[0].script, candidateCount: drafts.length, memoryIds: context.writingMemory.rules.map((rule: { id: string }) => rule.id), referenceIds: context.referenceLibrary.map((reference: { id: string }) => reference.id), verification: drafts.map(draft => draft.verification) };
      } else {
        const context = motionContext(input, request.arm, componentPolicy(data, candidate, 'memory.retrieval'));
        const publicDir = path.join(dir, 'public', '_media'); fs.mkdirSync(publicDir, { recursive: true });
        const asset = Array.isArray(data.assets) ? data.assets[0] : undefined;
        if (!asset?.path || !asset.sha256 || !fs.existsSync(asset.path)) throw new Error('动效实验缺少已冻结的真实音频');
        const mediaRoot = fs.realpathSync(path.join(options.dir, 'media')) + path.sep;
        if (!fs.realpathSync(asset.path).startsWith(mediaRoot) || hash(fs.readFileSync(asset.path)) !== asset.sha256) throw new Error('音频快照来源或内容指纹不匹配');
        const target = path.join(publicDir, asset.sha256 + path.extname(asset.path)); fs.copyFileSync(asset.path, target);
        const memory = new MemoryService(dir, path.join(dir, '.memory'));
        memory.models.agentExecutor = executeAgent;
        const workflow = new WorkflowService(memory, { baseUrl: options.baseUrl, agentMode: true, registerAgents: (id, name) => agents.ensureTeam(id, name, { writer, storyboard: motion, reviewer, dispatcher }), reviewSystem: () => frozenPrompt(data, 'review', REVIEWER_PROMPT), reviewInstructions: () => componentPolicy(data, candidate, 'workflow.review')?.instructions });
        try {
          let doc = context.doc as WorkflowDoc;
          if (request.taskType === 'motion') {
            const raw = await executeAgent(systemWith(frozenPrompt(data, 'motion', MOTION_SYSTEM), componentPolicy(data, candidate, 'motion.prompt')), context, { signal: request.signal, agent: { groupId: group, role: 'motion', purpose: '隔离动效编排实验' } });
            doc = record(raw.doc) as unknown as WorkflowDoc;
          }
          if (!doc?.cards) throw new Error('审片和返工样本需要保存实际动效方案');
          const run = workflow.adoptStudioPlan({ name: '隔离质量实验', studioProjectId: group, script: context.script, subtitles: context.subtitles, duration: context.duration, fps: context.fps, catalog: context.catalog, notes: context.notes ?? '', audioUrl: '/_media/' + path.basename(target), doc });
          if (request.taskType === 'dispatch') {
            if (!context.review?.issues?.length) throw new Error('返工样本需要带真实问题和证据的审片报告');
            const raw = await executeAgent(frozenPrompt(data, 'dispatch', DISPATCHER_PROMPT), { original_script: context.script, subtitles: context.subtitles, doc: run.doc, current_catalog: context.catalog, issues: context.review.issues, allowed_changes: ['params', 'visual_start', 'visual_end'], template_change_requires_user: true }, { signal: request.signal, agent: { groupId: group, role: 'dispatcher', purpose: '隔离返工提案实验' } });
            output = { ...raw, originalDoc: run.doc, review: context.review, applied: false };
          } else {
            const reviewed = await workflow.reviewStudioSelection(run.id, run.revision, { signal: request.signal });
            if (reviewed.status === 'failed') throw new Error(reviewed.error ?? '实际渲染或审片未完成');
            output = { doc: reviewed.doc, initialDoc: reviewed.initialDoc, status: reviewed.quality?.status ?? reviewed.status, review: reviewed.reviews.at(-1), repairRound: reviewed.repairRound, checks: reviewed.reviews.at(-1)?.checks, productionApproval: false };
          }
        } finally { workflow.close(); memory.close(); }
      }
      const observedModels = typeof agents.state === 'function' ? agents.state().tasks.filter(task => task.experimentId === request.experimentId && task.trialId === request.trialId).flatMap(task => task.observedModels ?? []) : [];
      return { output: json(output), cost: { durationMs: Date.now() - started, modelCalls }, execution: { mode: 'live', learning: false, snapshotHash: request.input.hash, modelConfig: json(data.configs), observedModels: json(observedModels), promptHashes: json(Object.fromEntries(Object.entries(data.prompts ?? {}).map(([key, value]) => [key, createHash('sha256').update(String(value)).digest('hex')]))), promptResolution: data.prompts ? 'frozen' : 'runtime-fallback', activeVersions: json(data.activeVersions ?? {}), modelResolution: observedModels.length ? 'cli-session-observed' : record(data.configs).writer?.model ? 'explicit' : 'cli-default-unresolved', promptCandidate: candidate?.component ?? 'baseline', tokenUsage: 'unavailable', namespace: dir } };
    });
  };
  const judge = async (request: LabJudgeContext): Promise<{ scores: LabJudgeScore[]; cost: { durationMs: number; modelCalls: number }; execution: Record<string, LabJson> }> => {
    const started = Date.now();
    const dir = checkNamespace(request.namespace), data = record(request.input.data), { group } = team(dir, data);
    const frames = record(request.output).review?.evidence?.frames ?? [];
    const images: string[] = [];
    for (const frame of frames.slice(0, 12)) {
      if (typeof frame.path !== 'string' || !fs.existsSync(frame.path)) continue;
      const real = fs.realpathSync(frame.path);
      if (!real.startsWith(fs.realpathSync(path.dirname(request.namespace)) + path.sep)) throw new Error('评分画面必须来自本次隔离实验');
      images.push('data:image/png;base64,' + fs.readFileSync(real).toString('base64'));
    }
    if (request.taskType !== 'writing' && request.rubrics.some(rubric => /画面|视觉|遮挡|裁切|visual/i.test(rubric.description)) && !images.length) throw new Error('本次没有真实画面证据，视觉评分不可用');
    // Generator explanations are not evidence; source requirements and actual frames are.
    const raw = await agents.executeJson(QUALITY_JUDGE_SYSTEM, { taskType: request.taskType, requirements: independentArtifact(json(data.context)), output: independentArtifact(request.output), rubrics: request.rubrics, referenceAnswer: request.referenceAnswer ?? null, frames: frames.map((frame: { id: string; at: number }) => ({ id: frame.id, at: frame.at })) }, { signal: request.signal, images, execution: { mode: 'live', taskType: 'evaluation.judge', experimentId: request.experimentId, trialId: request.trialId, snapshotHash: request.input.hash }, agent: { groupId: group, role: 'reviewer', purpose: '独立质量评分', fresh: true } });
    if (!Array.isArray(raw.scores) || raw.scores.length !== request.rubrics.length) throw new Error('质量评分未完整覆盖预先定义的标准');
    const ids = new Set<string>();
    const scores = raw.scores.map((value: unknown) => {
      const score = record(value), id = String(score.rubricId);
      if (!request.rubrics.some(rubric => rubric.id === id) || ids.has(id) || !Number.isFinite(score.score) || score.score < 0 || score.score > 1 || typeof score.evidence !== 'string' || !score.evidence.trim()) throw new Error('独立质量评分格式或证据无效');
      ids.add(id); return { rubricId: id, score: score.score, evidence: score.evidence.slice(0, 6000), ...(Number.isFinite(score.confidence) && score.confidence >= 0 && score.confidence <= 1 ? { confidence: score.confidence } : {}) };
    });
    const tasks = typeof agents.state === 'function' ? agents.state().tasks.filter(task => task.experimentId === request.experimentId && task.trialId === request.trialId && task.role === 'reviewer') : [];
    const observedModels = tasks.flatMap(task => task.observedModels ?? []);
    return { scores, cost: { durationMs: Date.now() - started, modelCalls: 1 }, execution: { modelConfig: json({ reviewer: data.configs?.reviewer ?? data.configs?.motion ?? data.configs?.writer }), observedModels: json(observedModels), modelResolution: observedModels.length ? 'cli-session-observed' : (data.configs?.reviewer ?? data.configs?.motion ?? data.configs?.writer)?.model ? 'explicit' : 'cli-default-unresolved', promptHash: createHash('sha256').update(QUALITY_JUDGE_SYSTEM).digest('hex') } };
  };
  const propose = async (request: LabProposalContext): Promise<LabProposal> => {
    const started = Date.now();
    const dir = checkNamespace(request.namespace);
    const snapshot = request.failures.map(failure => failure.input).find(input => input && typeof input === 'object' && !Array.isArray(input) && 'configs' in input);
    if (!snapshot) throw new Error('开发样本缺少角色配置，无法运行改进提案');
    const { group } = team(dir, record(snapshot));
    const raw = await agents.executeJson(IMPROVEMENT_SYSTEM, { component: request.component, parent: request.parent ?? null, round: request.round, failures: request.failures }, { signal: request.signal, execution: { mode: 'live', taskType: 'improvement.propose' }, agent: { groupId: group, role: 'writer', purpose: '根据开发失败提出改进候选', fresh: true } });
    return { ...raw, cost: { durationMs: Date.now() - started, modelCalls: 1 } } as unknown as LabProposal;
  };
  return { execute, judge, propose, capture: async ({ projectId, taskType }) => json(options.studio.captureEvaluation(projectId, taskType)), supportedComponents: ['writing.prompt', 'motion.prompt', 'memory.retrieval', 'workflow.review'] };
}
