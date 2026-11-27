import type { WorkflowRole } from '../workflow/types.js';

export const AGENT_ROLES: { id: WorkflowRole; name: string; subtitle: string }[] = [
  { id: 'writer', name: '口播分析', subtitle: '理解信息关系，保留定稿' },
  { id: 'storyboard', name: '分镜安排', subtitle: '选择动效，安排画面' },
  { id: 'reviewer', name: '独立审片', subtitle: '核对事实与真实画面' },
  { id: 'dispatcher', name: '调度返工', subtitle: '定位问题，提出修改' },
];
export type AgentRuntime = 'pi' | 'codex';
export type AgentRole = WorkflowRole | 'motion' | 'icon';
export interface AgentConfig { runtime: AgentRuntime; model: string; provider: string }
export interface AgentSession {
  kind?: 'login'; loginMode?: 'browser' | 'device'; loginProvider?: string; loginAction?: 'login' | 'logout';
  id: string; groupId: string; role: AgentRole; config: AgentConfig;
  status: 'stopped' | 'starting' | 'online' | 'working' | 'interrupted' | 'error';
  pid?: number; generation: number; cwd: string; startedAt?: string; error?: string;
  activeTaskId?: string; resumeAvailable: boolean;
}
export interface AgentModelOption { id: string; provider: string; name: string; supportsImages?: boolean; contextWindow?: number; configured?: boolean; isDefault?: boolean }
export interface AgentProviderOption { id: string; name: string; configured: boolean; oauth: boolean; apiKey: boolean }
export interface AgentRuntimeMetadata {
  runtime: AgentRuntime; models: AgentModelOption[]; providers: AgentProviderOption[];
  account: { status: 'configured' | 'signed_out' | 'unknown'; label: string; email?: string };
  fetchedAt: string; stale?: boolean; warning?: string;
}
export interface AgentMetadata { pi: AgentRuntimeMetadata; codex: AgentRuntimeMetadata }
export interface AgentTask {
  id: string; groupId: string; role: AgentRole; runtime: AgentRuntime;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  createdAt: string; completedAt?: string; inputHash: string;
  planRevision?: number;
  purpose: string; error?: string;
  taskType?: string; promptHash?: string; contextHash?: string; model?: string; provider?: string;
  experimentId?: string; trialId?: string; candidateId?: string;
  observedModels?: { model: string; provider: string }[];
}
export interface AgentGroup { id: string; name: string }
export interface AgentState {
  groups: AgentGroup[]; sessions: AgentSession[]; tasks: AgentTask[];
  executables: Record<AgentRuntime, { available: boolean; path?: string }>;
  wsToken: string;
}
