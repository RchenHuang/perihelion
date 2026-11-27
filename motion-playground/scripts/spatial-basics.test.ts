import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {EffectDef} from '../src/effects/types.js';
import type {ImportedParams} from '../src/effects/imported/runtime.js';
import {calendarDays, calendarState, foregroundIndex, titleGeometry} from '../src/effects/imported/spatial-pack/basics/model.js';

Reflect.set(globalThis, 'React', React);
const {monthDotsDef} = await import('../src/effects/imported/spatial-pack/basics/MonthDots.js');
const {behindTitleDef} = await import('../src/effects/imported/spatial-pack/basics/BehindTitle.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
function render(def: EffectDef<ImportedParams>, time: number, params: Record<string, unknown> = {}, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(def.Component, {params: {...def.defaults, ...params, __start: 90, __t: 90 + time}, playToken: 0})));
}

test('月份天数遵循闰年与世纪规则，手动总数可覆盖月份且有边界', () => {
  assert.equal(calendarDays(2026, 1, false, 7), 31);
  assert.equal(calendarDays(2026, 4, false, 7), 30);
  assert.equal(calendarDays(2026, 2, false, 7), 28);
  assert.equal(calendarDays(2024, 2, false, 7), 29);
  assert.equal(calendarDays(2000, 2, false, 7), 29);
  assert.equal(calendarDays(1900, 2, false, 7), 28);
  assert.equal(calendarDays(2100, 2, false, 7), 28);
  assert.equal(calendarDays(2024, 2, true, 60), 60);
  assert.equal(calendarDays(2024, 2, true, 30.6), 31);
  assert.equal(calendarDays(2024, 2, true, 0), 1);
  assert.equal(calendarDays(2024, 2, true, 600), 366);
  assert.equal(calendarDays(2026, -1, false, 7), 31);
  assert.equal(calendarDays(2026, 14, false, 7), 31);
});
test('点亮数按真实秒逐颗推进、可回拖，超量与负量不多画点', () => {
  const at = (time: number) => calendarState(time, 5, 3, 1, .5, .2);
  assert.ok(at(.8).every(dot => dot.progress === 0));
  assert.equal(at(1.5).filter(dot => dot.progress > .75).length, 1);
  assert.equal(at(3).filter(dot => dot.progress === 1).length, 3);
  const early = at(1.1);
  at(8);
  assert.deepEqual(at(1.1), early);
  assert.equal(calendarState(10, 31, 90, 0, .01, .1).filter(dot => dot.progress === 1).length, 31);
  assert.ok(calendarState(10, 31, -5, 0, .01, .1).every(dot => !dot.lit && dot.progress === 0));
  assert.equal(calendarState(1, 4, 2, 1, 0, 0).filter(dot => dot.progress === 1).length, 2);
});
test('实际月历输出天数、手动总数、颜色与累计数字，倍速和回拖一致', () => {
  assert.equal((render(monthDotsDef, 3, {year: 2024, month: 2}).match(/data-month-dot=/g) ?? []).length, 29);
  assert.equal((render(monthDotsDef, 3, {manualTotal: true, total: 60}).match(/data-month-dot=/g) ?? []).length, 60);
  const params = {manualTotal: true, total: 5, filled: 3, countAlong: true, dotsAt: 1, stagger: .5, dotDuration: .2, accent: '#112233', panelColor: '#445566'};
  const early = render(monthDotsDef, 1.5, params);
  assert.match(early, />1 \/ 5 DAYS<\/text>/);
  assert.match(early, /fill="#112233"/);
  assert.match(early, /stop-color="#445566"/);
  assert.equal(render(monthDotsDef, .75, params, 2), early);
  render(monthDotsDef, 9, params);
  assert.equal(render(monthDotsDef, 1.5, params), early);
});
test('人物前景帧索引按帧率推进并钳住首尾，回拖不沿用旧帧', () => {
  assert.equal(foregroundIndex(-1, 24, 96), 0);
  assert.equal(foregroundIndex(0, 24, 96), 0);
  assert.equal(foregroundIndex(.999, 24, 96), 23);
  assert.equal(foregroundIndex(1, 24, 96), 24);
  assert.equal(foregroundIndex(3.999, 24, 96), 95);
  assert.equal(foregroundIndex(50, 24, 96), 95);
  assert.equal(foregroundIndex(1, 24, 1), 0);
  assert.equal(foregroundIndex(1, 24, 0), 0);
  foregroundIndex(50, 24, 96);
  assert.equal(foregroundIndex(.5, 24, 96), 12);
});
test('人物巨字素材在底、文字在中、人物前景在顶，颜色与视频参数真实进入输出', () => {
  const html = render(behindTitleDef, 1, {videoSrc: '/portrait.png', manifestSrc: '/cutout.json', textColor: '#123456'});
  assert.ok(html.indexOf('src="/portrait.png"') < html.indexOf('data-behind-title'));
  assert.ok(html.indexOf('data-behind-title') < html.indexOf('data-motion-ready="false"'));
  assert.match(html, /color:#123456/);
  assert.doesNotMatch(render(behindTitleDef, 1, {videoSrc: '/portrait.png', showVideo: false}), /src="\/portrait.png"/);
  const video = render(behindTitleDef, .6, {videoSrc: '/portrait.mov', mediaIn: 12}, 2);
  assert.match(video, /data-t-start="90"/);
  assert.match(video, /data-fx-clip="12"/);
  assert.match(video, /data-fx-rate="2"/);
  const early = render(behindTitleDef, .4);
  render(behindTitleDef, 4);
  assert.equal(render(behindTitleDef, .4), early);
});
test('长巨字自动缩放时连同字距一起保持在设定宽度内', () => {
  for (const count of [1, 5, 20, 100]) {
    const geometry = titleGeometry('大'.repeat(count), 1000, 400, 70);
    assert.ok(geometry.size > 0 && geometry.tracking >= 0);
    assert.ok(geometry.size * count + geometry.tracking * (count - 1) <= 1000 + .01);
  }
  const text = '大'.repeat(20), width = 1000;
  const html = render(behindTitleDef, 1, {text, textWidth: width, fontSize: 400, tracking: 25});
  const fontSize = Number(html.match(/data-behind-title[^>]+font-size:([\d.]+)px/)?.[1]);
  const tracking = Number(html.match(/data-behind-title[^>]+letter-spacing:([\d.]+)px/)?.[1]);
  assert.ok(Number.isFinite(fontSize) && Number.isFinite(tracking));
  assert.ok(fontSize * text.length + tracking * (text.length - 1) <= width + .01, '自动字号必须给字距保留空间');
});
