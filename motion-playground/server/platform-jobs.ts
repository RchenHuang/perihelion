import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { PlatformEnqueueInput, PlatformJob, PlatformJobResult, PlatformJobsState } from '../src/observability/platform-runner-types.js';

export interface PlatformJobContext {
  jobId: string; signal: AbortSignal; attempt: number; fencingToken: string; remainingDurationMs: number;
  /** Save the experiment identity before waiting for it, so a crashed attempt resumes the same experiment. */
  checkpoint: (result: PlatformJobResult) => void;
  heartbeat: () => boolean;
}
export interface PlatformJobsOptions {
  dir: string; executor?: (job: PlatformJob, context: PlatformJobContext) => Promise<PlatformJobResult>;
  leaseMs?: number; pollMs?: number; now?: () => number;
}
interface Row { data: string; lease_owner: string | null; lease_token: string | null; lease_until: number | null }
const canonical = (value: unknown): string => Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']' : value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical((value as Record<string, unknown>)[key])).join(',') + '}' : JSON.stringify(value) ?? 'null';
const hash = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
function check(condition: unknown, error: string): asserts condition { if (!condition) throw new Error(error); }
const terminal = new Set(['succeeded', 'failed', 'cancelled']);

/** SQLite is the authority. Every attempt is fenced; a late or restarted process cannot commit another attempt's result. */
export class PlatformJobs {
  readonly ownerId = randomUUID();
  private readonly db: DatabaseSync;
  private readonly options: PlatformJobsOptions;
  private readonly leaseMs: number;
  private running = false;
  private closed = false;
  private timer?: ReturnType<typeof setTimeout>;
  private active?: { id: string; token: string; controller: AbortController };
  constructor(options: PlatformJobsOptions) {
    this.options = options; this.leaseMs = options.leaseMs ?? 30_000;
    check(Number.isFinite(this.leaseMs) && this.leaseMs >= 30, 'Lease must be at least 30 ms');
    fs.mkdirSync(options.dir, { recursive: true, mode: 0o700 });
    const file = path.join(options.dir, 'jobs.sqlite'); this.db = new DatabaseSync(file);
    fs.chmodSync(file, 0o600);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS platform_jobs(id TEXT PRIMARY KEY, idempotency_key TEXT NOT NULL UNIQUE, payload_hash TEXT NOT NULL,
      status TEXT NOT NULL, next_run INTEGER NOT NULL, lease_owner TEXT, lease_token TEXT, lease_until INTEGER, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS platform_jobs_claim ON platform_jobs(status,next_run);`);
  }
  private now() { return this.options.now?.() ?? Date.now(); }
  private iso(time = this.now()) { return new Date(time).toISOString(); }
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private row(id: string): Row | undefined { return this.db.prepare('SELECT data,lease_owner,lease_token,lease_until FROM platform_jobs WHERE id=?').get(id) as unknown as Row | undefined; }
  private read(row: Row): PlatformJob { return JSON.parse(row.data) as PlatformJob; }
  private save(job: PlatformJob, lease?: { token: string; until: number }) {
    job.updatedAt = this.iso(); job.leaseExpiresAt = lease ? this.iso(lease.until) : undefined;
    this.db.prepare('UPDATE platform_jobs SET status=?,next_run=?,lease_owner=?,lease_token=?,lease_until=?,data=? WHERE id=?').run(job.status, job.nextRunAt ? Date.parse(job.nextRunAt) : 0, lease ? this.ownerId : null, lease?.token ?? null, lease?.until ?? null, JSON.stringify(job), job.id);
  }
  get(id: string): PlatformJob { const row = this.row(id); check(row, 'Job does not exist'); return this.read(row); }
  state(): PlatformJobsState {
    return { jobs: (this.db.prepare('SELECT data FROM platform_jobs ORDER BY rowid DESC').all() as unknown as Row[]).map(row => this.read(row)), worker: { running: this.running, ownerId: this.ownerId, activeJobId: this.active?.id, executorAvailable: !!this.options.executor } };
  }
  enqueue(input: PlatformEnqueueInput): PlatformJob {
    check(input.kind === 'evaluation' && input.input && typeof input.input.datasetId === 'string' && input.input.datasetId.length > 0, 'Evaluation input needs a dataset');
    check(typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0 && input.idempotencyKey.length <= 200, 'A stable idempotency key is required');
    const maxAttempts = input.maxAttempts ?? 3; const maxDurationMs = input.maxDurationMs ?? input.input.budget?.maxDurationMs ?? 1_800_000; const retryBackoffMs = input.retryBackoffMs ?? 1000;
    check(Number.isInteger(maxAttempts) && maxAttempts >= 1 && maxAttempts <= 10, 'Attempts must be 1–10');
    check(Number.isFinite(maxDurationMs) && maxDurationMs >= 100 && maxDurationMs <= 86_400_000, 'Duration must be 100 ms–24 hours');
    check(Number.isFinite(retryBackoffMs) && retryBackoffMs >= 0 && retryBackoffMs <= 300_000, 'Retry backoff must be 0–5 minutes');
    const payload = { kind: input.kind, input: input.input, maxAttempts, maxDurationMs, retryBackoffMs }; const payloadHash = hash(payload);
    const job = this.transaction(() => {
      const old = this.db.prepare('SELECT data,payload_hash FROM platform_jobs WHERE idempotency_key=?').get(input.idempotencyKey) as unknown as { data: string; payload_hash: string } | undefined;
      if (old) { check(old.payload_hash === payloadHash, 'Idempotency key already belongs to a different payload'); return JSON.parse(old.data) as PlatformJob; }
      const result: PlatformJob = { id: randomUUID(), kind: 'evaluation', input: structuredClone(input.input), idempotencyKey: input.idempotencyKey, payloadHash, status: 'queued', createdAt: this.iso(), updatedAt: this.iso(), attempt: 0, maxAttempts, elapsedMs: 0, maxDurationMs, retryBackoffMs, attempts: [] };
      this.db.prepare('INSERT INTO platform_jobs(id,idempotency_key,payload_hash,status,next_run,data) VALUES(?,?,?,?,?,?)').run(result.id, result.idempotencyKey, result.payloadHash, result.status, 0, JSON.stringify(result)); return result;
    });
    return structuredClone(job);
  }
  /** Recover only expired leases. Opening a second process never steals a healthy worker's task. */
  recoverExpired(): number {
    return this.transaction(() => {
      const rows = this.db.prepare("SELECT data,lease_owner,lease_token,lease_until FROM platform_jobs WHERE status IN ('running','stopping') AND lease_until<=?").all(this.now()) as unknown as Row[];
      for (const row of rows) {
        const job = this.read(row); this.finishAttempt(job, 'interrupted', 'Worker lease expired', Math.min(this.now(), row.lease_until ?? this.now()));
        job.status = job.attempt < job.maxAttempts && job.elapsedMs < job.maxDurationMs ? 'queued' : 'failed'; job.error = 'Worker lease expired';
        job.nextRunAt = this.iso(this.now() + this.backoff(job)); this.save(job);
      }
      return rows.length;
    });
  }
  private backoff(job: PlatformJob) { return Math.min(300_000, job.retryBackoffMs * 2 ** Math.max(0, job.attempt - 1)); }
  private finishAttempt(job: PlatformJob, status: 'succeeded' | 'failed' | 'interrupted' | 'cancelled', error?: string, endedAt = this.now()) {
    const attempt = job.attempts.at(-1);
    if (attempt?.status === 'running') { job.elapsedMs += Math.max(0, endedAt - Date.parse(attempt.startedAt)); attempt.status = status; attempt.completedAt = this.iso(endedAt); attempt.error = error; }
  }
  private claim(): { job: PlatformJob; token: string } | undefined {
    return this.transaction(() => {
      const row = this.db.prepare("SELECT data FROM platform_jobs WHERE status='queued' AND next_run<=? ORDER BY rowid LIMIT 1").get(this.now()) as unknown as Row | undefined;
      if (!row) return undefined;
      const job = this.read(row);
      if (job.attempt >= job.maxAttempts || job.elapsedMs >= job.maxDurationMs) { job.status = 'failed'; job.error = 'Persistent attempt or duration budget exhausted'; this.save(job); return undefined; }
      const token = randomUUID(); job.attempt++; job.status = 'running'; job.error = undefined; job.nextRunAt = undefined;
      job.attempts.push({ number: job.attempt, ownerId: this.ownerId, fencingToken: token, startedAt: this.iso(), status: 'running' });
      this.save(job, { token, until: this.now() + this.leaseMs }); return { job, token };
    });
  }
  private fenced(id: string, token: string, mutate: (job: PlatformJob) => void): boolean {
    if (this.closed) return false;
    return this.transaction(() => {
      const row = this.row(id);
      if (!row || row.lease_owner !== this.ownerId || row.lease_token !== token || (row.lease_until ?? 0) <= this.now()) return false;
      const job = this.read(row); if (job.status !== 'running') return false;
      mutate(job); this.save(job, job.status === 'running' ? { token, until: this.now() + this.leaseMs } : undefined); return true;
    });
  }
  /** One durable claim. Safe for a separate Node worker or a deterministic test harness. */
  async runOnce(): Promise<boolean> {
    check(!this.closed, 'Worker is closed'); check(this.options.executor, 'No evaluation executor is connected');
    if (this.active) return false;
    this.recoverExpired(); const claim = this.claim(); if (!claim) return false;
    const { job, token } = claim; const controller = new AbortController(); this.active = { id: job.id, token, controller };
    const heartbeat = () => { const ok = this.fenced(job.id, token, () => {}); if (!ok) controller.abort(new Error('Lease lost')); return ok; };
    const interval = setInterval(heartbeat, Math.max(10, Math.floor(this.leaseMs / 3))); interval.unref();
    let budgetExpired = false;
    const timeout = setTimeout(() => { budgetExpired = true; controller.abort(new Error('Persistent duration budget exhausted')); this.fenced(job.id, token, current => { this.finishAttempt(current, 'failed', 'Persistent duration budget exhausted'); current.status = 'failed'; current.error = 'Persistent duration budget exhausted'; }); }, Math.max(1, job.maxDurationMs - job.elapsedMs));
    try {
      const execution = this.options.executor(structuredClone(job), { jobId: job.id, signal: controller.signal, attempt: job.attempt, fencingToken: token, remainingDurationMs: job.maxDurationMs - job.elapsedMs, heartbeat, checkpoint: result => {
        check(result && typeof result.experimentId === 'string' && result.experimentId.length > 0, 'Checkpoint needs an experiment ID');
        check(this.fenced(job.id, token, current => { if (current.result) check(current.result.experimentId === result.experimentId, 'Retry cannot replace the original experiment'); current.result = structuredClone(result); }), 'Cannot checkpoint an expired or cancelled attempt');
      } });
      let abortListener: (() => void) | undefined;
      const aborted = new Promise<never>((_resolve, reject) => { abortListener = () => reject(controller.signal.reason ?? new Error('Attempt aborted')); controller.signal.addEventListener('abort', abortListener, { once: true }); if (controller.signal.aborted) abortListener(); });
      let result: PlatformJobResult;
      try { result = await Promise.race([execution, aborted]); } finally { if (abortListener) controller.signal.removeEventListener('abort', abortListener); }
      check(result && typeof result.experimentId === 'string' && result.experimentId.length > 0, 'Executor returned no experiment identity');
      if (!controller.signal.aborted) this.fenced(job.id, token, current => {
        if (current.result) check(current.result.experimentId === result.experimentId, 'Executor changed the checkpointed experiment');
        current.result = structuredClone(result); this.finishAttempt(current, 'succeeded'); current.status = current.elapsedMs >= current.maxDurationMs ? 'failed' : 'succeeded';
        if (current.status === 'failed') current.error = 'Persistent duration budget exhausted';
      });
    } catch (error) {
      if (!budgetExpired) this.fenced(job.id, token, current => {
        this.finishAttempt(current, 'failed', message(error)); current.error = message(error);
        current.status = current.attempt < current.maxAttempts && current.elapsedMs < current.maxDurationMs ? 'queued' : 'failed';
        current.nextRunAt = this.iso(this.now() + this.backoff(current));
      });
    } finally { clearInterval(interval); clearTimeout(timeout); if (this.active?.token === token) this.active = undefined; }
    return true;
  }
  start(): PlatformJobsState {
    check(!this.closed, 'Worker is closed'); check(this.options.executor, 'No evaluation executor is connected');
    if (this.running) return this.state(); this.running = true;
    const pump = async () => {
      if (!this.running || this.closed) return;
      try { await this.runOnce(); } catch (error) { console.error('[quality-worker]', message(error)); }
      if (this.running && !this.closed) this.timer = setTimeout(() => void pump(), this.options.pollMs ?? 500);
    };
    void pump(); return this.state();
  }
  stop(): PlatformJobsState {
    this.running = false; if (this.timer) clearTimeout(this.timer);
    if (this.active) {
      const { id, token, controller } = this.active;
      // Fence immediately; cooperative cancellation may complete later and must not publish its result.
      this.transaction(() => { const row = this.row(id); if (row?.lease_token === token && row.lease_owner === this.ownerId) { const job = this.read(row); job.status = 'stopping'; this.finishAttempt(job, 'interrupted', 'Worker stopped'); job.status = 'interrupted'; job.error = 'Worker stopped; resume keeps the original budget'; this.save(job); } });
      controller.abort(new Error('Worker stopped'));
    }
    return this.state();
  }
  cancel(id: string): PlatformJob {
    this.transaction(() => {
      const job = this.get(id); if (terminal.has(job.status)) return;
      this.finishAttempt(job, 'cancelled', 'Cancelled by user'); job.status = 'cancelled'; job.error = 'Cancelled by user'; this.save(job);
    });
    if (this.active?.id === id) this.active.controller.abort(new Error('Cancelled by user'));
    return this.get(id);
  }
  resume(id: string): PlatformJob {
    return this.transaction(() => {
      const job = this.get(id); check(job.status === 'interrupted' || job.status === 'failed', 'Only interrupted or failed jobs can resume');
      check(job.attempt < job.maxAttempts && job.elapsedMs < job.maxDurationMs, 'Persistent attempt or duration budget exhausted; create a new explicitly budgeted job');
      job.status = 'queued'; job.error = undefined; job.nextRunAt = undefined; this.save(job); return job;
    });
  }
  close() { if (this.closed) return; this.stop(); this.closed = true; this.db.close(); }
}
