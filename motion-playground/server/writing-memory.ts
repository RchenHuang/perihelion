import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { WritingCase, WritingEvidence, WritingMemoryState, WritingRule, WritingSettings } from '../src/studio/writing-types.js';

type Proposal = Pick<WritingRule, 'trigger' | 'expression' | 'audience' | 'scenario' | 'exceptions' | 'reason' | 'evidence' | 'dimension'>;
type Decision = 'remember' | 'edit' | 'ignore' | 'disable' | 'restore';
type ActionRow = { id: number; rule_id: string; before_json: string; after_json: string; action_group: string | null };
const proposalKeys = ['trigger', 'expression', 'audience', 'scenario', 'exceptions', 'reason', 'evidence', 'dimension'];
const editableKeys = proposalKeys.filter(key => key !== 'evidence');
const sceneTitles = { all: '通用写作', project_intro: '项目介绍', tutorial: '实操教程', opinion: '观点表达' };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('写作经验格式不完整');
  return value as Record<string, unknown>;
}
function exactKeys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error('写作经验包含不支持的字段');
}
function text(value: unknown, label: string, limit = 3000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error(`${label}为空或过长`);
  return value.trim();
}
function proposal(value: unknown, source: WritingCase): Proposal {
  const item = object(value);
  exactKeys(item, proposalKeys);
  if (typeof item.audience !== 'string' || !['all', 'technical', 'beginner'].includes(item.audience)) throw new Error('写作经验的受众无效');
  if (typeof item.scenario !== 'string' || !['all', 'project_intro', 'tutorial', 'opinion'].includes(item.scenario)) throw new Error('写作经验的场景无效');
  if (!Array.isArray(item.exceptions) || item.exceptions.length > 10) throw new Error('写作经验例外格式不完整');
  if (!Array.isArray(item.evidence) || !item.evidence.length || item.evidence.length > 5) throw new Error('写作经验必须有用户反馈依据');
  if (item.dimension !== undefined && !['structure', 'wording', 'reasoning'].includes(String(item.dimension))) throw new Error('写作经验维度无效');
  const evidence: WritingEvidence[] = item.evidence.map(value => {
    const item = object(value);
    exactKeys(item, ['messageId', 'quote']);
    if (typeof item.messageId !== 'string' || typeof item.quote !== 'string' || !item.quote.trim() || item.quote.length > 6000) throw new Error('写作经验的用户反馈依据无效');
    const feedback = source.feedback.find(message => message.id === item.messageId);
    const originals = feedback?.kind === 'manual_edit'
      ? [feedback.note ?? '', ...(feedback.edit?.hunks.flatMap(h => [h.before, h.after]) ?? [])]
      : [feedback?.text ?? ''];
    if (!feedback || !originals.some(value => value.includes(item.quote as string))) throw new Error('写作经验引用了不存在的用户反馈原话或修改片段');
    if (feedback.scope === 'this_script') throw new Error('仅限本期的反馈不能提炼为长期写作经验');
    return { messageId: item.messageId, quote: item.quote };
  });
  return {
    trigger: text(item.trigger, '适用条件'), expression: text(item.expression, '写作方式'),
    audience: item.audience as Proposal['audience'], scenario: item.scenario as Proposal['scenario'],
    exceptions: [...new Set(item.exceptions.map(value => text(value, '例外', 1000)))],
    reason: text(item.reason, '提炼原因'), evidence,
    ...(item.dimension !== undefined ? { dimension: item.dimension as WritingRule['dimension'] } : {}),
  };
}
function fingerprint(item: Proposal) {
  return createHash('sha256').update(JSON.stringify({ trigger: item.trigger, expression: item.expression,
    audience: item.audience, scenario: item.scenario, ...(item.dimension ? {dimension:item.dimension} : {}), exceptions: [...item.exceptions].sort() })).digest('hex');
}
function sameConditions(a: Pick<WritingRule,'trigger'|'audience'|'scenario'|'dimension'>, b: Pick<WritingRule,'trigger'|'audience'|'scenario'|'dimension'>) {
  const normalized = (value:string) => value.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
  return normalized(a.trigger) === normalized(b.trigger) && a.audience === b.audience && a.scenario === b.scenario && a.dimension === b.dimension;
}
function withRelated(rule: WritingRule, rules: WritingRule[]): WritingRule {
  const related = rules.filter(other => other.id !== rule.id && other.status === 'confirmed' && sameConditions(rule,other) && rule.expression.normalize('NFKC').trim() !== other.expression.normalize('NFKC').trim());
  return {...rule, potentialConflicts:related.map(other=>({ruleId:other.id,revision:other.revision,reason:'same_conditions_different_expression' as const}))};
}
function sameRule(a: WritingRule, b: WritingRule) {
  return JSON.stringify({ ...a, revision: 0, updatedAt: '' }) === JSON.stringify({ ...b, revision: 0, updatedAt: '' });
}
function ruleText(rule: WritingRule) {
  return `${rule.trigger}：${rule.expression}${rule.exceptions.length ? `\n例外：${rule.exceptions.join('；')}` : ''}`;
}
function keywords(value: string): string[] {
  const terms = value.toLowerCase().match(/[a-z0-9_]{2,}|[\p{Script=Han}]+/gu) ?? [];
  return [...new Set(terms.flatMap(term => /\p{Script=Han}/u.test(term) && term.length > 2
    ? Array.from({ length: term.length - 1 }, (_, index) => term.slice(index, index + 2)) : [term]))];
}

export class WritingMemoryStore {
  readonly dir: string;
  private db: DatabaseSync;
  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path.join(dir, 'memory.sqlite'));
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS writing_cases (id TEXT PRIMARY KEY, approval_key TEXT NOT NULL UNIQUE, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS writing_rules (id TEXT PRIMARY KEY, proposal_key TEXT NOT NULL UNIQUE, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS writing_rule_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, rule_id TEXT NOT NULL, operation TEXT NOT NULL,
        before_json TEXT NOT NULL, after_json TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0,
        undoes_action_id INTEGER
      );`);
    const columns = this.db.prepare('PRAGMA table_info(writing_rule_actions)').all() as {name:string}[];
    if (!columns.some(column=>column.name==='action_group')) this.db.exec('ALTER TABLE writing_rule_actions ADD COLUMN action_group TEXT');
  }
  close() { this.db.close(); }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private rules(): WritingRule[] {
    return (this.db.prepare('SELECT body FROM writing_rules ORDER BY rowid DESC').all() as { body: string }[])
      .map(row => JSON.parse(row.body) as WritingRule);
  }
  private getRule(id: string): WritingRule {
    const row = this.db.prepare('SELECT body FROM writing_rules WHERE id=?').get(id) as { body: string } | undefined;
    if (!row) throw new Error('写作经验不存在');
    return JSON.parse(row.body) as WritingRule;
  }
  private current(id: string, revision: number) {
    const rule = this.getRule(id);
    if (revision !== rule.revision) throw new Error('这条写作经验刚刚发生变化，请刷新后重试');
    return rule;
  }
  private save(rule: WritingRule) {
    this.db.prepare('UPDATE writing_rules SET body=? WHERE id=?').run(JSON.stringify(rule), rule.id);
    return rule;
  }

  capture(input: Omit<WritingCase, 'id'>): { caseId: string; duplicate: boolean } {
    if (!input.projectId || !Number.isSafeInteger(input.approvedVersion) || input.approvedVersion < 1
      || !input.selectedDraftId || !input.finalDraft?.id || !Array.isArray(input.drafts) || !Array.isArray(input.feedback)) throw new Error('写稿案例缺少确认稿及来源');
    if (input.feedback.some(message => !message.id || typeof message.text !== 'string')
      || new Set(input.feedback.map(message => message.id)).size !== input.feedback.length) throw new Error('写稿案例的用户反馈无效或重复');
    const approvalKey = JSON.stringify([input.projectId, input.approvedVersion]);
    return this.transaction(() => {
      const old = this.db.prepare('SELECT id FROM writing_cases WHERE approval_key=?').get(approvalKey) as { id: string } | undefined;
      if (old) return { caseId: old.id, duplicate: true };
      const id = `writing-case:${randomUUID()}`;
      this.db.prepare('INSERT INTO writing_cases VALUES (?, ?, ?)').run(id, approvalKey, JSON.stringify({ ...input, id }));
      return { caseId: id, duplicate: false };
    });
  }
  getCase(id: string): WritingCase | undefined {
    const row = this.db.prepare('SELECT body FROM writing_cases WHERE id=?').get(id) as { body: string } | undefined;
    return row ? JSON.parse(row.body) as WritingCase : undefined;
  }
  propose(caseId: string, raw: unknown): WritingRule[] {
    const source = this.getCase(caseId);
    if (!source) throw new Error('写稿案例不存在');
    const body = object(raw);
    exactKeys(body, ['proposals']);
    if (!Array.isArray(body.proposals) || body.proposals.length > 3) throw new Error('每篇稿件最多提炼三条候选写作经验');
    // Validate the entire batch before writing anything; AI text and selections are never evidence.
    const items = body.proposals.map(value => proposal(value, source));
    return this.transaction(() => {
      const result: WritingRule[] = [];
      for (const item of items) {
        const key = JSON.stringify([caseId, fingerprint(item)]);
        const indexed = this.db.prepare('SELECT body FROM writing_rules WHERE proposal_key=?').get(key) as { body: string } | undefined;
        const compatible = this.rules().find(rule=>rule.caseId===caseId&&fingerprint(rule)===fingerprint(item));
        const old = indexed ?? (compatible ? {body:JSON.stringify(compatible)} : undefined);
        if (old) {
          const rule = JSON.parse(old.body) as WritingRule;
          if (!result.some(item => item.id === rule.id)) result.push(rule);
          continue;
        }
        const now = new Date().toISOString();
        const rule: WritingRule = { ...item, id: `writing-rule:${randomUUID()}`, domain: 'writing', layer: 'L1', status: 'candidate', revision: 1, caseId, createdAt: now, updatedAt: now };
        this.db.prepare('INSERT INTO writing_rules VALUES (?, ?, ?)').run(rule.id, key, JSON.stringify(rule));
        result.push(rule);
      }
      return result.map(rule=>withRelated(rule,this.rules()));
    });
  }

  decide(id: string, revision: number, action: Decision, patch?: unknown): WritingRule {
    return this.transaction(() => {
      const before = this.current(id, revision);
      let status: WritingRule['status'];
      let changes: Proposal | undefined;
      if (action === 'remember' && before.status === 'candidate') status = 'confirmed';
      else if (action === 'ignore' && before.status === 'candidate') status = 'ignored';
      else if (action === 'disable' && before.status === 'confirmed') status = 'disabled';
      else if (action === 'restore' && before.status === 'disabled') status = 'confirmed';
      else if (action === 'restore' && before.status === 'ignored') status = 'candidate';
      else if (action === 'edit' && ['candidate', 'confirmed'].includes(before.status)) {
        const edit = object(patch);
        exactKeys(edit, editableKeys);
        if (!Object.keys(edit).length) throw new Error('请填写要修改的写作经验');
        changes = proposal({ trigger: before.trigger, expression: before.expression, audience: before.audience,
          scenario: before.scenario, exceptions: before.exceptions, reason: before.reason, evidence: before.evidence, ...edit }, this.getCase(before.caseId)!);
        status = 'confirmed';
      } else throw new Error('当前写作经验状态不支持这个操作');
      if (action !== 'edit' && patch !== undefined) throw new Error('只有修改操作可以更新写作经验内容');
      const after = this.save({ ...before, ...changes, status, revision: before.revision + 1, updatedAt: new Date().toISOString() });
      this.db.prepare('INSERT INTO writing_rule_actions (rule_id, operation, before_json, after_json) VALUES (?, ?, ?, ?)')
        .run(id, action, JSON.stringify(before), JSON.stringify(after));
      return withRelated(after,this.rules());
    });
  }
  /** Explicit user operation: the proposer cannot set replacement IDs or confirm itself. */
  replace(id: string, revision: number, targetId: string, targetRevision: number): WritingRule {
    return this.transaction(() => {
      const candidate = this.current(id, revision), target = this.current(targetId, targetRevision);
      if (candidate.id === target.id || candidate.status !== 'candidate' || target.status !== 'confirmed') throw new Error('请选择当前候选和一条已确认的旧经验进行替代');
      if (!sameConditions(candidate,target)) throw new Error('替代经验须有相同适用条件、受众、场景与维度；其他修改请分别管理');
      const timestamp = new Date().toISOString(), actionGroup = randomUUID();
      const old = this.save({...target,status:'disabled',revision:target.revision+1,updatedAt:timestamp,supersededBy:{ruleId:candidate.id,revision:candidate.revision+1,actionGroup,changedAt:timestamp}});
      const next = this.save({...candidate,status:'confirmed',revision:candidate.revision+1,updatedAt:timestamp,supersedes:{ruleId:target.id,revision:target.revision,actionGroup,changedAt:timestamp}});
      const insert = this.db.prepare('INSERT INTO writing_rule_actions (rule_id,operation,before_json,after_json,action_group) VALUES (?,?,?,?,?)');
      for (const [before,after] of [[target,old],[candidate,next]]) insert.run(before.id,'replace',JSON.stringify(before),JSON.stringify(after),actionGroup);
      return withRelated(next,this.rules());
    });
  }
  undo(id: string, revision: number): WritingRule {
    return this.transaction(() => {
      const current = this.current(id, revision);
      const action = this.db.prepare('SELECT id, rule_id, before_json, after_json, action_group FROM writing_rule_actions WHERE rule_id=? AND undone=0 ORDER BY id DESC LIMIT 1').get(id) as ActionRow | undefined;
      if (!action) throw new Error('没有可以撤回的写作经验操作');
      const group = action.action_group ? this.db.prepare('SELECT id,rule_id,before_json,after_json,action_group FROM writing_rule_actions WHERE action_group=? AND undone=0 ORDER BY id').all(action.action_group) as ActionRow[] : [action];
      const states = group.map(row=>({row,current:this.getRule(row.rule_id)}));
      if (states.some(({row,current})=>!sameRule(current,JSON.parse(row.after_json) as WritingRule))) throw new Error('写作经验或关联替代经验有后续变更，无法整体撤回');
      const undoGroup = action.action_group ? randomUUID() : null;
      let restored:WritingRule | undefined;
      for (const {row,current:active} of states) {
        const after = this.save({...JSON.parse(row.before_json) as WritingRule,revision:active.revision+1,updatedAt:new Date().toISOString()});
        this.db.prepare('UPDATE writing_rule_actions SET undone=1 WHERE id=?').run(row.id);
        this.db.prepare('INSERT INTO writing_rule_actions (rule_id,operation,before_json,after_json,undone,undoes_action_id,action_group) VALUES (?,?,?,?,1,?,?)').run(active.id,'undo',JSON.stringify(active),JSON.stringify(after),row.id,undoGroup);
        if (after.id===current.id) restored=after;
      }
      return withRelated(restored!,this.rules());
    });
  }

  recall(settings: WritingSettings, query: string, limit = 8): WritingRule[] {
    const terms = keywords(query.slice(0, 4000));
    const score = (rule: WritingRule) => {
      const content = `${rule.trigger} ${rule.expression}`.toLowerCase();
      return terms.reduce((sum, term) => sum + (content.includes(term) ? 2 : 0), 0)
        + (rule.audience === settings.audience ? 1 : 0) + (rule.scenario === settings.scenario ? 1 : 0);
    };
    return this.rules().filter(rule => rule.status === 'confirmed'
      && (rule.audience === 'all' || rule.audience === settings.audience)
      && (rule.scenario === 'all' || rule.scenario === settings.scenario))
      .sort((a, b) => score(b) - score(a) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)).slice(0, Math.max(1, Math.min(20, Number.isInteger(limit) ? limit : 8)));
  }
  state(): WritingMemoryState {
    const stored = this.rules();
    const rules = stored.map(rule=>withRelated(rule,stored));
    const confirmed = rules.filter(rule => rule.status === 'confirmed');
    const groups = new Map<WritingRule['scenario'], WritingRule[]>();
    for (const rule of confirmed) groups.set(rule.scenario, [...(groups.get(rule.scenario) ?? []), rule]);
    return {
      rules,
      cases: (this.db.prepare('SELECT body FROM writing_cases ORDER BY rowid DESC').all() as { body: string }[]).map(row => {
        const item = JSON.parse(row.body) as WritingCase;
        return { id: item.id, projectId: item.projectId, projectName: item.projectName, approvedAt: item.approvedAt, finalTitle: item.finalDraft.title };
      }),
      scenes: [...groups].map(([scenario, list]) => ({ title: sceneTitles[scenario], ruleIds: list.map(rule => rule.id), content: list.map(ruleText).join('\n\n') })),
      style: { ruleIds: confirmed.map(rule => rule.id), content: confirmed.map(ruleText).join('\n\n') },
    };
  }
}
