export type Layer = "L0" | "L1" | "L2" | "L3";
export type Status = "raw" | "draft" | "candidate" | "confirmed" | "disabled" | "derived";
export const RELATIONS = {
  enumeration: "并列列举", sequence: "步骤流程", metric: "数量", ratio: "比例",
  comparison: "比较", trend: "变化趋势", definition: "解释", entity: "实体",
  quotation: "引用", conclusion: "结论", other: "其他",
} as const;
export type Relation = keyof typeof RELATIONS;
export interface RuleData {
  /** Missing scope on legacy motion rules means a user rule. */
  scope?: 'user' | 'project'; project_id?: string;
  applies_to_templates?: string[];
  valid_from?: string; valid_until?: string; supersedes?: string;

  trigger: string; expression: string; timing_requirement: string | null;
  strength: "must" | "prefer" | "avoid"; content_relation: Relation;
  preferred_template_ids: string[]; avoided_template_ids: string[];
  exceptions: string[]; reason: string | null; retention: string | null;
}
export interface EntrySummary {
  scope?: 'user' | 'project'; projectId?: string; conflictsWith?: string[]; proposalKind?: string;
  id: string; layer: Layer; kind: "case" | "chat" | "feedback" | "rule" | "scene" | "style";
  title: string; content: string; status: Status; sources: string[];
  createdAt: string; updatedAt: string; revision: number;
}
export interface MemoryEntry extends EntrySummary { data: Record<string, unknown> }
export interface ModelProfile { id: string; name: string; provider: string; baseUrl: string; model: string; hasKey: boolean }
export interface Job { id: string; caseId: string; status: "queued" | "running" | "waiting_config" | "done" | "failed"; error: string | null; updatedAt: string }
export interface MemoryState {
  entries: EntrySummary[]; counts: Record<Layer, number>; profiles: ModelProfile[];
  activeProfileId: string; jobs: Job[]; lastUndoId: string | null;
  storage: { engine: string; search: string };
}
export interface CatalogItem { id: string; name: string; description: string; tags: string[] }
