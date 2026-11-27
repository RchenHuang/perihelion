import type { WritingEditHunk, WritingFeedbackScope, WritingDimension, WritingFeedbackReason } from '../src/studio/writing-types.js';

export function feedbackScope(raw: unknown): WritingFeedbackScope {
  if (raw === undefined) return 'unspecified';
  if (!['unspecified', 'this_script', 'long_term'].includes(String(raw))) throw new Error('请选择本期修改或长期写作习惯');
  return raw as WritingFeedbackScope;
}
export function writingDimensions(raw: unknown): WritingDimension[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 3 || raw.some(x => !['structure', 'wording', 'reasoning'].includes(x))) throw new Error('请选择讲解结构、用词或讲解思路');
  return [...new Set(raw)] as WritingDimension[];
}

/** Sentence-level edit evidence. Very large documents use a bounded exact span. */
export function writingDiff(before: string, after: string) {
  const split = (s: string) => s.match(/[^。！？!?；;\n]*[。！？!?；;\n]+|[^。！？!?；;\n]+$/gu) ?? [];
  const a = split(before), b = split(after), hunks: WritingEditHunk[] = [];
  if (a.length <= 600 && b.length <= 600) {
    const width = b.length + 1, dp = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
      dp[i * width + j] = a[i] === b[j] ? 1 + dp[(i + 1) * width + j + 1] : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
    }
    let i = 0, j = 0, old = '', next = '';
    const flush = () => { if (old || next) hunks.push({ before: old, after: next }); old = ''; next = ''; };
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { flush(); i++; j++; }
      else if (i < a.length && (j === b.length || dp[(i + 1) * width + j] >= dp[i * width + j + 1])) old += a[i++];
      else next += b[j++];
    }
    flush();
  } else {
    const oldChars = [...before], newChars = [...after];
    let prefix = 0, suffix = 0;
    while (prefix < oldChars.length && prefix < newChars.length && oldChars[prefix] === newChars[prefix]) prefix++;
    while (suffix < oldChars.length - prefix && suffix < newChars.length - prefix && oldChars[oldChars.length - 1 - suffix] === newChars[newChars.length - 1 - suffix]) suffix++;
    if (before !== after) hunks.push({ before: oldChars.slice(prefix, oldChars.length - suffix).join(''), after: newChars.slice(prefix, newChars.length - suffix).join('') });
  }
  return { hunks, addedCharacters: hunks.reduce((sum, h) => sum + [...h.after].length, 0), removedCharacters: hunks.reduce((sum, h) => sum + [...h.before].length, 0) };
}

export function writingFeedbackReasons(raw: unknown): WritingFeedbackReason[] {
  if (raw === undefined) return [];
  const allowed = ['too_generic', 'not_my_voice', 'order', 'factual_error'];
  if (!Array.isArray(raw) || raw.length > allowed.length || raw.some(reason => !allowed.includes(reason))) throw new Error('修改原因无效');
  return [...new Set(raw)] as WritingFeedbackReason[];
}
