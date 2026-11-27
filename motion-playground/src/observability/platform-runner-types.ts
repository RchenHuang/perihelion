import type { LabExperiment, LabExperimentInput } from './lab-types.js';

export type PlatformJobStatus = 'queued' | 'running' | 'stopping' | 'interrupted' | 'succeeded' | 'failed' | 'cancelled';
export interface PlatformJobResult { experimentId: string }
export interface PlatformJobAttempt {
  number: number; ownerId: string; fencingToken: string; startedAt: string; completedAt?: string;
  status: 'running' | 'succeeded' | 'failed' | 'interrupted' | 'cancelled'; error?: string;
}
export interface PlatformJob {
  id: string; kind: 'evaluation'; input: LabExperimentInput; idempotencyKey: string; payloadHash: string;
  status: PlatformJobStatus; createdAt: string; updatedAt: string; attempt: number; maxAttempts: number;
  elapsedMs: number; maxDurationMs: number; retryBackoffMs: number; nextRunAt?: string;
  leaseExpiresAt?: string; result?: PlatformJobResult; error?: string; attempts: PlatformJobAttempt[];
}
export interface PlatformEnqueueInput {
  kind: 'evaluation'; input: LabExperimentInput; idempotencyKey: string;
  maxAttempts?: number; maxDurationMs?: number; retryBackoffMs?: number;
}
export interface PlatformJobsState { jobs: PlatformJob[]; worker: { running: boolean; ownerId: string; activeJobId?: string; executorAvailable: boolean } }

export interface QualityGateMetadata {
  gitCommit: string; codeVersion: string;
  evaluator: { id: string; version: string; rubricHash: string };
  cohort: { modelConfigHash: string; contextPolicy: string; seedPolicy: string };
  datasetReleaseId?: string;
}

export interface QualityGateExport { schemaVersion: 1; label: 'synthetic' | 'historical' | 'live'; experiment: LabExperiment; metadata: QualityGateMetadata }
export interface QualityGatePolicy {
  minPairs?: number; minJudgeCoverage?: number; minCostCoverage?: number; minTokenCoverage?: number;
  maxQualityDrop?: number; maxMeanDurationRatio?: number; minimumScores?: Record<string, number>; requireLive?: boolean;
}
export interface QualityGateCriterion { id: string; name: string; dependsOn: string[]; status: 'passed' | 'failed' | 'blocked'; messages: string[] }
export interface QualityGateCoverage { known: number; total: number; coverage: number; knownTotal: number; completeTotal: number | null }
export interface QualityGateReport {
  schemaVersion: 1; id: string; createdAt: string; passed: boolean; label: QualityGateExport['label'];
  baselineId: string; candidateId: string; datasetHash: string; policy: Required<QualityGatePolicy>; criteria: QualityGateCriterion[];
  metrics: {
    pairs: number; criticalFailures: { baseline: number; candidate: number };
    dimensions: { rubricId: string; pairs: number; coverage: number; baselineMean: number | null; candidateMean: number | null; meanDelta: number | null; worstDelta: number | null }[];
    timing: { baselineMeanMs: number | null; candidateMeanMs: number | null; ratio: number | null };
    costs: { baseline: QualityGateCoverage; candidate: QualityGateCoverage }; tokens: { baseline: QualityGateCoverage; candidate: QualityGateCoverage };
    humanRatings: { baseline: number; candidate: number };
  };
  notes: string[];
}
