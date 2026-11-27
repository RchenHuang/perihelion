import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WritingReferenceStore, douyinReferenceUrl, referenceTranscript, validateReferenceAnalysis } from './writing-reference-store.js';
import { writingDiff } from './writing-feedback.js';
const transcript = '先看这个工具能帮你做什么。再解释它为什么能做到。最后给一个真实例子。';
const analysis = { summary: '先用途，后解释，再举例。纯文字不推断语速。', segments: [{ role: 'opening', quote: '先看这个工具能帮你做什么。', explanation: '具体用途开场' }], techniques: [{ dimension: 'structure', instruction: '先讲具体用途，再解释原理', quote: '先看这个工具能帮你做什么。', when: '介绍工具', exceptions: '不适用于需要先声明限制的内容' }] };
function fixture(t: { after(fn: () => void): void }) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-reference-')); const store = new WritingReferenceStore(dir); t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); }); return { store, dir }; }
function ready(store: WritingReferenceStore, input: Record<string, unknown> = {}) {
  const r = store.create({ transcript, title: '工具解释', ...input }).reference;
  return store.mark(r.id, 'ready', { analysis: validateReferenceAnalysis(analysis, r, 'test-prompt') });
}

test('分享文字只提取一条真实抖音HTTPS链接，拒绝其他主机、账号抓取和混合多链接', () => {
  assert.equal(douyinReferenceUrl('分享给你 https://v.douyin.com/ABC123/ 复制打开'), 'https://v.douyin.com/ABC123/');
  for (const url of ['http://127.0.0.1:1234/', 'https://www.douyin.com.evil/video/123', 'https://user:pass@www.douyin.com/video/123', 'https://www.douyin.com/user/ABC', 'https://v.douyin.com/abc/ https://v.douyin.com/def/']) assert.throws(() => douyinReferenceUrl(url));
});
test('同一来源导入去重且不覆盖用户原有标注，普通文本与SRT保留原文和真实时间', t => {
  const { store } = fixture(t), a = store.create({ transcript, title: '原名', notes: '喜欢结构' });
  const b = store.create({ transcript, title: '不覆盖' }); assert.equal(a.reference.id, b.reference.id); assert.equal(b.reference.title, '原名');
  const srt = '1\n00:00:01,000 --> 00:00:03,000\n先看这个工具能帮你做什么。\n\n2\n00:00:03,000 --> 00:00:05,000\n再解释它为什么能做到。';
  const r = store.create({ transcript: srt }).reference, parsed = validateReferenceAnalysis(analysis, r, 'v');
  assert.equal(r.srt, srt); assert.equal(parsed.segments[0].start, 1); assert.equal(parsed.segments[0].end, 3);
  assert.equal(referenceTranscript('普通口播。').transcript, '普通口播。');
});
test('分析必须引用本篇原文，模型不能添加时间戳、伪造依据或把其他篇当来源', t => {
  const { store } = fixture(t), r = store.create({ transcript }).reference;
  assert.throws(() => validateReferenceAnalysis({ ...analysis, techniques: [{ ...analysis.techniques[0], quote: '不存在的成功秘诀' }] }, r, 'v'), /原文/);
  const parsed = validateReferenceAnalysis({ ...analysis, segments: [{ ...analysis.segments[0], start: 500 }] }, r, 'v');
  assert.equal(parsed.segments[0].start, undefined); assert.equal(store.get(r.id).analysis, undefined);
});
test('参考默认不生效；只把用户勾选的写法按场景受众带入，停用后立即退出召回', t => {
  const { store } = fixture(t), r = ready(store, { scenario: 'tutorial', audience: 'technical' });
  const settings = { scenario: 'tutorial' as const, audience: 'technical' as const, durationMinutes: 4 };
  assert.deepEqual(store.recall(settings, '工具'), []);
  assert.throws(() => store.edit(r.id, r.revision, { active: true, selectedTechniqueIds: [] }));
  assert.throws(() => store.edit(r.id, r.revision, { active: true, selectedTechniqueIds: ['其他来源'] }));
  const active = store.edit(r.id, r.revision, { active: true, selectedTechniqueIds: [r.analysis!.techniques[0].id] });
  assert.equal(store.recall(settings, '工具')[0].techniques[0].quote, analysis.techniques[0].quote);
  assert.deepEqual(store.recall({ ...settings, audience: 'beginner' }, '工具'), []);
  assert.deepEqual(store.recall({ ...settings, scenario: 'opinion' }, '工具'), []);
  store.edit(r.id, active.revision, { active: false, selectedTechniqueIds: active.selectedTechniqueIds });
  assert.deepEqual(store.recall(settings, '工具'), []);
});
test('校对原文使旧分析停用；历史版本可恢复，过期revision不能覆盖新操作', t => {
  const { store, dir } = fixture(t), r = ready(store), active = store.edit(r.id, r.revision, { active: true, selectedTechniqueIds: [r.analysis!.techniques[0].id] });
  const other = new WritingReferenceStore(dir); t.after(() => other.close());
  const edited = store.edit(r.id, active.revision, { transcript: '修改后的口播。' });
  assert.equal(edited.active, false); assert.equal(edited.analysis, undefined); assert.equal(edited.status, 'failed');
  assert.throws(() => other.edit(r.id, active.revision, { active: false, selectedTechniqueIds: [] }), /更新/);
  assert.ok(store.history(r.id).some(h => h.revision === active.revision));
  const restored = store.restore(r.id, edited.revision, active.revision); assert.equal(restored.transcript, transcript); assert.equal(restored.active, true); assert.ok(restored.revision > edited.revision);
});
test('服务重启保留原文和已完成分析，把未完成任务标为可重试', t => {
  const { store } = fixture(t), a = store.create({ transcript }).reference; store.mark(a.id, 'analyzing');
  const b = ready(store, { transcript: transcript + '另一个例子。' }); store.recover();
  assert.equal(store.get(a.id).status, 'failed'); assert.equal(store.get(a.id).transcript, transcript); assert.equal(store.get(b.id).status, 'ready');
});
test('盲选前不返回版本标签；投票有项目归属且只记录一次，不能伪造已完成状态', t => {
  const { store, dir } = fixture(t);
  store.saveComparison({ id: 'comparison:1', projectId: 'p', projectVersion: 1, status: 'running', createdAt: 'now', personalizedSide: 'a', ruleIds: ['r'], referenceIds: ['ref'], memoryVersion: 'hash' });
  assert.equal(store.comparisons('p')[0].personalizedSide, undefined); assert.equal(store.comparisons('p')[0].ruleIds, undefined);
  assert.throws(() => store.vote('p', 'comparison:1', 'a', '喜欢结构'), /未完成/);
  store.saveComparison({ ...store.rawComparison('comparison:1')!, status: 'done', a: { script: 'A' }, b: { script: 'B' } });
  assert.throws(() => store.vote('other', 'comparison:1', 'a', ''), /未完成/);
  store.vote('p', 'comparison:1', 'b', '例子更具体'); assert.equal(store.comparisons('p')[0].personalizedSide, 'a');
  const other = new WritingReferenceStore(dir); t.after(() => other.close()); assert.throws(() => other.vote('p', 'comparison:1', 'a', ''), /已记录/);
});
test('盲选后可保存或更新本人自报的改稿时间和次数，不能跨项目或在盲选前记录', t => {
  const { store } = fixture(t);
  store.saveComparison({ id: 'comparison:editing', projectId: 'p', projectVersion: 1, status: 'done', createdAt: 'now', personalizedSide: 'b', a: { script: 'A' }, b: { script: 'B' } });
  assert.throws(() => store.reportEditing('p', 'comparison:editing', { side: 'a', editingCount: 1 }), /先完成盲选/);
  assert.equal(store.comparisons('p')[0].personalizedSide, undefined);
  store.vote('p', 'comparison:editing', 'tie', '都不错');
  assert.throws(() => store.reportEditing('other', 'comparison:editing', { side: 'a', editingCount: 1 }), /不存在/);
  for (const input of [{ side: 'c', editingCount: 1 }, { side: 'a' }, { side: 'a', editingCount: -1 }, { side: 'a', editingCount: 1.5 }, { side: 'a', editingMinutes: NaN }]) assert.throws(() => store.reportEditing('p', 'comparison:editing', input));
  store.reportEditing('p', 'comparison:editing', { side: 'a', editingCount: 0, editingMinutes: 2.5 });
  assert.deepEqual({ ...store.comparisons('p')[0].editingReport, updatedAt: '' }, { side: 'a', editingCount: 0, editingMinutes: 2.5, updatedAt: '' });
  store.reportEditing('p', 'comparison:editing', { side: 'b', editingCount: 3 });
  assert.deepEqual({ ...store.comparisons('p')[0].editingReport, updatedAt: '' }, { side: 'b', editingCount: 3, updatedAt: '' });
  assert.equal(store.comparisons('p')[0].vote, 'tie');
});
test('修改差分保留两处独立改动，原文与改后片段可逐字追溯，未变化正文不算反馈', () => {
  const before = '抽象开场。保留这个例子。很长的结尾。', after = '直接讲用途。保留这个例子。给个操作。';
  const diff = writingDiff(before, after); assert.deepEqual(diff.hunks, [{ before: '抽象开场。', after: '直接讲用途。' }, { before: '很长的结尾。', after: '给个操作。' }]);
  assert.deepEqual(writingDiff(before, before).hunks, []);
  assert.equal(diff.removedCharacters, '抽象开场。很长的结尾。'.length);
});

test('Pi把字幕换行折为空格时，引用还原为原文并保留实际时间；文字改写仍拒绝',t=>{
 const {store}=fixture(t);const r=store.create({transcript:'1\n00:00:01,000 --> 00:00:03,000\n先看具体用途。\n\n2\n00:00:03,000 --> 00:00:05,000\n再解释原理。'}).reference;
 const raw={summary:'用途再原理',segments:[{role:'opening',quote:'先看具体用途。 再解释原理。',explanation:'开场'}],techniques:[{dimension:'structure',instruction:'用途开头',quote:'先看具体用途。 再解释原理。',when:'介绍工具',exceptions:''}]};
 const result=validateReferenceAnalysis(raw,r,'v');assert.equal(result.segments[0].quote,'先看具体用途。\n再解释原理。');assert.equal(result.segments[0].start,1);assert.equal(result.segments[0].end,5);assert.equal(result.techniques[0].quote,result.segments[0].quote);
 assert.throws(()=>validateReferenceAnalysis({...raw,techniques:[{...raw.techniques[0],quote:'先看具体功能。 再解释原理。'}]},r,'v'),/不存在/);
});
