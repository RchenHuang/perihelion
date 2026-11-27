import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IPty } from 'node-pty';
import { AgentManager } from './agent-manager.js';
import { codexProxyArgs } from './codex-chat.js';

function fixture(t: { after(fn: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-agent-test-'));
  const writes: string[] = [], commands: { file: string; args: string[] }[] = [];
  let data: ((text: string) => void) | undefined;
  const manager = new AgentManager(dir, { timeoutMs: 3000, executables: { pi: '/bin/echo', codex: '/bin/echo' }, spawn: (file, args) => {
    commands.push({ file, args });
    const proc = { pid: 99999999, write: (text: string) => writes.push(text), resize: () => {}, kill: () => {}, onData: (fn: (text: string) => void) => { data = fn; }, onExit: () => {} } as unknown as IPty;
    setTimeout(() => data?.('CLI_READY\r\n'), 1); return proc;
  } });
  t.after(() => { manager.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const submit = (change: Record<string, unknown> = {}) => {
    const task = manager.state().tasks.at(-1)!;
    const cwd = manager.state().sessions.find(s => s.groupId === task.groupId && s.role === task.role)!.cwd;
    fs.writeFileSync(path.join(cwd, 'outbox', task.id + '.json'), JSON.stringify({ taskId: task.id, runId: task.groupId, role: task.role, inputHash: task.inputHash, result: { ok: true }, ...change }));
  };
  return { dir, manager, commands, writes, submit };
}

test('四个独立目录与后端配置，默认团队只影响新制作', t => {
  const { manager } = fixture(t);
  manager.configure('studio--reviewer', { runtime: 'codex', model: 'selected-model', provider: '' });
  manager.ensureGroup('video-1', '第一条');
  const sessions = manager.state().sessions.filter(s => s.groupId === 'video-1');
  assert.equal(sessions.length, 4); assert.equal(new Set(sessions.map(s => s.cwd)).size, 4);
  assert.equal(sessions.find(s => s.role === 'reviewer')!.config.runtime, 'codex');
  assert.equal(sessions.find(s => s.role === 'writer')!.config.runtime, 'pi');
  manager.configure('studio--reviewer', { runtime: 'pi', model: '', provider: '' });
  assert.equal(manager.state().sessions.find(s => s.id === 'video-1--reviewer')!.config.runtime, 'codex');
  assert.throws(() => manager.ensureGroup('../escape'), /标识无效/);
});

test('真实 CLI 参数保留上下文与沙盒，模型名不经过 shell 拼接', t => {
  const { manager, commands } = fixture(t);
  manager.configure('studio--writer', { runtime: 'codex', model: 'model;echo surprise', provider: '' });
  manager.start('studio--writer');
  assert.equal(commands[0].file, '/bin/echo');
  assert.equal(commands[0].args[commands[0].args.indexOf('--model') + 1], 'model;echo surprise');
  assert.ok(commands[0].args.includes('workspace-write'));
  for (const argument of codexProxyArgs()) assert.ok(commands[0].args.includes(argument));
  assert.ok(!commands[0].args.includes('--dangerously-bypass-approvals-and-sandbox'));
  assert.throws(() => manager.configure('studio--writer', { runtime: 'pi' }), /先停止/);
});

test('文稿Pi恢复默认工具与扩展，状态扩展不再拦截网页仓库和外部文件读取', async t => {
  const { manager, commands } = fixture(t);
  manager.ensureTeam('studio-capabilities', '正常Pi能力', { writer: { runtime: 'pi', model: '', provider: '' } });
  manager.start('studio-capabilities--writer');
  const session = manager.state().sessions.find(s => s.id === 'studio-capabilities--writer')!;
  const args = commands.at(-1)!.args;
  for (const disabled of ['--tools', '--no-extensions', '--no-mcp', '--no-skills', '--no-prompt-templates']) assert.ok(!args.includes(disabled), disabled);
  assert.equal(args[args.indexOf('--session') + 1], path.join(session.cwd, 'pi-session.jsonl'));
  assert.ok(args.includes('--no-context-files'));
  const extensionPath = args[args.indexOf('-e') + 1];
  const hooks = new Map<string, unknown>();
  const extension = await import(pathToFileURL(extensionPath).href);
  extension.default({ on: (name: string, handler: unknown) => hooks.set(name, handler) });
  assert.deepEqual([...hooks.keys()], ['session_start', 'agent_start', 'agent_settled', 'session_shutdown']);
  assert.equal(hooks.has('tool_call'), false);
  manager.start('studio--writer');
  const legacyArgs = commands.at(-1)!.args;
  for (const retained of ['--no-extensions', '--no-skills', '--no-prompt-templates']) assert.ok(legacyArgs.includes(retained), retained);
  manager.openLogin('pi');
  const loginArgs = commands.at(-1)!.args;
  for (const retained of ['--no-extensions', '--no-skills', '--no-prompt-templates']) assert.ok(loginArgs.includes(retained), retained);
});

test('任务以当前角色、输入摘要和独立图片交接，终端文字不能认定成功', async t => {
  const { manager, submit } = fixture(t);
  const pending = manager.executeJson('只返回JSON', { cue: '四项功能' }, { agent: { groupId: 'video-2', role: 'reviewer' }, images: ['data:image/png;base64,aGVsbG8='] });
  assert.equal(manager.state().tasks.at(-1)!.status, 'running');
  const session = manager.state().sessions.find(s => s.id === 'video-2--reviewer')!;
  const file = path.join(session.cwd, 'inbox', manager.state().tasks.at(-1)!.id + '.json');
  const input = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(input.role, 'reviewer'); assert.equal(input.images.length, 1); assert.ok(fs.existsSync(input.images[0]));
  submit(); assert.deepEqual(await pending, { ok: true });
  assert.equal(manager.state().tasks.at(-1)!.status, 'completed');
});

test('旧任务或其他角色的交付不会被应用', async t => {
  const { manager, submit } = fixture(t);
  const pending = manager.executeJson('只返回JSON', {}, { agent: { groupId: 'video-3', role: 'storyboard' } });
  submit({ role: 'writer' });
  await assert.rejects(pending, /角色或输入版本不一致/);
  assert.equal(manager.state().tasks.at(-1)!.status, 'failed');
});

test('停止、取消信号与 Ctrl+C 结束待交付任务，进度可恢复', async t => {
  const { manager } = fixture(t);
  for (const method of ['stop', 'signal', 'key']) {
    const signal = new AbortController();
    const pending = manager.executeJson('只返回JSON', { method }, { agent: { groupId: 'video-' + method, role: 'writer' }, signal: signal.signal });
    const rejection = assert.rejects(pending, { name: 'AbortError' });
    if (method === 'stop') manager.stop('video-' + method + '--writer');
    else if (method === 'signal') signal.abort();
    else manager.write('video-' + method + '--writer', '\x03');
    await rejection;
    assert.equal(manager.state().tasks.at(-1)!.status, 'cancelled');
  }
});

test('进程在线时新任务通过终端投递；服务重启保留会话与交付账本', async t => {
  const { manager, submit, writes, dir } = fixture(t);
  manager.ensureGroup('video-4'); manager.start('video-4--writer');
  const pending = manager.executeJson('只返回JSON', {}, { agent: { groupId: 'video-4', role: 'writer' } });
  await new Promise(resolve => setTimeout(resolve, 900));
  assert.ok(writes.some(s => s.startsWith('\x1b[200~'))); assert.ok(writes.includes('\r'));
  submit(); await pending; manager.close();
  const reopened = new AgentManager(dir); t.after(() => reopened.close());
  assert.equal(reopened.state().tasks.at(-1)!.status, 'completed');
  assert.equal(reopened.state().sessions.find(s => s.id === 'video-4--writer')!.pid, undefined);
  assert.equal(reopened.state().sessions.find(s => s.id === 'video-4--writer')!.resumeAvailable, true);
});

test('终端先连接后启动进程时，保留页面尺寸并传给真实 PTY', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-agent-size-'));
  let size: { cols?: number; rows?: number } = {};
  const manager = new AgentManager(dir, { executables: { pi: '/bin/echo' }, spawn: (_file, _args, options) => { size = options; return { pid: 99999999, onData: () => {}, onExit: () => {}, kill: () => {} } as unknown as IPty; } });
  t.after(() => { manager.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  manager.resize('studio--writer', 52, 23); manager.start('studio--writer');
  assert.equal(size.cols, 52); assert.equal(size.rows, 23);
  assert.throws(() => manager.resize('studio--writer', 0, 0), /尺寸无效/);
});

test('登录终端独立于正在执行的制作角色，使用真实 CLI 登录命令', async t => {
  const { manager, commands, writes } = fixture(t);
  const pending = manager.executeJson('JSON任务', {}, { agent: { groupId: 'video-login', role: 'writer' } });
  const rejection = assert.rejects(pending, { name: 'AbortError' });
  const taskId = manager.state().sessions.find(s => s.id === 'video-login--writer')!.activeTaskId;
  manager.openLogin('codex', 'device');
  assert.deepEqual(commands.at(-1)!.args, [...codexProxyArgs(), 'login', '--device-auth']);
  assert.equal(manager.state().sessions.find(s => s.id === 'video-login--writer')!.activeTaskId, taskId);
  manager.openLogin('pi', 'browser', 'deepseek');
  const session = manager.state().sessions.find(s => s.id === 'login--pi')!;
  fs.writeFileSync(path.join(session.cwd, 'status.json'), JSON.stringify({ status: 'online' }));
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.ok(writes.includes('/login deepseek\r'));
  assert.throws(() => manager.openLogin('pi', 'browser', 'p\ncommand'), /服务商标识/);
  manager.stop('video-login--writer'); await rejection;
});

test('空闲角色可选择新模型并重启，保留同一后端的会话', t => {
  const { manager, commands } = fixture(t);
  manager.start('studio--writer');
  assert.throws(() => manager.applyConfiguration('studio--writer', { runtime: 'pi', model: 'bad\nmodel' }), /配置无效/);
  assert.equal(commands.length, 1);
  manager.applyConfiguration('studio--writer', { runtime: 'pi', provider: 'deepseek', model: 'new-model' });
  const session = manager.state().sessions.find(s => s.id === 'studio--writer')!;
  assert.equal(session.generation, 2); assert.equal(session.resumeAvailable, true);
  assert.equal(commands.at(-1)!.args[commands.at(-1)!.args.indexOf('--model') + 1], 'new-model');
});

test('制作任务执行中拒绝改模型，保留原进程和当前交付', async t => {
  const { manager } = fixture(t);
  const pending = manager.executeJson('JSON任务', {}, { agent: { groupId: 'video-config', role: 'writer' } });
  const rejection = assert.rejects(pending, { name: 'AbortError' });
  assert.throws(() => manager.applyConfiguration('video-config--writer', { runtime: 'codex', model: '' }), /正在执行制作任务/);
  assert.equal(manager.state().tasks.at(-1)!.status, 'running');
  manager.stop('video-config--writer'); await rejection;
});

for (const name of ['AGENTS.md', 'pi-status.mjs']) {
  test(`拒绝子角色将 ${name} 链接到宿主文件，启动不能覆盖外部内容`, t => {
    const { manager, dir, commands } = fixture(t);
    manager.start('studio--writer'); manager.stop('studio--writer');
    const cwd = manager.state().sessions.find(session => session.id === 'studio--writer')!.cwd;
    const target = path.join(dir, 'host-owned.txt'); fs.writeFileSync(target, 'HOST ORIGINAL');
    fs.rmSync(path.join(cwd, name)); fs.symlinkSync(target, path.join(cwd, name));
    assert.throws(() => manager.start('studio--writer'), /控制文件不能替换/);
    assert.equal(fs.readFileSync(target, 'utf8'), 'HOST ORIGINAL');
    assert.equal(commands.length, 1);
    assert.ok(!fs.readdirSync(cwd).some(file => file.endsWith('.tmp')));
  });
}

test('重建角色控制文件通过替换文件断开硬链接，保留宿主 inode 内容', t => {
  const { manager, dir } = fixture(t);
  manager.start('studio--writer'); manager.stop('studio--writer');
  const cwd = manager.state().sessions.find(session => session.id === 'studio--writer')!.cwd;
  const targets = ['AGENTS.md', 'pi-status.mjs'].map(name => {
    const target = path.join(dir, 'host-' + name); fs.writeFileSync(target, 'HOST ORIGINAL');
    fs.rmSync(path.join(cwd, name)); fs.linkSync(target, path.join(cwd, name));
    return { target, file: path.join(cwd, name) };
  });
  manager.start('studio--writer');
  for (const { target, file } of targets) {
    assert.equal(fs.readFileSync(target, 'utf8'), 'HOST ORIGINAL');
    assert.notEqual(fs.readFileSync(file, 'utf8'), 'HOST ORIGINAL');
    assert.notEqual(fs.statSync(target).ino, fs.statSync(file).ino);
  }
});

test('fresh 自动交付结束后停止 CLI，保留输出、会话与已验收结果', async t => {
  const { manager, submit } = fixture(t);
  const pending = manager.executeJson('自动任务', {}, { agent: { groupId: 'studio-fresh', role: 'writer', fresh: true } });
  await new Promise(resolve => setTimeout(resolve, 5));
  const before = manager.backlog('studio-fresh--writer').data;
  submit(); assert.deepEqual(await pending, { ok: true });
  const session = manager.state().sessions.find(session => session.id === 'studio-fresh--writer')!;
  assert.equal(session.status, 'stopped'); assert.equal(session.pid, undefined);
  assert.equal(session.resumeAvailable, true);
  assert.equal(manager.state().tasks.at(-1)!.status, 'completed');
  assert.ok(before.includes('CLI_READY'));
  assert.ok(manager.backlog(session.id).data.includes(before));
});

test('fresh 交付校验失败也停止 CLI，legacy 自动交付继续保留在线会话', async t => {
  const fresh = fixture(t);
  const rejected = fresh.manager.executeJson('自动任务', {}, { agent: { groupId: 'studio-fresh-failed', role: 'writer', fresh: true } });
  fresh.submit({ role: 'reviewer' });
  await assert.rejects(rejected, /角色或输入版本不一致/);
  assert.equal(fresh.manager.state().sessions.find(session => session.id === 'studio-fresh-failed--writer')!.pid, undefined);
  const legacy = fixture(t);
  const accepted = legacy.manager.executeJson('持续会话任务', {}, { agent: { groupId: 'legacy-live', role: 'writer' } });
  legacy.submit(); await accepted;
  const session = legacy.manager.state().sessions.find(session => session.id === 'legacy-live--writer')!;
  assert.equal(session.status, 'online'); assert.equal(session.pid, 99999999);
});

test('图标Codex按需继承现有模型，用只读自动交付通道，不启动交互终端', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-icon-agent-'));
  let closed = false;
  const manager = new AgentManager(dir, { executables: { codex: '/bin/echo' }, iconClientFactory: options => {
    assert.equal(options.model, 'configured-model');
    assert.equal(options.instructions, '绘制图标，只返回JSON');
    return { turn: async (input, tools) => { assert.deepEqual(JSON.parse(input), { concept: '植物' }); assert.deepEqual(tools, []); options.onText?.('{"icons":[]}', '{"icons":[]}'); return { threadId: 'icon-thread', text: '{"icons":[]}' }; }, close() { closed = true; } };
  } });
  t.after(() => { manager.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  manager.ensureTeam('icon-team', '图标团队', { storyboard: { runtime: 'codex', model: 'configured-model', provider: '' } });
  const result = await manager.executeJson('绘制图标，只返回JSON', { concept: '植物' }, { agent: { groupId: 'icon-team', role: 'icon' } });
  assert.deepEqual(result, { icons: [] }); assert.equal(closed, true);
  const state = manager.state(), session = state.sessions.find(s => s.id === 'icon-team--icon')!;
  assert.equal(session.status, 'stopped'); assert.equal(session.pid, undefined); assert.equal(state.tasks.at(-1)?.status, 'completed');
  assert.equal(manager.backlog(session.id).data, '{"icons":[]}');
  const handoff = JSON.parse(fs.readFileSync(path.join(session.cwd, 'outbox', state.tasks.at(-1)!.id + '.json'), 'utf8'));
  assert.equal(handoff.role, 'icon'); assert.equal(handoff.inputHash, state.tasks.at(-1)!.inputHash);
});

test('停止或关闭图标自动交付通道后，迟到结果不写入outbox', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-icon-stop-')); let resolve!: (value: {threadId:string;text:string}) => void;
  const manager = new AgentManager(dir, { executables: { codex: '/bin/echo' }, iconClientFactory: () => ({ turn: () => new Promise(done => { resolve = done; }), close() {} }) });
  t.after(() => { manager.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  manager.ensureTeam('icon-stop', '图标团队', { icon: { runtime: 'codex', model: '', provider: '' } });
  const pending = manager.executeJson('只返回JSON', {}, { agent: { groupId: 'icon-stop', role: 'icon' } });
  manager.stop('icon-stop--icon'); resolve({ threadId: 'late', text: '{"icons":[]}' });
  await assert.rejects(pending, /已停止/);
  const state = manager.state(), session = state.sessions.find(s => s.id === 'icon-stop--icon')!;
  assert.equal(state.tasks.at(-1)?.status, 'cancelled');
  assert.deepEqual(fs.readdirSync(path.join(session.cwd, 'outbox')), []);
});
