/** Deterministic model replies for reference pipeline tests; never imported by production. */
export interface ReferenceTestCandidate {
  id: string; dimension: string; instruction: string; quote: string; when: string; exceptions: string; contrast?: string;
}
export interface ReferenceTestPacket {
  phase: string;
  reference?: { title?: string; transcript: string; author?: string; [key: string]: unknown };
  candidates?: ReferenceTestCandidate[];
  samples?: { referenceId: string; title: string; transcript: string }[];
  [key: string]: unknown;
}
export function referenceAnalysisFixture(transcript: string) {
  return {
    summary: '先展示具体用途，再解释并举例；纯文字不足以判断语速。',
    segments: [{ role: 'opening', quote: transcript, explanation: '用具体操作解释用途' }],
    techniques: [{ dimension: 'structure', instruction: '开场用一个具体操作展示输入和结果，再解释工具用途。', quote: transcript, when: '解释抽象工具用途', exceptions: '需先披露限制时先说明限制', contrast: '普通稿先定义工具；样本先展示具体输入和操作结果，再解释概念。' }],
  };
}
export function referencePhaseFixture(raw: unknown, analysis?: unknown): Record<string, unknown> {
  const p = raw as ReferenceTestPacket;
  switch (p.phase) {
    case 'reference_baseline': return { topic: '解释一个工具的实际用途', baseline: '这是一种处理内容的工具。先介绍定义，再讲功能，最后给操作例子。' };
    case 'reference_analysis': return structuredClone((analysis ?? referenceAnalysisFixture(p.reference!.transcript)) as Record<string, unknown>);
    case 'reference_review': return { summary: '删除空泛表述，保留有证据且可执行的写法。', decisions: p.candidates!.map(c => ({ techniqueId: c.id, decision: 'keep', reason: '具体做法与对照差异明确，原文支持。' })) };
    case 'reference_verify': return { checks: p.candidates!.map(c => ({ techniqueId: c.id, evidence: p.samples!.map(s => ({ referenceId: s.referenceId, verdict: 'supports', quote: s.transcript, reason: '这篇也先给具体操作和结果，再解释工具用途。' })) })) };
    default: throw new Error(`未预期的测试阶段: ${p.phase}`);
  }
}
