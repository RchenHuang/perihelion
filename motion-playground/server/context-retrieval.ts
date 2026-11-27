import type { LabArm, LabCandidateConfig } from '../src/observability/lab-types.js';

const count = (value: unknown, fallback: number, min: number, max: number) => Number.isInteger(value) && Number(value) >= min && Number(value) <= max ? Number(value) : fallback;
const clone = <T>(value: T): T => structuredClone(value);

/** The same bounded context selection is used in production and isolated experiments. */
export function writingContext(input: Record<string, any>, arm: LabArm = 'combined', policy?: LabCandidateConfig) {
  const context = clone(input), params = policy?.component === 'memory.retrieval' ? policy.parameters ?? {} : {};
  const memoryLimit = count(params.memoryLimit, 8, 1, 20), referenceLimit = count(params.referenceLimit, 3, 0, 3), maxChars = count(params.maxChars, 24_000, 2000, 30_000);
  const rules = (context.memoryPool ?? context.writingMemory?.rules ?? []).filter((rule: any) => rule.status === 'confirmed' && (rule.audience === 'all' || rule.audience === context.settings?.audience) && (rule.scenario === 'all' || rule.scenario === context.settings?.scenario));
  context.writingMemory = { rules: arm === 'memory' || arm === 'combined' ? rules.slice(0, memoryLimit) : [] };
  context.referenceLibrary = arm === 'reference' || arm === 'combined' ? (context.referencePool ?? context.referenceLibrary ?? []).slice(0, referenceLimit) : [];
  while (JSON.stringify({ rules: context.writingMemory.rules, references: context.referenceLibrary }).length > maxChars) {
    if (context.referenceLibrary.length) context.referenceLibrary.pop();
    else if (context.writingMemory.rules.length) context.writingMemory.rules.pop();
    else break;
  }
  delete context.memoryPool; delete context.referencePool;
  return context;
}

export function motionContext(input: Record<string, any>, arm: LabArm = 'combined', policy?: LabCandidateConfig) {
  const context = clone(input), memory = context.motionMemory ?? {}, params = policy?.component === 'memory.retrieval' ? policy.parameters ?? {} : {};
  delete memory.snapshot;
  const enabled = arm === 'memory' || arm === 'combined';
  const rules: any[] = enabled ? memory.confirmed_rules ?? [] : [];
  const mandatory = rules.filter(rule => ['must', 'avoid'].includes(rule.data?.strength));
  const optional = rules.filter(rule => !mandatory.includes(rule));
  memory.confirmed_rules = [...mandatory, ...optional.slice(0, Math.max(0, count(params.memoryLimit, 8, 1, 20) - mandatory.length))];
  memory.reference_cases = arm === 'reference' || arm === 'combined' ? (memory.reference_cases ?? []).slice(0, count(params.referenceLimit, 3, 0, 3)) : [];
  delete memory.verified_scenes; delete memory.verified_style;
  const maxChars = count(params.maxChars, 24_000, 2000, 30_000);
  while (JSON.stringify(memory).length > maxChars && (memory.reference_cases.length || memory.confirmed_rules.length > mandatory.length)) {
    if (memory.reference_cases.length) memory.reference_cases.pop(); else memory.confirmed_rules.pop();
  }
  if (JSON.stringify(memory).length > maxChars) throw new Error('适用的强制动效规则超过本次上下文预算，请先整理规则或提高预算');
  context.motionMemory = memory;
  return context;
}
