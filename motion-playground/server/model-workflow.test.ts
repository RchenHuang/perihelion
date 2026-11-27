import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Models } from './model.js';

function fixture(t: { after(fn: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-model-workflow-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const models = new Models(dir);
  const first = models.save({ name: '默认文本模型', provider: 'custom', baseUrl: 'https://first.invalid/v1', model: 'text-model', apiKey: 'fixture-first-key', makeActive: true }).activeProfileId;
  const second = models.save({ name: '审片模型', provider: 'custom', baseUrl: 'https://second.invalid/v1/chat/completions', model: 'vision-model', apiKey: 'fixture-second-key' }).profiles.find(p => p.id !== first)!.id;
  return { models, first, second };
}
function stubFetch(t: { after(fn: () => void): void }, fn: typeof fetch) {
  const original = globalThis.fetch;
  globalThis.fetch = fn;
  t.after(() => { globalThis.fetch = original; });
}
function answer(content: string) { return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { headers: { 'Content-Type': 'application/json' } }); }

test('工作流可指定模型配置，同时保留默认活动模型和凭据边界', async t => {
  const { models, first, second } = fixture(t);
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  stubFetch(t, async (url, init) => {
    const body = JSON.parse(String(init?.body));
    requests.push({ url: String(url), body });
    assert.equal(new Headers(init?.headers).get('Authorization'), body.model === 'vision-model' ? 'Bearer fixture-second-key' : 'Bearer fixture-first-key');
    return answer('连接成功');
  });
  assert.equal(models.ready(first), true);
  assert.equal(models.ready(second), true);
  assert.equal(models.ready('missing'), false);
  assert.equal(await models.complete('system', { task: '默认' }), '连接成功');
  assert.equal(await models.complete('system', { task: '审片' }, { profileId: second }), '连接成功');
  assert.equal(requests[0].url, 'https://first.invalid/v1/chat/completions');
  assert.equal(requests[1].url, 'https://second.invalid/v1/chat/completions');
  assert.equal(models.publicConfig().activeProfileId, first);
  assert.ok(!JSON.stringify(models.publicConfig()).includes('fixture-first-key'));
  assert.ok(!JSON.stringify(models.publicConfig()).includes('fixture-second-key'));
  await assert.rejects(models.complete('system', {}, { profileId: 'missing' }), /配置不存在/);
  assert.equal(requests.length, 2);
});

test('真实关键帧使用图片消息，文字调用保持兼容且拒绝远程图片', async t => {
  const { models, second } = fixture(t);
  const payloads: { messages: { content: unknown }[] }[] = [];
  stubFetch(t, async (_url, init) => { payloads.push(JSON.parse(String(init?.body))); return answer('```json\n{"issues":[]}\n```'); });
  const frame = 'data:image/png;base64,AQ==';
  assert.deepEqual(await models.json('审片', { frameTimes: [1.2] }, { profileId: second, images: [frame] }), { issues: [] });
  assert.deepEqual(payloads[0].messages[1].content, [{ type: 'text', text: '{"frameTimes":[1.2]}' }, { type: 'image_url', image_url: { url: frame } }]);
  await models.json('旧文本调用', { text: '口播' });
  assert.equal(typeof payloads[1].messages[1].content, 'string');
  await assert.rejects(models.complete('审片', {}, { images: ['https://invalid.test/frame.png'] }), /本地实际画面/);
  await assert.rejects(models.complete('审片', {}, { images: ['data:image/png;base64,'] }), /本地实际画面/);
  assert.equal(payloads.length, 2);
});

test('取消模型请求会中断进行中的调用，预取消不会发出请求', async t => {
  const { models } = fixture(t);
  const controller = new AbortController();
  let calls = 0;
  stubFetch(t, async (_url, init) => {
    calls++;
    return new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
  });
  const pending = models.complete('system', {}, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(models.complete('system', {}, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('接口和响应格式失败不输出凭据或原始响应内容', async t => {
  const { models } = fixture(t);
  stubFetch(t, async () => new Response('private response fixture-first-key', { status: 401 }));
  await assert.rejects(models.complete('system', {}), error => error instanceof Error && /401/.test(error.message) && !error.message.includes('fixture-first-key') && !error.message.includes('private response'));
  globalThis.fetch = async () => new Response('invalid response fixture-first-key');
  await assert.rejects(models.complete('system', {}), error => error instanceof Error && /无法读取/.test(error.message) && !error.message.includes('fixture-first-key'));
});

test('DeepSeek 的 JSON 调用使用结构化输出并为正文保留预算', async t => {
  const { models } = fixture(t);
  models.save({ name: 'DeepSeek', provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-v4-pro', apiKey: 'fixture-deepseek-key', makeActive: true });
  const requests: Record<string, unknown>[] = [];
  stubFetch(t, async (_url, init) => { requests.push(JSON.parse(String(init?.body))); return answer('{"segments":[]}'); });
  assert.deepEqual(await models.json('仅返回 JSON', {}), { segments: [] });
  assert.deepEqual(requests[0].response_format, { type: 'json_object' });
  assert.deepEqual(requests[0].thinking, { type: 'disabled' });
  assert.equal(requests[0].max_tokens, 16384);
  await models.complete('连接测试', {});
  assert.equal(requests[1].response_format, undefined);
  assert.equal(requests[1].thinking, undefined);
});

test('长度截断与空正文不会被当成完整结果或写入规则失败', async t => {
  const { models } = fixture(t);
  stubFetch(t, async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{"segments":[]}', reasoning_content: '很长的推理' } }] })));
  await assert.rejects(models.json('JSON', {}), /截断/);
  globalThis.fetch = async () => answer('  ');
  await assert.rejects(models.json('JSON', {}), /正文/);
  globalThis.fetch = async () => answer('{"segments":');
  await assert.rejects(models.json('JSON', {}), error => error instanceof Error && /格式不完整/.test(error.message) && !/写入规则/.test(error.message));
});
