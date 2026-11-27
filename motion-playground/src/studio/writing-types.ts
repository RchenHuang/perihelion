export type WritingAudience = 'technical' | 'beginner';
export type WritingScenario = 'project_intro' | 'tutorial' | 'opinion';
export interface WritingSettings { audience: WritingAudience; durationMinutes: number; scenario: WritingScenario }
export interface WritingSource { title: string; location: string; version?: string; notes: string }
export interface WritingResearch {
  id: string; summary: string; facts: string[]; sources: WritingSource[]; angles: string[];
  createdAt: string; brief: string; userMessageIds: string[];
}
export interface WritingDraft {
  id: string; batchId: string; parentDraftId?: string; title: string; script: string;
  screenNotes: string; sources: WritingSource[]; verification: string; createdAt: string;
  memoryIds: string[];
  referenceIds?: string[];
}
export type WritingDimension = 'structure' | 'wording' | 'reasoning';
export type WritingFeedbackScope = 'unspecified' | 'this_script' | 'long_term';
export type WritingFeedbackReason = 'too_generic' | 'not_my_voice' | 'order' | 'factual_error';
export interface WritingEditHunk { before: string; after: string }
export interface WritingEdit {
  beforeDraftId: string; afterDraftId: string; hunks: WritingEditHunk[];
  addedCharacters: number; removedCharacters: number;
}
export interface WritingFeedback {
  id: string; text: string; draftId?: string; createdAt: string;
  kind?: 'comment' | 'selection_reason' | 'manual_edit';
  scope?: WritingFeedbackScope; note?: string; feedbackReasons?: WritingFeedbackReason[]; edit?: WritingEdit;
}
export interface WritingSelection {
  id: string; selectedDraftId: string; candidateIds: string[]; batchId: string;
  reasonTags: WritingDimension[]; reason: string; createdAt: string;
}
export interface WritingState {
  revision: number; settings: WritingSettings; research?: WritingResearch; researchHistory: WritingResearch[];
  coreViewpoint?: { text: string; researchId: string; confirmedAt: string };
  drafts: WritingDraft[]; activeBatchId?: string; selectedDraftId?: string; feedback: WritingFeedback[];
  learning?: { caseId: string; status: 'queued' | 'running' | 'done' | 'failed'; error?: string };
  selections?: WritingSelection[];
}
export interface WritingEvidence { messageId: string; quote: string }
export interface WritingRuleLink { ruleId: string; revision: number; actionGroup: string; changedAt: string }
export interface WritingRule {
  /** Same explicit applicability with a different expression; this is not a semantic contradiction verdict. */
  potentialConflicts?: { ruleId: string; revision: number; reason: 'same_conditions_different_expression' }[];
  supersedes?: WritingRuleLink; supersededBy?: WritingRuleLink;
  id: string; domain: 'writing'; layer: 'L1'; status: 'candidate' | 'confirmed' | 'ignored' | 'disabled';
  revision: number; trigger: string; expression: string; audience: WritingAudience | 'all';
  scenario: WritingScenario | 'all'; exceptions: string[]; reason: string;
  evidence: WritingEvidence[]; caseId: string; createdAt: string; updatedAt: string;
  dimension?: WritingDimension;
}
export interface WritingCase {
  id: string; projectId: string; projectName: string; approvedVersion: number; approvedAt: string;
  selectedDraftId: string; settings: WritingSettings; coreViewpoint: string;
  drafts: WritingDraft[]; feedback: WritingFeedback[]; finalDraft: WritingDraft;
  selections?: WritingSelection[]; learningPromptVersion?: string;
}
export interface WritingMemoryState {
  rules: WritingRule[];
  cases: { id: string; projectId: string; projectName: string; approvedAt: string; finalTitle: string }[];
  scenes: { title: string; ruleIds: string[]; content: string }[];
  style: { ruleIds: string[]; content: string };
}
