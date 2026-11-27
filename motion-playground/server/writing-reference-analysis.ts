import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { AgentManager } from './agent-manager.js';
import { validateReferenceAnalysis, type WritingReferenceStore } from './writing-reference-store.js';
import type { ReferenceAnalysis, ReferencePipeline, ReferencePromptStage, ReferenceTechnique, ReferenceValidation, WritingReference } from '../src/studio/writing-reference-types.js';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const voice = { name: 'voice-extract · 同题对照与具体性复查（中文适配）', url: 'https://github.com/athola/claude-night-market/blob/master/plugins/scribe/skills/voice-extract/SKILL.md' };
const prose = { name: 'PROSE · 拆分规则与跨样本验证（中文适配）', url: 'https://github.com/apple-aiml-research/ml-predict/blob/39333a118260cb87cddb9a1cf7ebd8cf831dcc1f/preference_inferrer/prompt_templates/abstract_templates.py' };
export const REFERENCE_PROMPT_STAGES: ReferencePromptStage[] = [
  { id: 'baseline', title: '同题普通稿对照', file: 'writing-reference-baseline.md', sources: [voice] },
  { id: 'extract', title: '比较并提取具体写法', file: 'writing-reference-analysis.md', sources: [voice, prose] },
  { id: 'review', title: '反空泛与证据复查', file: 'writing-reference-review.md', sources: [voice] },
  { id: 'verify', title: '其他同作者样本验证', file: 'writing-reference-verify.md', sources: [prose] },
].map(({ file, ...stage }) => ({ ...stage, text: fs.readFileSync(new URL('./prompts/' + file, import.meta.url), 'utf8') }));
export const REFERENCE_ANALYSIS_SYSTEM = REFERENCE_PROMPT_STAGES[1].text;
export const REFERENCE_PROMPT_VERSION = digest(REFERENCE_PROMPT_STAGES).slice(0, 16);
export const referencePromptState = () => ({ version: REFERENCE_PROMPT_VERSION, text: REFERENCE_ANALYSIS_SYSTEM, stages: REFERENCE_PROMPT_STAGES });

function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('参考提取阶段须返回JSON对象');
  return raw as Record<string, unknown>;
}
function text(raw: unknown, label: string, max = 6000, empty = false): string {
  if (typeof raw !== 'string' || raw.length > max || raw.includes('\0') || (!empty && !raw.trim())) throw new Error(label + '为空或格式无效');
  return raw.trim();
}
function exactQuote(raw: unknown, reference: WritingReference) {
  return validateReferenceAnalysis({ summary: '引用核对', segments: [{ role: 'example', quote: raw, explanation: '' }], techniques: [] }, reference, REFERENCE_PROMPT_VERSION).segments[0].quote;
}
function extract(raw: unknown, reference: WritingReference) {
  const analysis = validateReferenceAnalysis(raw, reference, REFERENCE_PROMPT_VERSION);
  for (const technique of analysis.techniques) {
    if (!reference.focus.includes(technique.dimension)) throw new Error('写法超出指定学习维度');
    technique.contrast = text(technique.contrast, '与普通稿的具体差异');
    text(technique.when, '写法适用条件');
  }
  return analysis;
}
function review(raw: unknown, reference: WritingReference, candidates: ReferenceTechnique[]) {
  const body = record(raw), decisions = body.decisions;
  if (!Array.isArray(decisions) || decisions.length !== candidates.length) throw new Error('复查须逐条覆盖候选，不能遗漏或新增');
  const seen = new Set<string>(), techniques: ReferenceTechnique[] = [];
  const report: ReferencePipeline['review'] = { kept: 0, revised: 0, rejected: [] };
  for (const raw of decisions) {
    const item = record(raw), id = text(item.techniqueId, '候选ID', 100), original = candidates.find(t => t.id === id);
    if (!original || seen.has(id)) throw new Error('复查引用了未知或重复的候选');
    seen.add(id); const reason = text(item.reason, '复查理由');
    if (item.decision === 'reject') report.rejected.push({ instruction: original.instruction, reason });
    else if (item.decision === 'keep') { report.kept++; techniques.push(original); }
    else if (item.decision === 'revise') {
      const revised = extract({ summary: '复查修订', segments: [], techniques: [item.technique] }, reference).techniques[0];
      if (revised.dimension !== original.dimension) throw new Error('复查不得切换候选的学习维度');
      report.revised++; techniques.push(revised);
    } else throw new Error('复查决定无效');
  }
  if (new Set(techniques.map(t => t.id)).size !== techniques.length) throw new Error('复查产生了重复写法');
  return { summary: text(body.summary, '复查总结'), report, techniques };
}
const sampleSignature = (r: WritingReference) => digest([r.id, r.author.trim(), r.sourceUrl, r.transcript]);
function comparisonSamples(reference: WritingReference, store: WritingReferenceStore) {
  if (!reference.author.trim()) return [];
  const normalized = (r: WritingReference) => digest(r.transcript.replace(/\s+/gu, ''));
  const texts = new Set([normalized(reference)]), urls = new Set(reference.sourceUrl ? [reference.sourceUrl] : []), result: WritingReference[] = [];
  for (const r of store.list()) {
    if (r.id === reference.id || r.status !== 'ready' || !r.transcript.trim() || r.transcript.length > 12_000 || r.author.trim() !== reference.author.trim() || texts.has(normalized(r)) || (r.sourceUrl && urls.has(r.sourceUrl))) continue;
    result.push(r); texts.add(normalized(r)); if (r.sourceUrl) urls.add(r.sourceUrl);
    if (result.length === 2) break;
  }
  return result;
}
function verification(raw: unknown, candidates: ReferenceTechnique[], samples: WritingReference[]) {
  const checks = record(raw).checks;
  if (!Array.isArray(checks) || checks.length !== candidates.length) throw new Error('跨篇验证须逐条覆盖候选');
  const result = new Map<string, ReferenceValidation>();
  for (const raw of checks) {
    const check = record(raw), id = text(check.techniqueId, '验证候选ID', 100);
    if (!candidates.some(t => t.id === id) || result.has(id) || !Array.isArray(check.evidence) || check.evidence.length !== samples.length) throw new Error('跨篇验证的候选或样本不完整');
    const seen = new Set<string>();
    const evidence = check.evidence.map(raw => {
      const e = record(raw), referenceId = text(e.referenceId, '验证样本ID', 100), sample = samples.find(s => s.id === referenceId);
      if (!sample || seen.has(referenceId) || !['supports', 'contradicts', 'neutral'].includes(String(e.verdict))) throw new Error('跨篇验证引用了未知或重复的样本');
      seen.add(referenceId);
      const verdict = e.verdict as 'supports' | 'contradicts' | 'neutral';
      const quote = verdict === 'neutral' && e.quote === '' ? '' : exactQuote(e.quote, sample);
      return { referenceId, title: sample.title, verdict, quote, reason: text(e.reason, '验证理由') };
    });
    const supports = 1 + evidence.filter(e => e.verdict === 'supports').length;
    result.set(id, { sampleCount: 1 + samples.length, evidence, scope: evidence.some(e => e.verdict === 'contradicts') ? 'conflicting' : supports >= 3 ? 'recurring' : 'tentative' });
  }
  return result;
}

/** Bounded, resumable model stages. No stage can publish or enable a writing rule. */
export async function analyzeReference(input: { reference: WritingReference; store: WritingReferenceStore; agents: AgentManager; folder: string; groupId: string; signal: AbortSignal; current: () => void; forceAnalysis: boolean }): Promise<ReferenceAnalysis> {
  const { reference: r, store, agents, folder, groupId, signal, current, forceAnalysis } = input;
  const revision = r.revision, stages: ReferencePipeline['stages'] = [];
  const check = () => { signal.throwIfAborted(); current(); if (store.get(r.id).revision !== revision) throw new Error('参考已更新，旧分析未应用'); };
  check();
  // An explicit reanalysis starts a new attempt. A retry may only resume stages
  // completed in that attempt, never fall back to a previous analysis's review.
  if (forceAnalysis) for (const stage of REFERENCE_PROMPT_STAGES) fs.rmSync(path.join(folder, 'analysis-' + stage.id + '.json'), { force: true });
  const run = async <T>(id: string, packet: unknown, validate: (raw: unknown) => T): Promise<T> => {
    check(); const stage = REFERENCE_PROMPT_STAGES.find(s => s.id === id)!;
    const inputHash = digest([stage.text, packet]), cache = path.join(folder, 'analysis-' + id + '.json');
    let output: T | undefined, cached = false;
    if (!forceAnalysis && fs.existsSync(cache)) {
      try {
        const stat = fs.lstatSync(cache);
        if (stat.isFile() && !stat.isSymbolicLink() && stat.size <= 512_000) { const saved = JSON.parse(fs.readFileSync(cache, 'utf8')); if (saved.inputHash === inputHash) { output = validate(saved.result); cached = true; } }
      } catch { /* Invalid or obsolete cache never counts as a completed stage. */ }
    }
    if (output === undefined) {
      const result = await agents.executeJson(stage.text, packet, { signal, agent: { groupId, role: 'writer', purpose: stage.title, revision, fresh: true } });
      check(); output = validate(result);
      const temporary = cache + '.' + randomUUID() + '.tmp';
      fs.writeFileSync(temporary, JSON.stringify({ inputHash, prompt: stage, result }), { mode: 0o600 }); fs.renameSync(temporary, cache);
    }
    check(); stages.push({ ...stage, status: 'completed', cached }); return output;
  };
  const skip = (id: string, reason: string) => stages.push({ ...REFERENCE_PROMPT_STAGES.find(s => s.id === id)!, status: 'skipped', reason });
  const reference = { title: r.title, author: r.author, sourceUrl: r.sourceUrl, transcript: r.transcript, focus: r.focus, notes: r.notes, scenario: r.scenario };
  const baseline = await run('baseline', { phase: 'reference_baseline', reference: { title: r.title, transcript: r.transcript } }, raw => {
    const body = record(raw); return { topic: text(body.topic, '对照主题', 1000), baseline: text(body.baseline, '同题普通稿', 20_000) };
  });
  const initial = await run('extract', { phase: 'reference_analysis', reference, baseline }, raw => extract(raw, r));
  let techniques = initial.techniques, report: ReferencePipeline['review'] = { kept: 0, revised: 0, rejected: [] }, reviewSummary = '';
  if (techniques.length) {
    const checked = await run('review', { phase: 'reference_review', reference, baseline, candidates: techniques }, raw => review(raw, r, initial.techniques));
    techniques = checked.techniques; report = checked.report; reviewSummary = checked.summary;
  } else skip('review', '本篇没有有依据的候选写法，无需复查');
  const samples = techniques.length ? comparisonSamples(r, store) : [], signatures = samples.map(sampleSignature);
  if (samples.length && techniques.length) {
    const verified = await run('verify', { phase: 'reference_verify', reference, candidates: techniques, samples: samples.map(s => ({ referenceId: s.id, title: s.title, transcript: s.transcript })) }, raw => verification(raw, techniques, samples));
    for (const technique of techniques) technique.validation = verified.get(technique.id);
  } else {
    skip('verify', techniques.length ? '没有其他符合条件的同作者样本；仅作为本篇写法，不宣称稳定作者风格' : '复查后没有可用候选，无需跨篇验证');
    for (const technique of techniques) technique.validation = { scope: 'single_sample', sampleCount: 1, evidence: [] };
  }
  check();
  if (samples.some((s, i) => { const latest = store.get(s.id); return latest.status !== 'ready' || sampleSignature(latest) !== signatures[i]; })) throw new Error('验证样本已更新，请重试分析');
  return { ...initial, summary: initial.summary + (reviewSummary ? '\n\n复查：' + reviewSummary : ''), techniques, promptVersion: REFERENCE_PROMPT_VERSION, pipeline: { version: REFERENCE_PROMPT_VERSION, baseline, stages, sampleCount: 1 + samples.length, review: report } };
}
