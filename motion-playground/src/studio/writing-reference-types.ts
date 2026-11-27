import type { WritingDimension, WritingScenario, WritingAudience } from './writing-types.js';
export type ReferenceStatus = 'queued' | 'downloading' | 'transcribing' | 'analyzing' | 'ready' | 'failed';
export interface ReferenceSegment { role: string; quote: string; explanation: string; start?: number; end?: number }
export interface ReferencePromptStage { id: string; title: string; text: string; sources: { name: string; url: string }[] }
export interface ReferenceValidation {
  scope: 'single_sample' | 'tentative' | 'recurring' | 'conflicting';
  sampleCount: number;
  evidence: { referenceId: string; title: string; verdict: 'supports' | 'contradicts' | 'neutral'; quote: string; reason: string }[];
}
export interface ReferenceTechnique { id: string; dimension: WritingDimension; instruction: string; quote: string; when: string; exceptions: string; contrast?: string; validation?: ReferenceValidation }
export interface ReferencePipeline {
  version: string;
  baseline: { topic: string; baseline: string };
  stages: (ReferencePromptStage & { status: 'completed' | 'skipped'; reason?: string; cached?: boolean })[];
  sampleCount: number;
  review: { kept: number; revised: number; rejected: { instruction: string; reason: string }[] };
}
export interface ReferenceAnalysis { summary: string; segments: ReferenceSegment[]; techniques: ReferenceTechnique[]; promptVersion: string; pipeline?: ReferencePipeline }
export interface WritingReference {
  id: string; revision: number; title: string; author: string; sourceUrl: string;
  audience: WritingAudience | 'all'; scenario: WritingScenario | 'all'; focus: WritingDimension[];
  notes: string; transcript: string; srt?: string; analysis?: ReferenceAnalysis;
  selectedTechniqueIds: string[]; active: boolean; status: ReferenceStatus; error?: string;
  mediaPath?: string; mediaUrl?: string; taskId?: string; taskProjectId?: string; createdAt: string; updatedAt: string;
}
export interface ReferencePacket {
  id: string; revision: number; title: string; author: string; sourceUrl: string; notes: string;
  techniques: ReferenceTechnique[];
}
export interface ReferenceState {
  references: WritingReference[];
  downloader: { available: boolean; root: string; message: string };
  prompt: { version: string; text: string; stages?: ReferencePromptStage[] };
}
export interface WritingComparison {
  id: string; projectId: string; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'; error?: string;
  createdAt: string; completedAt?: string; projectVersion: number;
  a?: { script: string }; b?: { script: string };
  vote?: 'a' | 'b' | 'tie'; reason?: string; votedAt?: string;
  editingReport?: { side: 'a' | 'b'; editingCount?: number; editingMinutes?: number; updatedAt: string };
  personalizedSide?: 'a' | 'b'; ruleIds?: string[]; referenceIds?: string[];
  memoryVersion?: string; promptVersion?: string; taskId?: string;
  contrast?: 'combined' | 'memory' | 'reference'; trial?: number; experimentId?: string;
  armA?: 'baseline' | 'memory' | 'reference' | 'combined'; armB?: 'baseline' | 'memory' | 'reference' | 'combined';
  snapshotHash?: string; snapshot?: Record<string, unknown>;
  modelConfig?: { runtime: 'pi' | 'codex'; model: string; provider: string };
}

export interface AuthorWork { id: string; title: string; url: string; createdAt: number; durationSeconds: number; isImagePost: boolean; pinned: boolean }
export interface AuthorWorksPage { author: string; profileUrl: string; items: AuthorWork[]; hasMore: boolean; nextCursor: string; listId?: string }
