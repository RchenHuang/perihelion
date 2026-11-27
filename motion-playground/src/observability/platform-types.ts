import type { LabCreateDataset, LabJson, LabRubric, LabRule, LabSplit, LabTaskType } from './lab-types.js';

/** Durable task evidence and dataset governance. This store never writes agent memory. */
export type PlatformMode = 'production' | 'live' | 'replay' | 'fixture';
export type PlatformPurpose = 'regression' | 'optimization';
export interface PlatformSource {
  traceId?: string; spanId?: string; role?: string; revision?: number; promptVersion?: string;
  model?: LabJson; runtime?: LabJson; sourceId?: string; recordingId?: string;
  experimentId?: string; trialId?: string; [key: string]: LabJson | undefined;
}
export interface PlatformIngest {
  idempotencyKey: string; taskId: string; projectId: string; taskType: string; mode: PlatformMode;
  event: string; status: string; input?: LabJson; output?: LabJson; source?: PlatformSource;
  feedback?: LabJson; at?: string; captureFailure?: string;
}
export interface PlatformTaskEvent {
  id: string; idempotencyKey: string; at: string; event: string; status: string; version: number;
  inputHash?: string; outputHash?: string; feedbackHash?: string; source: PlatformSource; captureFailure?: string;
}
export interface PlatformTask {
  id: string; taskId: string; projectId: string; taskType: string; mode: PlatformMode; status: string;
  version: number; createdAt: string; updatedAt: string; source: PlatformSource; events: PlatformTaskEvent[];
  inputHash?: string; outputHash?: string; feedbackHash?: string; captureFailure?: string;
}
export interface PlatformRedaction { version: 'platform-redact-v1'; paths: string[] }
export interface PlatformEvidence {
  hash: string; bytes: number; createdAt: string; redaction: PlatformRedaction;
  restricted: boolean; deletedAt?: string; retentionUntil?: string;
}
export interface PlatformAnnotation {
  id: string; candidateId: string; author: string; source: 'human' | 'model'; createdAt: string;
  parentAnnotationId?: string; rules: LabRule[]; rubrics: LabRubric[]; referenceAnswer?: LabJson;
  evidence: string[]; reason: string; scope: string; rubricVersion: string;
}
export interface PlatformReview {
  id: string; annotationId: string; decision: 'approve' | 'reject'; reviewer: string; reason: string; createdAt: string;
}
export interface PlatformCandidate {
  id: string; name: string; taskId: string; taskVersion: number; taskType: LabTaskType;
  projectFamily: string; split: LabSplit; purpose: PlatformPurpose; createdAt: string;
  inputHash: string; outputHash?: string; reason: string; duplicateGroup: string; exactFingerprint: string;
  sourceIds: string[]; privacy: 'local-redacted'; status: 'pending' | 'approved' | 'rejected';
  annotationIds: string[]; reviews: PlatformReview[]; annotations: PlatformAnnotation[];
}
export interface PlatformReleaseSample {
  candidateId: string; annotationId: string; taskId: string; taskVersion: number; inputHash: string;
  outputHash?: string; projectFamily: string; split: LabSplit; sourceIds: string[]; duplicateGroup: string;
}
export interface PlatformReleaseSummary {
  id: string; name: string; createdAt: string; parentReleaseId?: string; purpose: PlatformPurpose;
  cutoff?: string; hash: string; schemaVersion: 1; redactionVersion: 'platform-redact-v1';
  samples: PlatformReleaseSample[]; datasetHash: string; available: boolean;
}
export interface PlatformRelease extends PlatformReleaseSummary { dataset: LabCreateDataset }
export interface PlatformModeMetrics {
  tasks: number; completed: number; failed: number; cancelled: number; active: number; captureFailures: number;
}
export interface PlatformState {
  tasks: PlatformTask[]; candidates: PlatformCandidate[]; releases: PlatformReleaseSummary[];
  metrics: Record<PlatformMode, PlatformModeMetrics>; evidence: { count: number; bytes: number; restricted: number; deleted: number };
  notes: string[];
}
export interface PlatformCurateInput {
  taskId: string; name?: string; reason?: string; projectFamily?: string; split?: LabSplit; purpose?: PlatformPurpose;
}
export interface PlatformAnnotateInput {
  candidateId: string; author: string; source: 'human' | 'model'; parentAnnotationId?: string;
  rules?: LabRule[]; rubrics?: LabRubric[]; referenceAnswer?: LabJson; evidence?: string[];
  reason: string; scope?: string; rubricVersion?: string;
}
export interface PlatformReviewInput {
  candidateId: string; annotationId: string; decision: 'approve' | 'reject'; reviewer: string; reason: string;
}
export interface PlatformPublishInput {
  name: string; candidateIds: string[]; parentReleaseId?: string; purpose?: PlatformPurpose; cutoff?: string;
}
