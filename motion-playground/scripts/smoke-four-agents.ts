import fs from 'node:fs';
import path from 'node:path';
import { AgentManager } from '../server/agent-manager.js';
const root = path.resolve('../four-agent-smoke');
const manager = new AgentManager(root, { timeoutMs: 180000 });
manager.ensureGroup('four-pi', '四个真实 Pi 连通性验证');
try {
  const roles = ['writer', 'storyboard', 'reviewer', 'dispatcher'] as const;
  for (const role of roles) manager.start('four-pi--' + role, false);
  const pids = manager.state().sessions.filter(s => s.groupId === 'four-pi').map(s => ({ role: s.role, pid: s.pid }));
  let previous: Record<string, unknown> = { sample: '四项组成使用四框并列' };
  const results = [];
  for (const role of roles) {
    previous = await manager.executeJson('这是小型连通性测试。读取输入，不执行任何业务修改。只返回 {"ok":true,"role":"输入中的role","received_previous":true}。', { role, previous }, { agent: { groupId: 'four-pi', role, purpose: '四角色顺序交接测试', revision: 1 } });
    if(previous.ok !== true || previous.role !== role) throw new Error('角色交付无效');
    results.push({role,result:previous}); console.log(role + ': completed');
  }
  fs.writeFileSync(path.join(root, 'result.json'), JSON.stringify({ pids, results, tasks: manager.state().tasks }, null, 2));
  console.log('FOUR_REAL_PI_HANDOFF_PASSED');
} finally { manager.close(); }
