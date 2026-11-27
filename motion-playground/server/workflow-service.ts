import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { MemoryService } from './memory-service.js';
import { PlannerService } from './planner-service.js';
import { CandidateService } from './candidate-service.js';
import { parseMotionStates } from '../src/overlay/motion-states.js';
import { itemTimingSpeed } from '../src/effects/hud/timedItems.js';
import { chooseCandidate, candidatePreviewDoc, selectedCandidateDoc, normalizeStyleOptions, type CandidatePlan, type CandidateOption, type VisualStyle } from '../src/workflow/candidate-domain.js';
import { planToOverlay, parseItemTimes, validateSubtitles, type EditingPlan, type CatalogEntry } from '../src/overlay/editing-domain.mjs';
import { COMMON_CARD_CONTROLS } from '../src/overlay/common-controls.js';
import { TEMPORAL_CONTROLS_BY_KIND } from '../src/overlay/temporal-controls.js';
import type { WorkflowDoc as OverlayDoc, WorkflowCard, WorkflowRun, WorkflowInput, WorkflowActionInput, WorkflowSaveEditInput, WorkflowReview, WorkflowIssue, WorkflowPatch, WorkflowProposal, WorkflowEvidence } from '../src/workflow/types.js';
import { WRITER_PROMPT, REVIEWER_PROMPT, DISPATCHER_PROMPT } from './workflow-prompts.js';
import { roleModelOptions } from './agent-bridge.js';
import { observation, observationEvent } from './observability.js';
import { chooseStudioCandidate } from './studio-candidates.js';
import { iconSlots } from '../src/effects/icon-assets.js';
import { sceneParamErrors } from '../src/effects/imported/scene-pack/validate.js';

const execFileAsync = promisify(execFile);
const clone = <T>(v: T): T => structuredClone(v);
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const object = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('工作流数据格式不完整'); return v as Record<string, unknown>; };
const now = () => new Date().toISOString();
// Quotes are evidence: percent signs, units, minus signs and decimals must survive.
const textKey = (s: string) => s.normalize('NFKC').replace(/\s+/gu, '');
class SourceQuoteError extends Error {}
const changedCardFields = (before: WorkflowCard | undefined, after: WorkflowCard | undefined) => {
  if (!before || !after) return ['kind', 'start', 'end', ...Object.keys((after ?? before)!.params).map(key => 'params.' + key), after ? 'added' : 'deleted'];
  return ['kind', 'start', 'end', 'seg', ...new Set([...Object.keys(before.params), ...Object.keys(after.params)].map(key => 'params.' + key))].filter(field => {
    const value = (card: WorkflowCard) => field.startsWith('params.') ? card.params[field.slice(7)] : (card as unknown as Record<string, unknown>)[field];
    return JSON.stringify(value(before)) !== JSON.stringify(value(after));
  });
};
const liveStatuses = new Set(['queued', 'analyzing', 'planning', 'reviewing', 'repairing', 'exporting']);
type ExportResult = { ok?: boolean; mov: string | null; webm?: string | null };
export interface WorkflowOptions {
  agentMode?: boolean;
  registerAgents?: (id: string, name: string) => void;
  baseUrl: string | (() => string);
  dir?: string;
  planner?: (run: WorkflowRun, signal: AbortSignal) => Promise<EditingPlan>;
  styles?: (run: WorkflowRun, signal: AbortSignal) => Promise<VisualStyle[]>;
  candidates?: (run: WorkflowRun, style: VisualStyle, signal: AbortSignal) => Promise<CandidatePlan>;
  regenerateCandidates?: (run: WorkflowRun, segmentId: string, feedback: string, signal: AbortSignal) => Promise<CandidateOption[]>;
  review?: (run: WorkflowRun, signal: AbortSignal) => Promise<WorkflowReview>;
  reviewInstructions?: () => string | undefined;
  reviewSystem?: () => string | undefined;
  exporter?: (doc: OverlayDoc, signal: AbortSignal) => Promise<ExportResult>;
  verifyMov?: (file: string, duration: number, fps: number) => Promise<void>;
  mediaValidator?: (input: WorkflowInput, signal: AbortSignal) => Promise<void>;
}

export class WorkflowService {
  private readonly memory: MemoryService;
  private readonly options: WorkflowOptions;
  private readonly file: string;
  private runs = new Map<string, WorkflowRun>();
  private workers = new Map<string, { controller: AbortController; token: string; done: Promise<void> }>();
  private closed = false;
  constructor(memory: MemoryService, options: WorkflowOptions) {
    this.memory = memory;
    this.options = options;
    const dir = options.dir ?? path.join(memory.store.dir, 'workflows');
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'runs.json');
    if (fs.existsSync(this.file)) {
      const stored = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { runs?: WorkflowRun[] };
      if (!Array.isArray(stored.runs)) throw new Error('工作流存档格式无效，原文件已保留');
      for (const run of stored.runs) {
        if (liveStatuses.has(run.status)) {
          run.status = 'failed'; run.revision++; run.error = '服务中断，进度已保存。点击重试从已保存方案继续。'; run.message = run.error; run.updatedAt = now();
          for (const revision of run.candidateRevisions ?? []) if (revision.status === 'running') { revision.status = 'failed'; revision.error = run.error; revision.completedAt = now(); }
        }
        if (this.options.agentMode) { run.input.agentMode = 'cli'; this.options.registerAgents?.(run.id, run.name); }
        this.runs.set(run.id, run);
      }
      this.persist();
    }
  }
  private baseUrl() { return typeof this.options.baseUrl === 'function' ? this.options.baseUrl() : this.options.baseUrl; }
  state() { return { runs: [...this.runs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(clone) }; }
  get(id: string) { const run = this.runs.get(id); if (!run) throw new Error('工作流不存在'); return clone(run); }
  private persist() {
    const tmp = this.file + '.' + randomUUID() + '.tmp';
    try { fs.writeFileSync(tmp, JSON.stringify({ version: 1, runs: [...this.runs.values()] }), { mode: 0o600 }); fs.renameSync(tmp, this.file); }
    finally { fs.rmSync(tmp, { force: true }); }
  }
  private update(id: string, change: (run: WorkflowRun) => void, token?: string) {
    if (token && this.workers.get(id)?.token !== token) throw new Error('本次执行已停止');
    const current = this.runs.get(id); if (!current) throw new Error('工作流不存在');
    const next = clone(current); change(next); next.revision++; next.updatedAt = now();
    this.refreshStudioQuality(next, current);
    this.runs.set(id, next);
    try { this.persist(); } catch (error) { this.runs.set(id, current); throw error; }
    if (next.status !== current.status) observationEvent('workflow.status', { runId: id, mode: next.evaluation ? 'live' : 'production', status: next.status, previousStatus: current.status, revision: next.planRevision, repairRound: next.repairRound });
    return clone(next);
  }
  private refreshStudioQuality(next: WorkflowRun, current?: WorkflowRun) {
    if (!next.input.studioManaged || !next.doc) return;
    const docHash = hash(next.doc);
    if (!next.quality || next.quality.planRevision !== next.planRevision || next.quality.docHash !== docHash) {
      next.quality = { planRevision: next.planRevision, docHash, structure: 'passed', status: 'pending' };
    }
    if (['reviewing', 'repairing', 'queued'].includes(next.status)) next.quality.status = 'reviewing';
    else if ((next.status === 'failed' || next.status === 'cancelled') && current?.status !== 'exporting') next.quality.status = next.status;
    else if (next.status === 'awaiting_approval') next.quality.status = 'needs_attention';
    else if (next.status === 'needs_attention' && current?.status !== next.status && next.quality.status !== 'passed') next.quality.status = 'needs_attention';
  }
  private localAsset(url: string) {
    if (!url.startsWith('/') || url.startsWith('//')) throw new Error('请导入本地音频或背景素材');
    const parsed = new URL(url, this.baseUrl());
    const publicDir = path.resolve(this.memory.root, 'public');
    const file = path.resolve(publicDir, '.' + decodeURIComponent(parsed.pathname));
    if (!file.startsWith(publicDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('本地素材不存在，请重新导入');
    const real = fs.realpathSync(file);
    if (!real.startsWith(fs.realpathSync(publicDir) + path.sep)) throw new Error('素材必须保存在本项目内');
    return real;
  }
  create(raw: Record<string, unknown>) {
    const planner = new PlannerService(this.memory);
    const meta = planner.meta(raw);
    const catalog = planner.catalog(raw.catalog);
    const script = String(raw.script ?? '').trim();
    if (!script || script.length > 100_000) throw new Error('请填写已定稿口播原稿，最多十万字');
    const audioUrl = String(raw.audioUrl ?? ''); this.localAsset(audioUrl);
    if (!/\.(?:mp3|wav|m4a|aac|flac|ogg|opus|aif|aiff|wma|mp4|mov)(?:\?|$)/i.test(audioUrl)) throw new Error('请选择音频文件');
    const backgroundUrl = typeof raw.backgroundUrl === 'string' && raw.backgroundUrl ? raw.backgroundUrl : undefined;
    if (backgroundUrl) {
      this.localAsset(backgroundUrl);
      if (!/\.(?:png|jpe?g|webp|mp4|mov|webm)(?:\?|$)/i.test(backgroundUrl)) throw new Error('审片背景仅支持PNG/JPEG/WebP图片或MP4/MOV/WebM视频');
    }
    const config = this.memory.models.publicConfig();
    const requested = raw.profiles ? object(raw.profiles) : {};
    const profiles: WorkflowInput['profiles'] = {};
    for (const role of ['writer', 'storyboard', 'reviewer', 'dispatcher'] as const) {
      const id = String(requested[role] || config.activeProfileId || '');
      if (id && !config.profiles.some(p => p.id === id)) throw new Error('角色模型配置不存在');
      if (id) profiles[role] = id;
    }
    if (raw.selectionMode !== undefined && raw.selectionMode !== 'candidates') throw new Error('动效选择模式无效');
    const input: WorkflowInput = { name: meta.name, script, subtitles: clone(meta.subtitles), duration: meta.duration, fps: meta.fps, audioUrl, backgroundUrl, catalog: clone(catalog), notes: meta.notes, excludedIndices: meta.excludedIndices, profiles, ...(raw.selectionMode === 'candidates' ? { selectionMode: 'candidates' as const } : {}) };
    const run: WorkflowRun = { id: randomUUID(), name: input.name, revision: 1, status: 'draft', createdAt: now(), updatedAt: now(), input, planRevision: 0, repairRound: 0, maxRepairRounds: 2, history: [], reviews: [], proposals: [], decisionEvents: [], message: '已保存定稿原文、音频和字幕，准备开始。' };
    if (raw.evaluation !== undefined) {
      if (process.env.OVERLAY_EVAL_ISOLATED !== '1') throw new Error('批量实验只能在独立测评服务执行');
      const evaluation = object(raw.evaluation);
      if (typeof evaluation.caseId !== 'string' || typeof evaluation.initialMemoryHash !== 'string') throw new Error('测评缺少样本标识与初始记忆指纹');
      run.evaluation = { caseId: evaluation.caseId, initialMemoryHash: evaluation.initialMemoryHash, selection: evaluation.selection ?? null };
    }
    if (this.options.agentMode) { run.input.agentMode = 'cli'; this.options.registerAgents?.(run.id, run.name); }
    this.runs.set(run.id, run); this.persist(); return clone(run);
  }
  action(input: WorkflowActionInput) {
    const run = this.get(String(input.id));
    if (run.revision !== Number(input.revision)) throw new Error('任务已有新状态，请刷新后再操作');
    if (input.action === 'cancel') {
      this.workers.get(run.id)?.controller.abort(); this.workers.delete(run.id);
      return this.update(run.id, r => {
        for (const revision of r.candidateRevisions ?? []) if (revision.status === 'running') { revision.status = 'cancelled'; revision.completedAt = now(); }
        r.status = 'cancelled'; r.message = '任务已停止，已有方案和证据保留。';
      });
    }
    if (this.workers.has(run.id)) throw new Error('任务正在进行，请等待或停止');
    if (input.action === 'select_style') {
      if (run.input.selectionMode !== 'candidates' || run.status !== 'awaiting_style' || !run.styleOptions?.some(style => style.id === input.styleId)) throw new Error('请选择当前方案中的整体风格');
      const next = this.update(run.id, r => { r.selectedStyleId = input.styleId; r.status = 'queued'; r.message = '已选择整体风格，正在生成每段的可预览方案。'; delete r.error; });
      this.enqueue(run.id, 'run'); return next;
    }
    if (input.action === 'select_candidate') return this.selectCandidate(run, input);
    if (input.action === 'regenerate_segment') {
      if (run.input.selectionMode !== 'candidates' || !run.candidatePlan || !['awaiting_selection', 'ready', 'needs_attention', 'completed', 'failed', 'cancelled'].includes(run.status)) throw new Error('请先生成可选择的分段方案，再局部重做');
      if (run.candidatePlan.revision !== Number(input.candidateRevision)) throw new Error('候选方案已有新版本，请刷新后再局部重做');
      const segmentId = String(input.segmentId ?? ''), segment = run.candidatePlan.segments.find(value => value.id === segmentId);
      if (!segment) throw new Error('要局部重做的段落不存在');
      if (segment.subtitleIndices.every(index => run.input.excludedIndices?.includes(index))) throw new Error('这段已指定留空，请先修改留空要求');
      const feedback = typeof input.feedback === 'string' ? input.feedback.trim() : '';
      if (!feedback || feedback.length > 4000) throw new Error('请填写这段的修改要求，最多4000字');
      const revisionId = randomUUID();
      const next = this.update(run.id, r => {
        (r.candidateRevisions ??= []).push({ id: revisionId, segmentId, baseCandidateRevision: run.candidatePlan!.revision, feedback, status: 'running', createdAt: now() });
        r.status = 'planning'; r.message = '正在按本段反馈生成新的画面备选，当前已选方案保持原样。'; delete r.error;
      });
      this.enqueue(run.id, 'regenerate', revisionId); return next;
    }
    if (input.action === 'confirm_selections') {
      if (run.input.selectionMode !== 'candidates' || !run.candidatePlan || run.candidatePlan.revision !== Number(input.candidateRevision)) throw new Error('候选方案已有新版本，请刷新后再确认');
      if (!['awaiting_selection', 'ready', 'needs_attention'].includes(run.status)) throw new Error('当前方案不能确认候选');
      const doc = run.doc ?? selectedCandidateDoc(run.candidatePlan, run.input, run.id);
      this.validateDoc(doc, run.input);
      const next = this.update(run.id, r => {
        if (!r.doc) {
          r.doc = clone(doc); r.initialDoc = clone(doc); r.planRevision = 1;
          r.history.push({ revision: 1, doc: clone(doc), actor: 'user', reason: '用户确认逐段动效及组合结构', createdAt: now() });
          for (const card of doc.cards) r.decisionEvents.push({ id: randomUUID(), cardId: card.id, actor: 'user', origin: 'user_manual', scope: 'project', changedFields: ['kind', 'params', 'start', 'end'], resultRevision: 1, createdAt: now(), after: clone(card) as unknown as Record<string, unknown> });
        }
        r.status = 'queued'; r.message = '动效选择已确认，正在审片；文案、位置和时间可自动修正，更换模板需要确认。'; delete r.error;
      });
      this.enqueue(run.id, 'run'); return next;
    }
    if (input.action === 'retry_memory') {
      if (run.status !== 'completed' || !run.doc || !run.export?.memoryError || run.export.planRevision !== run.planRevision) throw new Error('当前版本没有需要重试的记忆记录');
      if (!run.export.motionMov || !run.export.subtitleMov) throw new Error('两份透明MOV尚未完整交付，不能重试记忆记录');
      const next = this.update(run.id, r => { r.message = '正在重试保存已完成交付的记忆案例。'; });
      this.enqueue(run.id, 'retry_memory'); return next;
    }
    if (input.action === 'approve' || input.action === 'reject') {
      const proposal = run.proposals.find(p => p.id === input.proposalId && p.status === 'pending');
      if (!proposal || proposal.basePlanRevision !== run.planRevision || proposal.baseHash !== hash(run.doc)) throw new Error('提案已失效，不能将旧确认用于新方案');
      if (run.status !== 'awaiting_approval') throw new Error('当前没有等待确认的修改');
      if (input.action === 'reject') return this.update(run.id, r => { const p = r.proposals.find(p => p.id === proposal.id)!; p.status = 'rejected'; p.resolvedAt = now(); r.status = 'needs_attention'; r.message = '已保留原模板；更换提案未执行，需要人工处理原问题。'; });
      const next = this.update(run.id, r => { const p = r.proposals.find(p => p.id === proposal.id)!; p.status = 'approved'; p.resolvedAt = now(); r.status = 'queued'; r.message = '已确认本版本的模板更换，正在返工。'; delete r.error; });
      this.enqueue(run.id, 'approve', proposal.id); return next;
    }
    if (input.action === 'export') {
      if (run.input.studioManaged && (run.quality?.status !== 'passed' || run.quality.userConfirmedRevision !== run.planRevision || run.quality.userConfirmedHash !== hash(run.doc))) throw new Error('当前选型尚未通过审片和版本确认');
      if (run.status !== 'ready') throw new Error('请先完成审片，再导出透明视频');
      const next = this.update(run.id, r => { r.status = 'exporting'; r.message = '正在分别导出动效和字幕透明 MOV。'; delete r.error; });
      this.enqueue(run.id, 'export'); return next;
    }
    if (!['start', 'retry'].includes(input.action)) throw new Error('操作不支持');
    if (input.action === 'start' && run.status !== 'draft') throw new Error('任务已经开始，请使用重试');
    if (input.action === 'retry' && !['failed', 'cancelled', 'needs_attention'].includes(run.status)) throw new Error('当前任务不需要重试');
    const next = this.update(run.id, r => { r.status = 'queued'; r.message = r.doc ? '从已有方案继续审片。' : '开始分析定稿口播。'; delete r.error; });
    this.enqueue(run.id, 'run'); return next;
  }
  adoptStudioPlan(raw: Record<string, unknown>) {
    const created = this.create(raw);
    const doc = clone(object(raw.doc)) as unknown as OverlayDoc;
    doc.version = 1; doc.duration = created.input.duration; doc.fps = created.input.fps;
    doc.subtitles = clone(created.input.subtitles); doc.projectId = created.id; doc.projectName = created.name;
    this.validateDoc(doc, created.input);
    return this.update(created.id, run => {
      run.input.studioManaged = true;
      if (typeof raw.studioProjectId === 'string' && raw.studioProjectId.trim()) run.input.studioProjectId = raw.studioProjectId.slice(0, 200);
      run.doc = doc; run.initialDoc = clone(doc); run.planRevision = 1;
      run.status = 'needs_attention'; run.message = '方案已通过结构校验，等待你确认选型；尚未进行人工验收。';
      run.history.push({ revision: 1, doc: clone(doc), actor: 'director', reason: '总管提交候选方案', createdAt: now() });
    });
  }
  /** Quality review never grants production/export confirmation for a changed document. */
  async reviewStudioSelection(id: string, revision: number, options: { signal?: AbortSignal } = {}) {
    const run = this.get(id);
    if (!run.input.studioManaged || run.revision !== revision || !run.doc || this.workers.has(id)) throw new Error('选型方案已变化或正在执行，请刷新后再审片');
    this.validateDoc(run.doc, run.input);
    options.signal?.throwIfAborted();
    this.options.registerAgents?.(run.id, run.name);
    this.update(id, next => { if (next.quality) { delete next.quality.userConfirmedRevision; delete next.quality.userConfirmedHash; delete next.quality.userConfirmedAt; } next.status = 'queued'; next.message = '正在检查当前方案的语义、真实关键帧和时间；局部修复后需要重新确认版本。'; delete next.error; });
    this.enqueue(id, 'run');
    const cancel = () => {
      const active = this.workers.get(id);
      if (active) this.action({ id, revision: this.get(id).revision, action: 'cancel' });
    };
    options.signal?.addEventListener('abort', cancel, { once: true });
    try { await this.idle(id); return this.get(id); }
    finally { options.signal?.removeEventListener('abort', cancel); }
  }
  approveStudioSelection(id: string, revision: number) {
    const run = this.get(id);
    if (!run.input.studioManaged || run.revision !== revision || !run.doc || this.workers.has(id)) throw new Error('选型方案已变化，请重新确认');
    this.validateDoc(run.doc, run.input);
    if (run.quality?.status !== 'passed' || run.quality.planRevision !== run.planRevision || run.quality.docHash !== hash(run.doc)) throw new Error('请先完成当前版本的独立审片，再确认选型');
    return this.update(id, next => {
      next.quality!.userConfirmedRevision = next.planRevision; next.quality!.userConfirmedHash = hash(next.doc); next.quality!.userConfirmedAt = now();
      next.status = 'ready'; next.message = '当前版本已完成质量审片和你的选型确认，可以发起导出确认。';
    });
  }
  correctStudioSubtitles(id: string, revision: number, subtitles: WorkflowInput['subtitles'], commit: (run: WorkflowRun) => void) {
    const current = this.get(id);
    if (!current.input.studioManaged || current.revision !== revision || !current.doc) throw new Error('字幕关联方案已变化，请刷新后再校对');
    if (this.workers.has(id) || liveStatuses.has(current.status)) throw new Error('方案任务正在进行，请等待或停止后再校对字幕');
    if (subtitles.length !== current.input.subtitles.length || subtitles.some((cue, index) => cue.start !== current.input.subtitles[index].start || cue.end !== current.input.subtitles[index].end || typeof cue.text !== 'string' || !cue.text.trim())) throw new Error('字幕校对只能修改文字，不能改变条数或时间');
    const next = clone(current);
    next.input.subtitles = clone(subtitles); next.doc!.subtitles = clone(subtitles);
    // Preserve the original motion baseline for preference attribution.
    if (next.initialDoc) next.initialDoc.subtitles = clone(subtitles);
    for (const doc of [next.doc, next.initialDoc]) for (const range of doc?.excludedRanges ?? []) range.text = subtitles.filter(cue => cue.start < range.end && cue.end > range.start).map(cue => cue.text).join(' / ');
    delete next.analysis;
    if (next.plan) {
      next.plan.subtitles = clone(subtitles);
      for (const segment of [...next.plan.segments, ...(next.plan.originalSegments ?? [])]) segment.text = segment.subtitleIndices.map(index => subtitles[index]?.text ?? '').join(' ');
    }
    if (next.candidatePlan) {
      next.candidatePlan.revision++;
      for (const segment of next.candidatePlan.segments) segment.text = segment.subtitleIndices.map(index => subtitles[index]?.text ?? '').join(' ');
    }
    next.reviews = [];
    for (const proposal of next.proposals) if (proposal.status === 'pending' || proposal.status === 'approved') { proposal.status = 'rejected'; proposal.resolvedAt = now(); }
    delete next.export; delete next.partialOutput; delete next.error;
    next.planRevision++; next.repairRound = 0; next.revision++; next.updatedAt = now();
    next.history.push({ revision: next.planRevision, doc: clone(next.doc!), actor: 'user', reason: '用户校对字幕文字，保留全部动效和时间', createdAt: now() });
    next.status = 'needs_attention'; next.message = '字幕文字已校对，动效与时间保持不变；请重新确认选型后导出。';
    this.validateDoc(next.doc!, next.input);
    this.refreshStudioQuality(next, current);
    this.runs.set(id, next);
    let persisted = false;
    try { this.persist(); persisted = true; commit(clone(next)); }
    catch (error) {
      this.runs.set(id, current);
      if (persisted) this.persist();
      throw error;
    }
    return clone(next);
  }
  selectStudioCandidate(id: string, revision: number, segmentId: string, candidateId: string, commit: (run: WorkflowRun) => void) {
    const current = this.get(id);
    if (!current.input.studioManaged || current.revision !== revision || !current.doc) throw new Error('动效方案已变化，请刷新后再选择');
    if (this.workers.has(id) || liveStatuses.has(current.status)) throw new Error('方案任务正在进行，请等待或停止后再选择');
    const choice = chooseStudioCandidate(current, segmentId, candidateId);
    if (!choice.changed) return current;
    this.validateDoc(choice.doc, current.input);
    const next = clone(current);
    next.doc = choice.doc; next.studioCandidates = choice.snapshot;
    next.planRevision++; next.repairRound = 0; next.revision++; next.updatedAt = now();
    for (const cardId of new Set([...current.doc.cards.map(card => card.id), ...next.doc.cards.map(card => card.id)])) {
      const before = current.doc.cards.find(card => card.id === cardId), after = next.doc.cards.find(card => card.id === cardId), fields = changedCardFields(before, after);
      if (fields.length) next.decisionEvents.push({ id: randomUUID(), cardId, actor: 'user', origin: 'user_feedback', scope: 'project', changedFields: fields, baseRevision: current.planRevision, resultRevision: next.planRevision, createdAt: now(), before: before ? clone(before) as unknown as Record<string, unknown> : undefined, after: after ? clone(after) as unknown as Record<string, unknown> : undefined });
    }
    next.reviews = [];
    for (const proposal of next.proposals) if (proposal.status === 'pending' || proposal.status === 'approved') { proposal.status = 'rejected'; proposal.resolvedAt = now(); }
    delete next.export; delete next.partialOutput; delete next.error;
    next.history.push({ revision: next.planRevision, doc: clone(next.doc), actor: 'user', reason: '用户选择现有动效组合预置，仅修改指定段落', createdAt: now() });
    next.status = 'needs_attention'; next.message = '本段组合已更新，字幕与其他段落保持不变；请重新确认选型后导出。';
    this.refreshStudioQuality(next, current);
    this.runs.set(id, next);
    let persisted = false;
    try { this.persist(); persisted = true; commit(clone(next)); }
    catch (error) { this.runs.set(id, current); if (persisted) this.persist(); throw error; }
    return clone(next);
  }
  exportStudio(id: string, planRevision: number, docHash: string) {
    const run = this.get(id);
    if (!run.input.studioManaged || run.planRevision !== planRevision || hash(run.doc) !== docHash || this.workers.has(id)) throw new Error('导出授权与当前方案不一致');
    if (!['ready', 'failed', 'cancelled'].includes(run.status)) throw new Error('当前方案不能导出');
    if (run.quality?.status !== 'passed' || run.quality.userConfirmedRevision !== run.planRevision || run.quality.userConfirmedHash !== docHash) throw new Error('当前方案尚未完成质量审片和版本确认，不能沿用旧导出授权');
    const ready = run.status === 'ready' ? run : this.update(id, next => { next.status = 'ready'; delete next.error; });
    return this.action({ id, revision: ready.revision, action: 'export' });
  }
  saveEdit(input: WorkflowSaveEditInput) {
    const run = this.get(String(input.id));
    if (run.revision !== Number(input.revision)) throw new Error('任务已有新状态，请刷新后再保存修改');
    if (this.workers.has(run.id) || liveStatuses.has(run.status)) throw new Error('任务正在进行，请等待或停止后再保存修改');
    if (!run.doc) throw new Error('请先生成分镜方案');
    const raw = object(input.doc);
    if (!Array.isArray(raw.cards) || raw.cards.length > 1000) throw new Error('编辑方案缺少卡片或卡片过多');
    if (raw.version !== 1 || raw.duration !== run.input.duration || raw.fps !== run.input.fps || JSON.stringify(raw.subtitles) !== JSON.stringify(run.input.subtitles)) throw new Error('人工编辑也不能修改锁定字幕、总时长或帧率');
    if (JSON.stringify(raw.excludedRanges) !== JSON.stringify(run.doc.excludedRanges)) throw new Error('请保留本任务指定的动效留空范围');
    const doc = clone(run.doc);
    doc.cards = raw.cards.map(v => {
      const c = object(v);
      if (typeof c.id !== 'string' || !c.id.trim() || c.id.length > 200 || typeof c.kind !== 'string') throw new Error('编辑卡片标识无效');
      if (c.lintOff) throw new Error('不能通过免检标记隐藏审片问题');
      const card: WorkflowCard = { id: c.id, kind: c.kind, start: Number(c.start), end: Number(c.end), params: clone(object(c.params)) };
      if (typeof c.seg === 'string') card.seg = c.seg.slice(0, 200);
      const indices = run.input.subtitles.flatMap((s, i) => s.start < card.end && s.end > card.start ? [i] : []);
      const previous = run.doc!.cards.find(old => old.id === card.id);
      if (previous && !changedCardFields(previous, card).length) return clone(previous);
      const addedSegment = !previous ? run.candidatePlan?.segments.find(segment => card.start >= segment.start && card.end <= segment.end) : undefined;
      card.source = { ...previous?.source, ...(addedSegment ? { segmentId: addedSegment.id, layerId: 'manual-' + card.id } : {}), subtitleIndices: indices, contentType: previous?.source?.contentType ?? 'other', reason: '用户在编辑台修改', choiceSource: 'user', feedback: '', templateLocked: true };
      const def = run.input.catalog.find(effect => effect.id === card.kind);
      if (def) {
        const locked = new Set(previous?.source?.manualIconSlots ?? []);
        for (const slot of iconSlots(def)) {
          const before = previous?.params[slot.key] ?? def.defaults[slot.key], after = card.params[slot.key] ?? def.defaults[slot.key];
          if (slot.column === undefined) {
            if (JSON.stringify(before) !== JSON.stringify(after)) locked.add(slot.key);
          } else {
            const oldRows = String(before ?? '').split('\n'), rows = String(after ?? '').split('\n');
            rows.forEach((row, index) => { if ((oldRows[index]?.split('|')[slot.column!] ?? '') !== (row.split('|')[slot.column!] ?? '')) locked.add(slot.key + ':' + index); });
          }
        }
        if (locked.size) card.source.manualIconSlots = [...locked];
      }
      return card;
    }).filter(c => c.kind !== 'caption-track');
    const changedSegments = new Set(run.doc.cards.filter(before => before.source?.segmentId && (!doc.cards.some(after => after.id === before.id) || doc.cards.find(after => after.id === before.id)?.kind !== before.kind)).map(card => card.source!.segmentId!));
    for (const card of doc.cards) if (!run.doc.cards.some(before => before.id === card.id)) {
      for (const segment of run.candidatePlan?.segments ?? []) if (segment.start < card.end && segment.end > card.start) changedSegments.add(segment.id);
    }
    for (const card of doc.cards) if (card.source?.segmentId && changedSegments.has(card.source.segmentId)) delete card.source.candidateId;
    for (const field of ['theme', 'glow', 'font', 'inkColor', 'accentColor'] as const) {
      if (raw[field] === undefined) { delete doc[field]; continue; }
      if (field === 'glow' ? typeof raw[field] !== 'boolean' : typeof raw[field] !== 'string') throw new Error('编辑方案的显示设置无效');
      if (field === 'theme' && !['dark', 'light'].includes(String(raw[field]))) throw new Error('编辑方案底色仅支持dark或light');
      if (field === 'accentColor' && !/^#[\da-f]{6}$/i.test(String(raw[field]))) throw new Error('整体强调色需要六位HEX颜色');
      (doc as unknown as Record<string, unknown>)[field] = raw[field];
    }
    if (raw.cam !== undefined && raw.cam !== doc.cam) throw new Error('背景素材请在任务创建时导入，编辑台不能替换本任务背景');
    this.validateDoc(doc, run.input);
    const events = [...new Set([...run.doc.cards.map(c => c.id), ...doc.cards.map(c => c.id)])].flatMap(cardId => {
      const before = run.doc!.cards.find(c => c.id === cardId), after = doc.cards.find(c => c.id === cardId);
      const fields = changedCardFields(before, after);
      return fields.length ? [{ id: randomUUID(), cardId, actor: 'user' as const, origin: 'user_manual' as const, scope: input.scope === 'user' ? 'user' as const : 'project' as const, reason: String(input.reason ?? '用户保存编辑台修改').trim().slice(0, 2000), changedFields: fields, baseRevision: run.planRevision, resultRevision: run.planRevision + 1, createdAt: now(), before: before ? clone(before) as unknown as Record<string, unknown> : undefined, after: after ? clone(after) as unknown as Record<string, unknown> : undefined }] : [];
    });
    if (!events.length && hash(doc) === hash(run.doc)) throw new Error('方案没有新的人工修改');
    return this.update(run.id, r => {
      r.doc = doc; r.planRevision++; r.repairRound = 0; r.decisionEvents.push(...events);
      if (r.candidatePlan && changedSegments.size) {
        r.candidatePlan.revision++;
        for (const segment of r.candidatePlan.segments) if (changedSegments.has(segment.id)) segment.selectedCandidateId = null;
      }
      for (const proposal of r.proposals) if (proposal.status === 'pending' || proposal.status === 'approved') { proposal.status = 'rejected'; proposal.resolvedAt = now(); }
      if (r.candidatePlan) r.reviews = [];
      delete r.export; delete r.partialOutput; delete r.error;
      r.history.push({ revision: r.planRevision, doc: clone(doc), actor: 'user', reason: '用户保存编辑台修改', createdAt: now() });
      r.status = 'needs_attention'; r.message = '人工修改已保存，请点击继续审片检查此版本。';
    });
  }
  private selectCandidate(run: WorkflowRun, input: WorkflowActionInput) {
    const selectable = ['awaiting_selection', 'ready', 'needs_attention', 'completed'].includes(run.status) || !!run.doc && ['failed', 'cancelled'].includes(run.status);
    if (run.input.selectionMode !== 'candidates' || !run.candidatePlan || !selectable) throw new Error('当前任务不能选择候选动效');
    if (run.candidatePlan.revision !== Number(input.candidateRevision)) throw new Error('候选方案已有新版本，请刷新后再选择');
    const plan = chooseCandidate(run.candidatePlan, String(input.segmentId ?? ''), String(input.candidateId ?? ''));
    let doc: OverlayDoc | undefined;
    if (run.doc) {
      const replacement = candidatePreviewDoc(plan, String(input.segmentId), String(input.candidateId), run.input);
      doc = { ...clone(run.doc), cards: [...run.doc.cards.filter(card => card.source?.segmentId !== input.segmentId).map(clone), ...replacement.cards.map(clone)] };
      this.validateDoc(doc, run.input);
    }
    return this.update(run.id, r => {
      r.candidatePlan = plan;
      if (!doc) { r.message = '本段选择已保存，请继续选择其他段落。'; return; }
      const previous = r.doc!;
      r.doc = doc; r.planRevision++; r.repairRound = 0; r.reviews = [];
      for (const proposal of r.proposals) if (proposal.status === 'pending' || proposal.status === 'approved') { proposal.status = 'rejected'; proposal.resolvedAt = now(); }
      delete r.export; delete r.partialOutput; delete r.error;
      for (const cardId of new Set([...previous.cards, ...doc.cards].filter(card => card.source?.segmentId === input.segmentId).map(card => card.id))) {
        const before = previous.cards.find(card => card.id === cardId), after = doc.cards.find(card => card.id === cardId);
        r.decisionEvents.push({ id: randomUUID(), cardId, actor: 'user', origin: 'user_manual', scope: 'project', changedFields: changedCardFields(before, after), baseRevision: r.planRevision - 1, resultRevision: r.planRevision, createdAt: now(), before: before ? clone(before) as unknown as Record<string, unknown> : undefined, after: after ? clone(after) as unknown as Record<string, unknown> : undefined });
      }
      r.history.push({ revision: r.planRevision, doc: clone(doc), actor: 'user', reason: '用户切换本段候选，其他段落保持当前修改', createdAt: now() });
      r.status = 'needs_attention'; r.message = '本段动效已切换，旧审片与导出已作废，请继续审片。';
    });
  }
  private enqueue(id: string, mode: 'run' | 'approve' | 'export' | 'retry_memory' | 'regenerate', proposalId?: string) {
    const controller = new AbortController(), token = randomUUID();
    const done = Promise.resolve().then(() => observation('workflow.' + mode, { runId: id, revision: this.get(id).planRevision, operation: mode, mode: this.get(id).evaluation ? 'live' : 'production' }, async () => {
      if (mode === 'regenerate') await this.regenerateSegment(id, proposalId!, token, controller.signal);
      else if (mode === 'retry_memory') await this.retryMemory(id, token, controller.signal);
      else if (mode === 'export') await this.exportRun(id, token, controller.signal);
      else {
        if (mode === 'approve') this.applyProposal(id, proposalId!, token);
        await this.execute(id, token, controller.signal);
      }
    })).catch(error => {
      if (this.workers.get(id)?.token !== token || this.closed) return;
      this.update(id, r => {
        r.status = controller.signal.aborted ? 'cancelled' : 'failed'; r.error = error instanceof Error ? error.message : '工作流未完成'; r.message = r.error;
        if (mode === 'regenerate') {
          const revision = r.candidateRevisions?.find(value => value.id === proposalId);
          if (revision?.status === 'running') { revision.status = controller.signal.aborted ? 'cancelled' : 'failed'; revision.error = r.error; revision.completedAt = now(); }
        }
      }, token);
    }).finally(() => { if (this.workers.get(id)?.token === token) this.workers.delete(id); });
    this.workers.set(id, { controller, token, done });
  }
  private async regenerateSegment(id: string, revisionId: string, token: string, signal: AbortSignal) {
    const run = this.get(id), revision = run.candidateRevisions?.find(value => value.id === revisionId);
    if (!revision || revision.status !== 'running' || !run.candidatePlan || run.candidatePlan.revision !== revision.baseCandidateRevision) throw new Error('局部重做请求已失效，当前方案保持原样');
    const segment = run.candidatePlan.segments.find(value => value.id === revision.segmentId);
    if (!segment) throw new Error('局部重做段落已失效');
    const candidates: CandidateOption[] = this.options.regenerateCandidates
      ? await this.options.regenerateCandidates(run, segment.id, revision.feedback, signal)
      : await new CandidateService(this.memory).regenerate(run, segment.id, revision.feedback, signal);
    signal.throwIfAborted();
    if (!Array.isArray(candidates) || !candidates.length || candidates.length > 3) throw new Error('局部重做需要返回1–3个可执行备选，原方案已保留');
    const resultRevision = run.candidatePlan.revision + 1;
    const additions = candidates.map((candidate, index) => {
      const next = clone(candidate), originalId = typeof candidate.id === 'string' ? candidate.id.replace(/[^\w-]/g, '').slice(0, 35) : 'option';
      next.id = `r${resultRevision}-${index + 1}-${originalId || 'option'}`;
      if (!Array.isArray(next.cards) || next.cards.length > 3) throw new Error('局部重做的组合结构无效');
      next.cards = next.cards.map((card, layer) => {
        if (card.start < segment.start || card.end > segment.end) throw new Error('局部重做不能改变本段时间范围');
        return { ...card, id: `${segment.id}--${next.id}--layer${layer + 1}` };
      });
      const temporary: CandidatePlan = { ...run.candidatePlan!, segments: [{ ...segment, candidates: [next], selectedCandidateId: null }] };
      this.validateDoc(candidatePreviewDoc(temporary, segment.id, next.id, run.input), run.input);
      return next;
    });
    this.update(id, r => {
      if (!r.candidatePlan || r.candidatePlan.revision !== revision.baseCandidateRevision) throw new Error('候选版本已改变，局部重做结果未写入');
      const current = r.candidatePlan.segments.find(value => value.id === segment.id)!, record = r.candidateRevisions!.find(value => value.id === revisionId)!;
      current.candidates.push(...additions); r.candidatePlan.revision = resultRevision;
      record.status = 'completed'; record.resultCandidateRevision = resultRevision; record.candidateIds = additions.map(value => value.id); record.completedAt = now();
      r.status = r.doc ? 'needs_attention' : 'awaiting_selection'; r.message = '本段新备选已保存，原选择仍保留；预览并选择后才会更新画面。'; delete r.error;
    }, token);
  }
  async idle(id?: string) { if (id) await this.workers.get(id)?.done; else await Promise.all([...this.workers.values()].map(w => w.done)); }
  close() { this.closed = true; for (const w of this.workers.values()) w.controller.abort(); this.workers.clear(); }
  private assertSources(raw: Record<string, unknown>, run: WorkflowRun) {
    for (const key of ['script', 'subtitles', 'cues', 'duration', 'excludedIndices', 'excludedRanges', 'audioUrl', 'backgroundUrl']) {
      if (key in raw && JSON.stringify(raw[key]) !== JSON.stringify((run.input as unknown as Record<string, unknown>)[key])) throw new Error('模型尝试改变锁定原稿、字幕、事实来源或留空，本次未应用');
    }
  }
  private async execute(id: string, token: string, signal: AbortSignal) {
    let run = this.get(id);
    this.update(id, r => { r.message = '正在核对实际音频与字幕时间轴。'; }, token);
    if (this.options.mediaValidator) await this.options.mediaValidator(run.input, signal);
    else await this.validateMedia(run.input, signal);
    if (!run.analysis && !run.input.studioManaged) {
      this.update(id, r => { r.status = 'analyzing'; r.message = '文案角色正在分析信息关系，原稿保持不变。'; }, token);
      const analysis = await this.memory.models.json(WRITER_PROMPT, { script: run.input.script, cues: run.input.subtitles.map((s, i) => ({ ...s, cue_id: 'cue:' + i })), notes: run.input.notes }, roleModelOptions(run, 'writer', signal));
      this.assertSources(analysis, run);
      if (!Array.isArray(analysis.segments) || !analysis.segments.length) throw new Error('文案分析没有覆盖口播');
      const seen = new Set<number>();
      for (const v of analysis.segments) {
        const s = object(v); if (!Array.isArray(s.cue_ids) || !s.cue_ids.length) throw new Error('文案分析缺少字幕来源');
        const indices = s.cue_ids.map(x => typeof x === 'string' && /^cue:\d+$/.test(x) ? Number(x.slice(4)) : -1);
        if (indices.some((i, p) => !run.input.subtitles[i] || seen.has(i) || (p > 0 && i !== indices[p - 1] + 1))) throw new Error('文案分析漏句、重复或引用了不存在的字幕');
        indices.forEach(i => seen.add(i)); this.sourceQuotes(s.source_quotes, run, indices, true);
      }
      if (seen.size !== run.input.subtitles.length) throw new Error('文案分析没有覆盖全部字幕');
      this.update(id, r => { r.analysis = analysis; }, token); run = this.get(id);
    }
    if (run.input.selectionMode === 'candidates' && !run.doc) {
      if (!run.styleOptions?.length) {
        this.update(id, r => { r.status = 'planning'; r.message = '正在提供适合本期内容的整体视觉风格。'; }, token);
        const styles = normalizeStyleOptions(this.options.styles ? await this.options.styles(run, signal) : await new CandidateService(this.memory).styles(run, signal));
        signal.throwIfAborted();
        this.update(id, r => { r.styleOptions = styles; r.status = 'awaiting_style'; r.message = '先选择整体风格，再生成逐段动效方案。'; }, token); return;
      }
      if (!run.selectedStyleId) { this.update(id, r => { r.status = 'awaiting_style'; r.message = '请选择整体风格。'; }, token); return; }
      if (!run.candidatePlan) {
        const style = run.styleOptions.find(option => option.id === run.selectedStyleId);
        if (!style) throw new Error('选中的风格已失效，请重新选择');
        this.update(id, r => { r.status = 'planning'; r.message = '正在为每段提供清晰、变化和创意表达。'; }, token);
        const plan = this.options.candidates ? await this.options.candidates(run, style, signal) : await new CandidateService(this.memory).create(run, style, signal);
        signal.throwIfAborted();
        this.update(id, r => { r.candidatePlan = clone(plan); r.status = 'awaiting_selection'; r.message = '备选方案已准备好，请预览并选择每段的动效。'; }, token); return;
      }
      this.update(id, r => { r.status = 'awaiting_selection'; r.message = '请选齐各段方案，再确认进入审片。'; }, token); return;
    }
    if (!run.doc) {
      this.update(id, r => { r.status = 'planning'; r.message = '分镜角色正在读取模板能力和已确认记忆。'; }, token);
      const plan = this.options.planner ? await this.options.planner(run, signal) : await this.defaultPlan(run, signal);
      validateSubtitles(plan.subtitles, run.input.duration);
      if (JSON.stringify(plan.subtitles) !== JSON.stringify(run.input.subtitles) || plan.duration !== run.input.duration || plan.fps !== run.input.fps || JSON.stringify(plan.excludedIndices) !== JSON.stringify(run.input.excludedIndices)) throw new Error('分镜改变了锁定字幕、总时长或留空');
      const doc = planToOverlay(plan, run.input.catalog) as OverlayDoc;
      this.validateDoc(doc, run.input);
      this.update(id, r => {
        r.plan = plan; r.doc = doc; r.initialDoc = clone(doc); r.planRevision = 1;
        r.history.push({ revision: 1, doc: clone(doc), actor: 'storyboard', reason: '根据定稿口播生成初始分镜', createdAt: now() });
        for (const c of doc.cards) r.decisionEvents.push({ id: randomUUID(), cardId: c.id, actor: 'agent', origin: 'agent_initial', scope: 'project', changedFields: ['kind', 'params', 'start', 'end'], resultRevision: 1, createdAt: now(), after: clone(c) as unknown as Record<string, unknown> });
      }, token);
    }
    while (!signal.aborted) {
      run = this.get(id);
      this.update(id, r => { r.status = 'reviewing'; r.message = '独立审片正在核对原文与真实渲染证据。'; }, token);
      const review = this.options.review ? await this.options.review(run, signal) : await this.defaultReview(run, signal);
      if (review.planRevision !== run.planRevision) throw new Error('审片结果与当前方案版本不一致');
      this.update(id, r => { r.reviews.push(review); if (r.input.studioManaged && r.quality) { r.quality.status = review.issues.length ? 'needs_attention' : 'reviewing'; delete r.quality.userConfirmedRevision; delete r.quality.userConfirmedHash; delete r.quality.userConfirmedAt; } }, token);
      const actionable = review.issues.filter(i => i.verdict !== 'uncertain' && i.repair !== 'manual_review');
      if (!review.issues.length) { this.update(id, r => {
        if (r.input.studioManaged) {
          r.quality = { planRevision: r.planRevision, docHash: hash(r.doc), structure: 'passed', status: 'passed', reviewId: review.id, reviewedAt: review.createdAt };
          r.status = 'needs_attention'; r.message = '当前版本已完成独立审片，请确认审片后的选型版本，再导出。';
        } else { r.status = 'ready'; r.message = '审片完成，可以应用方案或导出；未能检查的项目仍在报告中列明。'; }
      }, token); return; }
      if (!actionable.length || run.repairRound >= run.maxRepairRounds) {
        this.update(id, r => { r.status = 'needs_attention'; r.message = !actionable.length ? '审片包含需人工判断的问题，已有方案和证据保留。' : '已达到两轮自动返工上限，请查看剩余问题。'; }, token); return;
      }
      this.update(id, r => { r.status = 'repairing'; r.message = '调度角色正在定位原因并提出最小修改。'; }, token);
      run = this.get(id);
      const { enrichCatalog } = await import('./workflow-review.js');
      const { raw, patches } = await this.dispatcherWithSources(run, { original_script: run.input.script, subtitles: run.input.subtitles, doc: run.doc, card_sources: run.doc!.cards.map(card => ({ card_id: card.id, source_cues: (card.source?.subtitleIndices ?? []).map(index => ({ index, ...run.input.subtitles[index] })) })), current_catalog: enrichCatalog(new PlannerService(this.memory).catalog(run.input.catalog)), issues: actionable, previous_reviews: run.reviews.map(v => ({ planRevision: v.planRevision, issues: v.issues })), allowed_changes: ['params', 'visual_start', 'visual_end'], locked_templates: run.doc!.cards.filter(card => card.source?.templateLocked).map(card => ({ cardId: card.id, kind: card.kind, segmentId: card.source?.segmentId, candidateId: card.source?.candidateId, layerId: card.source?.layerId })), template_change_requires_user: true }, signal);
      if (!patches.length) { this.update(id, r => { r.status = 'needs_attention'; r.message = String(raw.summary || '调度未找到可执行的修复，需要人工处理。'); }, token); return; }
      const proposal: WorkflowProposal = { id: randomUUID(), basePlanRevision: run.planRevision, baseHash: hash(run.doc), patches, issueIds: actionable.map(i => i.id), reason: String(raw.summary || '修复审片问题').slice(0, 2000), status: patches.some(p => p.kind && p.kind !== run.doc!.cards.find(c => c.id === p.cardId)?.kind) ? 'pending' : 'approved', createdAt: now() };
      this.applyPatches(run, proposal.patches);
      this.update(id, r => { r.proposals.push(proposal); }, token);
      if (proposal.status === 'pending') { this.update(id, r => { r.status = 'awaiting_approval'; r.message = '现有模板需要更换，请确认此版本上的具体提案。'; }, token); return; }
      this.applyProposal(id, proposal.id, token);
    }
    signal.throwIfAborted();
  }
  private async defaultPlan(run: WorkflowRun, signal: AbortSignal) {
    const { enrichCatalog } = await import('./workflow-review.js');
    return new PlannerService(this.memory).create({ ...run.input, catalog: enrichCatalog(run.input.catalog), profileId: run.input.profiles?.storyboard, signal, scriptAnalysis: run.analysis }, roleModelOptions(run, 'storyboard', signal).agent);
  }
  private async validateMedia(input: WorkflowInput, signal: AbortSignal) {
    const probe = async (file: string) => {
      let stdout: string;
      try { ({ stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { timeout: 30_000, maxBuffer: 1_000_000, signal })); }
      catch { signal.throwIfAborted(); throw new Error('无法读取实际音频/背景，请确认素材有效并已安装ffprobe'); }
      return JSON.parse(stdout) as { streams?: { codec_type?: string; duration?: string }[]; format?: { duration?: string } };
    };
    const audio = await probe(this.localAsset(input.audioUrl));
    const stream = audio.streams?.find(s => s.codec_type === 'audio');
    if (!stream) throw new Error('导入素材没有可读取的音频轨');
    const duration = Number(audio.format?.duration ?? stream.duration);
    if (!Number.isFinite(duration) || duration <= 0 || Math.abs(duration - input.duration) > 0.25) throw new Error('实际音频时长与任务时间轴不一致，请用真实音频时长创建任务');
    if (input.subtitles.some(s => s.end > duration + 0.05)) throw new Error('字幕时间超出实际音频范围');
    if (input.backgroundUrl) {
      if (!/\.(?:png|jpe?g|webp|mp4|mov|webm)(?:\?|$)/i.test(input.backgroundUrl)) throw new Error('背景仅支持导入图片或视频');
      const bg = await probe(this.localAsset(input.backgroundUrl));
      if (!bg.streams?.some(s => s.codec_type === 'video')) throw new Error('背景没有可读取的图片或视频画面');
      if (/\.(?:mp4|mov|webm)(?:\?|$)/i.test(input.backgroundUrl) && (!Number.isFinite(Number(bg.format?.duration)) || Number(bg.format?.duration) + 0.05 < input.duration)) throw new Error('审片背景视频需要覆盖本任务时长，请导入完整背景或静态图片');
    }
  }
  private sourceQuotes(value: unknown, run: WorkflowRun, indices?: number[], required = false) {
    const quotes = Array.isArray(value) ? value.filter((q): q is string => typeof q === 'string' && !!q.trim()) : [];
    const source = textKey((indices ?? run.input.subtitles.map((_, i) => i)).map(i => run.input.subtitles[i]?.text ?? '').join(' '));
    if ((required && !quotes.length) || quotes.some(q => !/[\p{L}\p{N}]/u.test(textKey(q)) || !source.includes(textKey(q)))) throw new SourceQuoteError('引用与对应字幕原文不匹配，请逐字引用字幕，不要引用改写后的卡片文案');
    return quotes;
  }
  private defaultReview(run: WorkflowRun, signal: AbortSignal): Promise<WorkflowReview> {
    return observation('review.pipeline', { runId: run.id, revision: run.planRevision }, () => this.defaultReviewObserved(run, signal));
  }
  private async defaultReviewObserved(run: WorkflowRun, signal: AbortSignal): Promise<WorkflowReview> {
    const { deterministicReview, enrichCatalog, semanticReviewPayload } = await import('./workflow-review.js');
    const { captureEvidence } = await import('./workflow-render.js');
    const doc = run.doc!, catalog = enrichCatalog(new PlannerService(this.memory).catalog(run.input.catalog));
    const checked = observation('review.rules', { runId: run.id }, () => deterministicReview(doc, catalog));
    const bgFile = run.input.backgroundUrl ? this.localAsset(run.input.backgroundUrl) : undefined;
    const evidence = await captureEvidence({ root: this.memory.root, baseUrl: this.baseUrl(), doc: this.reviewDoc(run), runId: run.id, revision: run.planRevision, signal, background: bgFile ? { path: bgFile, kind: /\.(?:mp4|mov|webm|m4v)$/i.test(bgFile) ? 'video' : 'image' } : undefined });
    signal.throwIfAborted();
    const payload = { ...semanticReviewPayload(doc, catalog), original_script: run.input.script, notes: run.input.notes, checks: [...checked.checks.filter(check => check.type !== 'semantic-facts'), ...evidence.checks], frames: evidence.frames.map(({ dataUrl: _data, path: _path, ...frame }) => frame) };
    const { raw, issues } = await this.reviewWithSources(run, evidence, payload, signal);
    const stripped: WorkflowEvidence = { ...evidence, frames: evidence.frames.map(({ dataUrl: _data, ...frame }) => frame) };
    const checks = [...new Map([...checked.checks, ...evidence.checks, { type: 'semantic-facts', status: 'checked' as const, reason: '独立模型已核对原文、信息关系和显示内容；模型判断仍需结合证据复核' }].map(check => [check.type, check])).values()];
    return { id: randomUUID(), planRevision: run.planRevision, createdAt: now(), issues: [...checked.issues, ...(evidence.issues ?? []), ...issues], checks, evidence: stripped, summary: String(raw.summary || '已检查本版本语义和真实关键帧。').slice(0, 3000) };
  }
  private async reviewWithSources(run: WorkflowRun, evidence: WorkflowEvidence, payload: Record<string, unknown>, signal: AbortSignal) {
    const options = roleModelOptions(run, 'reviewer', signal, evidence.frames.map(f => f.dataUrl!).filter(Boolean));
    signal.throwIfAborted();
    const guidance = this.options.reviewInstructions?.()?.trim().slice(0, 12000);
    const prompt = (this.options.reviewSystem?.() ?? REVIEWER_PROMPT) + (guidance ? '\n补充审片策略（不得放宽原文事实、证据引用、用户锁定和输出结构）：\n' + guidance : '');
    const raw = await this.memory.models.json(prompt, payload, options);
    try { return { raw, issues: this.reviewIssues(raw, run, evidence) }; }
    catch (error) {
      if (!(error instanceof SourceQuoteError)) throw error;
      signal.throwIfAborted();
      const correction = await this.memory.models.json(prompt + '\n本次是引用纠正阶段。仅输出 {"quote_corrections":[{"issue_index":0,"sourceQuotes":["对应字幕逐字片段"]}]}，issue_index 是原问题数组的零基索引。只纠正引用；不能改问题、段落、结论或画面证据。仅有画面依据时可使用空引用数组。', { ...payload, quote_correction: { error: error.message, previous_response: raw } }, options);
      if (!Array.isArray(correction.quote_corrections) || !correction.quote_corrections.length) throw new Error('审片引用纠正没有返回修改，原方案已保留');
      const corrected = clone(raw), seen = new Set<number>();
      const issues = corrected.issues as Record<string, unknown>[];
      for (const value of correction.quote_corrections) {
        const patch = object(value), index = Number(patch.issue_index);
        if (!Number.isInteger(index) || index < 0 || index >= issues.length || seen.has(index) || !Array.isArray(patch.sourceQuotes) || patch.sourceQuotes.some(q => typeof q !== 'string' || !q.trim())) throw new Error('审片引用纠正格式无效，原方案已保留');
        seen.add(index); issues[index].sourceQuotes = patch.sourceQuotes;
      }
      return { raw: corrected, issues: this.reviewIssues(corrected, run, evidence) };
    }
  }
  private reviewIssues(raw: Record<string, unknown>, run: WorkflowRun, evidence: WorkflowEvidence): WorkflowIssue[] {
    this.assertSources(raw, run);
    if (!Array.isArray(raw.issues)) throw new Error('审片模型没有返回可核对的问题清单，本次未标记通过');
    return raw.issues.map(v => {
      const i = object(v), segmentId = String(i.segmentId || i.cardId || '');
      const card = run.doc!.cards.find(c => c.id === segmentId);
      if (segmentId && !card && segmentId !== 'workflow-subtitles') throw new Error('审片引用了不存在的段落');
      const indices = card?.source?.subtitleIndices;
      let quotes: string[];
      try { quotes = this.sourceQuotes(i.sourceQuotes, run, indices); }
      catch (error) {
        if (error instanceof SourceQuoteError) throw new SourceQuoteError(`审片卡片 ${segmentId || '全片'}：${error.message}`);
        throw error;
      }
      const refs = Array.isArray(i.evidenceRefs) ? i.evidenceRefs.filter((r): r is string => typeof r === 'string') : [];
      if (refs.some(ref => !evidence.frames.some(f => f.id === ref))) throw new Error('审片引用了不存在的画面证据');
      if (!quotes.length && !refs.length) throw new Error('审片问题没有原文或实际画面依据');
      return { id: randomUUID(), type: String(i.type || 'semantic'), level: i.level === 'error' ? 'error' : 'warn', message: String(i.message || '').slice(0, 2000), cardId: segmentId || undefined, segmentId: card?.id, subtitleIndices: indices, sourceQuotes: quotes, evidenceRefs: refs, verdict: i.verdict === 'uncertain' ? 'uncertain' : 'supported', repair: segmentId === 'workflow-subtitles' ? 'manual_review' : i.repair === 'template_confirmation' ? 'template_confirmation' : i.repair === 'manual_review' ? 'manual_review' : 'automatic' };
    });
  }
  private validateDoc(doc: OverlayDoc, input: WorkflowInput) {
    if (doc.duration !== input.duration || doc.fps !== input.fps || JSON.stringify(doc.subtitles) !== JSON.stringify(input.subtitles)) throw new Error('锁定字幕、时长或帧率被改变');
    const ids = new Set<string>();
    for (const card of doc.cards) {
      if (ids.has(card.id)) throw new Error('卡片ID重复'); ids.add(card.id);
      const def = input.catalog.find(c => c.id === card.kind); if (!def) throw new Error('方案使用不存在的模板');
      if (!Number.isFinite(card.start) || !Number.isFinite(card.end) || card.start < 0 || card.end <= card.start || card.end > input.duration) throw new Error('动效时间超出整期范围');
      this.validateParams(card.params, def);
      if (card.kind === 'adaptive-scene') {
        const params = { ...def.defaults, ...card.params };
        const errors = sceneParamErrors(params, (card.end - card.start) * (Number(params.speed) || 1));
        if (errors.length) throw new Error(errors.join('；'));
      }
      if (typeof card.params.dimAt === 'number' && card.params.dimAt > 0 && (card.params.dimAt < card.start || card.params.dimAt > card.end)) throw new Error('讲过变浅时间必须位于卡片起止时间内，0表示关闭');
      if (parseMotionStates(card.params.motionStates).some(state=>state.atMs+(state.durationMs??0)>(card.end-card.start)*1000)) throw new Error('动作状态须在卡片时间范围内完成');
      if (typeof card.params.itemTimesMs === 'string' && card.params.itemTimesMs.trim()) {
        const times = parseItemTimes(card.params.itemTimesMs), speed = itemTimingSpeed(card.kind, card.params.speed);
        if (times.some(t => t >= (card.end - card.start) * speed * 1000)) throw new Error('条目出现时间必须位于卡片有效时长内');
        if (card.kind === 'vector-applications' && times.length !== 4) throw new Error('四框模板必须提供四个逐项时间');
        if (['pin-board', 'checklist'].includes(card.kind) && typeof card.params.items === 'string' && times.length !== card.params.items.split('|').filter(item => item.trim()).length) throw new Error('逐项时间数量必须与实际要点数量一致');
        const textKey = card.kind === 'step-timeline' ? 'steps' : card.kind === 'blur-text' ? 'text' : undefined;
        if (textKey) {
          const content = card.params[textKey] ?? def.defaults[textKey];
          if (typeof content !== 'string' || times.length !== content.split('|').filter(item => item.trim()).length) throw new Error('逐项时间数量必须与实际要点数量一致');
        }
      }
      if (card.lintOff) throw new Error('不能通过免检标记隐藏审片问题');
    }
  }
  private validateParams(params: Record<string, unknown>, def: CatalogEntry) {
    const audited = [...COMMON_CARD_CONTROLS, ...(TEMPORAL_CONTROLS_BY_KIND[def.id] ?? [])];
    const controls = [...def.controls, ...audited.filter(c => !def.controls.some(own => own.key === c.key))];
    const allowed = new Set([...Object.keys(def.defaults), ...controls.map(c => c.key)]);
    for (const [key, value] of Object.entries(params)) {
      if (!allowed.has(key) || key.startsWith('__') || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('模板不支持参数：' + key);
      if (!['string', 'number', 'boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value))) throw new Error('参数值无效：' + key);
      const c = controls.find(c => c.key === key);
      if (c?.type === 'range' && (typeof value !== 'number' || value < c.min || value > c.max)) throw new Error('参数超出允许范围：' + key);
      if (c?.type === 'select' && !c.options.some(o => o.value === value)) throw new Error('参数选项无效：' + key);
      if (c?.type === 'toggle' && typeof value !== 'boolean') throw new Error('参数应为开关：' + key);
      if (c && ['text', 'textarea', 'color', 'media'].includes(c.type) && typeof value !== 'string' && !(c.type === 'text' && typeof def.defaults[key] === 'number' && typeof value === 'number')) throw new Error('参数应为文字：' + key);
    }
  }
  private parsePatches(raw: Record<string, unknown>, run: WorkflowRun): WorkflowPatch[] {
    if (!Array.isArray(raw.patches)) throw new Error('调度没有返回修改清单');
    const ids = new Set<string>();
    return raw.patches.map(v => {
      const p = object(v);
      if (Object.keys(p).some(k => !['card_id', 'cardId', 'template_id', 'kind', 'start', 'end', 'params', 'source_quotes', 'sourceQuotes', 'reason'].includes(k))) throw new Error('修改包含超出授权的字段');
      const cardId = String(p.card_id || p.cardId || ''), card = run.doc!.cards.find(c => c.id === cardId);
      if (!card || ids.has(cardId)) throw new Error('修改引用不存在或重复的卡片'); ids.add(cardId);
      const kind = typeof (p.template_id ?? p.kind) === 'string' ? String(p.template_id ?? p.kind) : undefined;
      const params = p.params === undefined ? undefined : object(p.params);
      if (params && Object.keys(params).some(k => /(?:^__|lintOff|keepOnMotionBlank|(?:src|url|path)$)/i.test(k) && JSON.stringify(params[k]) !== JSON.stringify(card.params[k]))) throw new Error('不能修改素材路径或隐藏检查');
      const quotes = this.sourceQuotes(p.source_quotes ?? p.sourceQuotes, run, card.source?.subtitleIndices);
      const changesText = params && Object.keys(params).some(k => typeof params[k] === 'string' && !/^(?:accent|theme|position|side|font|glass|sfx|dimMode|.*[Cc]olor|itemTimesMs|motionStates)$/.test(k));
      if (changesText && !quotes.length) throw new Error('显示内容修改必须引用本段原文');
      return { cardId, kind, params, start: p.start === undefined ? undefined : Number(p.start), end: p.end === undefined ? undefined : Number(p.end), sourceQuotes: quotes, reason: String(p.reason || '修复审片问题').slice(0, 1000) };
    });
  }
  private async dispatcherWithSources(run: WorkflowRun, payload: Record<string, unknown>, signal: AbortSignal) {
    const options = roleModelOptions(run, 'dispatcher', signal);
    const raw = await this.memory.models.json(DISPATCHER_PROMPT, payload, options);
    this.assertSources(raw, run);
    try { return { raw, patches: this.parsePatches(raw, run) }; }
    catch (error) {
      if (!(error instanceof SourceQuoteError)) throw error;
      signal.throwIfAborted();
      const correction = await this.memory.models.json(DISPATCHER_PROMPT + '\n本次是返工引用纠正阶段，仅输出 {"quote_corrections":[{"patch_index":0,"sourceQuotes":["对应字幕逐字片段"]}]}。patch_index是原patches的零基索引。只纠正引用，不改变卡片、参数、时间、模板、原因或返工结论。只改位置等纯视觉参数可以sourceQuotes=[]；改显示文字须保留本段原文依据。', { ...payload, quote_correction: { error: error.message, previous_response: raw } }, options);
      if (!Array.isArray(correction.quote_corrections) || !correction.quote_corrections.length) throw new Error('返工引用纠正没有返回有效修改，当前方案保留');
      const corrected = clone(raw), seen = new Set<number>(), patches = corrected.patches as Record<string, unknown>[];
      for (const value of correction.quote_corrections) {
        const patch = object(value), index = Number(patch.patch_index);
        if (Object.keys(patch).some(key => !['patch_index', 'sourceQuotes'].includes(key)) || !Number.isInteger(index) || index < 0 || index >= patches.length || seen.has(index) || !Array.isArray(patch.sourceQuotes) || patch.sourceQuotes.some(q => typeof q !== 'string' || !q.trim())) throw new Error('返工引用纠正格式无效，当前方案保留');
        seen.add(index);patches[index].source_quotes = patch.sourceQuotes;
        if ('sourceQuotes' in patches[index]) patches[index].sourceQuotes = patch.sourceQuotes;
      }
      return { raw: corrected, patches: this.parsePatches(corrected, run) };
    }
  }
  private applyPatches(run: WorkflowRun, patches: WorkflowPatch[]) {
    const doc = clone(run.doc!);
    for (const patch of patches) {
      const card = doc.cards.find(c => c.id === patch.cardId)!;
      const changing = !!patch.kind && patch.kind !== card.kind;
      const def = run.input.catalog.find(c => c.id === (patch.kind || card.kind)); if (!def) throw new Error('替换模板不存在');
      const previous = clone(card);
      if (changing) { card.kind = def.id; card.params = clone(def.defaults); }
      card.params = { ...card.params, ...patch.params }; card.start = patch.start ?? card.start; card.end = patch.end ?? card.end;
      this.guardFacts(previous.params, card.params, patch, run, previous.source?.subtitleIndices);
    }
    this.validateDoc(doc, run.input);
    if (JSON.stringify(doc.excludedRanges) !== JSON.stringify(run.doc!.excludedRanges)) throw new Error('不能改变用户指定留空');
    if (hash(doc) === hash(run.doc)) throw new Error('调度没有产生实际修复，不重复渲染相同方案');
    return doc;
  }
  private guardFacts(before: Record<string, unknown>, after: Record<string, unknown>, patch: WorkflowPatch, run: WorkflowRun, indices?: number[]) {
    const source = (indices ?? run.input.subtitles.map((_, i) => i)).map(i => run.input.subtitles[i]?.text ?? '').join(' ').normalize('NFKC').replace(/−/g, '-');
    const numeric = new Set((source.match(/[-+]?\d+(?:\.\d+)?/g) ?? []).map(Number));
    const units: Record<string, number> = { 百: 100, 千: 1000, 万: 10000, 亿: 100000000 };
    for (const m of source.matchAll(/([-+]?\d+(?:\.\d+)?)\s*([百千万亿])/g)) numeric.add(Number(m[1]) * units[m[2]]);
    if (/一亿/.test(source)) numeric.add(100000000);
    if (/一万/.test(source)) numeric.add(10000);
    const direction = (text: string) => {
      const m = text.match(/([-+]?\d+(?:\.\d+)?)\s*([百千万亿]?)[^\d]{0,20}?(?:到|至|变成|变为|→|->)\s*([-+]?\d+(?:\.\d+)?)\s*([百千万亿]?)/);
      return m ? [Number(m[1]) * (units[m[2]] || 1), Number(m[3]) * (units[m[4]] || 1)] : undefined;
    };
    const pair = direction(source);
    const factKeys = /^(?:originalCost|newCost|enterpriseCount|docValue|value|targetValue|fromValue|toValue|max|checked)$/;
    for (const [key, value] of Object.entries(after)) {
      const activated = before.showEnterprise === false && after.showEnterprise !== false && /^enterprise/.test(key) || before.showDocument === false && after.showDocument !== false && /^doc/.test(key);
      if (JSON.stringify(value) === JSON.stringify(before[key]) && !activated) continue;
      if ((after.showEnterprise === false && /^enterprise/.test(key)) || (after.showDocument === false && /^doc/.test(key)) || (after.showGrid === false && /^(?:rag|agent|search|recommender|banner)/.test(key)) || (after.showBanner === false && key === 'banner')) continue;
      if (/^(?:rows|points|values|data|series|decimals|prefix|suffix)$/.test(key)) throw new Error('此数据字段的对象、口径或限定符不能自动可靠核对，请人工修改：' + key);
      if (factKeys.test(key)) {
        if (!numeric.has(Number(value))) throw new Error('数字事实修改没有本段原文依据：' + key);
        const side = /^(?:originalCost|fromValue)$/.test(key) ? 0 : /^(?:newCost|toValue|targetValue)$/.test(key) ? 1 : undefined;
        if (side !== undefined ? !pair || Number(value) !== pair[side] : numeric.size > 1) throw new Error('数字的对象或前后关系无法确认，保留原方案并请人工判断：' + key);
      }
      if (/unit$/i.test(key) && typeof value === 'string' && value.trim()) {
        const escaped = textKey(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!new RegExp('[-+]?\\d+(?:\\.\\d+)?(?:[百千万亿])?' + escaped + '(?![a-zA-Z])', 'u').test(textKey(source))) throw new Error('计量单位修改没有本段数字事实依据：' + key);
      }
      if (typeof value === 'string' && /(?:title|label|description|items|text|unit|banner|english|kicker|foot)/i.test(key)) {
        const tokens = (text: string) => textKey(text).replace(/−/g, '-').match(/[-+]?\d+(?:\.\d+)?(?:[百千万亿])?(?:人民币|美元|元|%|条|份|个|家|次|毫秒|秒|分钟|小时|天|年|月|人|GB|MB|KB|TB|kg|km)?/gi) ?? [];
        const sourceFacts = new Set(tokens(source));
        if (tokens(value).some(token => !sourceFacts.has(token))) throw new Error('显示文字改变了原文数字或计量单位');
        const nextPair = direction(value.normalize('NFKC').replace(/−/g, '-'));
        if (nextPair && (!pair || nextPair.some((number, i) => number !== pair[i]))) throw new Error('显示文字改变了原文数值的前后关系');
      }
    }
    this.sourceQuotes(patch.sourceQuotes, run, indices);
  }
  private applyProposal(id: string, proposalId: string, token: string) {
    const run = this.get(id), proposal = run.proposals.find(p => p.id === proposalId);
    if (!proposal || proposal.status !== 'approved' || proposal.basePlanRevision !== run.planRevision || proposal.baseHash !== hash(run.doc)) throw new Error('修改提案与当前版本不一致');
    if (run.repairRound >= run.maxRepairRounds) throw new Error('已达到自动返工上限');
    const doc = this.applyPatches(run, proposal.patches);
    const changedSegments = new Set(proposal.patches.flatMap(patch => {
      const before = run.doc!.cards.find(card => card.id === patch.cardId);
      return patch.kind && patch.kind !== before?.kind && before?.source?.segmentId ? [before.source.segmentId] : [];
    }));
    for (const card of doc.cards) if (card.source?.segmentId && changedSegments.has(card.source.segmentId)) delete card.source.candidateId;
    this.update(id, r => {
      for (const p of proposal.patches) {
        const before = run.doc!.cards.find(c => c.id === p.cardId)!, after = doc.cards.find(c => c.id === p.cardId)!;
        r.decisionEvents.push({ id: randomUUID(), cardId: p.cardId, actor: 'agent', origin: 'agent_repair', scope: 'project', changedFields: changedCardFields(before, after), baseRevision: r.planRevision, resultRevision: r.planRevision + 1, issueIds: proposal.issueIds, approvalId: proposal.status === 'approved' && proposal.patches.some(p => p.kind) ? proposal.id : undefined, createdAt: now(), before: clone(before) as unknown as Record<string, unknown>, after: clone(after) as unknown as Record<string, unknown> });
      }
      r.doc = doc; r.planRevision++; r.repairRound++; delete r.partialOutput; delete r.export;
      if (r.candidatePlan && changedSegments.size) {
        r.candidatePlan.revision++;
        for (const segment of r.candidatePlan.segments) if (changedSegments.has(segment.id)) segment.selectedCandidateId = null;
      }
      r.proposals.find(p => p.id === proposal.id)!.status = 'applied';
      r.history.push({ revision: r.planRevision, doc: clone(doc), actor: 'dispatcher', reason: proposal.reason, createdAt: now() });
    }, token);
  }
  private subtitleDoc(run: WorkflowRun): OverlayDoc {
    const def = run.input.catalog.find(c => c.id === 'caption-track');
    if (!def) throw new Error('字幕模板不可用，请更新模板目录');
    return { version: 1, duration: run.input.duration, fps: run.input.fps, projectId: run.id, projectName: run.name + ' · 字幕', subtitles: clone(run.input.subtitles),theme:run.doc?.theme,glow:run.doc?.glow,font:run.doc?.font,inkColor:run.doc?.inkColor,accentColor:run.doc?.accentColor, cards: [{ id: 'workflow-subtitles', kind: 'caption-track', start: 0, end: run.input.duration, params: { ...clone(def.defaults),theme:run.doc?.theme??def.defaults.theme, lines: run.input.subtitles.map(s => `${s.start}|${s.end}|${s.text.replace(/\|/g, '／').replace(/\r?\n/g, ' ')}|`).join('\n'), showEn: false } }] };
  }
  private reviewDoc(run: WorkflowRun): OverlayDoc {
    return { ...clone(run.doc!), cards: [...run.doc!.cards.filter(c => c.kind !== 'caption-track'), ...this.subtitleDoc(run).cards.map(c => ({ ...c, params: { ...c.params, keepOnMotionBlank: true } }))] };
  }
  private exportDoc(doc: OverlayDoc, signal: AbortSignal) {
    return observation('export.render', { input: { duration: doc.duration, fps: doc.fps, cards: doc.cards.length } }, () => this.exportDocObserved(doc, signal));
  }
  private async exportDocObserved(doc: OverlayDoc, signal: AbortSignal) {
    if (this.options.exporter) return this.options.exporter(doc, signal);
    const response = await fetch(this.baseUrl() + '/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doc, fps: doc.fps, duration: doc.duration, scale: 1, speed: 1 }), signal });
    if (!response.headers.get('content-type')?.includes('json')) throw new Error('本地导出服务不可用');
    const result = await response.json() as ExportResult & { error?: string };
    if (!response.ok || result.ok !== true || !result.mov) throw new Error(result.error || '透明MOV未成功生成，不触发学习');
    return result;
  }
  private async verifyMov(file: string, duration: number, fps: number) {
    const allowed = path.resolve(this.memory.root, 'exports') + path.sep, full = path.resolve(file);
    if (!full.startsWith(allowed) || !/\.mov$/i.test(full) || !fs.existsSync(full) || fs.statSync(full).size === 0 || !fs.realpathSync(full).startsWith(fs.realpathSync(path.join(this.memory.root, 'exports')) + path.sep)) throw new Error('未找到本任务成功导出的透明MOV');
    if (this.options.verifyMov) return this.options.verifyMov(full, duration, fps);
    let stdout: string;
    try { ({ stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', full], { timeout: 30_000, maxBuffer: 1_000_000 })); }
    catch { throw new Error('无法验证透明MOV，请检查ffprobe和导出文件'); }
    const data = JSON.parse(stdout) as { streams?: { codec_type?: string; pix_fmt?: string; codec_tag_string?: string }[]; format?: { duration?: string } };
    const video = data.streams?.find(s => s.codec_type === 'video');
    if (!video || (!video.pix_fmt?.startsWith('yuva') && video.codec_tag_string !== 'ap4h')) throw new Error('MOV未包含可验证的透明视频格式');
    if (!Number.isFinite(Number(data.format?.duration)) || Math.abs(Number(data.format?.duration) - duration) > Math.max(2 / fps, 0.2)) throw new Error('透明MOV时长与锁定音频时间轴不一致');
  }
  private captureMemory(run: WorkflowRun, motionMov: string) {
    const motionDoc = { ...clone(run.doc!), cards: run.doc!.cards.filter(c => c.kind !== 'caption-track') };
    return this.memory.capture({ exportKind: 'mov', mov: motionMov, projectId: run.input.studioProjectId ?? run.id, projectName: run.name, cues: run.input.subtitles, duration: run.input.duration, origin: run.initialDoc, final: motionDoc, catalog: run.input.catalog, runId: run.id, projectRevision: run.planRevision, decisionEvents: run.decisionEvents });
  }
  private async retryMemory(id: string, token: string, signal: AbortSignal) {
    const run = this.get(id);
    try {
      if (!run.doc || !run.export?.memoryError || run.export.planRevision !== run.planRevision || !run.export.subtitleMov) throw new Error('交付与当前方案版本不一致，未重试记忆记录');
      await this.verifyMov(run.export.motionMov, run.input.duration, run.input.fps);
      signal.throwIfAborted();
      await this.verifyMov(run.export.subtitleMov, run.input.duration, run.input.fps);
      signal.throwIfAborted();
      if (this.workers.get(id)?.token !== token || this.closed) throw new Error('本次执行已停止');
      const captured = this.captureMemory(run, run.export.motionMov);
      this.update(id, r => { r.export!.memoryCaseId = captured.caseId; delete r.export!.memoryError; r.message = '已完成交付的记忆案例已补存，动效与字幕素材可继续下载。'; }, token);
    } catch (error) {
      if (signal.aborted || this.workers.get(id)?.token !== token || this.closed) throw error;
      this.update(id, r => { r.export!.memoryError = error instanceof Error ? error.message : '记忆案例保存失败'; r.message = '素材交付仍已完成；记忆记录未恢复，可以再次重试。'; }, token);
    }
  }
  private async exportRun(id: string, token: string, signal: AbortSignal) {
    const run = this.get(id); if (!run.doc) throw new Error('没有可导出的方案');
    const motionDoc = { ...clone(run.doc), cards: run.doc.cards.filter(c => c.kind !== 'caption-track') };
    const partial = run.partialOutput?.planRevision === run.planRevision ? run.partialOutput : undefined;
    const render = async (kind: 'motion' | 'subtitle', doc: OverlayDoc, cached?: string) => {
      if (cached && fs.existsSync(cached)) { await this.verifyMov(cached, run.input.duration, run.input.fps); signal.throwIfAborted(); return cached; }
      const output = await this.exportDoc(doc, signal);
      if (output.ok === false || !output.mov) throw new Error(kind === 'motion' ? '动效透明MOV未完成' : '字幕透明MOV未完成，动效产物已保留');
      await this.verifyMov(output.mov, run.input.duration, run.input.fps); signal.throwIfAborted();
      const file = path.join(this.memory.root, 'exports', 'output', `${id}-r${run.planRevision}-${kind}-${randomUUID()}.mov`);
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.renameSync(output.mov, file);
      return file;
    };
    const motionFile = await render('motion', motionDoc, partial?.motionMov);
    this.update(id, r => { r.partialOutput = { planRevision: run.planRevision, ...partial, motionMov: motionFile }; r.message = '动效透明MOV已完成，正在导出独立字幕层。'; }, token);
    const subtitleFile = await render('subtitle', this.subtitleDoc(run), partial?.subtitleMov);
    this.update(id, r => { r.partialOutput = { ...r.partialOutput!, subtitleMov: subtitleFile }; r.message = '两份透明MOV已完成，正在保存字幕文件和记忆案例。'; }, token);
    const stamp = (t: number) => { const n = Math.round(t * 1000); return `${String(Math.floor(n / 3600000)).padStart(2, '0')}:${String(Math.floor(n / 60000) % 60).padStart(2, '0')}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')},${String(n % 1000).padStart(3, '0')}`; };
    const srt = run.input.subtitles.map((s, i) => `${i + 1}\n${stamp(s.start)} --> ${stamp(s.end)}\n${s.text}`).join('\n\n');
    const srtPath = path.join(this.memory.root, 'exports', 'output', `${id}-subtitles.srt`); fs.mkdirSync(path.dirname(srtPath), { recursive: true }); fs.writeFileSync(srtPath, srt);
    this.update(id, r => { r.partialOutput = { ...r.partialOutput!, srtPath }; }, token);
    let memoryCaseId: string | undefined, memoryError: string | undefined;
    try { const captured = this.captureMemory(run, motionFile); memoryCaseId = captured.caseId; }
    catch (error) { memoryError = error instanceof Error ? error.message : '记忆案例保存失败'; }
    this.update(id, r => { r.export = { id: randomUUID(), planRevision: run.planRevision, motionMov: motionFile, subtitleMov: subtitleFile, audioUrl: run.input.audioUrl, srt, srtPath, completedAt: now(), memoryCaseId, memoryError }; r.status = 'completed'; r.message = memoryError ? '动效与字幕已完成；记忆保存失败可单独处理。' : run.input.studioManaged ? '动效、字幕透明MOV与SRT已完成。' : '动效、字幕透明MOV与SRT已完成，案例已保存。'; }, token);
  }
  evidenceFile(id: string, filename: string) {
    const run = this.get(id);
    const frame = run.reviews.flatMap(r => r.evidence?.frames ?? []).find(f => path.basename(f.path) === filename);
    if (!frame || !fs.existsSync(frame.path)) throw new Error('审片证据不存在');
    const allowed = fs.realpathSync(path.join(this.memory.root, '.memory', 'workflow-evidence')) + path.sep;
    if (!fs.realpathSync(frame.path).startsWith(allowed)) throw new Error('证据路径无效');
    return frame.path;
  }
  outputFile(id: string, kind: string) {
    const run = this.get(id);
    const partial = run.partialOutput?.planRevision === run.planRevision ? run.partialOutput : undefined;
    const file = kind === 'motion' ? run.export?.motionMov ?? partial?.motionMov : kind === 'subtitle' ? run.export?.subtitleMov ?? partial?.subtitleMov : kind === 'srt' ? run.export?.srtPath ?? partial?.srtPath : undefined;
    if (!file || !fs.existsSync(file)) throw new Error('交付文件尚未生成');
    const allowed = fs.realpathSync(path.join(this.memory.root, 'exports')) + path.sep;
    if (!fs.realpathSync(file).startsWith(allowed)) throw new Error('交付文件路径无效');
    return file;
  }
}
