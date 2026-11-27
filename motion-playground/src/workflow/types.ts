import type { SrtLine } from '../overlay/srt.js';
import type { CatalogEntry, EditingPlan } from '../overlay/editing-domain.mjs';
import type { VisualStyle, CandidatePlan } from './candidate-domain.js';
import type { StudioCandidateSnapshot } from '../studio/candidate-types.js';
import type { IconBinding, IconReport } from '../effects/icon-assets.js';

/** Server-safe shape: importing the renderer module would also load its CSS registry. */
export interface WorkflowCard {
  id: string; kind: string; start: number; end: number;
  seg?: string; lintOff?: boolean | string[]; params: Record<string, unknown>;
  source?: { subtitleIndices: number[]; contentType: string; reason: string; choiceSource: 'ai' | 'user'; feedback: string; timingNote?: string; segmentId?: string; candidateId?: string; layerId?: string; templateLocked?: boolean; manualIconSlots?: string[]; iconBindings?: Record<string, IconBinding> };
}
export interface WorkflowDoc {
  version: 1; duration?: number; fps?: number; projectId?: string; projectName?: string;
  subtitles?: SrtLine[]; excludedRanges?: { start: number; end: number; text: string }[];
  theme?: 'dark' | 'light'; glow?: boolean; cam?: string; font?: string; inkColor?: string; accentColor?: string;
  cards: WorkflowCard[];
  iconGeneration?: IconReport;
}

export type WorkflowRole = 'writer' | 'storyboard' | 'reviewer' | 'dispatcher';
export type WorkflowStatus = 'draft' | 'queued' | 'analyzing' | 'planning' | 'awaiting_style' | 'awaiting_selection' | 'reviewing' | 'repairing' | 'awaiting_approval' | 'ready' | 'exporting' | 'completed' | 'failed' | 'needs_attention' | 'cancelled';
export type WorkflowAction = 'start' | 'retry' | 'retry_memory' | 'approve' | 'reject' | 'cancel' | 'export' | 'select_style' | 'select_candidate' | 'confirm_selections' | 'regenerate_segment';
export interface WorkflowInput {
  studioManaged?: boolean;
  studioProjectId?: string;
  agentMode?: 'cli';
  name: string;
  script: string;
  subtitles: SrtLine[];
  duration: number;
  fps: number;
  audioUrl: string;
  backgroundUrl?: string;
  catalog: CatalogEntry[];
  notes?: string;
  profiles?: Partial<Record<WorkflowRole, string>>;
  excludedIndices?: number[];
  selectionMode?: 'candidates';
}
export interface WorkflowIssue {
  id: string;
  type: string;
  level: 'error' | 'warn';
  message: string;
  segmentId?: string;
  cardId?: string;
  at?: number;
  subtitleIndices?: number[];
  sourceQuotes?: string[];
  evidenceRefs?: string[];
  verdict?: 'supported' | 'uncertain';
  repair?: 'automatic' | 'template_confirmation' | 'manual_review';
}
export interface WorkflowCheck { type: string; status: 'checked' | 'unavailable'; reason?: string }
export interface WorkflowFrame {
  id: string; at: number; path: string; imageUrl: string; dataUrl?: string; cardIds: string[];
  regions?: unknown[];
}
export interface WorkflowEvidence {
  id: string; runId?: string; revision?: number; snapshotHash?: string;
  frames: WorkflowFrame[]; checks: WorkflowCheck[]; issues?: WorkflowIssue[];
}
export interface WorkflowReview {
  id: string; planRevision: number; createdAt: string;
  issues: WorkflowIssue[]; checks: WorkflowCheck[];
  evidence?: WorkflowEvidence;
  summary: string;
}
export interface WorkflowPatch {
  cardId: string;
  kind?: string;
  start?: number;
  end?: number;
  params?: Record<string, unknown>;
  sourceQuotes: string[];
  reason: string;
}
export interface WorkflowProposal {
  id: string; basePlanRevision: number; baseHash: string;
  patches: WorkflowPatch[]; issueIds: string[]; reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'applied';
  createdAt: string; resolvedAt?: string;
}
export interface WorkflowDecisionEvent {
  id: string; cardId: string; actor: 'user' | 'agent' | 'tool';
  origin: 'user_manual' | 'user_feedback' | 'agent_initial' | 'agent_repair' | 'tool_adjustment';
  scope: 'shot' | 'project' | 'user'; reason?: string; changedFields: string[];
  baseRevision?: number; resultRevision?: number; issueIds?: string[]; approvalId?: string;
  createdAt: string;
  before?: Record<string, unknown>; after?: Record<string, unknown>;
}
export interface WorkflowSnapshot { revision: number; doc: WorkflowDoc; createdAt: string; actor: string; reason: string }
export interface WorkflowExport {
  id: string; planRevision: number; motionMov: string; subtitleMov?: string;
  audioUrl: string; srt: string; srtPath?: string; completedAt: string;
  memoryCaseId?: string; memoryError?: string;
}
export interface WorkflowPartialOutput {
  planRevision: number; motionMov?: string; subtitleMov?: string; srtPath?: string;
}
/** 本期局部反馈及新增候选记录；不表示长期选卡偏好。 */
export interface WorkflowCandidateRevision {
  id: string;
  segmentId: string;
  baseCandidateRevision: number;
  resultCandidateRevision?: number;
  feedback: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  candidateIds?: string[];
  createdAt: string;
  completedAt?: string;
  error?: string;
}
export interface WorkflowQuality {
  planRevision: number; docHash: string; structure: 'passed';
  status: 'pending' | 'reviewing' | 'passed' | 'needs_attention' | 'failed' | 'cancelled';
  reviewId?: string; reviewedAt?: string;
  userConfirmedRevision?: number; userConfirmedHash?: string; userConfirmedAt?: string;
}
export interface WorkflowRun {
  /** 审片和用户确认均绑定内容版本；ready不代替这两份证据。 */
  quality?: WorkflowQuality;
  evaluation?: { caseId: string; initialMemoryHash: string; selection: unknown };
  id: string; name: string; revision: number; status: WorkflowStatus;
  createdAt: string; updatedAt: string; input: WorkflowInput;
  planRevision: number; repairRound: number; maxRepairRounds: number;
  analysis?: Record<string, unknown>; plan?: EditingPlan; doc?: WorkflowDoc; initialDoc?: WorkflowDoc;
  styleOptions?: VisualStyle[]; selectedStyleId?: string; candidatePlan?: CandidatePlan;
  studioCandidates?: StudioCandidateSnapshot;
  candidateRevisions?: WorkflowCandidateRevision[];
  history: WorkflowSnapshot[]; reviews: WorkflowReview[];
  proposals: WorkflowProposal[]; decisionEvents: WorkflowDecisionEvent[];
  export?: WorkflowExport; partialOutput?: WorkflowPartialOutput; error?: string; message: string;
}
export interface WorkflowActionInput { id: string; revision: number; action: WorkflowAction; proposalId?: string; styleId?: string; segmentId?: string; candidateId?: string; candidateRevision?: number; feedback?: string }
export interface WorkflowSaveEditInput { id: string; revision: number; doc: WorkflowDoc; reason?: string; scope?: 'project' | 'user' }
