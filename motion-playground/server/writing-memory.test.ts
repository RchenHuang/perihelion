import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WritingMemoryStore } from './writing-memory.js';
import { MemoryStore, cleanRule } from './memory-store.js';
import type { WritingCase, WritingSettings } from '../src/studio/writing-types.js';

const technical: WritingSettings = { audience: 'technical', scenario: 'tutorial', durationMinutes: 4 };
function input(projectId = 'project:pi', approvedVersion = 1): Omit<WritingCase, 'id'> {
  const draft = { id: 'draft:final', batchId: 'batch:1', title: 'Pi 的钩子', script: 'AI 稿件中的文字不是用户反馈。', screenNotes: '', sources: [], verification: '未实际运行', createdAt: '2026-10-21T19:00:00.000Z', memoryIds: [] };
  return { projectId, projectName: 'Pi 钩子', approvedVersion, approvedAt: '2026-10-21T19:00:00.000Z',
    selectedDraftId: draft.id, settings: technical, coreViewpoint: '利用扩展加入自定义功能', drafts: [draft],
    feedback: [{ id: 'user:1', text: '以后开头先讲具体用途。步骤要配实际功能，讲清在哪改、改什么、怎么观察结果。', draftId: draft.id, createdAt: draft.createdAt }], finalDraft: draft };
}
function item(overrides: Record<string, unknown> = {}) {
  return { trigger: '介绍工具时写开头', expression: '先讲具体用途', audience: 'all', scenario: 'all', exceptions: [],
    reason: '用户明确要求用途开场', evidence: [{ messageId: 'user:1', quote: '以后开头先讲具体用途。' }], ...overrides };
}
function fixture(t: { after(fn: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-writing-memory-'));
  const store = new WritingMemoryStore(dir);
  let closed = false;
  const close = () => { if (!closed) { store.close(); closed = true; } };
  t.after(() => { close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { store, dir, close };
}
function candidate(store: WritingMemoryStore, proposal = item()) {
  const { caseId } = store.capture(input());
  return store.propose(caseId, { proposals: [proposal] })[0];
}

test('写作与真实动效记忆共用数据库，读写和派生始终隔离', t => {
  const { store, dir } = fixture(t);
  const motion = new MemoryStore(dir);
  t.after(() => motion.close());
  const motionEvidence = motion.raw('feedback', '列表逐项出现');
  const motionRule = motion.change(cleanRule({ trigger: '列举优势', expression: '列表逐项出现', content_relation: 'enumeration' }), 'confirmed', [motionEvidence.id]);
  const writing = candidate(store);
  store.decide(writing.id, 1, 'remember');
  assert.equal(store.state().rules.length, 1);
  assert.equal(store.state().style.ruleIds[0], writing.id);
  assert.ok(!store.state().style.content.includes('逐项出现'));
  assert.equal(motion.entries().filter(entry => entry.layer === 'L1').length, 1);
  assert.ok(motion.entries().every(entry => entry.id !== writing.id));
  motion.derive(); // Existing motion derivation deletes studio_profiles, never writing tables.
  assert.equal(store.recall(technical, 'Pi').length, 1);
  store.decide(writing.id, 2, 'disable');
  assert.equal(store.state().scenes.length, 0);
  assert.equal(motion.get(motionRule.entry.id)?.status, 'confirmed');
  assert.ok(motion.get('style:default'));
});

test('确认案例按项目与稿件版本幂等，快照不可被后续输入覆盖，重启后完整保留', t => {
  const { store, dir, close } = fixture(t);
  const original = input();
  const first = store.capture(original);
  original.feedback[0].text = '后来修改的输入';
  assert.equal(store.getCase(first.caseId)?.feedback[0].text.includes('以后开头'), true);
  const retried = store.capture({ ...input(), projectName: '不应覆盖' });
  assert.deepEqual(retried, { caseId: first.caseId, duplicate: true });
  assert.equal(store.getCase(first.caseId)?.projectName, 'Pi 钩子');
  assert.notEqual(store.capture(input('project:pi', 2)).caseId, first.caseId);
  assert.notEqual(store.capture(input('project:other')).caseId, first.caseId);
  assert.equal(store.state().cases[0].finalTitle, 'Pi 的钩子');
  close();
  const reopened = new WritingMemoryStore(dir);
  try { assert.equal(reopened.state().cases.length, 3); assert.equal(reopened.getCase(first.caseId)?.finalDraft.verification, '未实际运行'); }
  finally { reopened.close(); }
});

test('提炼只产生候选；候选和选择结果不进入后续写稿，用户确认才派生', t => {
  const { store } = fixture(t);
  const writing = candidate(store);
  assert.equal(writing.status, 'candidate');
  assert.equal(writing.domain, 'writing');
  assert.equal(writing.layer, 'L1');
  assert.deepEqual(store.recall(technical, '工具开头'), []);
  assert.deepEqual(store.state().scenes, []);
  assert.deepEqual(store.state().style.ruleIds, []);
  const confirmed = store.decide(writing.id, 1, 'remember');
  assert.equal(confirmed.revision, 2);
  assert.deepEqual(store.recall(technical, '工具开头').map(rule => rule.id), [writing.id]);
  assert.deepEqual(store.state().scenes[0].ruleIds, [writing.id]);
  assert.match(store.state().style.content, /先讲具体用途/);
});

test('伪造用户原话、其他案例来源、AI 稿件依据均整批拒绝，不部分保存', t => {
  const { store } = fixture(t);
  const { caseId } = store.capture(input());
  const invalids = [
    item({ evidence: [{ messageId: 'user:1', quote: '开头必须制造焦虑' }] }),
    item({ evidence: [{ messageId: '不存在', quote: '以后开头先讲具体用途。' }] }),
    item({ evidence: [{ messageId: 'draft:final', quote: 'AI 稿件中的文字不是用户反馈。' }] }),
    item({ evidence: [] }),
    item({ audience: ['all'] }),
    item({ scenario: ['all'] }),
    item({ proposed_status: 'confirmed' }),
    item({ evidence: [{ messageId: 'user:1', quote: '以后开头先讲具体用途。', actor: 'user' }] }),
  ];
  for (const invalid of invalids) {
    assert.throws(() => store.propose(caseId, { proposals: [item(), invalid] }));
    assert.equal(store.state().rules.length, 0);
  }
  const other = input('project:other');
  other.feedback[0].id = 'other:user';
  store.capture(other);
  assert.throws(() => store.propose(caseId, { proposals: [item({ evidence: [{ messageId: 'other:user', quote: other.feedback[0].text }] })] }), /不存在的用户反馈/);
  assert.throws(() => store.propose(caseId, { proposals: [item(), item(), item(), item()] }), /最多/);
  assert.throws(() => store.propose('missing-case', { proposals: [] }), /案例不存在/);
  assert.deepEqual(store.propose(caseId, { proposals: [] }), []);
  assert.equal(store.state().rules.length, 0);
});

test('同一案例提炼重试及批内重复去重，已确认的经验不会被重试降回候选', t => {
  const { store } = fixture(t);
  const { caseId } = store.capture(input());
  const first = store.propose(caseId, { proposals: [item(), item({ reason: '同一修改的另一种解释' })] });
  assert.equal(first.length, 1);
  store.decide(first[0].id, 1, 'remember');
  const second = store.propose(caseId, { proposals: [item()] });
  assert.equal(second[0].id, first[0].id);
  assert.equal(second[0].status, 'confirmed');
  assert.equal(store.state().rules.length, 1);
  const next = store.capture(input('project:pi', 2));
  assert.notEqual(store.propose(next.caseId, { proposals: [item()] })[0].id, first[0].id);
});

test('多连接旧 revision 不能覆盖后续确认、修改或撤回，操作记录保存每个版本', t => {
  const { store, dir } = fixture(t);
  const other = new WritingMemoryStore(dir);
  t.after(() => other.close());
  const rule = candidate(store);
  other.decide(rule.id, 1, 'remember');
  assert.throws(() => store.decide(rule.id, 1, 'edit', { expression: '迟到的修改' }), /发生变化/);
  assert.throws(() => store.undo(rule.id, 1), /发生变化/);
  const edited = store.decide(rule.id, 2, 'edit', { expression: '用实际用途开场，随后解释原理' });
  assert.equal(edited.revision, 3);
  assert.throws(() => other.decide(rule.id, 2, 'disable'), /发生变化/);
  const db = new DatabaseSync(path.join(dir, 'memory.sqlite'));
  try {
    const rows = db.prepare('SELECT operation, before_json, after_json FROM writing_rule_actions ORDER BY id').all() as { operation: string; before_json: string; after_json: string }[];
    assert.deepEqual(rows.map(row => row.operation), ['remember', 'edit']);
    assert.equal(JSON.parse(rows[1].before_json).expression, '先讲具体用途');
    assert.equal(JSON.parse(rows[1].after_json).revision, 3);
  } finally { db.close(); }
});

test('修改候选需要明确决定；停用、恢复、连续撤回保留审计且确认撤回后立即停止检索', t => {
  const { store } = fixture(t);
  const rule = candidate(store);
  const edited = store.decide(rule.id, 1, 'edit', { expression: '用途配一个具体例子' });
  assert.equal(edited.status, 'confirmed');
  const disabled = store.decide(rule.id, 2, 'disable');
  assert.equal(disabled.status, 'disabled');
  assert.deepEqual(store.recall(technical, '用途'), []);
  const restored = store.decide(rule.id, 3, 'restore');
  assert.equal(restored.status, 'confirmed');
  const undoRestore = store.undo(rule.id, 4);
  assert.equal(undoRestore.status, 'disabled');
  assert.equal(undoRestore.revision, 5);
  assert.deepEqual(store.state().style.ruleIds, []);
  const undoDisable = store.undo(rule.id, 5);
  assert.equal(undoDisable.status, 'confirmed');
  assert.equal(undoDisable.expression, '用途配一个具体例子');
  const undoConfirmingEdit = store.undo(rule.id, 6);
  assert.equal(undoConfirmingEdit.status, 'candidate');
  assert.equal(undoConfirmingEdit.expression, '先讲具体用途');
  assert.equal(undoConfirmingEdit.revision, 7);
  assert.deepEqual(store.recall(technical, '用途'), []);
  assert.deepEqual(store.state().scenes, []);
  assert.throws(() => store.undo(rule.id, 7), /没有可以撤回/);
});

test('确认后的编辑撤回恢复原确认内容；忽略恢复只回候选；来源字段不可编辑', t => {
  const { store } = fixture(t);
  const rule = candidate(store);
  store.decide(rule.id, 1, 'remember');
  store.decide(rule.id, 2, 'edit', { expression: '每个概念配实际例子', audience: 'technical' });
  const undone = store.undo(rule.id, 3);
  assert.equal(undone.status, 'confirmed');
  assert.equal(undone.expression, '先讲具体用途');
  assert.equal(undone.audience, 'all');
  assert.throws(() => store.decide(rule.id, 4, 'edit', { evidence: [] }), /不支持的字段/);
  assert.equal(store.state().rules[0].revision, 4);
  store.undo(rule.id, 4);
  store.decide(rule.id, 5, 'ignore');
  assert.deepEqual(store.recall(technical, '用途'), []);
  const restored = store.decide(rule.id, 6, 'restore');
  assert.equal(restored.status, 'candidate');
  assert.deepEqual(store.recall(technical, '用途'), []);
  assert.throws(() => store.decide(rule.id, 7, 'disable'), /不支持这个操作/);
});

test('检索按受众与场景隔离，保留通用风格，实际相关写法优先', t => {
  const { store } = fixture(t);
  const first = store.capture(input());
  const firstRules = store.propose(first.caseId, { proposals: [item(),
    item({ expression: '技术受众的教程保留上屏代码', audience: 'technical', scenario: 'tutorial' }),
    item({ expression: '零基础教程先解释名词', audience: 'beginner', scenario: 'tutorial' })] });
  const second = store.capture(input('project:pi', 2));
  const secondRules = store.propose(second.caseId, { proposals: [
    item({ expression: '项目介绍先展示应用场景', audience: 'technical', scenario: 'project_intro' }),
    item({ expression: '观点稿给出论据', scenario: 'opinion' }),
    item({ expression: '教程讲清观察结果', scenario: 'tutorial' })] });
  for (const rule of [...firstRules, ...secondRules]) store.decide(rule.id, 1, 'remember');
  const technicalRecall = store.recall(technical, '上屏代码');
  assert.equal(technicalRecall[0].id, firstRules[1].id);
  assert.deepEqual(new Set(technicalRecall.map(rule => rule.id)), new Set([firstRules[0].id, firstRules[1].id, secondRules[2].id]));
  assert.deepEqual(new Set(store.recall({ ...technical, audience: 'beginner' }, '教程').map(rule => rule.id)), new Set([firstRules[0].id, firstRules[2].id, secondRules[2].id]));
  assert.deepEqual(new Set(store.recall({ ...technical, scenario: 'opinion' }, '观点').map(rule => rule.id)), new Set([firstRules[0].id, secondRules[1].id]));
  assert.equal(store.state().scenes.length, 4);
});

test('相同明确适用条件的不同表达只提示潜在更新，不把关键词匹配冒充语义冲突', t => {
  const {store}=fixture(t);
  const original=candidate(store,item({dimension:'structure'})); store.decide(original.id,1,'remember');
  const next=candidate(store,item({dimension:'structure',expression:'先展示实际结果，再解释用途'}));
  assert.deepEqual(next.potentialConflicts,[{ruleId:original.id,revision:2,reason:'same_conditions_different_expression'}]);
  for(const patch of [{trigger:'介绍另一个工具时写开头'},{audience:'beginner'},{scenario:'opinion'},{dimension:'wording'}]) {
    const unrelated=candidate(store,item({dimension:'structure',expression:'另一种写法',...patch}));
    assert.deepEqual(unrelated.potentialConflicts,[]);
  }
  // 两种写法可能互补。用户仍可分别确认，不由关键词分类器强制停用。
  store.decide(next.id,next.revision,'remember');
  assert.equal(store.state().rules.filter(rule=>rule.status==='confirmed').length,2);
  assert.equal(store.recall(technical,'介绍工具').length,2);
});

test('用户显式替代会原子停用旧经验并确认新经验，任一端撤销恢复整组及单调版本', t => {
  const {store,dir}=fixture(t);
  const original=candidate(store),confirmed=store.decide(original.id,1,'remember');
  const next=candidate(store,item({expression:'先展示实际结果，再解释用途'}));
  const replacement=store.replace(next.id,next.revision,confirmed.id,confirmed.revision);
  const disabled=store.state().rules.find(rule=>rule.id===original.id)!;
  assert.equal(replacement.status,'confirmed'); assert.equal(disabled.status,'disabled');
  assert.equal(replacement.supersedes?.ruleId,original.id); assert.equal(replacement.supersedes?.revision,confirmed.revision);
  assert.equal(disabled.supersededBy?.ruleId,next.id); assert.equal(disabled.supersededBy?.actionGroup,replacement.supersedes?.actionGroup);
  assert.deepEqual(store.recall(technical,'工具开头').map(rule=>rule.id),[next.id]);
  assert.throws(()=>store.replace(next.id,next.revision,confirmed.id,confirmed.revision),/发生变化/);
  const db=new DatabaseSync(path.join(dir,'memory.sqlite'));
  try {assert.equal((db.prepare("SELECT count(*) AS count FROM writing_rule_actions WHERE operation='replace' AND action_group=?").get(replacement.supersedes!.actionGroup) as {count:number}).count,2);} finally {db.close();}
  const restored=store.undo(original.id,disabled.revision);
  const reverted=store.state().rules.find(rule=>rule.id===next.id)!;
  assert.equal(restored.status,'confirmed'); assert.equal(reverted.status,'candidate');
  assert.equal(restored.revision,disabled.revision+1); assert.equal(reverted.revision,replacement.revision+1);
  assert.equal(restored.supersededBy,undefined); assert.equal(reverted.supersedes,undefined);
  assert.deepEqual(store.recall(technical,'工具开头').map(rule=>rule.id),[original.id]);
});

test('替代目标陈旧、不兼容或相关经验有后续变化时整体拒绝，不能一半撤销', t => {
  const {store}=fixture(t);
  const old=candidate(store), confirmed=store.decide(old.id,1,'remember');
  const next=candidate(store,item({expression:'先展示实际结果'}));
  const unrelated=candidate(store,item({expression:'另一个场景',scenario:'opinion'}));
  assert.throws(()=>store.replace(next.id,1,confirmed.id,1),/发生变化/);
  assert.throws(()=>store.replace(unrelated.id,1,confirmed.id,2),/相同适用条件/);
  const replacement=store.replace(next.id,1,confirmed.id,2);
  store.decide(replacement.id,replacement.revision,'edit',{expression:'后来用户又调整的新写法'});
  const before=store.state();
  const disabled=before.rules.find(rule=>rule.id===old.id)!;
  assert.throws(()=>store.undo(old.id,disabled.revision),/关联替代经验有后续变更/);
  assert.deepEqual(store.state(),before);
});

test('替代动作任一写入失败会回滚两个规则及审计，模型也不能发起替代', t => {
  const {store,dir}=fixture(t);
  const old=candidate(store),confirmed=store.decide(old.id,1,'remember'),next=candidate(store,item({expression:'先展示实际结果'}));
  const before=store.state(),db=new DatabaseSync(path.join(dir,'memory.sqlite'));
  try {
    db.exec("CREATE TRIGGER fail_replace BEFORE INSERT ON writing_rule_actions WHEN NEW.operation='replace' BEGIN SELECT RAISE(ABORT,'fixture rollback'); END;");
    assert.throws(()=>store.replace(next.id,1,confirmed.id,2),/fixture rollback/);
    assert.deepEqual(store.state(),before);
    db.exec('DROP TRIGGER fail_replace');
  } finally {db.close();}
  const caseId=store.capture(input('model-override')).caseId;
  assert.throws(()=>store.propose(caseId,{proposals:[item({supersedes:confirmed.id})]}),/不支持的字段/);
  assert.equal(store.state().rules.filter(rule=>rule.status==='confirmed').length,1);
});

test('替代关系跨重启保留，新增维度参与候选幂等指纹', t => {
  const {store,dir,close}=fixture(t);
  const structural=candidate(store,item({dimension:'structure'})),wording=candidate(store,item({dimension:'wording'}));
  assert.notEqual(structural.id,wording.id);
  store.decide(structural.id,1,'remember');
  const next=candidate(store,item({dimension:'structure',expression:'先展示实际结果'}));
  const replacement=store.replace(next.id,1,structural.id,2); close();
  const restored=new WritingMemoryStore(dir);
  try {const after=restored.undo(replacement.id,replacement.revision);assert.equal(after.status,'candidate');assert.equal(restored.state().rules.find(rule=>rule.id===structural.id)?.status,'confirmed');} finally {restored.close();}
});
