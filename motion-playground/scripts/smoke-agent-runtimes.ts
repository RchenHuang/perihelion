// oxlint-disable no-control-regex -- ANSI decoding for the CLI smoke test.
import fs from 'node:fs';
import path from 'node:path';
import { AgentManager } from '../server/agent-manager.js';
const root = path.resolve(process.argv[2] ?? '../runtime-smoke-data');
const manager = new AgentManager(root, { timeoutMs: 180000 });
const runtime = process.argv[3] === 'codex' ? 'codex' : 'pi';
manager.ensureGroup('smoke-' + runtime, '真实 CLI 冒烟');
const id = 'smoke-' + runtime + '--writer';
manager.configure(id, { runtime, model: '', provider: '' });
let trustedTestWorkspace = false;
manager.on('terminal', event => {
  const text = event.data.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  fs.writeFileSync(path.join(root, runtime + '-terminal.txt'), manager.backlog(id).data);
  const visible = manager.backlog(id).data.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\s/g, '');
  // The smoke directory contains only our generated test files. Product sessions still ask the user.
  if(runtime === 'codex' && !trustedTestWorkspace && /Trustthisfolder\?/.test(visible)) { trustedTestWorkspace = true; setTimeout(() => manager.write(id, '\r'), 100); }
  // Only report known blockers, not arbitrary terminal contents or credentials.
  if (/trust this|Do you trust|No API key|not logged|sign in|需要登录/i.test(text)) console.log('CLI_NOTICE: login or workspace confirmation may be needed');
});
try {
  const result = await manager.executeJson('这是桥接连通性测试，只输出 {"ok":true,"message":"CLI桥接成功"}，不访问网络，不修改其他文件。', { test: '真实终端任务交接' }, { agent: { groupId: 'smoke-' + runtime, role: 'writer', purpose: '连通性测试' } });
  if (result.ok !== true) throw new Error('CLI未返回预期结果');
  fs.writeFileSync(path.join(root, runtime + '-result.json'), JSON.stringify({ runtime, result, tasks: manager.state().tasks, pid: manager.state().sessions.find(session => session.id === id)?.pid }, null, 2));
  console.log(JSON.stringify({ runtime, result, tasks: manager.state().tasks.length, passed: true }));
} catch (error) { fs.writeFileSync(path.join(root, runtime + '-terminal.txt'), manager.backlog(id).data); console.log(JSON.stringify({ runtime, error: error instanceof Error ? error.message : String(error) })); process.exitCode = 1; }
finally { manager.close(); }
