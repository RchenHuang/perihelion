import type { ModelCallOptions } from './model.js';
import type { WorkflowRole, WorkflowRun } from '../src/workflow/types.js';

export function roleModelOptions(run: WorkflowRun, role: WorkflowRole, signal: AbortSignal, images?: string[]): ModelCallOptions {
  return { profileId: run.input.profiles?.[role], signal, images,
    ...(run.input.agentMode === 'cli' ? { agent: { groupId: run.id, role, purpose: role === 'writer' ? '口播分析 / 视觉风格' : role === 'storyboard' ? '分镜安排 / 候选画面' : role === 'reviewer' ? '独立审片' : '局部返工', revision: run.planRevision } } : {}),
  };
}
