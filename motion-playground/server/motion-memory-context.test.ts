import test from 'node:test';
import assert from 'node:assert/strict';
import { selectMotionMemory } from './motion-memory-context.js';
import { cleanRule, motionRuleConflicts } from './memory-store.js';
import type { MemoryEntry } from '../src/memory/types.js';
const date = '2026-10-29T00:00:00.000Z';
const rule = (id: string, data: Record<string, unknown> = {}): MemoryEntry => ({ id, layer: 'L1', kind: 'rule', title: '并列功能', content: '逐项展示并保留', status: 'confirmed', sources: [], createdAt: date, updatedAt: date, revision: 1, data: { strength: 'prefer', content_relation: 'enumeration', ...data } });

test('动效召回隔离作用域、时效、领域，候选不进入已确认规则', () => {
  const entries = [rule('global'), rule('local', { scope: 'project', project_id: 'p1' }), rule('other-project', { scope: 'project', project_id: 'p2' }), rule('expired', { valid_until: date }), rule('future', { valid_from: '2027-01-01T00:00:00.000Z' }), rule('writing', { domain: 'writing' }), { ...rule('candidate'), status: 'candidate' as const }];
  const result = selectMotionMemory(entries, '并列功能', { projectId: 'p1', asOf: '2026-10-30T00:00:00.000Z' });
  assert.deepEqual(result.confirmed_rules.map(e => e.id), ['global', 'local']);
  assert.equal(result.snapshot.domain, 'motion'); assert.equal(result.snapshot.entries.length, 2);
});

test('强约束不被TopK或预算截断；可恢复快照保留来源且不跟随存储后续改动', () => {
  const feedback: MemoryEntry = { ...rule('source'), layer: 'L0', kind: 'feedback', status: 'raw', content: '原始明确反馈' };
  const hard = Array.from({ length: 12 }, (_, i) => ({ ...rule('must-' + i, { strength: i % 2 ? 'avoid' : 'must' }), sources: ['source'], content: '强约束'.repeat(100) }));
  const result = selectMotionMemory([...hard, feedback, rule('soft')], '不相关文本', { maxChars: 2000, asOf: '2026-10-30T00:00:00.000Z' });
  assert.equal(result.confirmed_rules.length, 12); assert.equal(result.selection.mandatoryBudgetExceeded, true);
  assert.equal(result.snapshot.entries.length, 13); hard[0].content = '被后续修改';
  assert.notEqual(result.snapshot.entries[0].content, hard[0].content); assert.equal(result.snapshot.hash.length, 64);
});

test('显式关系、模板适用范围和替代链生效；历史时间不能读取未来更新', () => {
  const entries = [rule('old'), rule('new', { supersedes: 'old' }), rule('comparison', { content_relation: 'comparison' }), rule('template', { applies_to_templates: ['a'] }), { ...rule('future-update'), updatedAt: '2026-11-01T00:00:00.000Z' }];
  const result = selectMotionMemory(entries, '并列功能', { relations: ['enumeration'], templateIds: ['b'], asOf: '2026-10-30T00:00:00.000Z' });
  assert.deepEqual(result.confirmed_rules.map(e => e.id), ['new']);
});

test('案例必须是成功导出的事实记录，原始案例不自动成为规则', () => {
  const entries = ['mov', 'json'].map(exportKind => ({ ...rule(exportKind), layer: 'L0' as const, kind: 'case' as const, status: 'raw' as const, data: { exportKind, final: { cards: [] } } }));
  const result = selectMotionMemory(entries, '并列功能', { asOf: '2026-10-30T00:00:00.000Z' });
  assert.deepEqual(result.reference_cases.map(e => e.id), ['mov']); assert.equal(result.confirmed_rules.length, 0); assert.equal(result.selection.caseUse, 'evidence_only');
});

test('手动规则校验保留范围和有效期，缺失项目编号与倒置时间拒绝', () => {
  const base = { trigger: '列举', expression: '逐项展示', scope: 'project', project_id: 'p1', valid_from: date, valid_until: '2027-01-01', supersedes: 'old' };
  assert.equal(cleanRule(base).project_id, 'p1'); assert.equal(cleanRule(base).supersedes, 'old');
  assert.throws(() => cleanRule({ ...base, project_id: '' }), /项目编号/);
  assert.throws(() => cleanRule({ ...base, valid_until: '2020-01-01' }), /结束/);
});

test('明确相反的同范围规则标为冲突，项目局部规则不会污染其他项目', () => {
  const avoid = { ...rule('avoid'), data: { ...cleanRule({trigger:'并列功能',expression:'逐项展示',strength:'avoid'}), domain:'motion' } };
  const must = cleanRule({trigger:'并列功能',expression:'逐项展示',strength:'must'});
  assert.deepEqual(motionRuleConflicts(must, [avoid]).map(entry => entry.id), ['avoid']);
  assert.equal(motionRuleConflicts({...must,scope:'project',project_id:'p1'}, [avoid]).length, 0);
});
