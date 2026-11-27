import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { CodexChatClient, codexProxyArgs } from './codex-chat.js';
import type { CodexChatOptions, DynamicToolSpec } from './codex-chat.js';

const tools: DynamicToolSpec[] = [{ name: 'overlay_status', description: 'Read workflow status', inputSchema: { type: 'object', properties: {}, additionalProperties: false } }];
test('macOS进程级系统代理兼容尊重显式代理，不修改环境或其他平台', () => {
  const env = { PATH: '/usr/bin' };
  assert.deepEqual(codexProxyArgs(env, 'darwin'), ['-c', 'features.respect_system_proxy=true']);
  assert.deepEqual(env, { PATH: '/usr/bin' });
  assert.deepEqual(codexProxyArgs(env, 'linux'), []);
  for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) assert.deepEqual(codexProxyArgs({ [key]: 'http://configured.example:8000' }, 'darwin'), []);
});
function fixture(t: { after(fn: () => void): void }, scenario = 'normal', overrides: Partial<CodexChatOptions> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-chat-'));
  const script = path.join(root, 'fake-server.cjs'), transcript = path.join(root, 'requests.jsonl');
  fs.writeFileSync(script, `
const fs=require('fs'),readline=require('readline');
const scenario=process.argv[2],capture=process.argv[3];let turn=0,answers=0;
const send=value=>process.stdout.write(JSON.stringify(value)+'\\n');
const notify=(method,params)=>send({method,params});
const done=(status='completed',extra={})=>notify('turn/completed',{threadId:'thread-1',turn:{id:'turn-'+turn,status,items:[],...extra}});
const request=(id,method,params)=>send({id,method,params:{threadId:'thread-1',turnId:'turn-'+turn,...params}});
readline.createInterface({input:process.stdin}).on('line',line=>{
const m=JSON.parse(line);fs.appendFileSync(capture,JSON.stringify(m)+'\\n');
if(m.method==='initialize'){
 if(scenario==='init-timeout')return;
 if(scenario==='init-error'){send({id:m.id,error:{code:-1,message:'fixture init rejected'}});return;}
 send({id:m.id,result:{userAgent:'fixture'}});return;
}
if(m.method==='thread/start'||m.method==='thread/resume'){send({id:m.id,result:{thread:{id:'thread-1'}}});return;}
if(m.method==='turn/start'){
 turn++; if(scenario==='exit'){process.exit(2);return;}
 if(scenario==='request-timeout')return;
 send({id:m.id,result:{turn:{id:'turn-'+turn,status:'inProgress',items:[]}}});
 notify('turn/started',{threadId:'thread-1',turn:{id:'turn-'+turn,status:'inProgress',items:[]}});
 if(scenario==='hang')return;
 if(scenario==='failed'){done('failed',{error:{message:'fixture model failed'}});return;}
 if(scenario==='interrupted'){done('interrupted');return;}
 if(scenario==='tools'){
 request('unknown','item/tool/call',{tool:'shell',arguments:{},callId:'unknown'});
 request('call-1','item/tool/call',{tool:'overlay_status',arguments:{read:true},callId:'shared'});
 request('call-2','item/tool/call',{tool:'overlay_status',arguments:{read:true},callId:'shared'});return;
 }
 if(scenario==='approval'){
 request('command','item/commandExecution/requestApproval',{command:'touch forbidden'});
 request('file','item/fileChange/requestApproval',{itemId:'patch'});
 request('permission','item/permissions/requestApproval',{permissions:{network:{enabled:true}}});return;
 }
 if(scenario==='legacy-approval'){
 request('legacy-command','execCommandApproval',{command:['touch','forbidden']});
 request('legacy-patch','applyPatchApproval',{callId:'patch'});return;
 }
 if(scenario==='early'){
 // turn/start responses and notifications can arrive in either order.
 }
 notify('item/agentMessage/delta',{threadId:'other-thread',turnId:'turn-'+turn,itemId:'bad',delta:'IGNORE'});
 notify('item/agentMessage/delta',{threadId:'thread-1',turnId:'turn-'+turn,itemId:'message',delta:'你'});
 notify('item/agentMessage/delta',{threadId:'thread-1',turnId:'turn-'+turn,itemId:'message',delta:'好'});
 notify('item/completed',{threadId:'thread-1',turnId:'turn-'+turn,item:{type:'agentMessage',id:'message',text:'你好！'}});
 done();return;
}
if(m.method==='turn/interrupt'){send({id:m.id,result:{}});setTimeout(()=>done('interrupted'),10);return;}
if(!m.method&&m.id){answers++;if(scenario==='tools'&&answers===3||scenario==='approval'&&answers===3||scenario==='legacy-approval'&&answers===2)done();}
});
`);
  let invocation: { args: string[]; env: NodeJS.ProcessEnv } | undefined;
  const client = new CodexChatClient({ cwd: root, requestTimeoutMs: 2000, turnTimeoutMs: 4000,
    spawn: (_file, args, options) => {
      invocation = { args, env: options.env };
      return spawn(process.execPath, [script, scenario, transcript], options);
    }, ...overrides });
  t.after(() => { client.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const messages = () => fs.existsSync(transcript) ? fs.readFileSync(transcript, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
  return { client, messages, invocation: () => invocation };
}

test('初始化实验协议，在 thread/start 注册工具，流式文本与最终文本正确去重', async t => {
  const updates: string[] = [];
  const { client, messages, invocation } = fixture(t, 'normal', { onText: text => updates.push(text) });
  const result = await client.turn('你好', tools, async () => null);
  assert.equal(result.threadId, 'thread-1'); assert.equal(result.text, '你好！');
  assert.deepEqual(updates, ['你', '你好', '你好！']);
  const requests = messages();
  assert.equal(requests[0].method, 'initialize');
  assert.equal(requests[0].params.capabilities.experimentalApi, true);
  assert.equal(requests[1].method, 'initialized');
  const start = requests.find(message => message.method === 'thread/start');
  assert.deepEqual(start.params.dynamicTools, [{ ...tools[0], type: 'function' }]);
  assert.equal(start.params.sandbox, 'read-only');
  assert.equal(start.params.approvalPolicy, 'on-request');
  assert.equal(start.params.approvalsReviewer, 'user');
  assert.equal(start.params.config['features.shell_tool'], false);
  assert.equal(start.params.config['features.code_mode_host'], true);
  assert.equal(start.params.config['features.code_mode'], false);
  assert.equal(start.params.config['features.unified_exec'], false);
  assert.deepEqual(start.params.config.mcp_servers, {});
  assert.ok(invocation()!.args.includes('features.apps=false'));
  assert.ok(invocation()!.args.includes('features.code_mode_host=true'));
  assert.ok(!invocation()!.args.includes('features.code_mode_host=false'));
  for (const argument of codexProxyArgs()) assert.ok(invocation()!.args.includes(argument));
  await client.turn('继续', tools, async () => null);
  assert.equal(messages().filter(message => message.method === 'thread/start').length, 1);
  assert.equal(messages().filter(message => message.method === 'turn/start').length, 2);
});

test('恢复已保存 thread，不发送本机协议不支持的 resume dynamicTools', async t => {
  const { client, messages } = fixture(t, 'normal', { threadId: 'thread-1' });
  await client.turn('继续', tools, async () => null);
  const resume = messages().find(message => message.method === 'thread/resume');
  assert.equal(resume.params.threadId, 'thread-1'); assert.equal(resume.params.excludeTurns, true);
  assert.equal(resume.params.dynamicTools, undefined);
  await assert.rejects(client.turn('更换工具', [], async () => null), /更换工具需要新建会话/);
});

test('受控工具白名单拒绝越权工具，重复 callId 只执行一次并保留图像结果', async t => {
  const { client, messages } = fixture(t, 'tools');
  let calls = 0;
  await client.turn('检查', tools, async (name, args, signal) => {
    calls++; assert.equal(name, 'overlay_status'); assert.deepEqual(args, { read: true }); assert.equal(signal?.aborted, false);
    return { success: true, contentItems: [{ type: 'inputImage', imageUrl: 'data:image/png;base64,fixture' }] };
  });
  assert.equal(calls, 1);
  const responses = messages().filter(message => !message.method && message.id);
  assert.equal(responses.find(message => message.id === 'unknown').result.success, false);
  assert.equal(responses.find(message => message.id === 'call-1').result.contentItems[0].type, 'inputImage');
  assert.deepEqual(responses.find(message => message.id === 'call-1').result, responses.find(message => message.id === 'call-2').result);
});

test('没有人工审批 handler 时命令、文件及提权请求一律拒绝', async t => {
  const { client, messages } = fixture(t, 'approval');
  await client.turn('检查', tools, async () => null);
  const responses = messages().filter(message => !message.method && message.id);
  assert.equal(responses.find(message => message.id === 'command').result.decision, 'decline');
  assert.equal(responses.find(message => message.id === 'file').result.decision, 'decline');
  assert.deepEqual(responses.find(message => message.id === 'permission').result.permissions, {});
});

test('只有显式审批回调能批准命令及文件，不能扩大整个会话权限', async t => {
  const seen: string[] = [];
  const { client, messages } = fixture(t, 'approval', { onApproval: async request => { seen.push(request.method); return request.method.includes('commandExecution') ? 'accept' : 'decline'; } });
  await client.turn('检查', tools, async () => null);
  assert.equal(seen.length, 2);
  const responses = messages().filter(message => !message.method && message.id);
  assert.equal(responses.find(message => message.id === 'command').result.decision, 'accept');
  assert.equal(responses.find(message => message.id === 'file').result.decision, 'decline');
});

test('旧版审批拒绝使用本机 ReviewDecision 对象结构', async t => {
  const { client, messages } = fixture(t, 'legacy-approval');
  await client.turn('检查', tools, async () => null);
  for (const message of messages().filter(message => !message.method && message.id)) assert.equal(typeof message.result.decision.denied.rejection, 'string');
});

for (const [scenario, pattern] of [['failed', /fixture model failed/], ['interrupted', /已取消/], ['exit', /服务已退出/], ['init-error', /fixture init rejected/], ['init-timeout', /请求超时/], ['request-timeout', /请求超时/]] as const) {
  test(`${scenario} 会拒绝等待中的 turn，避免误报成功`, async t => {
    const { client } = fixture(t, scenario, { requestTimeoutMs: 250 });
    await assert.rejects(client.turn('检查', tools, async () => null), pattern);
  });
}

test('AbortSignal 等待取消确认且拒绝并发 turn，后续轮次不继承旧结果', async t => {
  const controller = new AbortController();
  let active!: () => void;
  const started = new Promise<void>(resolve => { active = resolve; });
  const { client, messages } = fixture(t, 'hang', { onEvent: method => { if (method === 'turn/started') active(); } });
  const result = client.turn('检查', tools, async () => null, controller.signal);
  await started;
  await assert.rejects(client.turn('同时调用', tools, async () => null), /上一条消息/);
  controller.abort();
  await assert.rejects(result, /已取消/);
  assert.ok(messages().some(message => message.method === 'turn/interrupt'));
});

test('关闭和轮次超时会结束等待者并中止业务工具信号', async t => {
  const timeout = fixture(t, 'hang', { turnTimeoutMs: 300 });
  await assert.rejects(timeout.client.turn('检查', tools, async () => null), /对话超时/);
  const closing = fixture(t, 'hang');
  const pending = closing.client.turn('检查', tools, async () => null);
  closing.client.close();
  await assert.rejects(pending, /已关闭/);
});

test('子进程不继承父 Codex 会话路由，但保留管理、安全和强制配置', async t => {
  const old = process.env.CODEX_THREAD_ID;
  process.env.CODEX_THREAD_ID = 'parent-secret-thread';
  t.after(() => { if (old === undefined) delete process.env.CODEX_THREAD_ID; else process.env.CODEX_THREAD_ID = old; });
  const keys = ['CODEX_MANAGED_TEST_POLICY', 'CODEX_SANDBOX_TEST_POLICY', 'CODEX_FORCE_TEST_POLICY'];
  for (const key of keys) {
    const original = process.env[key]; process.env[key] = 'preserve-policy';
    t.after(() => { if (original === undefined) delete process.env[key]; else process.env[key] = original; });
  }
  const { client, invocation } = fixture(t);
  await client.turn('检查', tools, async () => null);
  assert.equal(invocation()!.env.CODEX_THREAD_ID, undefined);
  assert.equal(invocation()!.env.PATH, process.env.PATH);
  for (const key of keys) assert.equal(invocation()!.env[key], 'preserve-policy');
});
