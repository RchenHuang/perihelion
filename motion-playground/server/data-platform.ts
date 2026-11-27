import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import type { DatabaseSync as SQLiteDatabase } from 'node:sqlite';
import type { LabCreateDataset, LabJson, LabRule, LabRubric, LabTaskType } from '../src/observability/lab-types.js';
import type { PlatformAnnotation, PlatformAnnotateInput, PlatformCandidate, PlatformCurateInput, PlatformEvidence, PlatformIngest, PlatformMode, PlatformPublishInput, PlatformRelease, PlatformReleaseSummary, PlatformReview, PlatformReviewInput, PlatformState, PlatformTask, PlatformTaskEvent } from '../src/observability/platform-types.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
const MODES: PlatformMode[] = ['production', 'live', 'replay', 'fixture'];
const SPLITS = ['dev', 'validation', 'test'];
const PURPOSES = ['regression', 'optimization'];
const OPERATORS = ['equals', 'contains', 'exists', 'min', 'max', 'lengthMin', 'lengthMax'];
const now = () => new Date().toISOString();
const copy = <T,>(value: T): T => structuredClone(value);
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical((value as Record<string, unknown>)[key])).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}
const hash = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
function text(value: unknown, label: string, max = 1000): string { assert(typeof value === 'string' && value.trim() && value.length <= max, label + '不能为空或过长'); return value.trim(); }
function timestamp(value: string | undefined): string { if (!value) return now(); const parsed = Date.parse(value); assert(Number.isFinite(parsed), '时间格式无效'); return new Date(parsed).toISOString(); }
function parse<T>(raw: { data: string } | undefined): T | undefined { return raw ? JSON.parse(raw.data) as T : undefined; }
function object(value: LabJson | undefined): Record<string, LabJson> { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }

/** Sanitization is applied only to explicitly captured task payloads, never to private directories. */
function redact(value: unknown): { data: LabJson; paths: string[] } {
  assert(value !== undefined, '缺少可恢复证据');
  const encoded = JSON.stringify(value); assert(encoded && Buffer.byteLength(encoded) <= 12_000_000, '单条证据超过 12MB 或格式无效');
  const paths: string[] = [];
  function visit(item: LabJson, at: string, depth: number): LabJson {
    assert(depth <= 60, '证据嵌套过深');
    if (typeof item === 'string') {
      // Material paths remain recoverable in private CAS; they are never interpreted as arbitrary read requests.
      if (/\.path$/.test(at) && item.startsWith('/')) return item;
      const safe = item.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]').replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g, '[phone]').replace(/\bBearer\s+[\w.+/-]{12,}/gi, 'Bearer [redacted]').replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[credential]');
      if (safe !== item) paths.push(at); return safe;
    }
    if (Array.isArray(item)) return item.map((child, i) => visit(child, at + '.' + i, depth + 1));
    if (item && typeof item === 'object') {
      const result: Record<string, LabJson> = Object.create(null);
      for (const [key, child] of Object.entries(item)) {
        assert(!['__proto__', 'prototype', 'constructor'].includes(key), '证据包含不安全字段');
        if (/^(api[_-]?(key|token)|access[_-]?token|refresh[_-]?token|password|authorization|secret([_-]?key)?|client[_-]?secret|credentials?|cookie|set-cookie|wsToken)$/i.test(key) && child) { result[key] = null; paths.push(at + '.' + key); }
        else result[key] = visit(child, at + '.' + key, depth + 1);
      }
      return result;
    }
    return item;
  }
  return { data: visit(JSON.parse(encoded) as LabJson, '$', 0), paths };
}
function taskKind(kind: string): LabTaskType {
  if (['writing', 'writing.generate', 'writing.revision'].includes(kind)) return 'writing';
  if (['motion', 'motion.plan', 'motion.selection', 'motion.propose'].includes(kind)) return 'motion';
  if (['review', 'motion.review'].includes(kind)) return 'review';
  if (kind === 'dispatch' || kind.startsWith('dispatch.')) return 'dispatch';
  throw new Error('该任务阶段没有可执行评测适配，请选择成稿、修改、动效编排、审片或调度任务');
}
function fingerprints(input: LabJson): { exact: string; text: string } {
  const root = object(input); const stable = copy(root.context ?? input);
  function prune(value: LabJson): LabJson {
    if (Array.isArray(value)) return value.map(prune);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !/^(capturedAt|updatedAt|createdAt|sourceProjectId|sourceRevision|taskId|projectId|traceId|spanId|configs|models|prompt|prompts|strategies|memory|writingMemory|referenceLibrary)$/i.test(key)).map(([key, child]) => [key, prune(child)]));
    return value;
  }
  const stripped = prune(stable);
  const strings: string[] = [];
  function collect(item: LabJson) { if (typeof item === 'string') strings.push(item); else if (item && typeof item === 'object') for (const child of Object.values(item)) collect(child); }
  collect(stripped);
  return { exact: hash(stripped), text: strings.join(' ').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 100_000) };
}
function checkContextTime(input: LabJson) {
  const root = object(input), capturedAt = typeof root.capturedAt === 'string' ? Date.parse(root.capturedAt) : NaN;
  if (!Number.isFinite(capturedAt)) return;
  const context = object(root.context), memory = object(context.writingMemory);
  for (const pool of [context.memoryPool, context.referencePool, context.referenceLibrary, memory.rules]) if (Array.isArray(pool)) for (const item of pool) {
    const record = object(item);
    for (const key of ['createdAt', 'updatedAt', 'confirmedAt']) if (typeof record[key] === 'string') {
      const at = Date.parse(record[key] as string);
      assert(!Number.isFinite(at) || at <= capturedAt, '记忆或参考版本晚于任务捕获时间，不能把未来上下文回填到历史评测');
    }
  }
}
function near(a: string, b: string): boolean {
  if (a.length < 40 || b.length < 40 || Math.min(a.length, b.length) / Math.max(a.length, b.length) < .8) return false;
  const grams = (value: string) => { const result = new Set<string>(); for (let i = 0; i <= value.length - 4; i++) result.add(value.slice(i, i + 4)); return result; };
  const x = grams(a), y = grams(b); let shared = 0; for (const gram of x) if (y.has(gram)) shared++;
  return shared / (x.size + y.size - shared) >= .88;
}
function validateAnnotations(rules: LabRule[], rubrics: LabRubric[]) {
  assert(Array.isArray(rules) && Array.isArray(rubrics) && rules.length + rubrics.length > 0 && rules.length + rubrics.length <= 100, '标注需要 1–100 条规则或评分标准');
  const ids = new Set<string>();
  for (const rule of rules) {
    assert(rule && typeof rule === 'object', '规则格式无效'); text(rule.id, '规则 ID', 100);
    assert(!ids.has(rule.id) && typeof rule.path === 'string' && !rule.path.split('.').some(key => ['__proto__', 'constructor', 'prototype'].includes(key)) && OPERATORS.includes(rule.operator), '规则 ID、字段或操作符无效'); ids.add(rule.id);
    assert(rule.operator === 'exists' || rule.expected !== undefined, '规则缺少预期值');
    assert(rule.weight === undefined || Number.isFinite(rule.weight) && rule.weight > 0, '规则权重必须为正数');
  }
  for (const rubric of rubrics) {
    text(rubric.id, '评分维度 ID', 100); text(rubric.description, '评分标准', 10_000);
    assert(!ids.has(rubric.id), '规则与评分维度 ID 不能重复'); ids.add(rubric.id);
    assert(rubric.weight === undefined || Number.isFinite(rubric.weight) && rubric.weight > 0, '评分权重必须为正数');
  }
}

/** SQLite coordinates multiple API/worker instances; only CAS payloads live outside its transactions. */
export class DataPlatform {
  readonly dir: string;
  private readonly db: SQLiteDatabase;
  constructor(options: { dir: string }) {
    this.dir = path.resolve(options.dir);
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(path.join(this.dir, 'evidence'), { recursive: true, mode: 0o700 });
    assert(!fs.lstatSync(path.join(this.dir, 'evidence')).isSymbolicLink(), '证据目录不允许使用链接跳转');
    this.db = new DatabaseSync(path.join(this.dir, 'platform.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, stable_key TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS task_events (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), idem TEXT UNIQUE NOT NULL, digest TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, UNIQUE(task_id,version));
      CREATE TABLE IF NOT EXISTS evidence (hash TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS candidates (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), task_version INTEGER NOT NULL, fingerprint TEXT NOT NULL, near_text TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(task_id,task_version));
      CREATE TABLE IF NOT EXISTS annotations (id TEXT PRIMARY KEY, candidate_id TEXT NOT NULL REFERENCES candidates(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, candidate_id TEXT NOT NULL REFERENCES candidates(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS releases (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS events_task ON task_events(task_id,version);
      CREATE INDEX IF NOT EXISTS annotation_candidate ON annotations(candidate_id);
      CREATE INDEX IF NOT EXISTS review_candidate ON reviews(candidate_id);
      CREATE INDEX IF NOT EXISTS candidate_fingerprint ON candidates(fingerprint);
      ${['task_events', 'annotations', 'reviews', 'releases', 'operations'].map(table => `CREATE TRIGGER IF NOT EXISTS ${table}_immutable_update BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT, 'immutable ledger'); END; CREATE TRIGGER IF NOT EXISTS ${table}_immutable_delete BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT, 'immutable ledger'); END;`).join('\n')}
      PRAGMA user_version=1;`);
    fs.chmodSync(path.join(this.dir, 'platform.sqlite'), 0o600);
  }
  close() { this.db.close(); }
  private transaction<T>(run: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = run(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private audit(action: string, detail: unknown) { this.db.prepare('INSERT INTO operations(id,data) VALUES(?,?)').run(randomUUID(), JSON.stringify({ at: now(), action, detail })); }
  private all<T>(table: string): T[] { assert(['tasks', 'candidates', 'annotations', 'reviews', 'releases', 'evidence'].includes(table), '无效数据表'); return (this.db.prepare(`SELECT data FROM ${table} ORDER BY rowid DESC`).all() as { data: string }[]).map(raw => JSON.parse(raw.data) as T); }
  private rawTask(id: string): PlatformTask {
    const direct = parse<PlatformTask>(this.db.prepare('SELECT data FROM tasks WHERE id=?').get(id) as { data: string } | undefined);
    if (direct) return direct;
    const tasks = this.all<PlatformTask>('tasks').filter(task => task.taskId === id);
    assert(tasks.length === 1, tasks.length ? '任务 ID 在多个执行空间重复，请使用平台任务 ID' : '任务不存在'); return tasks[0];
  }
  task(id: string): PlatformTask {
    const task = this.rawTask(id);
    task.events = (this.db.prepare('SELECT data FROM task_events WHERE task_id=? ORDER BY version').all(task.id) as { data: string }[]).map(raw => JSON.parse(raw.data));
    return task;
  }
  private putEvidence(value: LabJson): string {
    const safe = redact(value), digest = hash(safe.data), encoded = canonical(safe.data);
    const existing = parse<PlatformEvidence>(this.db.prepare('SELECT data FROM evidence WHERE hash=?').get(digest) as { data: string } | undefined);
    assert(!existing?.deletedAt, '相同证据已经按保留策略删除，不能重新采集');
    const file = path.join(this.dir, 'evidence', digest + '.json');
    if (!fs.existsSync(file)) {
      const temp = file + '.' + randomUUID() + '.tmp';
      fs.writeFileSync(temp, encoded, { mode: 0o600, flag: 'wx' });
      try { fs.linkSync(temp, file); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; } finally { fs.unlinkSync(temp); }
    }
    if (!existing) this.db.prepare('INSERT INTO evidence(hash,data) VALUES(?,?)').run(digest, JSON.stringify({ hash: digest, bytes: Buffer.byteLength(encoded), createdAt: now(), redaction: { version: 'platform-redact-v1', paths: safe.paths }, restricted: false } satisfies PlatformEvidence));
    return digest;
  }
  evidenceMetadata(digest: string): PlatformEvidence {
    assert(/^[a-f0-9]{64}$/.test(digest), '证据指纹无效');
    const record = parse<PlatformEvidence>(this.db.prepare('SELECT data FROM evidence WHERE hash=?').get(digest) as { data: string } | undefined);
    assert(record, '证据不存在'); return record;
  }
  evidence(digest: string): LabJson {
    assert(/^[a-f0-9]{64}$/.test(digest), '证据指纹无效');
    const record = parse<PlatformEvidence>(this.db.prepare('SELECT data FROM evidence WHERE hash=?').get(digest) as { data: string } | undefined);
    assert(record && !record.deletedAt, '证据不存在或已按保留策略删除');
    assert(!record.restricted, '证据已限制访问');
    assert(!record.retentionUntil || record.retentionUntil > now(), '证据已超过保留期限');
    const file = path.join(this.dir, 'evidence', digest + '.json'), stat = fs.lstatSync(file);
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.size === record.bytes && stat.size <= 12_000_000, '证据完整性或文件边界检查失败');
    const raw = fs.readFileSync(file, 'utf8');
    const data = JSON.parse(raw) as LabJson; assert(hash(data) === digest, '证据完整性检查失败'); return data;
  }
  ingest(input: PlatformIngest): PlatformTask {
    text(input.idempotencyKey, '幂等键', 300); text(input.taskId, '任务 ID', 300); text(input.projectId, '项目 ID', 300);
    text(input.taskType, '任务阶段', 100); text(input.status, '任务状态', 100); text(input.event, '任务事件', 100); assert(MODES.includes(input.mode), '任务执行空间无效');
    const safe = redact(input).data as unknown as PlatformIngest;
    const digest = hash(safe);
    return this.transaction(() => {
      const previous = this.db.prepare('SELECT task_id,digest FROM task_events WHERE idem=?').get(input.idempotencyKey) as { task_id: string; digest: string } | undefined;
      if (previous) { assert(previous.digest === digest, '相同幂等键的事件内容不一致'); return this.task(previous.task_id); }
      const stable = hash([input.mode, input.projectId, input.taskId]);
      const at = timestamp(input.at);
      const old = parse<PlatformTask>(this.db.prepare('SELECT data FROM tasks WHERE stable_key=?').get(stable) as { data: string } | undefined);
      assert(!old || old.taskType === input.taskType, '同一任务不能改写任务类型');
      const task: PlatformTask = old ?? { id: randomUUID(), taskId: input.taskId, projectId: input.projectId, taskType: input.taskType, mode: input.mode, status: input.status, version: 0, createdAt: at, updatedAt: at, source: {}, events: [] };
      if (!old) this.db.prepare('INSERT INTO tasks(id,stable_key,data) VALUES(?,?,?)').run(task.id, stable, JSON.stringify(task));
      const event: PlatformTaskEvent = { id: randomUUID(), idempotencyKey: input.idempotencyKey, at, event: input.event, status: input.status, version: task.version + 1, source: safe.source ?? {} };
      if (input.input !== undefined) event.inputHash = this.putEvidence(input.input);
      if (input.output !== undefined) event.outputHash = this.putEvidence(input.output);
      if (input.feedback !== undefined) event.feedbackHash = this.putEvidence(input.feedback);
      if (safe.captureFailure) event.captureFailure = safe.captureFailure;
      // A late older event remains in the ledger; it cannot roll the current outcome backwards.
      if (!old || at >= task.updatedAt) {
        task.status = input.status; task.updatedAt = at; task.source = { ...task.source, ...event.source };
        if (event.inputHash) { task.inputHash = event.inputHash; delete task.captureFailure; }
        if (event.outputHash) task.outputHash = event.outputHash;
        if (event.feedbackHash) task.feedbackHash = event.feedbackHash;
        if (event.captureFailure) task.captureFailure = event.captureFailure;
      }
      task.version = event.version;
      this.db.prepare('INSERT INTO task_events(id,task_id,idem,digest,version,data) VALUES(?,?,?,?,?,?)').run(event.id, task.id, input.idempotencyKey, digest, event.version, JSON.stringify(event));
      this.db.prepare('UPDATE tasks SET data=? WHERE id=?').run(JSON.stringify(task), task.id);
      return this.task(task.id);
    });
  }
  candidate(id: string): PlatformCandidate {
    const result = parse<PlatformCandidate>(this.db.prepare('SELECT data FROM candidates WHERE id=?').get(id) as { data: string } | undefined); assert(result, '样本候选不存在');
    result.annotations = (this.db.prepare('SELECT data FROM annotations WHERE candidate_id=? ORDER BY rowid').all(id) as { data: string }[]).map(raw => JSON.parse(raw.data));
    result.annotationIds = result.annotations.map(annotation => annotation.id);
    result.reviews = (this.db.prepare('SELECT data FROM reviews WHERE candidate_id=? ORDER BY rowid').all(id) as { data: string }[]).map(raw => JSON.parse(raw.data));
    const latest = result.reviews.at(-1); result.status = latest && latest.annotationId === result.annotationIds.at(-1) ? latest.decision === 'approve' ? 'approved' : 'rejected' : 'pending';
    return result;
  }
  curate(input: PlatformCurateInput): PlatformCandidate {
    return this.transaction(() => {
      const task = this.task(input.taskId), taskType = taskKind(task.taskType);
      assert(task.inputHash && !task.captureFailure, '任务没有完整可恢复输入快照，不能整理为可运行样本');
      const found = this.db.prepare('SELECT id FROM candidates WHERE task_id=? AND task_version=?').get(task.id, task.version) as { id: string } | undefined;
      if (found) return this.candidate(found.id);
      const data = this.evidence(task.inputHash); checkContextTime(data); const fp = fingerprints(data);
      const split = input.split ?? 'dev', purpose = input.purpose ?? 'regression';
      assert(SPLITS.includes(split) && PURPOSES.includes(purpose), '样本分组或用途无效');
      const raw = this.db.prepare('SELECT id,fingerprint,near_text FROM candidates').all() as { id: string; fingerprint: string; near_text: string }[];
      const matches = raw.filter(row => row.fingerprint === fp.exact || near(row.near_text, fp.text)).map(row => this.candidate(row.id));
      const group = matches[0]?.duplicateGroup ?? randomUUID();
      const mergingGroups = new Set(matches.map(candidate => candidate.duplicateGroup));
      if (mergingGroups.size > 1) {
        const assigned = this.all<PlatformReleaseSummary>('releases').flatMap(release => release.samples).filter(sample => mergingGroups.has(this.candidate(sample.candidateId).duplicateGroup));
        assert(new Set(assigned.map(sample => sample.split)).size <= 1, '新近重复关系揭示已发布样本跨组冲突，请人工复核后使用新的独立基准');
        for (const candidate of this.all<PlatformCandidate>('candidates')) if (mergingGroups.has(candidate.duplicateGroup)) {
          candidate.duplicateGroup = group; this.db.prepare('UPDATE candidates SET data=? WHERE id=?').run(JSON.stringify(candidate), candidate.id);
        }
      }
      const source = object(data);
      const sources = ['project:' + task.projectId, 'snapshot:' + task.inputHash, 'exact:' + fp.exact];
      if (task.source.sourceId) sources.push('source:' + task.source.sourceId);
      if (task.source.recordingId) sources.push('recording:' + task.source.recordingId);
      if (typeof source.sourceProjectId === 'string') sources.push('project:' + source.sourceProjectId);
      const firstAsset = Array.isArray(source.assets) ? object(source.assets[0]) : {};
      if (typeof firstAsset.sha256 === 'string') sources.push('recording:' + firstAsset.sha256);
      const candidate: PlatformCandidate = { id: randomUUID(), name: input.name?.trim().slice(0, 200) || task.taskType + ' · ' + task.taskId, taskId: task.id, taskVersion: task.version, taskType, projectFamily: text(input.projectFamily ?? task.projectId, '项目族', 300), split, purpose, createdAt: now(), inputHash: task.inputHash, ...(task.outputHash ? { outputHash: task.outputHash } : {}), reason: input.reason?.trim().slice(0, 2000) || '从明确采集的任务版本整理', duplicateGroup: group, exactFingerprint: fp.exact, sourceIds: [...new Set(sources)], privacy: 'local-redacted', status: 'pending', annotationIds: [], annotations: [], reviews: [] };
      this.db.prepare('INSERT INTO candidates(id,task_id,task_version,fingerprint,near_text,data) VALUES(?,?,?,?,?,?)').run(candidate.id, task.id, task.version, fp.exact, fp.text, JSON.stringify(candidate));
      this.audit('candidate.curate', { candidateId: candidate.id, taskId: task.id, taskVersion: task.version }); return candidate;
    });
  }
  annotate(input: PlatformAnnotateInput): PlatformAnnotation {
    return this.transaction(() => {
      const candidate = this.candidate(input.candidateId); text(input.author, '标注作者', 200); text(input.reason, '标注理由', 4000); assert(['human', 'model'].includes(input.source), '标注来源无效');
      if (input.parentAnnotationId) assert(candidate.annotationIds.includes(input.parentAnnotationId), '父标注不属于该候选');
      const rules = input.rules ?? [], rubrics = input.rubrics ?? []; validateAnnotations(rules, rubrics);
      const safe = redact({ rules, rubrics, ...(input.referenceAnswer === undefined ? {} : { referenceAnswer: input.referenceAnswer }), evidence: input.evidence ?? [], reason: input.reason, scope: input.scope ?? '仅本条任务版本', rubricVersion: input.rubricVersion ?? 'manual-v1' }).data as unknown as Pick<PlatformAnnotation, 'rules' | 'rubrics' | 'referenceAnswer' | 'evidence' | 'reason' | 'scope' | 'rubricVersion'>;
      assert(Array.isArray(safe.evidence) && safe.evidence.every(item => typeof item === 'string' && item.trim() && item.length <= 4000), '标注证据格式无效');
      const annotation: PlatformAnnotation = { id: randomUUID(), candidateId: candidate.id, author: input.author.trim(), source: input.source, createdAt: now(), ...(input.parentAnnotationId ? { parentAnnotationId: input.parentAnnotationId } : {}), ...safe };
      this.db.prepare('INSERT INTO annotations(id,candidate_id,data) VALUES(?,?,?)').run(annotation.id, candidate.id, JSON.stringify(annotation));
      return annotation;
    });
  }
  review(input: PlatformReviewInput): PlatformCandidate {
    return this.transaction(() => {
      const candidate = this.candidate(input.candidateId); text(input.reviewer, '人工审核人', 200); text(input.reason, '审核理由', 4000);
      assert(['approve', 'reject'].includes(input.decision), '审核决定无效');
      const annotation = candidate.annotations.find(item => item.id === input.annotationId);
      assert(annotation && annotation.id === candidate.annotationIds.at(-1), '只能审核当前最新标注，旧批准不能沿用到新标注');
      if (input.decision === 'approve') assert(annotation.evidence.length > 0, '批准前需要可追溯的证据片段或位置');
      const entry: PlatformReview = { id: randomUUID(), annotationId: annotation.id, decision: input.decision, reviewer: input.reviewer.trim(), reason: redact(input.reason).data as string, createdAt: now() };
      this.db.prepare('INSERT INTO reviews(id,candidate_id,data) VALUES(?,?,?)').run(entry.id, candidate.id, JSON.stringify(entry));
      return this.candidate(candidate.id);
    });
  }
  publish(input: PlatformPublishInput): PlatformRelease {
    return this.transaction(() => {
      text(input.name, '数据集版本名称', 200);
      assert(Array.isArray(input.candidateIds) && input.candidateIds.length > 0 && input.candidateIds.length <= 2000 && new Set(input.candidateIds).size === input.candidateIds.length, '请选择 1–2000 个不重复候选');
      const purpose = input.purpose ?? 'regression'; assert(PURPOSES.includes(purpose), '数据集用途无效');
      const prior = this.all<PlatformReleaseSummary>('releases');
      if (input.parentReleaseId) { const parent = prior.find(release => release.id === input.parentReleaseId); assert(parent && parent.purpose === purpose, '父版本不存在或用途不同'); }
      const cutoff = input.cutoff ? timestamp(input.cutoff) : undefined;
      const candidates = input.candidateIds.map(id => this.candidate(id));
      const assignments = new Map<string, string>();
      const assign = (key: string, split: string) => { assert(!assignments.has(key) || assignments.get(key) === split, '项目族、来源、录音或近重复样本不能跨开发／验证／保留测试组（包括历史发布版本）'); assignments.set(key, split); };
      const check = (candidate: PlatformCandidate, split: string) => {
        for (const key of ['family:' + candidate.projectFamily, 'duplicate:' + candidate.duplicateGroup, ...candidate.sourceIds]) assign(key, split);
      };
      // All release purposes share source assignments: regression labels may never be laundered into optimization dev.
      for (const release of prior) for (const sample of release.samples) check(this.candidate(sample.candidateId), sample.split);
      for (const candidate of candidates) {
        assert(candidate.status === 'approved', '只有人工审核通过的最新标注可以发布');
        assert(candidate.purpose === purpose, '候选用途与发布用途不一致');
        const task = this.task(candidate.taskId);
        const observedAt = task.events[candidate.taskVersion - 1]?.at ?? task.createdAt;
        assert(!cutoff || observedAt <= cutoff && candidate.createdAt <= cutoff, '样本晚于数据集时间截止点，不能回填到较早基准');
        check(candidate, candidate.split);
        this.evidence(candidate.inputHash); if (candidate.outputHash) this.evidence(candidate.outputHash);
      }
      const dataset: LabCreateDataset = { name: input.name.trim(), samples: candidates.map(candidate => {
        const annotation = candidate.annotations.at(-1)!;
        return { id: candidate.id, name: candidate.name, taskType: candidate.taskType, projectFamily: candidate.projectFamily, split: candidate.split, snapshot: { id: candidate.inputHash, hash: candidate.inputHash, capturedAt: this.task(candidate.taskId).events[candidate.taskVersion - 1]?.at ?? candidate.createdAt, data: this.evidence(candidate.inputHash) }, rules: annotation.rules, rubrics: annotation.rubrics, ...(annotation.referenceAnswer === undefined ? {} : { referenceAnswer: annotation.referenceAnswer }), ...(candidate.outputHash ? { historicalOutput: this.evidence(candidate.outputHash) } : {}) };
      }) };
      const summary: PlatformReleaseSummary = { id: randomUUID(), name: input.name.trim(), createdAt: now(), ...(input.parentReleaseId ? { parentReleaseId: input.parentReleaseId } : {}), purpose, ...(cutoff ? { cutoff } : {}), hash: '', schemaVersion: 1, redactionVersion: 'platform-redact-v1', samples: candidates.map(candidate => ({ candidateId: candidate.id, annotationId: candidate.annotationIds.at(-1)!, taskId: candidate.taskId, taskVersion: candidate.taskVersion, inputHash: candidate.inputHash, ...(candidate.outputHash ? { outputHash: candidate.outputHash } : {}), projectFamily: candidate.projectFamily, split: candidate.split, sourceIds: candidate.sourceIds, duplicateGroup: candidate.duplicateGroup })), datasetHash: hash(dataset), available: true };
      summary.hash = hash({ ...summary, hash: undefined });
      // Content is resolved from CAS + immutable annotations, so restriction/deletion takes effect for old releases too.
      this.db.prepare('INSERT INTO releases(id,data) VALUES(?,?)').run(summary.id, JSON.stringify(summary));
      return { ...summary, dataset };
    });
  }
  release(id: string): PlatformRelease {
    const release = parse<PlatformReleaseSummary>(this.db.prepare('SELECT data FROM releases WHERE id=?').get(id) as { data: string } | undefined); assert(release, '数据集版本不存在');
    const dataset: LabCreateDataset = { name: release.name, samples: release.samples.map(sample => {
      const candidate = this.candidate(sample.candidateId);
      const annotation = candidate.annotations.find(item => item.id === sample.annotationId); assert(annotation, '发布标注缺失');
      return { id: candidate.id, name: candidate.name, taskType: candidate.taskType, projectFamily: sample.projectFamily, split: sample.split, snapshot: { id: sample.inputHash, hash: sample.inputHash, capturedAt: this.task(sample.taskId).events[sample.taskVersion - 1]?.at ?? candidate.createdAt, data: this.evidence(sample.inputHash) }, rules: annotation.rules, rubrics: annotation.rubrics, ...(annotation.referenceAnswer === undefined ? {} : { referenceAnswer: annotation.referenceAnswer }), ...(sample.outputHash ? { historicalOutput: this.evidence(sample.outputHash) } : {}) };
    }) };
    assert(hash(dataset) === release.datasetHash, '发布数据集完整性检查失败'); return { ...release, dataset };
  }
  /** Restriction is immediate and reversible; deletion removes the CAS object and leaves an audit tombstone. */
  retain(input: { hash: string; action: 'restrict' | 'unrestrict' | 'delete' | 'expire'; reason: string; until?: string }): PlatformEvidence {
    text(input.reason, '保留策略理由', 2000); assert(/^[a-f0-9]{64}$/.test(input.hash), '证据指纹无效');
    return this.transaction(() => {
      const record = parse<PlatformEvidence>(this.db.prepare('SELECT data FROM evidence WHERE hash=?').get(input.hash) as { data: string } | undefined); assert(record, '证据不存在');
      assert(['restrict', 'unrestrict', 'delete', 'expire'].includes(input.action), '保留操作无效');
      assert(!record.deletedAt || input.action === 'delete', '已删除证据不能恢复');
      if (input.action === 'delete') { record.deletedAt ??= now(); record.restricted = true; fs.rmSync(path.join(this.dir, 'evidence', input.hash + '.json'), { force: true }); }
      if (input.action === 'restrict') record.restricted = true;
      if (input.action === 'unrestrict') record.restricted = false;
      if (input.action === 'expire') { assert(input.until, '请提供保留截止时间'); record.retentionUntil = timestamp(input.until); }
      this.db.prepare('UPDATE evidence SET data=? WHERE hash=?').run(JSON.stringify(record), input.hash);
      this.audit('evidence.' + input.action, { hash: input.hash, reason: input.reason, until: input.until }); return record;
    });
  }
  purgeExpired(): number {
    let deleted = 0;
    for (const entry of this.all<PlatformEvidence>('evidence')) if (!entry.deletedAt && entry.retentionUntil && entry.retentionUntil <= now()) { this.retain({ hash: entry.hash, action: 'delete', reason: '保留期限到期' }); deleted++; }
    return deleted;
  }
  state(): PlatformState {
    const tasks = this.all<PlatformTask>('tasks').map(task => this.task(task.id));
    const metrics = Object.fromEntries(MODES.map(mode => {
      const group = tasks.filter(task => task.mode === mode);
      const completed = group.filter(task => ['completed', 'succeeded', 'ready', 'success'].includes(task.status)).length;
      const failed = group.filter(task => ['failed', 'error', 'timeout', 'timed_out'].includes(task.status)).length;
      const cancelled = group.filter(task => ['cancelled', 'canceled', 'stopped'].includes(task.status)).length;
      return [mode, { tasks: group.length, completed, failed, cancelled, active: group.filter(task => ['queued', 'running', 'working', 'thinking', 'stopping'].includes(task.status)).length, captureFailures: group.filter(task => !!task.captureFailure).length }];
    })) as PlatformState['metrics'];
    const evidence = this.all<PlatformEvidence>('evidence');
    const available = (digest: string) => { const record = evidence.find(item => item.hash === digest); return !!record && !record.restricted && !record.deletedAt && (!record.retentionUntil || record.retentionUntil > now()); };
    return { tasks, candidates: this.all<PlatformCandidate>('candidates').map(candidate => this.candidate(candidate.id)), releases: this.all<PlatformReleaseSummary>('releases').map(release => ({ ...release, available: release.samples.every(sample => available(sample.inputHash) && (!sample.outputHash || available(sample.outputHash))) })), metrics, evidence: { count: evidence.length, bytes: evidence.filter(item => !item.deletedAt).reduce((sum, item) => sum + item.bytes, 0), restricted: evidence.filter(item => item.restricted && !item.deletedAt).length, deleted: evidence.filter(item => !!item.deletedAt).length }, notes: ['只采集接入后明确执行的任务，不扫描历史个人稿件或素材目录。', '模型建议必须经过人工审核；任务产物不会自动成为标准答案。', '生产、真实实验、历史回放与程序资料分开计数；这些数量不代表模型质量提升。', '证据使用本地去敏与保留策略；自动去敏不能替代发布前人工检查。'] };
  }
}
