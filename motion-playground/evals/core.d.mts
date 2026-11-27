export interface EvalCheck { name: string; path: string; op: 'equals' | 'contains' | 'not-contains' | 'length' | 'min' | 'max' | 'exists'; value?: unknown; weight?: number }
export interface EvalCase { id: string; name: string; stage: string; taskType?: 'writing' | 'motion' | 'review' | 'dispatch'; arm?: 'baseline' | 'memory' | 'reference' | 'combined'; projectFamily?: string; rubrics?: { id: string; description: string; weight?: number }[]; source: 'synthetic' | 'real'; input?: Record<string, unknown>; checks: EvalCheck[]; smokeOutput?: unknown; recordedOutput?: unknown; provenance?: { runId: string }; export?: boolean; selection?: { styleIndex: number; candidateIndex: number } }
export interface EvalDataset { version: 1; id: string; cases: EvalCase[] }
export interface EvalOptions { mode: string; base?: string; experiment?: string; timeoutMs?: number; traceId?: string }
export interface EvalResult { caseId: string; name: string; stage: string; taskType?: 'writing' | 'motion' | 'review' | 'dispatch'; arm?: 'baseline' | 'memory' | 'reference' | 'combined'; projectFamily?: string; rubrics?: { id: string; description: string; weight?: number }[]; source: string; passed: boolean; score: number; checks: (EvalCheck & {pass: boolean; actual: unknown})[]; output?: unknown; error?: string; durationMs: number }
export interface EvalReport { version: number; id: string; traceId?: string; createdAt: string; datasetId: string; datasetHash: string; mode: string; experiment: string; notice: string; results: EvalResult[]; summary: { total: number; passed: number; meanScore: number } }
export function validateDataset(dataset: unknown): EvalDataset;
export function scoreCase(item: EvalCase, output: unknown): { score: number; passed: boolean; checks: (EvalCheck & {pass: boolean; actual: unknown})[] };
export function runLive(item: EvalCase, base: string, timeoutMs?: number): Promise<Record<string, any>>;
export function executeCase(item: EvalCase, options: EvalOptions): Promise<unknown>;
export function evaluateDataset(dataset: EvalDataset, options: EvalOptions, execute?: (item: EvalCase, options: EvalOptions) => Promise<unknown>): Promise<EvalReport>;
