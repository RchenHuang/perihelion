import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AgentManager } from '../server/agent-manager.js';
import { MemoryService } from '../server/memory-service.js';
import { WorkflowService } from '../server/workflow-service.js';
import { StudioService } from '../server/studio-service.js';
import type { AgentTask } from '../src/agents/types.js';
import type { StudioProject, StudioTask } from '../src/studio/types.js';

const timeoutMs = 15 * 60_000;
const startedAt = new Date().toISOString();
const deadline = Date.now() + timeoutMs;
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stage = path.join(projectRoot, '.writing-real-validation', startedAt.replace(/[:.]/g, '-'));
const reference = '/Users/aphelion/pi-main/packages/coding-agent/docs/extensions.md';
const fixtureName = '自动化验收夹具（非用户选择）';
const notice = '本次是软件自动化验收，观点确认由测试脚本模拟，不代表用户真实认可。仅校验真实 Pi 交接协议和输出结构，不评价文稿质量，不宣称亲测示例代码。';
const report: {
  startedAt: string; finishedAt?: string; stage: string; notice: string;
  status: 'running' | 'passed' | 'failed'; error?: string;
  model: { runtime: 'pi'; provider: string; model: string };
  protocol: { transport: string; resultEnvelope: string[]; agentTasks: AgentTask[] };
  source: string; projectId?: string; tasks: StudioTask[];
  checks: Record<string, boolean>; draftFiles: { id: string; title: string; file: string; scriptCharacters: number }[];
  simulatedActions: string[]; notRun: string[]; qualityEvaluation: string;
} = {
  startedAt, stage, notice, status: 'running',
  model: { runtime: 'pi', provider: 'deepseek', model: 'deepseek-v4-pro' },
  protocol: { transport: 'AgentManager Pi CLI + inbox/outbox JSON', resultEnvelope: ['taskId', 'runId', 'role', 'inputHash', 'result'], agentTasks: [] },
  source: reference, tasks: [], checks: {}, draftFiles: [], simulatedActions: [],
  notRun: ['用户真实选稿', '修改稿', '最终确认', '长期经验提炼', '代码执行验证', '人工文稿质量评价', '真实朗读时长测量'],
  qualityEvaluation: 'not_performed：结构检查通过不代表文稿质量或实际时长已验收。',
};

fs.mkdirSync(stage, { recursive: true, mode: 0o700 });
let memory: MemoryService | undefined;
let agents: AgentManager | undefined;
let workflow: WorkflowService | undefined;
let service: StudioService | undefined;
let projectId: string | undefined;
let expired = false;
const save = (name: string, value: unknown) => fs.writeFileSync(path.join(stage, name), JSON.stringify(value, null, 2), { mode: 0o600 });
const check = (name: string, passed: boolean) => {
  report.checks[name] = passed;
  if (!passed) throw new Error('结构验收未通过：' + name);
};
const timer = setTimeout(() => {
  expired = true;
  if (service && projectId) service.cancel(projectId);
  agents?.close();
}, timeoutMs);

try {
  memory = new MemoryService(stage);
  agents = new AgentManager(path.join(stage, '.memory', 'agents'), { timeoutMs });
  workflow = new WorkflowService(memory, { baseUrl: 'http://127.0.0.1:0' });
  service = new StudioService(stage, agents, workflow, memory, {
    timeoutMs, maxRetries: 0,
    directorFactory: () => ({
      turn: async () => ({ threadId: 'automated-writing-smoke-director-stub', text: '自动化验收夹具：已收到测试事件，总管未调用外部模型或工具。' }),
      interrupt: async () => {}, close() {},
    }),
  });
  const studio = service;
  const project = studio.create({ name: fixtureName });
  projectId = project.id; report.projectId = project.id;
  agents.configure(project.id + '--writer', report.model);
  const waitFor = async (taskId: string) => {
    for (;;) {
      if (expired || Date.now() >= deadline) throw new Error('真实 Pi 验收达到十五分钟绝对时限，任务已停止，证据已保留。');
      const task = studio.get(project.id).tasks.find(task => task.id === taskId);
      if (!task) throw new Error('未找到实际后台任务：' + taskId);
      if (task.status === 'completed') return task;
      if (task.status === 'failed' || task.status === 'cancelled') throw new Error(`${task.purpose}：${task.status}：${task.error ?? '未交付'}`);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  };
  const researchBrief = [
    notice,
    '只读研究本地 Pi 官方扩展文档：' + reference,
    '实际读取 tool_call 事件、扩展发现/加载和生命周期相关段落，不要根据既有印象编造。',
    '选一个明确、可描述的功能：让 Pi 在执行 bash 中包含 rm -rf 的命令前通过 tool_call 做检查。',
    '核实 ExtensionAPI、事件参数、拦截返回值、扩展放置/加载位置；指出这种匹配检查的覆盖范围和局限。',
    '只解释接入，不创建或加载拦截扩展，不执行危险命令，不改源码，不读凭证文件。',
    '在 sources 中引用实际读取的绝对文档路径；facts 只列有文档依据的结论，angles 提出可以和用户讨论的观点。',
  ].join('\n');
  save('research-request.json', { tool: 'delegate_research', brief: researchBrief });
  console.log('真实 Pi 验收：开始只读研究。证据目录：' + stage);
  const researching = await studio.handleTool(project.id, 'delegate_research', { brief: researchBrief, mode: 'isolated' }) as { taskId: string };
  save('report.json', report);
  await waitFor(researching.taskId);
  let current = studio.get(project.id);
  save('after-research.json', current);
  check('research_has_facts_and_sources', !!current.writing.research?.facts.length && !!current.writing.research.sources.length);
  check('research_cites_requested_local_document', current.writing.research!.sources.some(source => source.location.includes(reference)));
  check('research_did_not_approve_script', !current.scriptApproved);
  const settings = { audience: 'technical', durationMinutes: 3.5, scenario: 'tutorial' };
  studio.configureWriting(project.id, { revision: current.writing.revision, settings });
  current = studio.get(project.id);
  const viewpoint = '以 bash 危险删除命令检查为具体例子，解释如何通过 Pi tool_call 接入一个实际功能：先说用途与整体链路，再展开事件接口、返回值、扩展加载方式和匹配检查的边界；所有结论以实际读到的文档为依据。';
  studio.confirmWritingViewpoint(project.id, { revision: current.writing.revision, researchId: current.writing.research!.id, text: viewpoint });
  report.simulatedActions.push('测试脚本将受众设为有基础、教程场景、3.5 分钟。', '测试脚本模拟点击核心观点确认；这不是用户真实认可。');
  const writerBrief = [
    notice,
    '围绕已确认核心观点，交付三篇相互不同的完整中文口播稿，每篇目标时长 3–4 分钟，默认观众有一定基础。',
    '从实际用途开始，先整体后展开；概念配例子、短句并保留必要术语。',
    '必须具体讲清：导入 ExtensionAPI、注册 tool_call、检查 bash 的输入、返回拦截结果，以及保存扩展的位置与加载方式。',
    '说明这个简单字符串检查有哪些明确局限，避免写成抽象三步或空泛三个坑。不要宣称示例已经亲测或可覆盖所有危险命令。',
    '需要精简代码或输出示意时放到 screenNotes，正文保持可直接朗读。代码必须依据已经研究的文档，不执行示例。',
    '三篇都要包含非空 sources、verification、screenNotes，整体开头、结构和展开方式应有实质区别。',
    '不得替用户选择稿件或最终确认。不要读任何凭证，不修改宿主项目。',
  ].join('\n');
  save('draft-request.json', { tool: 'delegate_writer', brief: writerBrief, mode: 'isolated' });
  console.log('真实 Pi 验收：研究已交付，开始生成三篇完整候选。');
  const drafting = await studio.handleTool(project.id, 'delegate_writer', { brief: writerBrief, mode: 'isolated' }) as { taskId: string };
  await waitFor(drafting.taskId);
  current = studio.get(project.id);
  const drafts = current.writing.drafts.filter(draft => draft.batchId === current.writing.activeBatchId);
  check('three_complete_draft_objects', drafts.length === 3);
  check('all_scripts_nonempty_and_distinct', drafts.every(draft => !!draft.script.trim()) && new Set(drafts.map(draft => draft.script.trim())).size === 3);
  check('all_sources_and_verification_present', drafts.every(draft => draft.sources.length > 0 && draft.sources.every(source => !!source.title.trim() && !!source.location.trim()) && !!draft.verification.trim()));
  check('all_screen_notes_present', drafts.every(draft => !!draft.screenNotes.trim()));
  check('drafts_not_selected_or_approved', current.writing.selectedDraftId === undefined && !current.scriptApproved && current.script === undefined);
  check('no_automatic_script_approval', !current.approvals.some(approval => approval.kind === 'script'));
  for (const [index, draft] of drafts.entries()) {
    const file = path.join(stage, 'draft-' + (index + 1) + '.md');
    fs.writeFileSync(file, [
      '# ' + draft.title, '', '> ' + notice, '', draft.script, '', '## 上屏说明', '', draft.screenNotes,
      '', '## 来源', '', ...draft.sources.map(source => `- ${source.title}：${source.location}${source.version ? '（' + source.version + '）' : ''}\n  ${source.notes}`),
      '', '## 模型报告的核实情况（未由测试脚本独立执行代码验证）', '', draft.verification, '',
    ].join('\n'), { mode: 0o600 });
    report.draftFiles.push({ id: draft.id, title: draft.title, file, scriptCharacters: [...draft.script].length });
  }
  report.status = 'passed';
} catch (error) {
  report.status = 'failed'; report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  if (service && projectId) {
    if (report.status !== 'passed') service.cancel(projectId);
    const current: StudioProject = service.get(projectId);
    report.tasks = current.tasks;
    save('project.json', current);
  }
  if (agents) {
    const state = agents.state();
    report.protocol.agentTasks = state.tasks;
    save('agent-sessions.json', state.sessions.map(({ id, groupId, role, config, status, cwd, error }) => ({ id, groupId, role, config, status, cwd, error })));
  }
  report.finishedAt = new Date().toISOString();
  save('report.json', report);
  service?.close(); agents?.close(); workflow?.close(); memory?.close();
  console.log('真实 Pi 验收结构状态：' + report.status + '。报告：' + path.join(stage, 'report.json'));
  if (report.error) console.error(report.error);
}
