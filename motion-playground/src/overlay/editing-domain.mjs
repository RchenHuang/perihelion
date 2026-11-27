export const CONTENT_TYPES = ['enumeration', 'sequence', 'metric', 'ratio', 'comparison', 'trend', 'definition', 'entity', 'quotation', 'conclusion', 'other'];

export function validateSubtitles(lines, duration) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('请先导入有效的 SRT 字幕。');
  if (lines.length > 10000) throw new Error('字幕超过一万条，请拆分项目。');
  for (const line of lines) {
    if (!Number.isFinite(line.start) || !Number.isFinite(line.end) || line.start < 0 || line.end <= line.start || typeof line.text !== 'string' || !line.text.trim()) throw new Error('字幕包含无效的时间或空白文字。');
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 14400) throw new Error('请填写视频总时长，范围为 0–14400 秒。');
  if (Math.max(...lines.map(l => l.end)) > duration + 0.001) throw new Error('视频总时长不能短于最后一句字幕。');
}

export function isExcluded(t, ranges = []) {
  return ranges.some(r => t >= r.start && t < r.end);
}

export function validateExcludedIndices(indices, lines) {
  if (!Array.isArray(indices) || indices.some(i => !Number.isInteger(i) || i < 0 || i >= lines.length)) throw new Error('留空字幕的位置无效，请重新选择。');
  return [...new Set(indices)].sort((a, b) => a - b);
}

export function rangesForIndices(lines, indices) {
  const ranges = validateExcludedIndices(indices, lines).map(i => ({ start: lines[i].start, end: lines[i].end, text: lines[i].text }));
  const merged = [];
  for (const range of ranges.sort((a,b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) { last.end = Math.max(last.end, range.end); last.text += ' / ' + range.text; }
    else merged.push({ ...range });
  }
  return merged;
}

const normalizedText = text => text.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '').toLowerCase();

export function locateSentence(lines, sentence) {
  const needle = normalizedText(sentence);
  if (!needle) throw new Error('请输入需要留空的口播句子。');
  const matches = [];
  for (let i = 0; i < lines.length; i++) {
    let combined = '';
    for (let j = i; j < Math.min(lines.length, i + 20); j++) {
      combined += normalizedText(lines[j].text);
      if (combined.includes(needle)) {
        if (j === i || !normalizedText(lines.slice(i + 1, j + 1).map(l => l.text).join('')).includes(needle)) matches.push(Array.from({length: j - i + 1}, (_, k) => i + k));
        break;
      }
      if (combined.length > needle.length * 3) break;
    }
  }
  if (!matches.length) throw new Error('字幕里没有找到这句话，请在下方字幕列表直接勾选。');
  if (matches.length > 1) throw new Error('这句话出现了多次，请在字幕列表勾选具体的一次。');
  return matches[0];
}

export function normalizePlan(raw, input, catalog) {
  validateSubtitles(input.subtitles, input.duration);
  const excluded = validateExcludedIndices(input.excludedIndices ?? [], input.subtitles);
  if (!raw || !Array.isArray(raw.segments) || !raw.segments.length) throw new Error('方案缺少 segments。');
  const definitions = new Map(catalog.map(e => [e.id, e]));
  const seen = new Set();
  const segments = raw.segments.map((segment, n) => {
    const indices = segment.subtitleIndices;
    if (!Array.isArray(indices) || !indices.length || indices.some((i, p) => !Number.isInteger(i) || i < 0 || i >= input.subtitles.length || seen.has(i) || (p > 0 && i !== indices[p - 1] + 1))) throw new Error(`第 ${n + 1} 段的字幕索引必须连续、有效且不重复。`);
    indices.forEach(i => seen.add(i));
    const kind = indices.every(i => excluded.includes(i)) ? null : (segment.kind ?? null);
    const effect = kind === null ? null : definitions.get(kind);
    if (kind !== null && !effect) throw new Error(`方案使用了动效库中不存在的模板：${kind}`);
    const start = input.subtitles[indices[0]].start;
    const end = Math.max(...indices.map(i => input.subtitles[i].end));
    const params = {};
    const allowed = new Set(Object.keys(effect?.defaults ?? {}).concat((effect?.controls ?? []).map(c => c.key), ['itemTimesMs', 'sfx']));
    for (const [key, value] of Object.entries(kind === null ? {} : (segment.params ?? {}))) {
      if (!allowed.has(key) || key.startsWith('__') || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error(`模板 ${kind} 不支持参数 ${key}。`);
      if (!['string','number','boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value))) throw new Error(`参数 ${key} 的值无效。`);
      const control = effect?.controls?.find(c => c.key === key);
      if (control?.type === 'select' && !control.options.some(o => o.value === value)) throw new Error(`参数 ${key} 的选项无效。`);
      if (control?.type === 'range' && (typeof value !== 'number' || value < control.min || value > control.max)) throw new Error(`参数 ${key} 超出范围。`);
      if (control?.type === 'toggle' && typeof value !== 'boolean') throw new Error(`参数 ${key} 应为开关。`);
      if (['text','textarea','color','media'].includes(control?.type) && typeof value !== 'string') throw new Error(`参数 ${key} 应为文字。`);
      params[key] = value;
    }
    let timingNote = '';
    if (['pin-board', 'checklist'].includes(kind) && typeof params.items === 'string') {
      const items = params.items.split('|').filter(s => s.trim());
      if (segment.itemCueIndices?.length) {
        if (segment.itemCueIndices.length !== items.length || segment.itemCueIndices.some((i,p) => !indices.includes(i) || (p > 0 && i < segment.itemCueIndices[p-1]))) throw new Error('每个条目都需要对应本段中有效的字幕索引。');
        params.itemTimesMs = segment.itemCueIndices.map(i => Math.round((input.subtitles[i].start - start) * 1000)).join(',');
        if (new Set(segment.itemCueIndices).size < items.length) timingNote = '多项在同一条字幕中，出现时间需要手动细分。';
      } else if (!params.itemTimesMs && items.length) {
        params.itemTimesMs = items.map((_, i) => Math.round(i * (end - start) * 1000 / items.length)).join(',');
        timingNote = '条目时间为均匀估算，请在预览中核对并调整。';
      }
      if (params.itemTimesMs) {
        const times = parseItemTimes(params.itemTimesMs);
        if (times.length !== items.length || times.some(t => t >= (end - start) * 1000)) throw new Error('条目时间数量应与条目一致，并位于本段时长内。');
      }
    }
    return {
      id: typeof segment.id === 'string' && /^[\w-]{1,80}$/.test(segment.id) ? segment.id : `segment-${n + 1}`,
      subtitleIndices: indices, start, end,
      text: indices.map(i => input.subtitles[i].text).join(' '),
      kind, params,
      contentType: CONTENT_TYPES.includes(segment.contentType) ? segment.contentType : 'other',
      reason: typeof segment.reason === 'string' ? segment.reason.slice(0, 1000) : '',
      memoryIds: Array.isArray(segment.memoryIds) ? segment.memoryIds.filter(i => typeof i === 'string') : [],
      choiceSource: segment.choiceSource === 'user' ? 'user' : 'ai',
      feedback: typeof segment.feedback === 'string' ? segment.feedback.slice(0, 1000) : '',
      timingNote: timingNote || (typeof segment.timingNote === 'string' ? segment.timingNote.slice(0,1000) : ''),
    };
  }).sort((a,b) => a.start - b.start);
  if (seen.size !== input.subtitles.length) throw new Error('方案没有覆盖全部字幕；不配动效的句子也需要显式留空。');
  if (new Set(segments.map(s => s.id)).size !== segments.length) throw new Error('方案中的段落 ID 重复。');
  return { ...input, excludedIndices: excluded, segments };
}

export function planToOverlay(plan, catalog) {
  const definitions = new Map(catalog.map(e => [e.id, e]));
  return {
    version: 1, theme: 'dark', duration: plan.duration, fps: plan.fps ?? 29.97,
    projectId: plan.id, projectName: plan.name, subtitles: plan.subtitles,
    excludedRanges: rangesForIndices(plan.subtitles, plan.excludedIndices),
    cards: plan.segments.filter(s => s.kind && !s.subtitleIndices.every(i => plan.excludedIndices.includes(i))).map(s => ({
      id: s.id, kind: s.kind, start: s.start, end: s.end,
      params: { ...definitions.get(s.kind)?.defaults, ...s.params },
      source: { subtitleIndices: s.subtitleIndices, contentType: s.contentType, reason: s.reason, choiceSource: s.choiceSource, feedback: s.feedback, ...(s.iconBindings ? {iconBindings: structuredClone(s.iconBindings)} : {}) },
    })),
    ...(plan.iconGeneration ? {iconGeneration: structuredClone(plan.iconGeneration)} : {}),
  };
}

export function parseItemTimes(value) {
  const times = String(value ?? '').split(/[,，\s]+/).filter(Boolean).map(Number);
  if (times.some((t,i) => !Number.isFinite(t) || t < 0 || (i > 0 && t < times[i-1]))) throw new Error('条目出现时间应为递增的非负毫秒数，以逗号分隔。');
  return times;
}
