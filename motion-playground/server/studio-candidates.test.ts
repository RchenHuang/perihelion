import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorkflowCard, WorkflowRun } from '../src/workflow/types.js';
import { chooseStudioCandidate, studioCandidatePlan } from './studio-candidates.js';

function fixture(): WorkflowRun {
  const subtitles = Array.from({ length: 4 }, (_, index) => ({ start: index, end: index + 1, text: '原句' + index }));
  const card = (id: string, start: number, end: number, indices: number[]): WorkflowCard => ({ id, kind: 'pin-board', start, end, params: { title: '人工原文-' + id, x: 123 }, source: { subtitleIndices: indices, contentType: 'other', reason: '原来的依据', choiceSource: 'user', feedback: '' } });
  const cards = [card('a', 0, 1, [0]), { id: 'nav', kind: 'chapter-bar', start: 0, end: 4, params: { chapters: '开场 0|结束 3' } }, card('b', 0, 1, [0]), card('cross', 0.9, 2, [0, 1]), card('c', 2, 3, [2]), card('d', 2, 3, [2])];
  const doc = { version: 1 as const, duration: 4, fps: 30, subtitles, cards, theme: 'dark' as const, font: '原字体' };
  return { id: 'fixture', name: '已有方案', revision: 4, status: 'needs_attention', createdAt: '', updatedAt: '', input: { studioManaged: true, name: '', script: '原稿', subtitles, duration: 4, fps: 30, audioUrl: '/audio.wav', catalog: [] }, planRevision: 2, repairRound: 0, maxRepairRounds: 2, history: [], reviews: [], proposals: [], decisionEvents: [], message: '', doc, initialDoc: structuredClone(doc) };
}

test('按跨句卡的连通范围分组，卡片唯一归属且不裁切，共享章节轨独立', () => {
  const run = fixture(), before = structuredClone(run), plan = studioCandidatePlan(run);
  assert.deepEqual(plan.segments.map(segment => segment.subtitleIndices), [[0, 1], [2], [3]]);
  assert.deepEqual(plan.sharedCards.map(card => card.id), ['nav']);
  const cards = plan.segments.flatMap(segment => segment.candidates[0].cards);
  assert.deepEqual(cards.map(card => card.id), ['a', 'b', 'cross', 'c', 'd']);
  assert.equal(new Set(cards.map(card => card.id)).size, cards.length);
  assert.deepEqual(cards.find(card => card.id === 'cross'), run.doc!.cards.find(card => card.id === 'cross'));
  assert.deepEqual(run, before);
});

test('当前组合不改变任何卡；精简仅保留本组第一张，留白与恢复保持原全局顺序', () => {
  const run = fixture();
  assert.equal(chooseStudioCandidate(run, 'cues-0-1', 'current').changed, false);
  const primary = chooseStudioCandidate(run, 'cues-0-1', 'primary');
  assert.deepEqual(primary.doc.cards.map(card => card.id), ['a', 'nav', 'c', 'd']);
  const selected = { ...run, doc: primary.doc, studioCandidates: primary.snapshot };
  assert.equal(studioCandidatePlan(selected).segments[0].selectedCandidateId, 'primary');
  const blank = chooseStudioCandidate(selected, 'cues-0-1', 'none');
  assert.deepEqual(blank.doc.cards.map(card => card.id), ['nav', 'c', 'd']);
  const reloaded = JSON.parse(JSON.stringify({ ...run, doc: blank.doc, studioCandidates: blank.snapshot })) as WorkflowRun;
  assert.equal(studioCandidatePlan(reloaded).segments[0].selectedCandidateId, 'none');
  assert.deepEqual(chooseStudioCandidate(reloaded, 'cues-0-1', 'current').doc, run.doc);
});

test('手工改字和时间后从当前卡重建，其他段的留白备份仍可恢复', () => {
  const run = fixture(), blank = chooseStudioCandidate(run, 'cues-0-1', 'none');
  const current = { ...run, doc: blank.doc, studioCandidates: blank.snapshot };
  current.doc.cards.find(card => card.id === 'c')!.params.title = '保留新写的文字';
  current.doc.cards.find(card => card.id === 'c')!.start = 2.2;
  const restored = chooseStudioCandidate(current, 'cues-0-1', 'current');
  assert.deepEqual(restored.doc.cards.map(card => card.id), run.doc!.cards.map(card => card.id));
  assert.equal(restored.doc.cards.find(card => card.id === 'c')!.params.title, '保留新写的文字');
  assert.equal(restored.doc.cards.find(card => card.id === 'c')!.start, 2.2);
  assert.deepEqual(restored.doc.cards.find(card => card.id === 'a')!.params, run.doc!.cards[0].params);
});

test('手工删除可见卡不被旧baseline复活，未命名长卡也不会误判成导航', () => {
  const run = fixture(), primary = chooseStudioCandidate(run, 'cues-0-1', 'primary');
  const current = { ...run, doc: primary.doc, studioCandidates: primary.snapshot };
  current.doc.cards = current.doc.cards.filter(card => card.id !== 'c');
  const restored = chooseStudioCandidate(current, 'cues-0-1', 'current');
  assert.ok(!restored.doc.cards.some(card => card.id === 'c'));
  const full = fixture(); full.doc!.cards.push({ id: 'full', kind: 'pin-board', start: 0, end: 4, params: { title: '全程展示' } });
  const plan = studioCandidatePlan(full);
  assert.ok(!plan.sharedCards.some(card => card.id === 'full'));
  assert.equal(plan.segments.length, 1);
});

test('卡片无来源时用实际覆盖字幕分组，空隙卡只归属最近一段', () => {
  const run = fixture();
  run.doc!.cards = [{ id: 'no-source', kind: 'pin-board', start: 1.5, end: 2.5, params: { title: '完整跨句' } }];
  const plan = studioCandidatePlan(run);
  assert.deepEqual(plan.segments.find(segment => segment.candidates[0].cards.length)!.subtitleIndices, [1, 2]);
  assert.throws(() => chooseStudioCandidate(run, 'bad', 'none'), /已变化/);
  assert.throws(() => chooseStudioCandidate(run, 'cues-1-2', 'primary'), /已变化/);
});
