import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateCardKind } from '../src/overlay/card-kind-migration.js';
import type { Control } from '../src/effects/types.js';
import type { OverlayCard } from '../src/overlay/types.js';
import { stepTimelineDef } from '../src/effects/hud/StepTimeline.js';
import { termCardDef } from '../src/effects/hud/TermCard.js';
import { quoteLockupDef } from '../src/effects/QuoteLockup.js';
import { blurTextDef } from '../src/effects/hud/BlurText.js';
import { punchPillDef } from '../src/effects/hud/PunchPill.js';
import { uiCalloutDef } from '../src/effects/hud/UICallout.js';
import type { EffectDef } from '../src/effects/types.js';

const text = (key: string): Control => ({ key, label: key, type: 'text' });
const range = (key: string, min: number, max: number): Control => ({ key, label: key, type: 'range', min, max, step: 1 });
const layout: Control[] = [range('offsetX', -700, 700), range('offsetY', -450, 450), { key: 'position', label: '位置', type: 'select', options: [{ label: '左', value: 'left' }, { label: '右', value: 'right' }] }];
const source = { id: 'authored-text', name: '标题正文', defaults: { title: '', description: '' }, controls: [text('title'), text('description'), ...layout] };
const term = { id: 'term-card', name: 'TermCard', defaults: { term: '术语卡', def: '示例定义', en: 'Term Card', position: 'right', offsetX: 0, offsetY: 0 }, controls: [text('term'), text('def'), text('en'), ...layout] };
const card = (kind: string, params: Record<string, unknown>): OverlayCard => ({ id: 'card-10', kind, start: 14, end: 21, seg: 'segment-3', params, source: { subtitleIndices: [3], contentType: 'definition', reason: '原始依据', choiceSource: 'user', feedback: '保留这个意思' } });

test('换术语卡保留标题正文、合法位置和来源，不带入目标示例文案或旧私有参数', () => {
  const original = card(source.id, { title: '透明视频', description: '保留透明通道的视频', position: 'left', offsetX: 120, offsetY: -60, scale: 1.4, oldOnly: '不能污染目标' });
  const snapshot = structuredClone(original);
  const result = migrateCardKind(original, source, term);
  assert.ok(result.ok);
  assert.equal(result.changed, true);
  assert.deepEqual(result.card.params, { term: '透明视频', def: '保留透明通道的视频', en: '', position: 'left', offsetX: 120, offsetY: -60, scale: 1.4 });
  assert.equal(result.card.id, original.id);
  assert.equal(result.card.start, 14); assert.equal(result.card.end, 21);
  assert.equal(result.card.seg, 'segment-3'); assert.deepEqual(result.card.source, original.source);
  assert.deepEqual(original, snapshot, '迁移不能修改原卡，撤销快照仍能恢复');
});

test('同模板切换为no-op且保留原对象，不重置内容或产生假修改', () => {
  const original = card('term-card', { term: '我的术语', def: '我的解释', en: '' });
  const result = migrateCardKind(original, term, term);
  assert.ok(result.ok); assert.equal(result.changed, false); assert.equal(result.card, original);
});

test('公共自定义颜色与动作只作样式处理，不能误认为未知正文；非法值不传播', () => {
  const original = card(source.id, { title: '标题', description: '正文', accentColor: '#9900ff', motionStates: '[{"atMs":0,"offsetX":50}]', position: 'top-left', offsetX: 10000, scale: '巨大', constructor: 'bad' });
  const result = migrateCardKind(original, source, term);
  assert.ok(result.ok);
  assert.equal(result.card.params.accentColor, '#9900ff');
  assert.equal(result.card.params.motionStates, original.params.motionStates);
  assert.equal(result.card.params.position, 'right'); assert.equal(result.card.params.offsetX, 0);
  assert.equal(result.card.params.scale, undefined);
  assert.equal(Object.hasOwn(result.card.params, 'constructor'), false);
  const invalid = migrateCardKind(card(source.id, { title: '标题', description: '正文', accentColor: 'javascript:bad', motionStates: '[{"atMs":0,"unknown":1}]' }), source, term);
  assert.ok(invalid.ok); assert.equal(invalid.card.params.accentColor, undefined); assert.equal(invalid.card.params.motionStates, undefined);
});

test('明确的列表字段可迁移，条目顺序、逐项时刻和完整可见条数保持', () => {
  const checklist = { id: 'checklist', name: '清单', defaults: { title: '', items: '', checked: 0 }, controls: [text('title'), text('items'), text('itemTimesMs'), range('checked', 0, 8)] };
  const timeline = { id: 'step-timeline', name: '步骤', defaults: { title: '', steps: '默认一|默认二', revealed: 2 }, controls: [text('title'), text('steps'), text('itemTimesMs'), range('revealed', 0, 6)] };
  const result = migrateCardKind(card('checklist', { title: '制作流程', items: '录音|校对|导出', checked: 0, itemTimesMs: '0,1000,2000' }), checklist, timeline);
  assert.ok(result.ok);
  assert.equal(result.card.params.steps, '录音|校对|导出'); assert.equal(result.card.params.title, '制作流程');
  assert.equal(result.card.params.revealed, 3); assert.equal(result.card.params.itemTimesMs, '0,1000,2000');
  assert.equal(Object.hasOwn(result.card.params, 'items'), false);
});

test('列表可全量合入正文，标题正文可全量合为单句，原卡仍可撤销', () => {
  const list = { id: 'pin-board', name: '要点', defaults: { title: '', subtitle: '', items: '' }, controls: [text('title'), text('subtitle'), text('items')] };
  const original = card('pin-board', { title: '三项能力', items: '文案|颜色|位置', subtitle: '' });
  const snapshot = structuredClone(original);
  const result = migrateCardKind(original, list, term);
  assert.ok(result.ok);
  assert.equal(result.card.params.term, '三项能力'); assert.equal(result.card.params.def, '文案；颜色；位置');
  assert.deepEqual(original, snapshot);
  const pill = { id: 'punch-pill', name: '短句', defaults: { text: '默认短句' }, controls: [text('text')] };
  const multiple = migrateCardKind(card(source.id, { title: '标题', description: '完整正文' }), source, pill);
  assert.ok(multiple.ok); assert.equal(multiple.card.params.text, '标题；完整正文');
  const titleOnly = { id: 'heading-only', name: '单标题', defaults: { heading: '' }, controls: [text('heading')] };
  assert.equal(migrateCardKind(card(source.id, { title: '标题', description: '完整正文' }), source, titleOnly).ok, false, '仅标题模板不能擅自将复杂正文变成标题');
});

test('不能丢署名、数值语义或已有完成状态；目标清单不凭默认值制造完成状态', () => {
  const quote = { id: 'quote-lockup', name: '引用', defaults: { quote: '', author: '' }, controls: [text('quote'), text('author')] };
  assert.equal(migrateCardKind(card(quote.id, { quote: '原话', author: '张老师' }), quote, term).ok, false);
  const metric = { id: 'odometer', name: '数量', defaults: { value: 0, unit: '', label: '', kicker: '' }, controls: [range('value', 0, 100), text('unit'), text('label'), text('kicker')] };
  assert.equal(migrateCardKind(card(metric.id, { value: 24, unit: '个', label: '模板' }), metric, term).ok, false);
  const customMetric={id:'custom-metric',name:'自定义数量',defaults:{title:'',count:0},controls:[text('title'),range('count',0,999)]};
  assert.equal(migrateCardKind(card(customMetric.id,{title:'真实模板数',count:24}),customMetric,term).ok,false,'缺少capability的数值模板也不能丢掉数据');
  const declaredMetric = { id: 'declared-metric', name: '声明数量', defaults: { title: '', scoreAmount: 0 }, controls: [text('title'), range('scoreAmount', 0, 999)], capability: { relations: ['metric'], description: '业务数量', contentKeys: ['title'], timingKeys: [], numericKeys: ['scoreAmount'] } };
  assert.equal(migrateCardKind(card(declaredMetric.id, { title: '得分', scoreAmount: 24 }), declaredMetric, term).ok, false, 'capability 声明的独立业务数字不能丢失');
  const checklist = { id: 'checklist', name: '清单', defaults: { title: '', items: '', checked: 3 }, controls: [text('title'), text('items'), range('checked', 0, 8)] };
  const pin = { id: 'pin-board', name: '要点', defaults: { title: '', subtitle: '', items: '' }, controls: [text('title'), text('subtitle'), text('items')] };
  assert.equal(migrateCardKind(card('checklist', { title: '', items: '已录音|已导出', checked: 2 }), checklist, pin).ok, false);
  const migrated = migrateCardKind(card('pin-board', { title: '接下来', subtitle: '', items: '录音|导出' }), pin, checklist);
  assert.ok(migrated.ok); assert.equal(migrated.card.params.checked, 0);
});

test('只忽略已核对且等于源默认的辅助占位，真实英文和署名不能被吞掉', () => {
  const target = punchPillDef as unknown as typeof source;
  const defaultEnglish = migrateCardKind(card('term-card', { ...termCardDef.defaults, term: '我的术语', def: '我的解释' }), termCardDef as unknown as typeof source, target);
  assert.ok(defaultEnglish.ok); assert.equal(defaultEnglish.card.params.text, '我的术语；我的解释');
  assert.equal(migrateCardKind(card('term-card', { ...termCardDef.defaults, term: '我的术语', def: '我的解释', en: 'Real Term' }), termCardDef as unknown as typeof source, target).ok, false);
  const defaultAuthor = migrateCardKind(card('quote-lockup', { ...quoteLockupDef.defaults, quote: '我的观点' }), quoteLockupDef as unknown as typeof source, term);
  assert.ok(defaultAuthor.ok); assert.equal(defaultAuthor.card.params.def, '我的观点'); assert.equal(defaultAuthor.card.params.en, '');
  assert.equal(migrateCardKind(card('quote-lockup', { ...quoteLockupDef.defaults, quote: '我的观点', author: '— 张老师' }), quoteLockupDef as unknown as typeof source, term).ok, false);
  const changedDefaults = { ...term, defaults: { ...term.defaults, en: 'Real Term' } };
  assert.equal(migrateCardKind(card('term-card', { term: '我的术语', def: '我的解释', en: 'Real Term' }), changedDefaults, target).ok, false, '不能仅因为等于源默认就删掉非占位文案');
});

test('真实圈注几何不是业务数值，跨模板迁移保留文案且不污染目标参数', () => {
  const ui = uiCalloutDef as unknown as typeof source;
  const toTerm = migrateCardKind(card(ui.id, { ...ui.defaults, label: '点击导入按钮', ringW: 420, ringH: 240, offsetX: 75 }), ui, term);
  assert.ok(toTerm.ok); assert.equal(toTerm.card.params.def, '点击导入按钮'); assert.equal(toTerm.card.params.offsetX, 75);
  assert.equal(Object.hasOwn(toTerm.card.params, 'ringW'), false);
  const toUi = migrateCardKind(card('punch-pill', { text: '点击导入按钮' }), punchPillDef as unknown as typeof source, ui);
  assert.ok(toUi.ok); assert.equal(toUi.card.params.label, '点击导入按钮'); assert.equal(toUi.card.params.ringW, ui.defaults.ringW);
  const toQuote = migrateCardKind(card('term-card', { ...termCardDef.defaults, term: '我的标题', def: '完整解释', position: 'left' }), termCardDef as unknown as typeof source, quoteLockupDef as unknown as typeof source);
  assert.ok(toQuote.ok); assert.equal(toQuote.card.params.side, 'left', '左右落位的 position/side 别名只在目标选项兼容时保留');
});

test('真实五种常用模板的20项切换全部保留标题、正文与每个条目', () => {
  const templates = [stepTimelineDef, termCardDef, quoteLockupDef, blurTextDef, punchPillDef] as unknown as EffectDef<Record<string, unknown>>[];
  const authored: Record<string, { params: Record<string, unknown>; words: string[] }> = {
    'step-timeline': { params: { title: '文件包', steps: 'TSX 画面组件|CSS 样式|TS 参数定义' }, words: ['文件包', 'TSX 画面组件', 'CSS 样式', 'TS 参数定义'] },
    'term-card': { params: { term: '透明视频', def: '保留透明通道的视频' }, words: ['透明视频', '保留透明通道的视频'] },
    'quote-lockup': { params: { quote: '先讲清楚|再做漂亮' }, words: ['先讲清楚', '再做漂亮'] },
    'blur-text': { params: { text: '文案|颜色|位置' }, words: ['文案', '颜色', '位置'] },
    'punch-pill': { params: { text: '需要人工确认' }, words: ['需要人工确认'] },
  };
  let total = 0;
  for (const from of templates) for (const to of templates) {
    if (from.id === to.id) continue;
    total++;
    const original = card(from.id, { ...from.defaults, ...authored[from.id].params });
    const snapshot = structuredClone(original);
    const migrated = migrateCardKind(original, from, to);
    assert.ok(migrated.ok, `${from.id} → ${to.id}: ${migrated.ok ? '' : migrated.message}`);
    const values = Object.values(migrated.card.params).filter(value => typeof value === 'string').join('\n');
    for (const word of authored[from.id].words) assert.ok(values.includes(word), `${from.id} → ${to.id} 丢失 ${word}`);
    if (to.id === 'term-card') assert.equal(migrated.card.params.en, '');
    if (to.id === 'quote-lockup') assert.equal(migrated.card.params.author, '');
    assert.deepEqual(original, snapshot);
  }
  assert.equal(total, 20);
});

test('迁移的是原模板可见文字，不把高亮语法显示成星号', () => {
  const migrated = migrateCardKind(card('step-timeline', { ...stepTimelineDef.defaults, title: '*context*', steps: '准备对话消息|整理后发送', revealed: 2 }), stepTimelineDef as unknown as typeof source, termCardDef as unknown as typeof source);
  assert.ok(migrated.ok);
  assert.equal(migrated.card.params.term, 'context');
  assert.equal(migrated.card.params.def, '准备对话消息；整理后发送');
});
