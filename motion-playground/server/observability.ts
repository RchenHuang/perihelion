import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { trace, context, propagation, SpanStatusCode, type Context } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace-base';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { startActiveObservation, type LangfuseSpan, type LangfuseAgent, type LangfuseGeneration } from '@langfuse/tracing';

export interface ObservationMeta { runId?: string; role?: string; taskId?: string; revision?: number; mode?: 'production' | 'smoke' | 'replay' | 'live'; input?: unknown; [key: string]: unknown }
// Vite loads fresh config modules before the previous HTTP server closes.
// Keep ownership and metadata scope shared across those module instances.
const processRegistry = globalThis as typeof globalThis & { __overlayObservability?: { scopes: AsyncLocalStorage<ObservationMeta>; active?: Observability } };
const shared = processRegistry.__overlayObservability ??= { scopes: new AsyncLocalStorage<ObservationMeta>() };
const scopes = shared.scopes;

/** The same bounded, masked payload goes to disk and to the optional exporter. */
export function masked(value: unknown, depth = 0, preview = true): unknown {
  if (depth > (preview ? 8 : 32)) return '[depth limit]';
  if (typeof value === 'string') {
    if (/^data:.*;base64,/.test(value)) return '[image omitted]';
    return value.replace(/Bearer\s+\S+|\b(?:sk|pk)-[\w-]{10,}/g, '[credential omitted]').slice(0, preview ? 6000 : 1_000_000);
  }
  if (Array.isArray(value)) return value.slice(0, preview ? 60 : value.length).map(item => masked(item, depth + 1, preview));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, preview ? 100 : undefined).map(([key, item]) => [key, /^(api[_-]?key|authorization|password|secret(?:key)?|access[_-]?token|refresh[_-]?token|wsToken)$/i.test(key) ? '[credential omitted]' : masked(item, depth + 1, preview)]));
  if (typeof value === 'bigint') return String(value);
  return value;
}
const time = (hr: readonly number[]) => new Date(hr[0] * 1000 + hr[1] / 1e6).toISOString();

export class Observability implements SpanProcessor {
  readonly dir: string;
  readonly startedAt = new Date().toISOString();
  readonly langfuseEnabled: boolean;
  private sdk: NodeSDK;
  private writeError: string | null = null;
  private closed = false;
  constructor(root: string, dir = process.env.OVERLAY_OBSERVABILITY_DIR || path.join(root, '.observability')) {
    this.dir = dir;
    fs.mkdirSync(path.join(dir, 'reports'), { recursive: true, mode: 0o700 });
    this.langfuseEnabled = process.env.OVERLAY_LANGFUSE_ENABLED === '1' && !!process.env.LANGFUSE_PUBLIC_KEY && !!process.env.LANGFUSE_SECRET_KEY;
    if (shared.active) void shared.active.close();
    trace.disable(); context.disable(); propagation.disable();
    this.sdk = new NodeSDK({ autoDetectResources: false, spanProcessors: [this, ...(this.langfuseEnabled ? [new LangfuseSpanProcessor({ mask: ({ data }) => masked(data) })] : [])] });
    this.sdk.start();
    shared.active = this;
    this.event('service.started', { mode: 'production' });
  }
  append(row: Record<string, unknown>, file = 'traces.jsonl') {
    try {
      const target = path.join(this.dir, file);
      // Bounded journal; the dashboard explicitly reports its recent-record window.
      if (fs.existsSync(target) && fs.statSync(target).size > 16 * 1024 * 1024) fs.renameSync(target, target + '.previous');
      fs.appendFileSync(target, JSON.stringify(masked(row)) + '\n', { mode: 0o600 });
      this.writeError = null;
    } catch (error) { this.writeError = error instanceof Error ? error.message : '运行记录写入失败'; }
  }
  onStart(span: Span, _context: Context) {
    for (const [key, value] of Object.entries(scopes.getStore() ?? {})) if (['string', 'number', 'boolean'].includes(typeof value)) span.setAttribute('overlay.' + key, value as string | number | boolean);
    const runId = scopes.getStore()?.runId;
    if (runId) span.setAttribute('session.id', runId);
    this.append({ type: 'span.start', spanId: span.spanContext().spanId, traceId: span.spanContext().traceId, parentSpanId: span.parentSpanContext?.spanId, name: span.name, startedAt: time(span.startTime), attributes: span.attributes });
  }
  onEnd(span: ReadableSpan) {
    this.append({ type: 'span.end', spanId: span.spanContext().spanId, traceId: span.spanContext().traceId, parentSpanId: span.parentSpanContext?.spanId, name: span.name, startedAt: time(span.startTime), endedAt: time(span.endTime), durationMs: span.duration[0] * 1000 + span.duration[1] / 1e6, status: span.attributes['overlay.cancelled'] ? 'cancelled' : span.status.code === SpanStatusCode.ERROR ? 'failed' : 'completed', attributes: span.attributes, events: span.events });
  }
  event(name: string, data: ObservationMeta = {}) {
    const context = trace.getActiveSpan()?.spanContext();
    this.append({ type: 'event', name, at: new Date().toISOString(), ...scopes.getStore(), ...data, traceId: context?.traceId, spanId: context?.spanId });
  }
  records(file = 'traces.jsonl'): Record<string, any>[] {
    const rows: Record<string, any>[] = [];
    for (const name of [file + '.previous', file]) {
      const target = path.join(this.dir, name);
      if (!fs.existsSync(target)) continue;
      const size = fs.statSync(target).size, length = Math.min(size, 4 * 1024 * 1024), buffer = Buffer.alloc(length);
      const fd = fs.openSync(target, 'r');
      try { fs.readSync(fd, buffer, 0, length, size - length); } finally { fs.closeSync(fd); }
      const lines = buffer.toString('utf8').split('\n');
      if (length < size) lines.shift();
      for (const line of lines) { try { if (line) { const row = JSON.parse(line); if (row && typeof row.type === 'string') rows.push(row); } } catch { /* Ignore a partial trailing record after interruption. */ } }
    }
    return rows.slice(-6000);
  }
  state() {
    const rows = this.records(), spans = new Map<string, Record<string, any>>();
    for (const row of rows) if (row.type.startsWith('span.')) {
      const attributes = row.attributes ?? {};
      const ended = row.type === 'span.end';
      spans.set(row.spanId, { ...row, runId: attributes['overlay.runId'], role: attributes['overlay.role'], mode: attributes['overlay.mode'] ?? 'production', status: ended ? row.status : row.startedAt < this.startedAt ? 'interrupted' : 'running' });
    }
    const items = [...spans.values()].slice(-2000).reverse();
    const production = items.filter(item => item.mode === 'production');
    const terminal = production.filter(item => ['completed', 'failed'].includes(item.status));
    const durations = terminal.map(item => Number(item.durationMs)).sort((a, b) => a - b);
    return { spans: items, events: rows.filter(row => row.type === 'event').slice(-120).reverse(), summary: { total: production.length, running: production.filter(item => item.status === 'running').length, failed: terminal.filter(item => item.status === 'failed').length, successRate: terminal.length ? terminal.filter(item => item.status === 'completed').length / terminal.length : null, p95Ms: durations.length ? durations[Math.ceil(durations.length * .95) - 1] : null }, langfuseEnabled: this.langfuseEnabled, writeError: this.writeError, window: '最近 2000 个执行环节；取消、中断和示例不计入成功率' };
  }
  forceFlush() { return Promise.resolve(); }
  shutdown() { return Promise.resolve(); }
  async close() {
    if (this.closed) return;
    this.closed = true;
    if (shared.active === this) { shared.active = undefined; trace.disable(); context.disable(); propagation.disable(); }
    await this.sdk.shutdown();
  }
}

export function observationEvent(name: string, data: ObservationMeta = {}) { shared.active?.event(name, data); }
export function observationAttributes(data: Record<string, unknown>) {
  const span = trace.getActiveSpan();
  for (const [key, value] of Object.entries(data)) if (value !== undefined) span?.setAttribute('overlay.' + key, typeof value === 'number' || typeof value === 'boolean' ? value : typeof value === 'string' ? String(masked(value)) : JSON.stringify(masked(value)));
}
export function observationModelUsage(model: string, usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }) {
  const span = trace.getActiveSpan();
  span?.setAttribute('langfuse.observation.model.name', model);
  if (usage) span?.setAttribute('langfuse.observation.usage_details', JSON.stringify({ input: usage.prompt_tokens, output: usage.completion_tokens, total: usage.total_tokens }));
}
export function observationTraceparent() { const value = trace.getActiveSpan()?.spanContext(); return value ? `00-${value.traceId}-${value.spanId}-${value.traceFlags.toString(16).padStart(2, '0')}` : undefined; }

/** Instrument business boundaries; never treat terminal text as an agent's result. */
export function observation<T>(name: string, meta: ObservationMeta, work: () => T): T {
  if (!shared.active) return work();
  const inherited = { mode: 'production' as const, ...scopes.getStore(), ...Object.fromEntries(Object.entries(meta).filter(([, value]) => value !== undefined)) };
  return scopes.run(inherited, () => {
    const run = (span: LangfuseSpan | LangfuseAgent | LangfuseGeneration) => {
      observationAttributes(inherited);
      span.update({ input: masked(meta.input), metadata: masked({ ...inherited, input: undefined }) as Record<string, unknown> });
      const done = (value: T) => { span.update({ output: masked(value) }); trace.getActiveSpan()?.setStatus({ code: SpanStatusCode.OK }); return value; };
      const failed = (error: unknown): never => {
        const message = String(masked(error instanceof Error ? error.message : String(error)));
        const current = trace.getActiveSpan();
        current?.setAttribute('overlay.cancelled', error instanceof Error && error.name === 'AbortError');
        current?.setStatus({ code: SpanStatusCode.ERROR, message });
        span.update({ level: 'ERROR', statusMessage: message });
        throw error;
    };
    try { const value = work(); return value instanceof Promise ? value.then(done, failed) as T : done(value); }
    catch (error) { return failed(error); }
    };
    if (name.startsWith('model.')) return startActiveObservation(name, run, { asType: 'generation' });
    if (name.startsWith('agent.')) return startActiveObservation(name, run, { asType: 'agent' });
    return startActiveObservation(name, run);
  });
}

export function fingerprint(value: unknown) { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
