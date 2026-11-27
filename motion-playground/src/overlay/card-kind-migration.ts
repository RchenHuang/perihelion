import type { Control, EffectDef } from '../effects/types';
import { TEMPLATE_CAPABILITIES } from '../effects/template-usage';
import type { OverlayCard } from './types';
import { COMMON_CARD_CONTROLS } from './common-controls';
import { parseMotionStates } from './motion-states';

type Template = Pick<EffectDef<Record<string, unknown>>, 'id' | 'name' | 'defaults' | 'controls' | 'capability'>;
type ContentRole = 'title' | 'body' | 'list' | 'exact';
export type CardKindMigration = { ok: true; changed: boolean; card: OverlayCard } | { ok: false; message: string };
const commonKeys = new Set(COMMON_CARD_CONTROLS.map(control => control.key));
const titleKeys = new Set(['title', 'heading', 'headline', 'term']);
const bodyKeys = new Set(['text', 'body', 'description', 'def', 'quote', 'caption', 'subtitle', 'label']);
const exactKeys = new Set(['en', 'author', 'kicker', 'kickerZh', 'footEn', 'footZh', 'note', 'unit', 'prefix', 'suffix']);
const presentationKeys = new Set(['theme', 'accent', 'position', 'side', 'corner', 'offsetX', 'offsetY', 'scale', 'speed', 'sfx', 'accentColor', 'motionStates', 'dimAt', 'dimMode', 'glass', 'glassAlpha', 'font', 'fontSize', 'inkColor']);
const geometryKeys = new Set(['ringW', 'ringH', 'width', 'height', 'radius', 'padding', 'gap', 'duration']);
const businessNumberKeys = new Set(['value', 'max', 'count', 'total', 'amount', 'price', 'cost', 'originalCost', 'newCost', 'enterpriseCount']);
// Only these verified auxiliary examples are expendable, and only while unchanged from the source default.
const auxiliaryExamples: Record<string, Record<string, string>> = {
  'term-card': { en: 'Term Card' },
  'quote-lockup': { author: '— 署名放这里' },
  'stat-proof': { kicker: 'EN KICKER · HERE', kickerZh: '中文小注写在这', footEn: 'EN FOOTNOTE · SOURCE', footZh: '数字的出处写在这' },
  'growth-curve': { kicker: 'GROWTH · EN KICKER', kickerZh: '什么在增长写在这' },
};
const listKeys: Record<string, string> = { 'blur-text': 'text', 'type-shift': 'lines', checklist: 'items', 'pin-board': 'items', 'step-timeline': 'steps' };
const structuredTemplates = new Set(['caption-track', 'chapter-bar', 'entity-chips', 'terminal-3d', 'focus-card', 'media-showcase']);
const dangerousKeys = new Set(['__proto__', 'prototype', 'constructor']);

const capability = (template: Template) => template.capability ?? TEMPLATE_CAPABILITIES[template.id];
function contentFields(template: Template) {
  const timing = new Set(capability(template)?.timingKeys ?? []);
  const fields = new Set(capability(template)?.contentKeys ?? []);
  for (const control of template.controls) if (['text', 'textarea', 'media'].includes(control.type) && !timing.has(control.key)) fields.add(control.key);
  for (const key of fields) if (commonKeys.has(key) || presentationKeys.has(key) || key.startsWith('__') || dangerousKeys.has(key)) fields.delete(key);
  return [...fields];
}
function role(key: string, template: Template): ContentRole | undefined {
  if (key === (listKeys[template.id] ?? capability(template)?.itemListKey) || ['items', 'steps'].includes(key)) return 'list';
  if (titleKeys.has(key)) return 'title';
  if (bodyKeys.has(key)) return 'body';
  if (exactKeys.has(key)) return 'exact';
  return undefined;
}
function accepts(control: Control | undefined, value: unknown) {
  if (!control) return false;
  if (control.type === 'range') return typeof value === 'number' && Number.isFinite(value) && value >= control.min && value <= control.max;
  if (control.type === 'select') return control.options.some(option => option.value === value);
  if (control.type === 'toggle') return typeof value === 'boolean';
  if (control.type === 'color') return typeof value === 'string' && (!value || /^#[\da-f]{6}$/i.test(value));
  return typeof value === 'string';
}

/** Preserve all authored text in compatible slots; keep structured data and attribution explicit. */
export function migrateCardKind(card: OverlayCard, source: Template, target: Template): CardKindMigration {
  if (card.kind === target.id) return { ok: true, changed: false, card };
  const reject = (detail: string): CardKindMigration => ({ ok: false, message: `未更换为「${target.name}」：${detail}。原卡内容和时间均已保留，请选择可承载这些内容的模板。` });
  if (structuredTemplates.has(source.id) || structuredTemplates.has(target.id)) return reject('该模板含结构化字幕、实体、命令或媒体布局，需要逐字段安排，不能自动迁移');
  const sourceFields = contentFields(source), targetFields = contentFields(target);
  const numericKeys = (template: Template) => [...(capability(template)?.numericKeys ?? []), ...template.controls.filter(control => businessNumberKeys.has(control.key)).map(control => control.key)];
  const numericFields = [...new Set([...numericKeys(source), ...numericKeys(target)])];
  if(numericFields.length)return reject(`含独立数值字段 ${numericFields.join('、')}，不能将数值关系猜成普通文案`);
  const sourceValues = { ...source.defaults, ...card.params };
  const controls = new Map([...COMMON_CARD_CONTROLS, ...target.controls].map(control => [control.key, control]));
  const unsupportedTarget = targetFields.filter(key => !role(key, target));
  if (unsupportedTarget.length) return reject(`目标需要独立的结构化字段：${unsupportedTarget.join('、')}`);
  const unsupportedSource = sourceFields.filter(key => sourceValues[key] !== undefined && sourceValues[key] !== '' && (!role(key, source) || typeof sourceValues[key] !== 'string'));
  if (unsupportedSource.length) return reject(`无法无损迁移原字段：${unsupportedSource.join('、')}`);

  const params = structuredClone(target.defaults);
  // Target examples must never appear as the user's authored content.
  for (const key of targetFields) if (typeof params[key] === 'string') params[key] = '';
  for (const key of [...presentationKeys, ...geometryKeys]) {
    const value = sourceValues[key];
    if (!accepts(controls.get(key), value)) continue;
    if (key === 'motionStates') { try { parseMotionStates(value); } catch { continue; } }
    params[key] = value;
  }
  for (const key of ['position', 'side', 'corner']) {
    if (accepts(controls.get(key), sourceValues[key])) continue;
    const alias = source.controls.find(control => ['position', 'side', 'corner'].includes(control.key) && accepts(controls.get(key), sourceValues[control.key]));
    if (alias) params[key] = sourceValues[alias.key];
  }
  const fragments = sourceFields.filter(key => typeof sourceValues[key] === 'string' && String(sourceValues[key]).trim() && !(sourceValues[key] === source.defaults[key] && sourceValues[key] === auxiliaryExamples[source.id]?.[key])).map(key => ({ key, value: String(sourceValues[key]), role: role(key, source)! }));
  const assigned = new Set<string>();
  const assign = (key: string, value: string) => {
    if (!accepts(controls.get(key), value)) return false;
    params[key] = value; assigned.add(key); return true;
  };
  // Attribution and auxiliary facts must keep their own named slot, never be folded into prose.
  for (const fragment of fragments.filter(fragment => fragment.role === 'exact')) {
    if (!targetFields.includes(fragment.key) || role(fragment.key, target) !== 'exact' || !assign(fragment.key, fragment.value)) return reject(`目标没有承载「${fragment.key}」的同义字段，不能丢弃来源或限定信息`);
  }
  const prose = fragments.filter(fragment => fragment.role !== 'exact');
  const destinations = new Map<string, string>();
  for (const fragment of prose) {
    const key = targetFields.find(key => role(key, target) === fragment.role)
      ?? targetFields.find(key => role(key, target) === 'body')
      ?? targetFields.find(key => role(key, target) === 'list')
      ?? (prose.length === 1 ? targetFields.find(key => role(key, target) === 'title') : undefined);
    if (!key) return reject(`目标无法同时容纳原「${fragment.key}」及其他内容`);
    destinations.set(fragment.key, key);
  }
  for (const key of new Set(destinations.values())) {
    // Keep every list item and title/body fragment, in source order. Plain fields use visible punctuation.
    const separator = role(key, target) === 'list' || target.id === 'quote-lockup' && key === 'quote' ? '|' : '；';
    const value = prose.filter(fragment => destinations.get(fragment.key) === key).map(fragment => {
      // Transfer rendered words, rather than exposing the source template's highlight syntax.
      let visible = fragment.value;
      if (source.id === 'step-timeline' && fragment.key === 'title' || source.id === 'blur-text' && fragment.key === 'text') visible = visible.replace(/\*([^*]+)\*/g, '$1');
      if (source.id === 'type-shift' && fragment.key === 'lines') visible = visible.split('|').map(line => line.trim().replace(/^\*/, '')).join('|');
      return visible.split('|').join(separator);
    }).join(separator);
    if (!assign(key, value)) return reject(`原文与目标「${key}」字段类型不兼容`);
  }
  const targetList = targetFields.find(key => role(key, target) === 'list' && assigned.has(key));
  const sourceList = sourceFields.find(key => role(key, source) === 'list');
  const count = targetList ? String(params[targetList]).split('|').filter(item => item.trim()).length : 0;
  if (sourceValues.checked !== undefined && Number(sourceValues.checked) !== 0 && !controls.has('checked')) return reject('原清单含已完成状态，目标无法保留这些勾选含义');
  if (controls.has('checked')) {
    const checked = sourceValues.checked ?? 0;
    if (!accepts(controls.get('checked'), checked)) return reject('已完成条目数超出目标可表达范围');
    params.checked = checked;
  }
  if (targetList && controls.has('revealed')) {
    const revealed = sourceValues.revealed ?? count;
    if (!accepts(controls.get('revealed'), revealed) || Number(revealed) < count && sourceValues.revealed === undefined) return reject(`原列表有 ${count} 条，超出目标完整显示范围`);
    params.revealed = revealed;
  }
  if (sourceList && targetList && controls.has('itemTimesMs') && typeof sourceValues.itemTimesMs === 'string' && sourceValues.itemTimesMs.trim()) {
    const times = sourceValues.itemTimesMs.split(',').map(Number);
    if (times.length !== count || times.some((value, index) => !Number.isFinite(value) || value < 0 || value > (card.end - card.start) * 1000 || index > 0 && value < times[index - 1])) return reject('逐项时间与列表不匹配，需要先核对原时间');
    params.itemTimesMs = sourceValues.itemTimesMs;
  }
  return { ok: true, changed: true, card: { ...card, kind: target.id, params } };
}
