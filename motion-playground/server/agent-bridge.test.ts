import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import { Models } from './model.js';
import { roleModelOptions } from './agent-bridge.js';
import { validAgentRequest } from './agent-plugin.js';
import type { WorkflowRun, WorkflowRole } from '../src/workflow/types.js';

test('四角色 CLI 路由与记忆 API 路由分开，CLI 不连接时明确失败', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-role-bridge-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const models = new Models(dir), calls: WorkflowRole[] = [];
  const run = { id: 'video-1', planRevision: 2, input: { agentMode: 'cli', profiles: {} } } as WorkflowRun;
  models.agentExecutor = async (_system, _input, options) => { calls.push(options.agent!.role); return { role: options.agent!.role }; };
  for (const role of ['writer', 'storyboard', 'reviewer', 'dispatcher'] as const) {
    const options = roleModelOptions(run, role, new AbortController().signal);
    assert.equal(options.agent!.revision, 2);
    assert.deepEqual(await models.json('任务', {}, options), { role });
  }
  assert.equal(calls.length, 4);
  await assert.rejects(models.json('记忆任务', {}), /模型设置/); assert.equal(calls.length, 4);
  models.agentExecutor = undefined;
  await assert.rejects(models.json('任务', {}, roleModelOptions(run, 'writer', new AbortController().signal)), /没有改用模型 API/);
});

test('终端网关拒绝跨站、远程地址及无 Origin 的 websocket', () => {
  const request = (headers: Record<string, string>, ip = '127.0.0.1') => ({ headers, socket: { remoteAddress: ip } }) as unknown as IncomingMessage;
  assert.equal(validAgentRequest(request({ host: '127.0.0.1:5196', origin: 'http://127.0.0.1:5196' }), true), true);
  assert.equal(validAgentRequest(request({ host: '127.0.0.1:5196', origin: 'http://evil.example' }), true), false);
  assert.equal(validAgentRequest(request({ host: '127.0.0.1:5196' }), true), false);
  assert.equal(validAgentRequest(request({ host: 'evil.example' })), false);
  assert.equal(validAgentRequest(request({ host: '127.0.0.1:5196' }, '10.0.0.2')), false);
});
