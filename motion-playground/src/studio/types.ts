import type { AgentState } from '../agents/types.js';
import type { WorkflowDoc } from '../workflow/types.js';
import type { WritingState } from './writing-types.js';

export type StudioWorker = 'writer' | 'motion' | 'icon';
export interface StudioAttachment { id: string; name: string; kind: 'audio' | 'video' | 'image'; url: string; size: number }
export interface StudioMessage { id: string; role: 'user' | 'assistant' | 'system'; text: string; createdAt: string; streaming?: boolean }
export interface StudioTask {
  id: string; role: StudioWorker | 'transcription' | 'export' | 'learning' | 'reference' | 'comparison' | 'review'; purpose: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  attempt: number; baseVersion: number; createdAt: string; completedAt?: string;
  summary?: string; error?: string;
}
export interface StudioApproval {
  id: string; kind: 'script' | 'selection' | 'export' | 'permission';
  title: string; summary: string; version: number; createdAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'stale';
  doc?: WorkflowDoc;
}
export interface StudioArtifact {
  id: string; kind: 'script' | 'srt' | 'motion' | 'mov' | 'subtitle_mov' | 'file';
  name: string; createdAt: string; version: number; url?: string; path?: string; text?: string;
}
export interface StudioProject {
  id: string; name: string; revision: number; contentVersion: number;
  createdAt: string; updatedAt: string;
  status: 'idle' | 'thinking' | 'working' | 'awaiting_approval' | 'error';
  messages: StudioMessage[]; tasks: StudioTask[]; approvals: StudioApproval[];
  attachments: StudioAttachment[]; artifacts: StudioArtifact[];
  script?: string; scriptApproved?: boolean; srt?: string; audioUrl?: string;
  plan?: WorkflowDoc; workflowRunId?: string; threadId?: string; directorModel?: string; error?: string;
  writing?: WritingState;
  motionQuality?: { status: string; planRevision: number; structure: string; message?: string; issues: { id: string; message: string; level: string; cardId?: string }[]; checks: { type: string; status: string; reason: string }[]; frames: { id: string; at: number; imageUrl: string }[]; pendingProposalId?: string };
}
export interface StudioState {
  dataCaptureError?: string;
  projects: StudioProject[]; agents: AgentState;
  buzz: { available: boolean; executable?: string; message?: string };
  skill: { available: boolean; path: string };
  limits: { timeoutMs: number; maxRetries: number; maxParallel: number; maxTasksPerInput: number; maxAutomaticTurns: number };
}
