import type { CatalogEntry } from '../overlay/editing-domain.mjs';
import type { SrtLine } from '../overlay/srt.js';
import type { WorkflowDoc } from './types.js';
import { parseItemTimes, rangesForIndices, validateExcludedIndices, validateSubtitles } from '../overlay/editing-domain.mjs';
import { parseMotionStates } from '../overlay/motion-states.js';
import { itemTimingSpeed } from '../effects/hud/timedItems.js';
import { parseGrowthPoints } from '../effects/hud/growthPoints.js';
import { iconSlots, isGeneratedIconSource, type IconBinding } from '../effects/icon-assets.js';

export interface VisualStyle { id: string; name: string; description: string; theme: 'dark' | 'light'; accent: string; inkColor: string; font: string }
export interface CandidateCard { id: string; kind: string; start: number; end: number; params: Record<string, unknown>; role?: string; iconBindings?: Record<string, IconBinding> }
export interface CandidateOption { id: string; label: string; approach: 'clear' | 'variation' | 'creative'; expression: string; cards: CandidateCard[]; timingNote?: string; visualFamilies?: string[]; coverage?: {label:string;covered:boolean;detail:string}[] }
export interface CandidateSegment { id: string; subtitleIndices: number[]; start: number; end: number; text: string; intent: string; contentRelation: string; reason: string; candidates: CandidateOption[]; recommendedCandidateId: string; selectedCandidateId: string | null; warnings: string[] }
export interface CandidatePlan { revision: number; style: VisualStyle; segments: CandidateSegment[] }
export interface CandidateInput { name: string; subtitles: SrtLine[]; duration: number; fps: number; excludedIndices?: number[]; backgroundUrl?: string }

const object = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('候选格式不完整'); return v as Record<string, unknown>; };
const text = (v: unknown, max = 1000) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const identifier = (v: unknown, fallback: string) => typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : fallback;
const color = (v: unknown) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);
export const STYLE_FONTS = ['default', 'PingFang SC', 'Songti SC', 'Menlo'];

/** 源码与完整 CSS 级联已核对的面板，不将名称、玻璃字样或普通暗牌作为证据。 */
export function candidateHasGlassPanel(card: CandidateCard): boolean {
  if (card.end <= card.start) return false;
  const p = card.params;
  const numberOr = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const translucent = (value: unknown, fallback: number) => {
    const alpha = Math.max(0, Math.min(1, numberOr(value, fallback)));
    return alpha > 0 && alpha < 1;
  };
  // Term/Quote 使用 .hud-glass 的主题半透明渐变；终端有固定半透明玻璃窗口。
  if (['term-card', 'quote-lockup', 'terminal-3d'].includes(card.kind)) return true;
  if (card.kind === 'step-timeline') {
    if (p.glass === undefined || p.glass === 'theme') return true;
    return ['dark', 'light'].includes(String(p.glass)) && translucent(p.glassAlpha, 0.6);
  }
  // 这些组件只有真实选中深／浅玻璃时才添加 .hud-glass，不用 glass 字段冒充任意名牌。
  if (['blur-text', 'type-shift', 'ring-metric', 'odometer', 'rank-bars', 'stat-proof'].includes(card.kind))
    return ['dark', 'light'].includes(String(p.glass)) && translucent(p.glassAlpha, 0.6);
  const speed = Math.max(0.01, numberOr(p.speed, 1));
  const span = (card.end - card.start) * speed;
  if (card.kind === 'vector-applications') {
    if (!translucent(p.backgroundAlpha, 0.78)) return false;
    let firstAt = 0;
    try { const times = parseItemTimes(p.itemTimesMs); if (times.length === 4) firstAt = times[0] / 1000; } catch { /* 组件回退首框零点入场。 */ }
    const gridVisible = p.showGrid !== false && firstAt < span &&
      (numberOr(p.dimOpacity, 0.4) > 0 || firstAt < numberOr(p.gridDimAt, 8.55) + 0.6);
    return gridVisible || p.showDocument !== false && numberOr(p.docAt, 8.1) < span ||
      p.showEnterprise !== false && numberOr(p.enterpriseAt, 10.4) < span;
  }
  if (card.kind === 'full-chain') {
    const until = Math.min(span, numberOr(p.duration, 9.4), p.iris === false ? Infinity : numberOr(p.irisAt, 8.8) + numberOr(p.irisDuration, 0.55));
    return translucent(p.panelOpacity, 0.94) && [numberOr(p.row1At, 0.3), numberOr(p.row2At, 1.95), numberOr(p.row3At, 3.94)].some(at => at < until);
  }
  if (card.kind === 'market-evidence') {
    const until = Math.min(span, numberOr(p.duration, 7.9));
    return numberOr(p.chartHeaderAt, 0) < until ||
      translucent(p.evidencePanelOpacity, 0.58) && numberOr(p.evidenceAt, 3.34) < until;
  }
  // Checklist 只有勾选框；PinBoard 固定暗牌；EntityChips 是黑白名牌。
  // PunchPill 在正式导出切为实底，因此不能用预览半透明药丸证明 MOV 玻璃本体。
  return false;
}

export function normalizeStyleOptions(raw: unknown): VisualStyle[] {
  const options = Array.isArray(raw) ? raw : object(raw).styles;
  if (!Array.isArray(options) || !options.length) throw new Error('没有返回可选择的视觉风格');
  const styles: VisualStyle[] = [], seen = new Set<string>();
  for (const [index, value] of options.slice(0, 3).entries()) {
    const s = object(value), id = identifier(s.id, 'style-' + (index + 1));
    if (seen.has(id) || !text(s.name, 100) || !['dark', 'light'].includes(String(s.theme)) || !color(s.accent) || !color(s.inkColor) || !STYLE_FONTS.includes(String(s.font))) continue;
    seen.add(id);
    styles.push({ id, name: text(s.name, 100), description: text(s.description), theme: s.theme as 'dark' | 'light', accent: String(s.accent), inkColor: String(s.inkColor), font: String(s.font) });
  }
  if (!styles.length) throw new Error('视觉风格缺少有效配色、字体或主题');
  return styles;
}

function normalizeParams(value: unknown, effect: CatalogEntry, style: VisualStyle) {
  const overrides = object(value ?? {}), allowed = new Set([...Object.keys(effect.defaults), ...effect.controls.map(c => c.key)]);
  for (const [key, v] of Object.entries(overrides)) {
    if (!allowed.has(key) || ['__proto__', 'prototype', 'constructor'].includes(key) || key.startsWith('__')) throw new Error(`${effect.name} 不支持参数 ${key}`);
    if (!['number', 'string', 'boolean'].includes(typeof v) || typeof v === 'number' && !Number.isFinite(v)) throw new Error(`参数 ${key} 的值无效`);
    const control = effect.controls.find(c => c.key === key);
    if (control?.type === 'range' && (typeof v !== 'number' || v < control.min || v > control.max)) throw new Error(`参数 ${key} 超出范围`);
    if (control?.type === 'select' && !control.options.some(o => o.value === v)) throw new Error(`参数 ${key} 的选项无效`);
    const numericText = control?.type === 'text' && typeof effect.defaults[key] === 'number' && typeof v === 'number';
    if (control?.type === 'toggle' && typeof v !== 'boolean' || ['text', 'textarea', 'color', 'media'].includes(control?.type ?? '') && typeof v !== 'string' && !numericText) throw new Error(`参数 ${key} 的类型无效`);
  }
  const params = { ...effect.defaults, ...overrides };
  if (effect.controls.some(c => c.key === 'accent' && c.type === 'color')) params.accent = style.accent;
  const themeControl = effect.controls.find(c => c.key === 'theme');
  if (themeControl?.type === 'select' && themeControl.options.some(o => o.value === style.theme)) params.theme = style.theme;
  return params;
}

function validateAssets(params: Record<string, unknown>, effect: CatalogEntry, input: CandidateInput) {
  const known = new Set(Object.entries(effect.defaults).filter(([key, value]) => /Src$/.test(key) && typeof value === 'string' && value).map(([, value]) => String(value)));
  const structured = (key: string, column: number, values: Record<string, unknown>) => String(values[key] ?? '').split('\n').filter(Boolean).map(line => line.split('|')[column]?.trim() ?? '').filter(Boolean);
  if (effect.id === 'full-chain') structured('platformIcons', 1, effect.defaults).forEach(src => known.add(src));
  if (effect.id === 'market-evidence') structured('rows', 5, effect.defaults).forEach(src => known.add(src));
  const slots = iconSlots(effect);
  const allowed = (src: string, icon = false) => !src || known.has(src) || icon && isGeneratedIconSource(src) || src === input.backgroundUrl && /\.(?:png|jpe?g|webp)(?:\?|$)/i.test(src);
  for (const [key, value] of Object.entries(params)) if (/Src$/.test(key) && key !== 'camSrc' && typeof value === 'string' && !allowed(value, slots.some(slot => slot.key === key))) throw new Error('图片素材须来自当前模板已有素材或本期实际导入背景，不能编造路径');
  const nested = effect.id === 'full-chain' ? structured('platformIcons', 1, params) : effect.id === 'market-evidence' ? structured('rows', 5, params) : [];
  if (nested.some(src => !allowed(src, true))) throw new Error('条目图标须使用已有素材，不能编造图片路径');
}

function normalizeOption(value: unknown, n: number, segment: Omit<CandidateSegment, 'candidates' | 'recommendedCandidateId' | 'selectedCandidateId' | 'warnings'>, input: CandidateInput, catalog: CatalogEntry[], style: VisualStyle): CandidateOption {
  const c = object(value), id = identifier(c.id, 'option-' + (n + 1)), rawCards = c.cards;
  if (!Array.isArray(rawCards) || rawCards.length > 3) throw new Error('一个方案最多组合三个已有动效');
  if (!['clear', 'variation', 'creative'].includes(String(c.approach)) || !text(c.expression)) throw new Error('候选缺少画面表达或方案类型');
  const timingNotes: string[] = [text(c.timing_note ?? c.timingNote)].filter(Boolean);
  const cards = rawCards.map((value, layerIndex) => {
    const layer = object(value), kind = String(layer.template_id ?? layer.kind ?? '');
    const effect = catalog.find(e => e.id === kind);
    if (!effect || kind === 'caption-track') throw new Error('候选使用了不存在的动效或重复字幕层');
    if (kind === 'focus-card' && !/\.(?:mp4|mov|webm)(?:\?|$)/i.test(input.backgroundUrl ?? '')) throw new Error('人物运镜需要先导入真实背景视频');
    if (kind === 'ui-callout' && !input.backgroundUrl && rawCards.length === 1) throw new Error('圈选画面需要真实背景或组合中可定位的对象');
    const start = layer.start === undefined ? segment.start : Number(layer.start), end = layer.end === undefined ? segment.end : Number(layer.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < segment.start - 0.001 || end > segment.end + 0.001 || end <= start) throw new Error('候选动效时间须位于本段字幕范围内');
    const params = normalizeParams(layer.parameter_overrides ?? layer.params, effect, style);
    validateAssets(params, effect, input);
    if(kind==='growth-curve') {
      const values=parseGrowthPoints(String(params.points??'')).map(point=>point.value);
      const sourceValues=new Set((segment.text.match(/[-+]?\d+(?:\.\d+)?/g)??[]).map(Number));
      if(values.length<2 || values.some(value=>!Number.isFinite(value)||!sourceValues.has(value)))throw new Error('增长曲线需要本段真实有序数值，不能用默认数字代替积累示意');
    }
    if (typeof params.dimAt === 'number' && params.dimAt > 0 && (params.dimAt < start || params.dimAt > end)) throw new Error('讲过变浅时间必须位于卡片起止时间内，0表示关闭');
    if (typeof params.camSrc === 'string' && params.camSrc && params.camSrc !== input.backgroundUrl) throw new Error('人物视频只能使用本期实际导入的背景');
    if (Array.isArray(layer.items) && layer.items.length) {
      if (!effect.controls.some(control => control.key === 'itemTimesMs')) throw new Error(`${effect.name} 不支持逐项时间`);
      const exactCues = new Set<number>(), times: number[] = [], itemTexts: string[] = [];
      for (const value of layer.items) {
        const item = object(value), match = typeof item.cue_id === 'string' ? /^cue:(\d+)$/.exec(item.cue_id) : null;
        const cueIndex = match ? Number(match[1]) : -1, cue = input.subtitles[cueIndex], time = Number(item.time);
        if (!segment.subtitleIndices.includes(cueIndex) || !cue || !text(item.text) || !Number.isFinite(time) || time < start || time >= end || !['cue_start', 'estimated'].includes(String(item.basis))) throw new Error('逐项时间必须引用本段字幕，并标明精确起点或估算');
        if (item.basis === 'cue_start') {
          if (exactCues.has(cueIndex) || Math.abs(time - cue.start) > 0.001) throw new Error('同一字幕中多个条目须标记 estimated，不能重复标记精确字幕起点');
          exactCues.add(cueIndex);
        } else {
          if (time < cue.start || time >= cue.end) throw new Error('估算逐项时间须位于对应字幕范围内');
          timingNotes.push('逐项时间包含字幕范围内的估算，请听看核对。');
        }
        times.push(Math.round((time - start) * 1000)); itemTexts.push(text(item.text).replace(/\|/g, '／'));
      }
      const listKey = effect.capability?.itemListKey ?? (effect.controls.some(c=>c.key==='items')?'items':undefined);
      if (listKey && effect.controls.some(c => c.key === listKey)) params[listKey] = itemTexts.join('|');
      else {
        const keys = effect.capability?.itemTextKeys ?? [];
        if (effect.capability?.fixedItemCount !== itemTexts.length || keys.length !== itemTexts.length) throw new Error('该模板的逐项文案格式未支持');
        keys.forEach((key, i) => { params[key] = itemTexts[i]; });
      }
      params.itemTimesMs = times.join(',');
    }
    if (typeof params.itemTimesMs === 'string' && params.itemTimesMs.trim()) {
      if (!effect.controls.some(c => c.key === 'itemTimesMs')) throw new Error('模板不支持逐项出现时间');
      const listKey=effect.capability?.itemListKey ?? 'items';
      const times = parseItemTimes(params.itemTimesMs), count = typeof params[listKey] === 'string' ? String(params[listKey]).split('|').filter(s => s.trim()).length : effect.capability?.fixedItemCount ?? 0;
      const timingSpeed=itemTimingSpeed(kind,params.speed);
      if (!count || times.length !== count || times.some(t => t / timingSpeed >= (end - start) * 1000)) throw new Error('逐项时间数量须与条目一致，并位于卡片时长内');
      if (!Array.isArray(layer.items)) timingNotes.push('逐项时间来自方案估算，请听看核对。');
    }
    const contentKeys = effect.capability?.contentKeys ?? [];
    if (contentKeys.length && !contentKeys.some(key => key in object(layer.parameter_overrides ?? layer.params ?? {})) && !(Array.isArray(layer.items) && layer.items.length)) throw new Error('请填写本期画面文案，不能沿用默认例文');
    if (['pin-board', 'checklist'].includes(kind) && (typeof params.items !== 'string' || !params.items.trim())) throw new Error('逐项模板必须填写本期条目');
    if (kind === 'terminal-3d' && typeof params.lines === 'string') {
      const seconds = params.lines.replace(/\|/g, '\n').length / (Number(params.cps) || 26) / (Number(params.speed) || 1);
      if (seconds > end - start || seconds * (Number(params.speed) || 1) > 30) throw new Error('终端文字无法在本段时长内打完，请缩短文字');
      timingNotes.push('终端按字符连续打字，无法逐行精确对齐口播。');
    } else if (!effect.controls.some(c => c.key === 'itemTimesMs') && ['enumeration', 'sequence'].includes(segment.contentRelation)) {
      timingNotes.push('此模板采用原生入场节奏，逐项时间需在预览中核对。');
    }
    const motionStates=parseMotionStates(params.motionStates);
    if(motionStates.some(s=>s.atMs+(s.durationMs??0)>(end-start)*1000))throw new Error('动作变化须在本卡时长内完成');
    return { id: `${segment.id}--${id}--layer${layerIndex + 1}`, kind, start, end, params, role:text(layer.role,300)||undefined };
  });
  const coverage:NonNullable<CandidateOption['coverage']>=[];
  if(/玻璃卡片.*(?:弹出|出现)|(?:弹出|出现).*玻璃卡片/.test(segment.text)) {
    const glass=cards.some(candidateHasGlassPanel);
    coverage.push({label:'玻璃卡片本体',covered:glass,detail:glass?'已配置实际半透明卡片或面板层，入场时点需预览核对':'当前未配置有效半透明面板，文字、名牌或关闭的玻璃底不能替代本体'});
  }
  if(/(?:改成|改为|换成|变成).{0,4}(?:紫色|红色|蓝色)/.test(segment.text)) {
    const changing=cards.some(card=>{const states=parseMotionStates(card.params.motionStates).filter(s=>s.accentColor);return new Set(states.map(s=>s.accentColor)).size>=2 && states.some(s=>s.atMs>0);});
    coverage.push({label:'颜色变化',covered:changing,detail:changing?'实际配置了颜色前后状态':'当前仅说明修改要求，没有演示颜色变化'});
  }
  if(/往右(?:挪|移)|向右移/.test(segment.text)) {
    const moving=cards.some(card=>parseMotionStates(card.params.motionStates).some(s=>s.atMs>0 && typeof s.offsetX==='number' && s.offsetX>Number(card.params.offsetX??0)));
    coverage.push({label:'向右移动',covered:moving,detail:moving?'实际配置了位置变化':'当前仅说明修改要求，没有演示位置变化'});
  }
  return { id, label: text(c.label, 100) || `方案 ${n + 1}`, approach: c.approach as CandidateOption['approach'], expression: text(c.expression), cards, coverage, timingNote: [...new Set(timingNotes)].join('；') || undefined, visualFamilies: [...new Set(cards.map(card => catalog.find(e => e.id === card.kind)?.capability?.visualFamily ?? card.kind))] };
}

export function normalizeCandidatePlan(raw: unknown, input: CandidateInput, catalog: CatalogEntry[], style: VisualStyle): CandidatePlan {
  validateSubtitles(input.subtitles, input.duration);
  const excluded = validateExcludedIndices(input.excludedIndices ?? [], input.subtitles), value = object(raw);
  if (Number(value.duration) !== input.duration || !Array.isArray(value.segments) || !value.segments.length) throw new Error('候选方案改变时长或缺少完整分段');
  const seen = new Set<number>(), ids = new Set<string>(), segments: CandidateSegment[] = [];
  for (const [n, segmentValue] of value.segments.entries()) {
    const s = object(segmentValue);
    if (!Array.isArray(s.cue_ids) || !s.cue_ids.length) throw new Error('每段候选都需要引用字幕');
    const indices = s.cue_ids.map(v => typeof v === 'string' && /^cue:\d+$/.test(v) ? Number(v.slice(4)) : -1);
    if (indices.some((i, p) => !input.subtitles[i] || seen.has(i) || p > 0 && i !== indices[p - 1] + 1)) throw new Error('候选分段的字幕必须连续、有效且不重复');
    indices.forEach(i => seen.add(i));
    const isExcluded = indices.every(i => excluded.includes(i));
    if (!isExcluded && indices.some(i => excluded.includes(i))) throw new Error('指定留空句须单独分段');
    const id = identifier(s.segment_key ?? s.id, 'segment-' + (n + 1));
    if (ids.has(id)) throw new Error('候选段落 ID 重复'); ids.add(id);
    const base = { id, subtitleIndices: indices, start: input.subtitles[indices[0]].start, end: Math.max(...indices.map(i => input.subtitles[i].end)), text: indices.map(i => input.subtitles[i].text).join(' '), intent: text(s.goal ?? s.intent), contentRelation: text(s.content_relation ?? s.contentRelation, 100) || 'other', reason: text(s.reason) };
    const warnings: string[] = [], candidates: CandidateOption[] = [], fingerprints = new Set<string>();
    const options = isExcluded ? [{ id: 'blank', label: '按要求留空', approach: 'clear', expression: '此处保留原画面和字幕。', cards: [] }] : s.candidates;
    if (!Array.isArray(options) || !options.length) throw new Error(`第 ${n + 1} 段没有可选方案`);
    for (const [i, option] of options.slice(0, 3).entries()) {
      try {
        const candidate = normalizeOption(option, i, base, input, catalog, style);
        const fingerprint = JSON.stringify(candidate.cards.map(({ id: _id, ...card }) => card));
        if (fingerprints.has(fingerprint) || candidates.some(c => c.id === candidate.id)) { warnings.push('已合并重复的画面方案。'); continue; }
        fingerprints.add(fingerprint); candidates.push(candidate);
      } catch (error) { warnings.push(`方案 ${i + 1} 未保留：${error instanceof Error ? error.message : '格式无效'}`); }
    }
    if (!candidates.length) throw new Error(`第 ${n + 1} 段没有可执行候选：${warnings.join('；')}`);
    segments.push({ ...base, candidates, recommendedCandidateId: candidates[0].id, selectedCandidateId: isExcluded ? candidates[0].id : null, warnings });
  }
  if (seen.size !== input.subtitles.length) throw new Error('候选方案必须覆盖全部字幕，包括过渡留空句');
  segments.sort((a, b) => a.start - b.start);
  const plan = { revision: 1, style: structuredClone(style), segments };
  recommendCandidates(plan);
  return plan;
}

function recommendCandidates(plan: CandidatePlan) {
  // Recommend across the film using actual visual families; recommendations never confirm a choice.
  const recent: string[][] = [];
  const usage=new Map<string,number>();
  for (const segment of plan.segments) {
    const families = (c: CandidateOption) => c.visualFamilies ?? c.cards.map(card => card.kind);
    const score = (c: CandidateOption) => (c.approach === 'clear' ? 1 : 0.95) - (c.coverage??[]).filter(item=>!item.covered).length*.35 - recent.slice(-2).reduce((sum, previous) => sum + families(c).filter(f => previous.includes(f)).length * 0.18, 0) - families(c).reduce((sum,f)=>sum+(usage.get(f)??0)*.04,0);
    const recommendation = segment.candidates.reduce((best, c) => score(c) > score(best) ? c : best);
    segment.recommendedCandidateId = recommendation.id;
    const actual = segment.candidates.find(c => c.id === segment.selectedCandidateId) ?? recommendation;
    if (actual.cards.length) {recent.push(families(actual));families(actual).forEach(f=>usage.set(f,(usage.get(f)??0)+1));}
  }
}

export function chooseCandidate(plan: CandidatePlan, segmentId: string, candidateId: string): CandidatePlan {
  const next = structuredClone(plan), segment = next.segments.find(s => s.id === segmentId);
  if (!segment || !segment.candidates.some(c => c.id === candidateId)) throw new Error('候选不存在，请刷新后再选择');
  segment.selectedCandidateId = candidateId; next.revision++; recommendCandidates(next); return next;
}

function compile(plan: CandidatePlan, selections: { segment: CandidateSegment; candidate: CandidateOption }[], input: CandidateInput, projectId?: string): WorkflowDoc {
  return { version: 1, duration: input.duration, fps: input.fps, projectId, projectName: input.name, subtitles: structuredClone(input.subtitles), excludedRanges: rangesForIndices(input.subtitles, input.excludedIndices ?? []), theme: plan.style.theme, font: plan.style.font === 'default' ? undefined : plan.style.font, inkColor: plan.style.inkColor, accentColor: plan.style.accent,
    cam: /\.(?:mp4|mov|webm)(?:\?|$)/i.test(input.backgroundUrl ?? '') ? input.backgroundUrl : undefined,
    cards: selections.flatMap(({ segment, candidate }) => candidate.cards.map((card, n) => ({ ...structuredClone(card), source: { subtitleIndices: [...segment.subtitleIndices], contentType: segment.contentRelation, reason: candidate.expression, choiceSource: 'user' as const, feedback: '', timingNote: candidate.timingNote, segmentId: segment.id, candidateId: candidate.id, layerId: 'layer' + (n + 1), templateLocked: true, ...(card.iconBindings ? { iconBindings: structuredClone(card.iconBindings) } : {}) } }))) };
}
export function candidatePreviewDoc(plan: CandidatePlan, segmentId: string, candidateId: string, input: CandidateInput): WorkflowDoc {
  const segment = plan.segments.find(s => s.id === segmentId), candidate = segment?.candidates.find(c => c.id === candidateId);
  if (!segment || !candidate) throw new Error('预览候选不存在');
  return compile(plan, [{ segment, candidate }], input);
}
export function selectedCandidateDoc(plan: CandidatePlan, input: CandidateInput, projectId: string): WorkflowDoc {
  const selections = plan.segments.map(segment => {
    const candidate = segment.candidates.find(c => c.id === segment.selectedCandidateId);
    if (!candidate) throw new Error('请先选定每段方案，再开始整条审片');
    return { segment, candidate };
  });
  return compile(plan, selections, input, projectId);
}
