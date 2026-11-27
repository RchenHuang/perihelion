import fs from "node:fs";
import { observation } from './observability.js';
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { VectorStore } from "./tencent/sqlite.js";
import type { MemoryEntry, RuleData, MemoryState, Job } from "../src/memory/types.js";
import { RELATIONS } from "../src/memory/types.js";
import { selectMotionMemory, type MotionRecallOptions } from './motion-memory-context.js';

export function cleanRule(value: unknown): RuleData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('规则格式不完整');
  const r = value as Record<string, unknown>;
  const text = (key: string, required = false) => {
    const v = typeof r[key] === 'string' ? r[key].trim().slice(0, 3000) : '';
    if (required && !v) throw new Error('请填写适用口播与表达方式');
    return v;
  };
  const strings = (key: string) => Array.isArray(r[key]) ? [...new Set((r[key] as unknown[]).filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 300)))].slice(0, 30) : [];
  const scope = r.scope === 'project' ? 'project' : r.scope === 'user' ? 'user' : undefined;
  const projectId = text('project_id');
  if (scope === 'project' && !projectId) throw new Error('项目规则需要项目编号');
  const validFrom = text('valid_from'), validUntil = text('valid_until');
  for (const value of [validFrom, validUntil]) if (value && !Number.isFinite(Date.parse(value))) throw new Error('规则有效时间无效');
  if (validFrom && validUntil && Date.parse(validFrom) >= Date.parse(validUntil)) throw new Error('规则有效期结束必须晚于开始');
  return { ...(scope ? {scope, ...(projectId ? {project_id:projectId} : {})} : {}), ...(Array.isArray(r.applies_to_templates) ? { applies_to_templates: strings('applies_to_templates') } : {}), ...(validFrom ? {valid_from:new Date(validFrom).toISOString()} : {}), ...(validUntil ? {valid_until:new Date(validUntil).toISOString()} : {}), ...(text('supersedes') ? {supersedes:text('supersedes')} : {}), trigger: text('trigger', true), expression: text('expression', true), timing_requirement: text('timing_requirement') || null, content_relation: String(r.content_relation) in RELATIONS ? r.content_relation as RuleData['content_relation'] : 'other', strength: r.strength === 'must' || r.strength === 'avoid' ? r.strength : 'prefer', preferred_template_ids: strings('preferred_template_ids'), avoided_template_ids: strings('avoided_template_ids'), exceptions: strings('exceptions'), reason: text('reason') || null, retention: ['accumulate_until_segment_end', 'replace_previous'].includes(String(r.retention)) ? String(r.retention) : null };
}
export function ruleText(r: RuleData) { return [r.trigger + '：' + ({ must: '必须', prefer: '优先', avoid: '避免' })[r.strength] + r.expression, r.timing_requirement, r.reason ? '原因：' + r.reason : '', r.exceptions.length ? '例外：' + r.exceptions.join('；') : ''].filter(Boolean).join('\n'); }

export function motionRuleConflicts(rule: RuleData, entries: MemoryEntry[], exceptId?: string) {
  const sameScope = (other: MemoryEntry) => (other.data.scope ?? 'user') === (rule.scope ?? 'user') && (rule.scope !== 'project' || other.data.project_id === rule.project_id);
  return entries.filter(entry => entry.id !== exceptId && entry.layer === 'L1' && entry.status === 'confirmed' && sameScope(entry)).filter(entry => {
    const other = cleanRule(entry.data);
    const sameTrigger = other.trigger.normalize('NFKC').trim() === rule.trigger.normalize('NFKC').trim();
    const opposite = sameTrigger && other.expression === rule.expression && (other.strength === 'avoid') !== (rule.strength === 'avoid');
    const templates = rule.preferred_template_ids.some(id => other.avoided_template_ids.includes(id)) || rule.avoided_template_ids.some(id => other.preferred_template_ids.includes(id));
    return opposite || templates && (other.content_relation === rule.content_relation || other.content_relation === 'other' || rule.content_relation === 'other');
  });
}

export class MemoryStore {
  readonly dir: string;
  private tencent: VectorStore;
  private db: DatabaseSync;
  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, 'memory.sqlite');
    this.tencent = new VectorStore(file, 0, { info() {}, debug() {}, warn: message => console.warn(message), error: message => console.error(message) });
    this.tencent.init({ provider: 'none', model: 'none' });
    if (this.tencent.isDegraded()) { this.tencent.close(); throw new Error('腾讯本地存储初始化失败，请检查 sqlite-vec 依赖'); }
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS studio_profiles (id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS studio_actions (id TEXT PRIMARY KEY, before_json TEXT, after_json TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS studio_jobs (id TEXT PRIMARY KEY, body TEXT NOT NULL);`);
    this.db.exec('CREATE TABLE IF NOT EXISTS studio_plans (id TEXT PRIMARY KEY, body TEXT NOT NULL)');
  }
  plans(): Record<string, unknown>[] { return (this.db.prepare('SELECT body FROM studio_plans ORDER BY rowid DESC').all() as {body:string}[]).map(r => JSON.parse(r.body)); }
  plan(id: string): Record<string, unknown> { const row = this.db.prepare('SELECT body FROM studio_plans WHERE id=?').get(id) as {body:string}|undefined; if (!row) throw new Error('方案不存在'); return JSON.parse(row.body); }
  savePlan(plan: {id:string}) { this.db.prepare('INSERT OR REPLACE INTO studio_plans VALUES (?, ?)').run(plan.id, JSON.stringify(plan)); }
  recallForPlan(query: string, options: MotionRecallOptions = {}) {
    return observation('memory.recall', { input: { query, ...options } }, () => selectMotionMemory(this.entries(), query, options));
  }
  close() { this.db.close(); this.tencent.close(); }
  entries(): MemoryEntry[] {
    const l0 = this.tencent.getAllL0Texts().flatMap(r => this.decode(r.message_text));
    const l1 = this.tencent.queryL1Records().flatMap(r => { try { const s = JSON.parse(r.metadata_json).studio; return s?.layer === 'L1' ? [s as MemoryEntry] : []; } catch { return []; } });
    const profiles = (this.db.prepare('SELECT body FROM studio_profiles').all() as { body: string }[]).flatMap(r => this.decode(r.body));
    return [...l0, ...l1, ...profiles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  private decode(text: string): MemoryEntry[] { try { const s = JSON.parse(text).studio; return s?.id && s.layer ? [s as MemoryEntry] : []; } catch { return []; } }
  get(id: string) { return this.entries().find(e => e.id === id); }
  put(entry: MemoryEntry) {
    if (entry.layer === 'L0') {
      if (!this.tencent.upsertL0({ id: entry.id, sessionKey: 'overlay-studio', sessionId: String(entry.data.projectId ?? 'memory-chat'), role: entry.kind === 'chat' ? String(entry.data.role) : 'user', messageText: JSON.stringify({ studio: entry }), timestamp: Date.parse(entry.createdAt), recordedAt: entry.createdAt }, undefined)) throw new Error('原始记录保存失败');
    } else if (entry.layer === 'L1') {
      const ok = this.tencent.upsertL1({ id: entry.id, content: entry.title + '\n' + entry.content, type: 'instruction', priority: entry.status === 'confirmed' ? 80 : 40, scene_name: String(entry.data.content_relation ?? 'other'), source_message_ids: entry.sources, metadata: { studio: entry }, timestamps: [entry.createdAt, entry.updatedAt], createdAt: entry.createdAt, updatedAt: entry.updatedAt, sessionKey: 'overlay-studio', sessionId: 'editing-rules' }, undefined);
      if (!ok) throw new Error('规则保存失败');
    } else this.db.prepare('INSERT OR REPLACE INTO studio_profiles VALUES (?, ?)').run(entry.id, JSON.stringify({ studio: entry }));
    return entry;
  }
  raw(kind: 'chat' | 'feedback', content: string, data: Record<string, unknown> = {}, id: string = randomUUID()) {
    const now = new Date().toISOString();
    return this.put({ id, layer: 'L0', kind, title: kind === 'chat' ? (data.role === 'assistant' ? '记忆助手' : '你的消息') : '你的明确反馈', content, status: 'raw', sources: [], createdAt: now, updatedAt: now, revision: 1, data });
  }
  change(rule: RuleData, status: MemoryEntry['status'], sourceIds: string[], targetId?: string, expectedRevision?: number) {
    const old = targetId ? this.get(targetId) : undefined;
    if (targetId && (!old || old.layer !== 'L1')) throw new Error('找不到这条规则');
    if (old && expectedRevision !== old.revision) throw new Error('这条规则刚刚发生变化，请刷新后重试');
    const existing = this.entries();
    const superseded = rule.supersedes ? existing.find(entry => entry.id === rule.supersedes) : undefined;
    if (rule.supersedes && (!superseded || superseded.layer !== 'L1' || superseded.id === old?.id)) throw new Error('替代目标必须是另一条已有规则');
    const conflicts = motionRuleConflicts(rule, existing, old?.id).filter(entry => entry.id !== rule.supersedes);
    if (status === 'confirmed' && conflicts.length) throw new Error('规则与已确认经验冲突，请编辑原规则或明确指定替代目标：' + conflicts.map(entry => entry.title).join('、'));
    const related = existing.filter(entry => entry.id !== old?.id && entry.layer === 'L1' && entry.status === 'confirmed' && entry.data.trigger === rule.trigger && entry.data.content_relation === rule.content_relation && (entry.data.scope ?? 'user') === (rule.scope ?? 'user') && (rule.scope !== 'project' || entry.data.project_id === rule.project_id));
    const now = new Date().toISOString();
    const entry: MemoryEntry = { id: old?.id ?? randomUUID(), layer: 'L1', kind: 'rule', title: rule.expression.slice(0, 32), content: ruleText(rule), status, sources: [...new Set([...(old?.sources ?? []), ...sourceIds])], createdAt: old?.createdAt ?? now, updatedAt: now, revision: (old?.revision ?? 0) + 1, data: { ...rule, domain: 'motion', ...(status === 'candidate' ? { proposalKind: conflicts.length ? 'correction' : related.length ? 'refinement' : 'new', relatedRuleIds: related.map(entry => entry.id), conflictsWith: conflicts.map(entry => entry.id) } : {}) } };
    const actionId = randomUUID();
    this.put(entry);
    try { this.db.prepare('INSERT INTO studio_actions VALUES (?, ?, ?, 0)').run(actionId, old ? JSON.stringify(old) : null, JSON.stringify(entry)); }
    catch (error) { if (old) this.put(old); else this.tencent.deleteL1(entry.id); throw error; }
    this.derive();
    return { entry, actionId };
  }
  undo(id: string) {
    const row = this.db.prepare('SELECT * FROM studio_actions WHERE id=? AND undone=0').get(id) as { before_json: string | null; after_json: string } | undefined;
    if (!row) throw new Error('这个操作已经撤销或不存在');
    const after = JSON.parse(row.after_json) as MemoryEntry;
    const current = this.get(after.id);
    const sameContent = (e: MemoryEntry) => JSON.stringify({ ...e, revision: 0, updatedAt: '' });
    if (!current || (current.revision !== after.revision && sameContent(current) !== sameContent(after))) throw new Error('规则有后续变更，无法撤销这次操作');
    const before = row.before_json ? JSON.parse(row.before_json) as MemoryEntry : undefined;
    if (before?.status === 'confirmed' && motionRuleConflicts(cleanRule(before.data), this.entries(), current.id).some(entry => entry.id !== before.data.supersedes)) throw new Error('后续规则与撤销结果冲突，请先处理冲突再撤销');
    this.put({ ...(before ?? current), status: before?.status ?? 'disabled', revision: current.revision + 1, updatedAt: new Date().toISOString() });
    this.db.prepare('UPDATE studio_actions SET undone=1 WHERE id=?').run(id);
    this.derive();
  }
  derive() {
    const rules = this.entries().filter(e => e.layer === 'L1' && e.status === 'confirmed');
    const groups = new Map<string, MemoryEntry[]>();
    for (const r of rules) { const relation = String(r.data.content_relation ?? 'other'); groups.set(relation, [...(groups.get(relation) ?? []), r]); }
    const now = new Date().toISOString();
    const old = this.entries().filter(e => e.layer === 'L2' || e.layer === 'L3');
    const derived: MemoryEntry[] = [];
    for (const [relation, list] of groups) {
      const id = 'scene:' + relation;
      const previous = old.find(e => e.id === id);
      derived.push({ id, layer: 'L2', kind: 'scene', title: RELATIONS[relation as keyof typeof RELATIONS] ?? '其他场景', content: list.map(r => r.content).join('\n\n'), status: 'derived', sources: list.map(r => r.id), createdAt: previous?.createdAt ?? now, updatedAt: now, revision: (previous?.revision ?? 0) + 1, data: { content_relation: relation, ruleIds: list.map(r => r.id), method: 'confirmed_rule_projection' } });
    }
    if (rules.length) {
      const previous = old.find(e => e.layer === 'L3');
      derived.push({ id: 'style:default', layer: 'L3', kind: 'style', title: '我的动效表达风格', content: rules.map(r => r.content).join('\n\n'), status: 'derived', sources: derived.map(s => s.id), createdAt: previous?.createdAt ?? now, updatedAt: now, revision: (previous?.revision ?? 0) + 1, data: { ruleIds: rules.map(r => r.id), method: 'confirmed_rule_projection' } });
    }
    this.db.exec('BEGIN');
    try { this.db.exec('DELETE FROM studio_profiles'); for (const e of derived) this.put(e); this.db.exec('COMMIT'); }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  jobs(): Job[] { return (this.db.prepare('SELECT body FROM studio_jobs').all() as { body: string }[]).map(r => JSON.parse(r.body) as Job).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  job(j: Job) { this.db.prepare('INSERT OR REPLACE INTO studio_jobs VALUES (?, ?)').run(j.id, JSON.stringify(j)); }
  state(config: Pick<MemoryState, 'profiles' | 'activeProfileId'>): MemoryState {
    const entries = this.entries().map(({ data, ...e }) => ({ ...e, ...(data.scope === 'user' || data.scope === 'project' ? {scope: data.scope as 'user' | 'project', projectId: typeof data.project_id === 'string' ? data.project_id : undefined} : {}), ...(Array.isArray(data.conflictsWith) ? {conflictsWith: data.conflictsWith as string[]} : {}), ...(typeof data.proposalKind === 'string' ? {proposalKind:data.proposalKind} : {}) }));
    const actions = this.db.prepare('SELECT id FROM studio_actions WHERE undone=0 ORDER BY rowid DESC LIMIT 1').get() as { id: string } | undefined;
    return { entries, counts: { L0: entries.filter(e => e.layer === 'L0').length, L1: entries.filter(e => e.layer === 'L1').length, L2: entries.filter(e => e.layer === 'L2').length, L3: entries.filter(e => e.layer === 'L3').length }, ...config, jobs: this.jobs().slice(0, 30), lastUndoId: actions?.id ?? null, storage: { engine: 'TencentDB Agent Memory · SQLite', search: '本地关键词检索' } };
  }
}
