import { createHash } from 'node:crypto';
import type { MemoryEntry, Relation } from '../src/memory/types.js';

export interface MotionRecallOptions {
  projectId?: string;
  relations?: Relation[];
  templateIds?: string[];
  maxChars?: number;
  maxCases?: number;
  asOf?: string;
}
export interface MotionMemorySnapshot {
  version: 1; domain: 'motion'; capturedAt: string; hash: string;
  query: string; scope: MotionRecallOptions;
  /** Full selected records, including original evidence: usable after the store changes. */
  entries: MemoryEntry[];
}
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const terms = (text: string) => {
  const normalized = text.normalize('NFKC').toLowerCase();
  const words = normalized.match(/[a-z0-9_-]{2,}|[\p{Script=Han}]+/gu) ?? [];
  return [...new Set(words.flatMap(word => /\p{Script=Han}/u.test(word) && word.length > 2
    ? [word, ...Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2))] : [word]))];
};

/** This selects evidence, never turns a retrieved case into a personal rule. */
export function selectMotionMemory(entries: MemoryEntry[], query: string, options: MotionRecallOptions = {}) {
  const capturedAt = options.asOf ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(capturedAt))) throw new Error('记忆快照时间无效');
  const maxChars = Math.max(2000, Math.min(100000, Math.floor(options.maxChars ?? 18000)));
  const queryTerms = terms(query.slice(0, 20000));
  const score = (entry: MemoryEntry) => queryTerms.reduce((sum, term) => sum + Number((entry.title + '\n' + entry.content).normalize('NFKC').toLowerCase().includes(term)) * Math.min(8, term.length), 0);
  const applies = (entry: MemoryEntry) => {
    const data = entry.data;
    if (data.domain && data.domain !== 'motion') return false;
    if (entry.createdAt > capturedAt || entry.updatedAt > capturedAt) return false;
    if (data.scope === 'project' && (!options.projectId || data.project_id !== options.projectId)) return false;
    if (typeof data.valid_from === 'string' && data.valid_from > capturedAt || typeof data.valid_until === 'string' && data.valid_until <= capturedAt) return false;
    if (options.relations?.length && data.content_relation && data.content_relation !== 'other' && !options.relations.includes(data.content_relation as Relation)) return false;
    const restricted = Array.isArray(data.applies_to_templates) ? data.applies_to_templates as string[] : [];
    return !restricted.length || !!options.templateIds?.some(id => restricted.includes(id));
  };
  const available = entries.filter(applies);
  const confirmed = available.filter(e => e.layer === 'L1' && e.status === 'confirmed');
  // A superseding confirmed rule makes the old one historical without deleting evidence.
  const superseded = new Set(confirmed.flatMap(e => typeof e.data.supersedes === 'string' ? [e.data.supersedes] : []));
  const rules = confirmed.filter(e => !superseded.has(e.id));
  const required = rules.filter(e => e.data.strength === 'must' || e.data.strength === 'avoid');
  const preferred = rules.filter(e => !required.includes(e)).sort((a, b) => score(b) - score(a) || b.updatedAt.localeCompare(a.updatedAt));
  const selected = [...required];
  let used = JSON.stringify(required).length;
  const add = (entry: MemoryEntry) => {
    const size = JSON.stringify(entry).length;
    if (used + size > maxChars) return false;
    selected.push(entry); used += size; return true;
  };
  for (const rule of preferred) if (score(rule) > 0 || preferred.length <= 8) add(rule);
  const selectedRuleIds = new Set(selected.map(e => e.id));
  const scenes = available.filter(e => e.layer === 'L2' && e.sources.length && e.sources.every(id => selectedRuleIds.has(id)));
  const sceneIds = new Set(scenes.map(e => e.id));
  const styles = available.filter(e => e.layer === 'L3' && e.sources.length && e.sources.every(id => sceneIds.has(id)));
  // Derived views repeat the rules. Keep them only when there is room for them.
  const verifiedScenes = scenes.filter(add);
  const verifiedStyles = styles.filter(e => e.sources.every(id => verifiedScenes.some(scene => scene.id === id))).filter(add);
  const cases = available.filter(e => e.kind === 'case' && e.status === 'raw' && e.data.exportKind === 'mov' && e.data.final && score(e) > 0)
    .sort((a, b) => score(b) - score(a) || b.createdAt.localeCompare(a.createdAt));
  const referenceCases: MemoryEntry[] = [];
  for (const entry of cases) {
    if (referenceCases.length >= Math.max(0, Math.min(8, options.maxCases ?? 4))) break;
    // A project case stays in its project unless explicitly made reusable.
    if (entry.data.reusable === false && entry.data.projectId !== options.projectId) continue;
    if (add(entry)) referenceCases.push(entry);
  }
  const snapshotEntries = structuredClone(selected);
  // Restore source records too; they are stored outside the prompt budget.
  const ids = new Set(snapshotEntries.map(e => e.id));
  const queue = [...snapshotEntries.flatMap(e => e.sources)];
  while (queue.length) {
    const id = queue.shift()!;
    if (ids.has(id)) continue;
    const source = entries.find(e => e.id === id && e.createdAt <= capturedAt && e.updatedAt <= capturedAt);
    if (source) { ids.add(id); snapshotEntries.push(structuredClone(source)); queue.push(...source.sources); }
  }
  const snapshot: MotionMemorySnapshot = { version: 1, domain: 'motion', capturedAt, hash: digest(snapshotEntries), query, scope: structuredClone(options), entries: snapshotEntries };
  return {
    confirmed_rules: selected.filter(e => e.layer === 'L1'), verified_scenes: verifiedScenes,
    verified_style: verifiedStyles, reference_cases: referenceCases,
    selection: { ruleIds: [...selectedRuleIds], caseIds: referenceCases.map(e => e.id), mandatoryRuleIds: required.map(e => e.id), promptChars: used, maxChars, mandatoryBudgetExceeded: JSON.stringify(required).length > maxChars, caseUse: 'evidence_only' as const },
    snapshot,
  };
}
