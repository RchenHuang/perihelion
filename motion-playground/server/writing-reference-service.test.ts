import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { AgentManager } from './agent-manager.js';
import { WritingReferenceStore, validateReferenceAnalysis } from './writing-reference-store.js';
import { WritingReferenceService } from './writing-reference-service.js';
import { referenceAnalysisFixture, referencePhaseFixture, type ReferenceTestPacket } from './writing-reference-test-helper.js';

const transcript = '先看具体用途。再解释操作为什么有效。';
function fixture(t: { after(fn: () => void): void }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-pipeline-'));
  const store = new WritingReferenceStore(path.join(root, '.memory'));
  const agents = new AgentManager(path.join(root, '.memory/agents'));
  const calls: ReferenceTestPacket[] = [];
  let execute: AgentManager['executeJson'] = async (_system, raw) => referencePhaseFixture(raw);
  agents.executeJson = async (system, raw, options) => { calls.push(structuredClone(raw as ReferenceTestPacket)); return execute(system, raw, options); };
  t.after(() => { agents.close(); store.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const service = new WritingReferenceService(root, store, agents, { transcribe: async () => { throw new Error('不应转写'); } }, {
    status: () => ({ available: true, root, message: 'fixture' }), download: async () => { throw new Error('不应下载'); },
  });
  return { root, store, agents, service, calls, execute: (fn: typeof execute) => { execute = fn; } };
}
type Fixture = ReturnType<typeof fixture>;
function create(f: Fixture, author = '作者样例') { return f.store.create({ transcript, author, title: '具体工具用途' }).reference; }
function sample(f: Fixture, text: string, author = '作者样例') {
  // URLs let tests represent duplicate imported text without normal source de-duplication hiding it.
  const url = 'https://www.douyin.com/video/' + String(100_000 + f.store.list().length);
  const r = f.store.create({ transcript: text, author, title: '另一篇' + f.store.list().length, url }).reference;
  return f.store.mark(r.id, 'ready', { analysis: validateReferenceAnalysis(referenceAnalysisFixture(text), r, 'fixture-old-prompt') });
}
function phases(f: Fixture) { return f.calls.map(c => c.phase); }
function process(f: Fixture, id: string, force = false, signal = new AbortController().signal, current = () => {}) {
  return f.service.process(id, 'fixture', signal, current, force);
}

test('链接依次下载、探测、Buzz转写、普通稿、差异提取和复查；中断只补未完成阶段', async t => {
  const f = fixture(t), stages: string[] = []; let fail = true;
  const srt = '1\n00:00:00,000 --> 00:00:01,000\n先看具体用途。\n';
  const service = new WritingReferenceService(f.root, f.store, f.agents, {
    transcribe: async () => { stages.push('buzz'); return { srt, srtPath: 'fixture', model: 'fixture', language: 'zh' }; },
  }, {
    status: () => ({ available: true, root: f.root, message: 'fixture' }),
    download: async ({ outputDir }) => {
      stages.push('download'); const file = path.join(outputDir, 'clip.mp4');
      execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=16x16:d=1', '-an', '-y', file]);
      return { path: file, title: '下载的标题', author: '作者', sourceUrl: 'https://www.douyin.com/video/123' };
    },
  });
  f.execute(async (_system, raw) => {
    const p = raw as ReferenceTestPacket; stages.push(p.phase);
    assert.equal(p.reference?.transcript, '先看具体用途。');
    if (p.phase === 'reference_baseline') assert.deepEqual(Object.keys(p.reference!).sort(), ['title', 'transcript']);
    if (p.phase === 'reference_analysis' && fail) throw new Error('模拟提取中断');
    return referencePhaseFixture(raw);
  });
  const r = f.store.create({ url: 'https://v.douyin.com/ABC/' }).reference;
  await assert.rejects(service.process(r.id, 'fixture', new AbortController().signal, () => {}), /模拟/);
  assert.ok(f.store.get(r.id).mediaPath); assert.equal(f.store.get(r.id).srt, srt.trim());
  fail = false; await service.process(r.id, 'fixture', new AbortController().signal, () => {});
  assert.deepEqual(stages, ['download', 'buzz', 'reference_baseline', 'reference_analysis', 'reference_analysis', 'reference_review']);
  const ready = f.store.get(r.id);
  assert.equal(ready.status, 'ready'); assert.equal(ready.active, false); assert.deepEqual(ready.selectedTechniqueIds, []);
  assert.equal(ready.analysis?.segments[0].start, 0); assert.ok(service.media(r.id).endsWith('.mp4'));
  assert.equal(ready.analysis?.pipeline?.stages.find(s => s.id === 'verify')?.status, 'skipped');
  assert.equal(ready.analysis?.techniques[0].validation?.scope, 'single_sample');
});

test('各阶段同输入可恢复，显式重分析全部重跑，校对原文后旧缓存不能复用', async t => {
  const f = fixture(t), r = create(f);
  await process(f, r.id);
  assert.deepEqual(phases(f), ['reference_baseline', 'reference_analysis', 'reference_review']);
  f.store.mark(r.id, 'failed', { error: '模拟交付后服务中断' }); await process(f, r.id);
  assert.equal(f.calls.length, 3);
  await process(f, r.id, true); assert.equal(f.calls.length, 6);
  const current = f.store.get(r.id); f.store.edit(r.id, current.revision, { transcript: '先看另一个案例。' });
  await process(f, r.id); assert.equal(f.calls.length, 9);
  const ready = f.store.get(r.id); assert.equal(ready.analysis?.segments[0].quote, '先看另一个案例。');
  assert.ok(ready.analysis?.pipeline?.baseline.baseline);
  assert.ok(ready.analysis?.pipeline?.stages.every(s => s.text && s.sources.length));
});

test('复查失败不退回未审阅候选；恢复时复用普通稿和差异提取', async t => {
  const f = fixture(t), r = create(f); let fail = true;
  f.execute(async (_system, raw) => {
    if ((raw as ReferenceTestPacket).phase === 'reference_review' && fail) throw new Error('复查暂时不可用');
    return referencePhaseFixture(raw);
  });
  await assert.rejects(process(f, r.id), /复查/);
  assert.notEqual(f.store.get(r.id).status, 'ready'); assert.equal(f.store.get(r.id).analysis, undefined);
  fail = false; await process(f, r.id);
  assert.deepEqual(phases(f), ['reference_baseline', 'reference_analysis', 'reference_review', 'reference_review']);
});

test('反空泛复查可删除和改写候选，只持久化审阅后有原文依据的写法', async t => {
  const f = fixture(t), r = create(f), rawAnalysis = referenceAnalysisFixture(transcript);
  rawAnalysis.techniques.push({ ...rawAnalysis.techniques[0], dimension: 'wording', instruction: '口语自然，善于举例。' });
  f.execute(async (_system, raw) => {
    const p = raw as ReferenceTestPacket;
    if (p.phase === 'reference_review') return { summary: '淘汰泛泛描述，改为具体操作。', decisions: p.candidates!.map((c, i) => i === 0
      ? { techniqueId: c.id, decision: 'revise', reason: '进一步说明操作顺序。', technique: { ...c, instruction: '先给一个操作及其结果，再解释背后的机制。', contrast: '普通稿先列功能；样本先给操作及结果再解释机制。' } }
      : { techniqueId: c.id, decision: 'reject', reason: '自然口语适用于多数作者，不能作为此作者的特征。' }) };
    return referencePhaseFixture(raw, rawAnalysis);
  });
  await process(f, r.id); const analysis = f.store.get(r.id).analysis!;
  assert.equal(analysis.techniques.length, 1); assert.match(analysis.techniques[0].instruction, /操作及其结果/);
  assert.match(analysis.techniques[0].contrast!, /普通稿/); assert.equal(analysis.techniques[0].quote, transcript);
  assert.equal(analysis.pipeline?.review.revised, 1); assert.equal(analysis.pipeline?.review.rejected.length, 1);
  assert.match(analysis.pipeline!.review.rejected[0].reason, /多数作者/);
});

test('复查拒收缺失、重复、未知候选以及无依据改写；提取结果必须有对照差异', async t => {
  const cases: { name: string; response(p: ReferenceTestPacket): unknown }[] = [
    { name: '缺失复查字段', response: () => ({ summary: '不完整' }) },
    { name: '缺失候选', response: () => ({ summary: '漏审', decisions: [] }) },
    { name: '重复候选', response: p => { const d = { techniqueId: p.candidates![0].id, decision: 'keep', reason: '保留' }; return { summary: '重复', decisions: [d, d] }; } },
    { name: '未知候选', response: () => ({ summary: '伪造', decisions: [{ techniqueId: 'not-a-candidate', decision: 'keep', reason: '保留' }] }) },
    { name: '改写伪造引用', response: p => ({ summary: '改写', decisions: [{ techniqueId: p.candidates![0].id, decision: 'revise', reason: '修改', technique: { ...p.candidates![0], quote: '不在本篇的原文。' } }] }) },
    { name: '缺少对照', response: p => ({ summary: '改写', decisions: [{ techniqueId: p.candidates![0].id, decision: 'revise', reason: '修改', technique: { ...p.candidates![0], contrast: '' } }] }) },
  ];
  for (const row of cases) await t.test(row.name, async sub => {
    const f = fixture(sub), r = create(f);
    f.execute(async (_system, raw) => (raw as ReferenceTestPacket).phase === 'reference_review' ? row.response(raw as ReferenceTestPacket) as Record<string, unknown> : referencePhaseFixture(raw));
    await assert.rejects(process(f, r.id)); assert.notEqual(f.store.get(r.id).status, 'ready');
  });
  await t.test('提取阶段缺少对照', async sub => {
    const f = fixture(sub), r = create(f), raw = referenceAnalysisFixture(transcript); raw.techniques[0].contrast = '';
    f.execute(async (_system, input) => referencePhaseFixture(input, raw)); await assert.rejects(process(f, r.id));
    assert.ok(!phases(f).includes('reference_review'));
  });
});

test('同作者两篇独立原文逐条支持才标为跨篇重复；其他作者和重复文本不凑数', async t => {
  const f = fixture(t), r = create(f);
  const a = sample(f, '先输入图片看结果。随后解释背后的原理。');
  const b = sample(f, '先运行一条命令看输出。接着解释用途。');
  sample(f, '别人的稿子不能替此作者证明习惯。', '另一位作者');
  sample(f, transcript); sample(f, '先输入图片看结果。随后解释背后的原理。');
  await process(f, r.id);
  const verify = f.calls.find(c => c.phase === 'reference_verify')!;
  assert.equal(verify.samples!.length, 2); assert.deepEqual(new Set(verify.samples!.map(s => s.transcript)), new Set([a.transcript, b.transcript]));
  assert.ok(verify.samples!.every(s => !('analysis' in s) && !('techniques' in s)));
  const analysis = f.store.get(r.id).analysis!, technique = analysis.techniques[0];
  assert.equal(technique.validation?.scope, 'recurring'); assert.equal(technique.validation?.sampleCount, 3);
  assert.equal(analysis.pipeline?.sampleCount, 3);
  assert.ok(technique.validation?.evidence.every(e => f.store.get(e.referenceId).transcript.includes(e.quote)));
  assert.equal(f.store.get(r.id).active, false);
});

test('不足三篇、无额外样本与反例各有不同范围，不能由模型自行宣称稳定习惯', async t => {
  for (const row of [
    { count: 0, verdict: 'supports', scope: 'single_sample' },
    { count: 1, verdict: 'supports', scope: 'tentative' },
    { count: 2, verdict: 'neutral', scope: 'tentative' },
    { count: 2, verdict: 'contradicts', scope: 'conflicting' },
  ] as const) await t.test(`${row.count}篇额外样本/${row.verdict}`, async sub => {
    const f = fixture(sub), r = create(f);
    for (let i = 0; i < row.count; i++) sample(f, `第${i + 1}个案例先给操作和结果，再讲机制。`);
    f.execute(async (_system, raw) => {
      const p = raw as ReferenceTestPacket;
      if (p.phase === 'reference_verify') return { checks: p.candidates!.map(c => ({ techniqueId: c.id, scope: 'recurring', sampleCount: 99, evidence: p.samples!.map(s => ({ referenceId: s.referenceId, verdict: row.verdict, quote: s.transcript, reason: '实际样本证据' })) })) };
      return referencePhaseFixture(raw);
    });
    await process(f, r.id); const validation = f.store.get(r.id).analysis!.techniques[0].validation!;
    assert.equal(validation.scope, row.scope); assert.equal(validation.sampleCount, row.count + 1);
    assert.equal(phases(f).includes('reference_verify'), row.count > 0);
  });
});

test('跨篇验证拒收错误样本ID、缺失或重复证据和伪造引用', async t => {
  for (const kind of ['unknownCandidate', 'missingCandidate', 'duplicateCandidate', 'unknownSample', 'missingSample', 'duplicateSample', 'invalidQuote'] as const) await t.test(kind, async sub => {
    const f = fixture(sub), r = create(f); sample(f, '另一个具体操作。'); sample(f, '第三个具体操作。');
    f.execute(async (_system, raw) => {
      const p = raw as ReferenceTestPacket;
      if (p.phase !== 'reference_verify') return referencePhaseFixture(raw);
      const evidence = p.samples!.map(s => ({ referenceId: s.referenceId, verdict: 'supports', quote: s.transcript, reason: '原文支持' }));
      if (kind === 'unknownSample') evidence[0].referenceId = 'not-in-samples';
      if (kind === 'missingSample') evidence.pop();
      if (kind === 'duplicateSample') evidence[1] = { ...evidence[0] };
      if (kind === 'invalidQuote') evidence[0].quote = '编造的跨篇证据。';
      const checks = [{ techniqueId: kind === 'unknownCandidate' ? 'not-a-candidate' : p.candidates![0].id, evidence }];
      if (kind === 'missingCandidate') checks.pop();
      if (kind === 'duplicateCandidate') checks.push(structuredClone(checks[0]));
      return { checks };
    });
    await assert.rejects(process(f, r.id)); assert.notEqual(f.store.get(r.id).status, 'ready');
  });
});

test('每个阶段返回后检查取消与revision，迟到结果不写入也不作为缓存复用', async t => {
  for (const phase of ['reference_baseline', 'reference_analysis', 'reference_review', 'reference_verify']) {
    for (const reason of ['cancel', 'revision'] as const) await t.test(`${phase}/${reason}`, async sub => {
      const f = fixture(sub), r = create(f), controller = new AbortController(); let stale = true;
      if (phase === 'reference_verify') sample(f, '另外一篇先展示操作结果。');
      f.execute(async (_system, raw) => {
        const p = raw as ReferenceTestPacket;
        if (p.phase === phase && stale) {
          stale = false;
          if (reason === 'cancel') controller.abort(new Error('用户取消'));
          else f.store.update(r.id, f.store.get(r.id).revision, { notes: '用户刚更新了学习重点' });
        }
        return referencePhaseFixture(raw);
      });
      const guard = () => { if (controller.signal.aborted) throw new Error('用户取消'); };
      await assert.rejects(process(f, r.id, false, controller.signal, guard));
      assert.notEqual(f.store.get(r.id).status, 'ready'); assert.equal(f.store.get(r.id).analysis, undefined);
      const before = f.calls.filter(c => c.phase === phase).length;
      await process(f, r.id); assert.equal(f.calls.filter(c => c.phase === phase).length, before + 1);
      assert.equal(f.store.get(r.id).status, 'ready');
    });
  }
});

test('没有有依据候选或复查全部拒绝时，保留原因但不伪造跨篇验证', async t => {
  for (const emptyAt of ['extract', 'review']) await t.test(emptyAt, async sub => {
    const f = fixture(sub), r = create(f); sample(f, '另一个操作例子。');
    f.execute(async (_system, raw) => {
      const p = raw as ReferenceTestPacket;
      if (p.phase === 'reference_analysis' && emptyAt === 'extract') return { ...referenceAnalysisFixture(transcript), techniques: [] };
      if (p.phase === 'reference_review' && emptyAt === 'review') return { summary: '没有足够具体的作者写法。', decisions: p.candidates!.map(c => ({ techniqueId: c.id, decision: 'reject', reason: '无法区别普通同题稿。' })) };
      return referencePhaseFixture(raw);
    });
    await process(f, r.id); const ready = f.store.get(r.id);
    assert.equal(ready.status, 'ready'); assert.deepEqual(ready.analysis?.techniques, []); assert.equal(ready.active, false);
    assert.equal(ready.analysis?.pipeline?.sampleCount, 1); assert.ok(!phases(f).includes('reference_verify'));
    if (emptyAt === 'extract') assert.ok(!phases(f).includes('reference_review'));
    else assert.equal(ready.analysis?.pipeline?.review.rejected.length, 1);
  });
});

test('新增同作者样本只补跨篇验证；样本文字变化不复用旧验证缓存', async t => {
  const f = fixture(t), r = create(f);
  await process(f, r.id); const a = sample(f, '先给操作案例，然后解释机制。');
  await process(f, r.id);
  assert.deepEqual(phases(f), ['reference_baseline', 'reference_analysis', 'reference_review', 'reference_verify']);
  await process(f, r.id); assert.equal(f.calls.length, 4);
  f.store.update(a.id, f.store.get(a.id).revision, { transcript: '换一个操作案例，再解释背后的机制。' });
  await process(f, r.id);
  assert.deepEqual(phases(f), ['reference_baseline', 'reference_analysis', 'reference_review', 'reference_verify', 'reference_verify']);
  assert.equal(f.store.get(r.id).analysis?.techniques[0].validation?.evidence[0].quote, '换一个操作案例，再解释背后的机制。');
});

test('跨篇验证期间样本更新，旧证据不能交付；作者未注明时不从其他稿推断作者', async t => {
  await t.test('样本更新', async sub => {
    const f = fixture(sub), r = create(f), a = sample(f, '先给一个操作。');
    f.execute(async (_system, raw) => {
      if ((raw as ReferenceTestPacket).phase === 'reference_verify') f.store.update(a.id, f.store.get(a.id).revision, { transcript: '用户刚校正的原文。' });
      return referencePhaseFixture(raw);
    });
    await assert.rejects(process(f, r.id), /样本.*更新/);
    assert.notEqual(f.store.get(r.id).status, 'ready'); assert.equal(f.store.get(r.id).analysis, undefined);
  });
  await t.test('未注明作者', async sub => {
    const f = fixture(sub), r = create(f, ''); sample(f, '另一个操作例子。', '');
    await process(f, r.id); assert.ok(!phases(f).includes('reference_verify'));
    assert.equal(f.store.get(r.id).analysis?.techniques[0].validation?.scope, 'single_sample');
  });
});
