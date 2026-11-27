import type { WorkflowCard } from '../workflow/types.js';

export type StudioCandidateId = 'current' | 'primary' | 'none';
export interface StudioCandidateOption {
  id: StudioCandidateId;
  label: string;
  cards: WorkflowCard[];
}
export interface StudioCandidateSegment {
  id: string;
  subtitleIndices: number[];
  start: number;
  end: number;
  text: string;
  primaryCardId?: string;
  candidates: StudioCandidateOption[];
  selectedCandidateId: StudioCandidateId;
}
export interface StudioCandidateState {
  projectId: string;
  version: number;
  workflowRunId: string;
  workflowRevision: number;
  sharedCards: WorkflowCard[];
  segments: StudioCandidateSegment[];
}
/** Baseline survives preset removal; current visible cards remain authoritative for manual edits. */
export interface StudioCandidateSnapshot {
  baselineCards: WorkflowCard[];
  appliedCardsHash: string;
  appliedCardIds: string[];
}
