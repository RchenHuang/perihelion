import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {EffectDef} from '../src/effects/types.js';
import type {ImportedParams} from '../src/effects/imported/runtime.js';
import {cardLayout, detailTransform, metricFocus, metricTransform, parseDetailRows, parseMetricRows, parseStoryRows, storyTransform} from '../src/effects/imported/miniature-pack/narrative/model.js';
import reference from '../src/effects/imported/miniature-pack/narrative/params.reference.json' with {type: 'json'};
Reflect.set(globalThis, 'React', React);
const {miniatureStoryCardsDef: storyDef, miniatureMetricCardsDef: metricDef, miniatureDetailBoardDef: detailDef} = await import('../src/effects/imported/miniature-pack/narrative/index.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
const render = (def: EffectDef<ImportedParams>, time: number, params: Record<string, unknown> = {}, speed = 1) => renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(def.Component, {params: {...def.defaults, ...params, __start: 90, __t: 90 + time}, playToken: 0})));

test('三种条目均可删空、增至20项并重排，卡列自动换行且保持有限边界', () => {
  for (const count of [1, 3, 4, 8, 20]) {
    const layout = cardLayout(count, {x: 140, y: 410, width: 1640, height: 280, gap: 30, columns: 0, minWidth: 330});
    assert.equal(layout.length, count);
    assert.ok(layout.every(rect => [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= 1780.01 && rect.y + rect.height <= 980.01));
    const text = Array.from({length: count}, (_, i) => `卡${i}|EN|行一/行二|1,2|gear|0|||||0|1`).join('\n');
    assert.equal(parseStoryRows(text).length, count);
    assert.equal((render(storyDef, 3, {cards: text}).match(/data-story-card=/g) ?? []).length, count);
  }
  assert.deepEqual(parseStoryRows(''), []); assert.deepEqual(parseMetricRows(''), []); assert.deepEqual(parseDetailRows(''), []);
  assert.doesNotMatch(render(storyDef, 3, {cards: ''}), /data-story-card=/);
  assert.doesNotMatch(render(metricDef, 3, {cards: ''}), /data-metric-card=/);
  assert.doesNotMatch(render(detailDef, 3, {items: ''}), /data-detail-item=/);
  assert.equal(parseStoryRows('B|EN|乙|1\nA|EN|甲|2')[0].label, 'B');
});
test('叙事逐行点亮并保留，图标跟随内容，回拖与倍速重建相同画面', () => {
  const p = {cards: '开始|BEGIN|第一行/第二行|1,3|grid|0|||||0|1', exitAt: 8};
  assert.match(render(storyDef, .5, p), /data-story-lit="0"/);
  assert.match(render(storyDef, 2, p), /data-story-lit="1"/);
  assert.match(render(storyDef, 4, p), /data-story-lit="2"/);
  const early = render(storyDef, 2, p); render(storyDef, 9, p);
  assert.equal(render(storyDef, 2, p), early);
  assert.equal(render(storyDef, 1, p, 2), early);
});
test('叙事按每卡来源回收，可独立覆盖统一退场秒，回收末端完全隐藏', () => {
  const row = parseStoryRows('开始|BEGIN|行|0|gear|0|10|300|200||0|1')[0], rect = {x: 100, y: 400, width: 500, height: 240};
  const options = {sourceX: 960, sourceY: 540, enterDuration: .4, exitDuration: .5, sourceScale: .05, enterRise: 24, exitAt: 8, exitStagger: .1};
  assert.equal(storyTransform(row, rect, 9, options, 0).exit, 0);
  const done = storyTransform(row, rect, 11, options, 0);
  assert.equal(done.opacity, 0); assert.ok(Math.abs(done.scale - .05) < 1e-10); assert.equal(done.x + rect.width / 2, 300); assert.equal(done.y + rect.height / 2, 200);
  const first = storyTransform({...row, leave: Infinity}, rect, 8.1, options, 0), last = storyTransform({...row, leave: Infinity}, rect, 8.1, options, 3);
  assert.ok(first.exit > 0 && last.exit === 0);
});
test('指标卡从源点经阶梯展开至横排，数值可为短字且焦点可重复切回', () => {
  const rows = parseMetricRows('A|table|1|张|说明|0|2|2||||0|1\nB|file|完成||说明|.1|4|4||||0|1');
  const rect = {x: 140, y: 410, width: 390, height: 280}, options = {sourceX: 1300, sourceY: 450, sourceScale: .04, flyDuration: .6, spreadAt: 1, spreadDuration: .5, stairX: 240, stairY: 34, centerX: 960, centerY: 530};
  const source = metricTransform(rows[0], rect, 0, 0, rows.length, options), stair = metricTransform(rows[0], rect, .8, 0, rows.length, options), final = metricTransform(rows[0], rect, 2, 0, rows.length, options);
  assert.equal(source.x + rect.width / 2, 1300); assert.equal(source.scale, .04); assert.equal(stair.spread, 0); assert.equal(stair.enter, 1); assert.equal(final.x, rect.x); assert.equal(final.y, rect.y); assert.equal(final.scale, 1);
  assert.equal(metricFocus(rows, 1), -1); assert.equal(metricFocus(rows, 3), 0); assert.equal(metricFocus(rows, 5), 1); assert.equal(metricFocus(rows, 7, '6|1'), 0);
  assert.match(render(metricDef, 5, {cards: 'B|file|完成||说明|0|2|2||||0|1'}), /完成/);
  assert.match(render(metricDef, 3, {cards: 'B|file||||0|2|2||||0|1'}), /data-metric-revealed="true"/);
});
test('详情板从任意卡锚点展开和收回，独立多图显现，闭合后可交接任意卡', () => {
  const target = {x: 130, y: 345, width: 1660, height: 430}, anchor = {x: 570, y: 410, width: 390, height: 280}, options = {openAt: 1, openDuration: .7, closeAt: 5, closeDuration: .6, sourceWidth: 380, sourceHeight: 110};
  const before = detailTransform(0, target, anchor, options), expanded = detailTransform(3, target, anchor, options), after = detailTransform(6, target, anchor, options);
  assert.equal(before.opacity, 0); assert.equal(expanded.width, 1660); assert.equal(expanded.x, 130); assert.equal(after.opacity, 0); assert.equal(after.width, 380); assert.equal(after.x + after.width / 2, anchor.x + anchor.width / 2);
  const early = render(detailDef, 2, {showHandoff: true}); render(detailDef, 8, {showHandoff: true});
  assert.equal(render(detailDef, 2, {showHandoff: true}), early);
  assert.equal(render(detailDef, 1, {showHandoff: true}, 2), early);
  assert.match(render(detailDef, 6.1, {showHandoff: true}), /data-detail-handoff/);
});
test('原生内容与整图替换互斥，图片有导出预载标记，配色进入实际排版', () => {
  const story = render(storyDef, 2, {cards: '不显示的原生字|EN|不显示正文|0|gear|0||||/photo.png|0|1'});
  assert.match(story, /data-motion-image="true"/); assert.match(story, /src="\/photo.png"/); assert.doesNotMatch(story, /不显示正文/);
  const metric = render(metricDef, 2, {cards: '不显示标题|file|3|张|脚注|0|1|1|||/photo.png|0|1'});
  assert.match(metric, /src="\/photo.png"/); assert.doesNotMatch(metric, /不显示标题/);
  const board = render(detailDef, 3, {boardSrc: '/board.png', title: '原生标题'});
  assert.match(board, /src="\/board.png"/); assert.doesNotMatch(board, /原生标题/);
  const native = render(storyDef, 3, {panelColor: '#112233', textColor: '#445566', accent: '#778899'});
  assert.match(native, /background:#112233/); assert.match(native, /#445566/); assert.match(native, /#778899/);
});
test('卡片与详情视频按行入场、起播秒和倍速同步，导出元数据不丢失', () => {
  const metric = render(metricDef, 2, {cards: '录屏|file|1||说明|3|4|4|||/demo.mov|12|1.5'}, 2);
  assert.match(metric, /data-t-start="91.5"/); assert.match(metric, /data-fx-clip="12"/); assert.match(metric, /data-fx-rate="3"/);
  const item = render(detailDef, 2, {items: '/demo.mov|录屏|2|8|1.25'}, 2);
  assert.match(item, /data-t-start="91"/); assert.match(item, /data-fx-clip="8"/); assert.match(item, /data-fx-rate="2.5"/);
  const board = render(detailDef, 2, {boardSrc: '/board.mov', boardIn: 4, boardRate: 1.5, openAt: 1}, 2);
  assert.match(board, /data-t-start="90.5"/); assert.match(board, /data-fx-clip="4"/); assert.match(board, /data-fx-rate="3"/);
});
test('源段参数保留三卡、四卡和详情三图，指标卡后段焦点交接给第3卡', () => {
  assert.equal(parseStoryRows(reference.story.params.cards).length, 3);
  const metric = parseMetricRows(reference.metric.params.cards); assert.equal(metric.length, 4);
  assert.equal(parseDetailRows(reference.detail.params.items).length, 3);
  assert.equal(metricFocus(metric, 12.5, reference.metric.params.focusEvents), 2);
  assert.ok(reference.detail.params.closeAt + reference.detail.params.closeDuration < reference.metric.params.duration);
});

// The global editor dimAt is absolute timeline time; local dim timing must stay namespaced.
test("local metric dim timing cannot activate the editor global dimAt",()=>{assert.equal(Object.hasOwn(metricDef.defaults,"dimAt"),false);assert.ok(Object.hasOwn(metricDef.defaults,"dimOthersAt"));});
