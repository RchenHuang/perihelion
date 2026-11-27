import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { MemoryService } from './memory-service.js';
import { cleanRule } from './memory-store.js';

const projectRoot = process.cwd();
const rule = cleanRule({ trigger: '口播列举多个优势', expression: '跟随口播逐项出现', content_relation: 'enumeration' });
function fixture(t: { after(fn: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-memory-test-'));
  const root = path.join(dir, 'project');
  fs.mkdirSync(path.join(root, 'server'), { recursive: true });
  fs.symlinkSync(path.join(projectRoot, 'server/prompts'), path.join(root, 'server/prompts'));
  fs.mkdirSync(path.join(root, 'exports'));
  const service = new MemoryService(root);
  let closed = false;
  const close = () => { if (!closed) { service.close(); closed = true; } };
  t.after(() => { close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { service, root, close };
}
function input(mov?: string) {
  return { exportKind: mov ? 'mov' : 'json', mov, projectName: '测试视频', cues: [{ start: 0, end: 3, text: '它有三个优势' }], origin: null, final: { cards: [{ id: 'card:1', kind: 'list', start: 0, end: 3, params: { text: '三个优势' } }] }, catalog: [{ id: 'list', name: '逐项列表', description: '适合并列条目', tags: [] }], duration: 3 };
}
async function mock(t: { after(fn: () => void | Promise<void>): void }, reply: (body: Record<string, unknown>) => unknown) {
  let calls = 0;
  const server = http.createServer(async (req, res) => {
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer local-test-key');
    let text = ''; for await (const b of req) text += b;
    calls++;
    const body = JSON.parse(text);
    const answer = reply(JSON.parse(body.messages[1].content));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: typeof answer === 'string' ? answer : JSON.stringify(answer) } }] }));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  return { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`, calls: () => calls };
}
function configure(service: MemoryService, baseUrl: string) { return service.settings({ name: '本地测试', provider: 'custom', model: 'mock', baseUrl, apiKey: 'local-test-key', makeActive: true }); }
async function idle(service: MemoryService) {
  for (let i = 0; i < 150; i++) { if (!service.state().jobs.some(j => j.status === 'queued' || j.status === 'running')) return; await new Promise(r => setTimeout(r, 20)); }
  assert.fail('学习任务超时');
}
function proposal(caseId: string) { return { ...rule, basis: 'observed_choice', proposed_status: 'confirmed', preferred_template_ids: ['list'], evidence: [{ case_id: caseId, feedback_id: null, confirmation_event_id: null, quote: '三个优势' }] }; }

test('真实腾讯 SQLite 持久化、候选隔离、确认来源和停用撤销', t => {
  const { service, root, close } = fixture(t);
  const evidence = service.store.raw('feedback', '我希望逐项出现');
  const candidate = service.store.change(rule, 'candidate', [evidence.id]);
  assert.equal(service.state().counts.L2, 0); assert.equal(service.state().counts.L3, 0);
  const confirmed = service.action({ action: 'confirm', id: candidate.entry.id, revision: 1 });
  assert.equal(service.state().counts.L2, 1); assert.equal(service.state().counts.L3, 1);
  assert.ok(service.store.get('scene:enumeration')?.sources.includes(candidate.entry.id));
  assert.deepEqual(service.store.get('style:default')?.sources, ['scene:enumeration']);
  assert.ok(confirmed.entry.sources.includes(evidence.id));
  const disabled = service.action({ action: 'disable', id: candidate.entry.id, revision: 2 });
  assert.equal(service.state().counts.L2, 0); assert.equal(service.state().counts.L3, 0);
  service.action({ action: 'undo', actionId: disabled.actionId });
  assert.equal(service.store.get(candidate.entry.id)?.status, 'confirmed');
  service.action({ action: 'undo', actionId: confirmed.actionId });
  assert.equal(service.store.get(candidate.entry.id)?.status, 'candidate');
  close(); const reopened = new MemoryService(root);
  try { assert.equal(reopened.store.get(candidate.entry.id)?.status, 'candidate'); assert.ok(reopened.store.get(evidence.id)); assert.equal(reopened.state().counts.L3, 0); }
  finally { reopened.close(); }
});

test('旧版本编辑与撤销不能覆盖后续修改；相同手填规则合并来源', t => {
  const { service } = fixture(t);
  const a = service.manual({ rule }); const b = service.manual({ rule });
  assert.equal(service.state().counts.L1, 1); assert.equal(b.entry.id, a.entry.id); assert.equal(b.entry.sources.length, 2);
  assert.throws(() => service.manual({ rule, id: a.entry.id, revision: 1 }), /发生变化/);
  const c = service.manual({ rule: { ...rule, expression: '本次新习惯' }, id: a.entry.id, revision: 2 });
  assert.throws(() => service.action({ action: 'undo', actionId: a.actionId }), /后续变更/);
  assert.equal(service.store.get(c.entry.id)?.data.expression, '本次新习惯');
});

test('JSON 只保存草稿；不存在的 MOV 不写入；成功 MOV 排队且重复去重', t => {
  const { service, root } = fixture(t);
  const draft = service.capture(input());
  assert.equal(service.store.get(draft.caseId)?.status, 'draft'); assert.equal(service.state().jobs.length, 0);
  assert.throws(() => service.capture(input(path.join(root, 'exports/missing.mov'))), /成功导出/);
  assert.equal(service.state().counts.L0, 1);
  const mov = path.join(root, 'exports/test.mov'); fs.writeFileSync(mov, 'test export fixture');
  const exported = service.capture(input(mov));
  assert.equal(service.state().jobs[0].status, 'waiting_config'); assert.notEqual(exported.caseId, draft.caseId);
  assert.ok(service.store.get(exported.caseId)?.content.includes('三个优势'));
  assert.equal(service.capture(input(mov)).duplicate, true); assert.equal(service.state().jobs.length, 1);
});

test('聊天实际经过 HTTP 模型接口；查询不修改，明确指令写入且请求重试幂等', async t => {
  const { service } = fixture(t);
  const model = await mock(t, body => body.current_user_message === '记住逐项出现' ? { intent: 'create_rule', reply: '模型的未执行回复', explicit_request: true, source_quote: '记住逐项出现', target_id: null, rule } : { intent: 'answer', reply: '请说明你要记住的习惯', explicit_request: false });
  const config = configure(service, model.baseUrl);
  assert.ok(!JSON.stringify(config).includes('local-test-key')); assert.ok(!JSON.stringify(service.state()).includes('local-test-key'));
  assert.equal(fs.statSync(path.join(service.store.dir, 'model-config.json')).mode & 0o777, 0o600);
  await service.chat({ message: '想讨论列举怎么做', requestId: 'question' }); assert.equal(service.state().counts.L1, 0);
  const result = await service.chat({ message: '记住逐项出现', requestId: 'create' });
  assert.match(result.reply, /已记住/); assert.equal(service.state().counts.L1, 1); assert.equal(service.state().counts.L3, 1);
  assert.deepEqual(await service.chat({ message: '记住逐项出现', requestId: 'create' }), result); assert.equal(model.calls(), 2);
  service.action({ action: 'undo', actionId: result.actionId }); assert.equal(service.state().counts.L3, 0);
  configure(service, model.baseUrl); // blank-key edit preserves credentials, no public exposure
  const profile = service.state().profiles[0]; service.settings({ ...profile, apiKey: '', makeActive: true }); assert.equal(service.models.ready(), true);
});

test('模型格式错误或伪造来源，不写入规则；聊天更新按版本检查', async t => {
  const { service } = fixture(t);
  let mode = 'bad-json';
  const model = await mock(t, body => {
    if (mode === 'bad-json') return 'not-json';
    if (mode === 'fake-quote') return { intent: 'create_rule', explicit_request: true, source_quote: '不存在的指令', rule };
    const selected = body.selected_memory as { id: string; revision: number };
    service.manual({ rule: { ...rule, expression: '并发保存' }, id: selected.id, revision: selected.revision });
    return { intent: 'update_rule', explicit_request: true, source_quote: '修改这条', target_id: selected.id, rule: { ...rule, expression: '模型迟到的结果' } };
  });
  configure(service, model.baseUrl);
  await assert.rejects(service.chat({ message: '讨论一下', requestId: 'bad' }), /格式不完整/); assert.equal(service.state().counts.L1, 0);
  mode = 'fake-quote'; await assert.rejects(service.chat({ message: '讨论一下', requestId: 'quote' }), /依据不明确/); assert.equal(service.state().counts.L1, 0);
  const a = service.manual({ rule }); mode = 'concurrent';
  await assert.rejects(service.chat({ message: '修改这条', requestId: 'update', selectedId: a.entry.id }), /发生变化/);
  assert.equal(service.store.get(a.entry.id)?.data.expression, '并发保存');
});

test('MOV 学习调用第一版提示词，强制候选；确认后才进 L2/L3；未经修改的导入不猜偏好', async t => {
  const { service, root } = fixture(t);
  const model = await mock(t, body => ({ rule_proposals: [proposal((body.new_cases as { case_id: string }[])[0].case_id)] }));
  configure(service, model.baseUrl);
  const mov = path.join(root, 'exports/test.mov'); fs.writeFileSync(mov, 'test');
  service.capture(input(mov)); await idle(service);
  assert.equal(service.state().jobs[0].status, 'done');
  const candidate = service.store.entries().find(e => e.layer === 'L1')!;
  assert.equal(candidate.status, 'candidate'); assert.equal(service.state().counts.L3, 0);
  service.action({ action: 'confirm', id: candidate.id, revision: candidate.revision }); assert.equal(service.state().counts.L3, 1);
  const unchanged = input(mov); service.capture({ ...unchanged, projectName: '原样导入', origin: unchanged.final }); await idle(service);
  const subtitle = input(mov); subtitle.final.cards[0].kind = 'caption-track';
  service.capture({ ...subtitle, projectName: '自动字幕层' }); await idle(service);
  assert.equal(model.calls(), 1);
});

test('学习列表中任何证据无效，整批候选都不保存', async t => {
  const { service, root } = fixture(t);
  const model = await mock(t, body => {
    const id = (body.new_cases as { case_id: string }[])[0].case_id;
    return { rule_proposals: [proposal(id), { ...proposal('fake-case'), expression: '伪造偏好' }] };
  });
  configure(service, model.baseUrl);
  const mov = path.join(root, 'exports/test.mov'); fs.writeFileSync(mov, 'test');
  service.capture(input(mov)); await idle(service);
  assert.equal(service.state().jobs[0].status, 'failed'); assert.equal(service.state().counts.L1, 0);
  assert.match(service.state().jobs[0].error!, /不存在的证据/);
});

test('等待配置的学习任务重启后恢复；不存在的模板不能通过聊天写入', async t => {
  const { service, root, close } = fixture(t);
  const mov = path.join(root, 'exports/test.mov'); fs.writeFileSync(mov, 'test');
  service.capture(input(mov)); close();
  const reopened = new MemoryService(root);
  t.after(() => reopened.close());
  const model = await mock(t, body => Array.isArray(body.new_cases)
    ? { rule_proposals: [proposal((body.new_cases as { case_id: string }[])[0].case_id)] }
    : { intent: 'create_rule', explicit_request: true, source_quote: '记住这个模板', rule: { ...rule, preferred_template_ids: ['invented-template'] } });
  assert.equal(reopened.state().jobs[0].status, 'waiting_config');
  configure(reopened, model.baseUrl); await idle(reopened);
  assert.equal(reopened.state().jobs[0].status, 'done'); assert.equal(reopened.state().counts.L1, 1);
  await assert.rejects(reopened.chat({ message: '记住这个模板', requestId: 'invalid-template', catalog: [{ id: 'list', name: '列表', description: '并列', tags: [] }] }), /不存在的模板/);
  assert.equal(reopened.state().counts.L1, 1); assert.equal(reopened.state().counts.L3, 0);
});

test('工作流自动选卡、自动返工及本期换模板审批只存案例，不猜用户偏好', async t => {
  const { service, root } = fixture(t);
  const model = await mock(t, () => assert.fail('自动修改不应调用偏好提炼模型'));
  configure(service, model.baseUrl);
  const mov = path.join(root, 'exports/workflow.mov'); fs.writeFileSync(mov, 'fixture');
  const event = { id: 'decision:1', cardId: 'card:1', actor: 'agent', origin: 'agent_repair', changedFields: ['kind'], scope: 'project', baseRevision: 1, resultRevision: 2, approvalId: 'approval:1', issueIds: ['issue:1'], createdAt: new Date().toISOString() };
  const captured = service.capture({ ...input(mov), runId: 'run:1', projectRevision: 2, decisionEvents: [event] });
  await idle(service);
  assert.equal(service.state().counts.L1, 0);
  assert.equal(service.state().jobs[0].status, 'done');
  assert.equal(model.calls(), 0);
  assert.equal(service.store.get(captured.caseId)?.data.runId, 'run:1');
  assert.deepEqual(service.store.get(captured.caseId)?.data.decisionEvents, [event]);
  service.capture({ ...input(mov), projectName: '来源缺失', runId: 'run:2', decisionEvents: [] });
  await idle(service);
  assert.equal(model.calls(), 0); assert.equal(service.state().counts.L1, 0);
});

test('工作流的真实人工参数修改可提炼候选，但不会学到 AI 所选模板', async t => {
  const { service, root } = fixture(t);
  const model = await mock(t, body => {
    const cases = body.new_cases as { case_id: string; user_changed_fields: string[]; decision_event_ids: string[] }[];
    assert.deepEqual(cases[0].user_changed_fields, ['params.text']);
    assert.deepEqual(cases[0].decision_event_ids, ['manual:1']);
    return { rule_proposals: [proposal(cases[0].case_id)] };
  });
  configure(service, model.baseUrl);
  const mov = path.join(root, 'exports/manual.mov'); fs.writeFileSync(mov, 'fixture');
  const data = input(mov);
  const before = { ...data.final.cards[0], params: { text: 'AI 初稿标题' } };
  const event = { id: 'manual:1', cardId: 'card:1', actor: 'user', origin: 'user_manual', changedFields: ['params.text'], scope: 'project', before, after: data.final.cards[0] };
  service.capture({ ...data, runId: 'run:manual', origin: { cards: [before] }, decisionEvents: [event] });
  await idle(service);
  const candidate = service.store.entries().find(e => e.layer === 'L1')!;
  assert.equal(candidate.status, 'candidate'); assert.deepEqual(candidate.data.preferred_template_ids, []);
  assert.equal(service.state().counts.L3, 0);
});

test('后续自动修改覆盖人工选择时，不把终稿视作人工偏好；来源验证失败不保存', async t => {
  const { service, root } = fixture(t);
  const model = await mock(t, () => assert.fail('覆盖后的 AI 结果不应提炼人工偏好'));
  configure(service, model.baseUrl);
  const mov = path.join(root, 'exports/overridden.mov'); fs.writeFileSync(mov, 'fixture');
  const data = input(mov);
  const before = { ...data.final.cards[0], params: { text: '原始标题' } };
  service.capture({ ...data, runId: 'run:overridden', origin: { cards: [before] }, decisionEvents: [
    { id: 'manual:1', cardId: 'card:1', actor: 'user', origin: 'user_manual', changedFields: ['params.text'], scope: 'project' },
    { id: 'auto:1', cardId: 'card:1', actor: 'agent', origin: 'agent_repair', changedFields: ['params'], scope: 'project' },
  ] });
  await idle(service); assert.equal(model.calls(), 0);
  const count = service.state().counts.L0;
  assert.throws(() => service.capture({ ...data, runId: 'broken', decisionEvents: [{ id: 'bad' }] }), /来源记录/);
  assert.equal(service.state().counts.L0, count);
});
