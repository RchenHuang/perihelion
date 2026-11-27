import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {countdownDuration, countdownState, titleFrame} from '../src/effects/imported/editorial-pack/intro/model.js';
import references from '../src/effects/imported/editorial-pack/intro/params.reference.json' with {type: 'json'};

Reflect.set(globalThis, 'React', React);
const {editorialCountdownDef, editorialTitleDef} = await import('../src/effects/imported/editorial-pack/intro/index.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
function render(def: typeof editorialCountdownDef, params: Record<string, unknown>, time: number, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(def.Component, {params: {...def.defaults, ...params, __start: 90, __t: 90 + time}, playToken: 0})));
}

test('倒计时以真实秒数显示，零后保持且不会循环或倒放', () => {
  assert.equal(countdownState(0, 12).value, 12);
  assert.equal(countdownState(.99, 12).value, 12);
  assert.equal(countdownState(1, 12).value, 11);
  assert.equal(countdownState(12, 12).value, 0);
  assert.equal(countdownState(3000, 12).value, 0);
  for (const seconds of [0, 1, 5, 67, 3600]) {
    const states = [0, .2, 1, 3, 12, 60, 4000].map(time => countdownState(time, seconds));
    assert.ok(states.every(state => state.value >= 0 && state.progress >= 0 && state.progress <= 1));
    assert.ok(states.every((state, i) => !i || state.value <= states[i - 1].value));
  }
});

test('插入时长跟随起始秒数、计时速度与等待时间，给足零后阅读时间', () => {
  assert.equal(countdownDuration({}), 61);
  assert.equal(countdownDuration({seconds: 120}), 121);
  assert.equal(countdownDuration({seconds: 120, countdownRate: 2, startAt: 3}), 64);
  assert.equal(countdownDuration({seconds: 60, countdownRate: 30, holdAtZero: false}), 2);
  assert.equal(countdownDuration({seconds: 0}), 1);
});

test('局部时间、独立倍速、延迟计时和时间轴倍速共同生效；可回拖', () => {
  assert.equal(countdownState(4, 60, 2, 3).value, 58);
  assert.equal(countdownState(2, 60, 2, 3).value, 60);
  assert.equal(countdownState(-2, 60).value, 60);
  assert.equal(countdownState(2, 60, 30).value, 0);
  assert.match(render(editorialCountdownDef, {seconds: 10}, 3), /data-countdown-value="7"/);
  assert.match(render(editorialCountdownDef, {seconds: 10}, 3, 2), /data-countdown-value="4"/);
  const before = render(editorialCountdownDef, {seconds: 10}, 1);
  render(editorialCountdownDef, {seconds: 10}, 11);
  assert.equal(render(editorialCountdownDef, {seconds: 10}, 1), before);
});

test('末秒颜色、补零和结束显隐进入实际文字及圆环', () => {
  const warning = render(editorialCountdownDef, {seconds: 10, warningSeconds: 2, warningColor: '#fa1122'}, 8.5);
  assert.match(warning, /data-countdown-value="2"/);
  assert.match(warning, /color:#fa1122/);
  assert.match(warning, /stroke="#fa1122"/);
  assert.match(warning, />02<\/div>/);
  assert.match(render(editorialCountdownDef, {seconds: 1, padNumbers: false}, 0), />1<\/div>/);
  assert.match(render(editorialCountdownDef, {seconds: 1, holdAtZero: false}, 1.1), /opacity:0/);
  assert.match(render(editorialCountdownDef, {seconds: 1, holdAtZero: true}, 1.1), /opacity:1/);
  assert.match(render(editorialCountdownDef, {seconds: 5, cyanColor: '#00ffaa', purpleColor: '#aa00ff'}, 1), /stop-color="#00ffaa"/);
});

test('三张参考排版可编辑，清空底注和细线不会回填默认内容', () => {
  for (const key of ['upgrade', 'notHappy', 'nextMove'] as const) {
    const p = references[key].params;
    const markup = render(editorialTitleDef, p, 1);
    assert.ok(markup.includes(p.line1));
    if (p.line2) assert.ok(markup.includes(p.line2));
    assert.match(markup, new RegExp(`data-editorial-layout="${p.layout}"`));
  }
  const upgrade = render(editorialTitleDef, references.upgrade.params, 1);
  assert.match(upgrade, /text-align:center/);
  assert.doesNotMatch(upgrade, /data-editorial-rule/);
  assert.match(upgrade, /UPGRADE TO/);
  assert.match(upgrade, /SYSTEM UPGRADE/);
  const empty = render(editorialTitleDef, {eyebrow: '', line1: '自定义', line2: '', metaAccent: '', footnote: '', showRule: false, textColor: '#12abcd', titleSize: 93, titleTracking: 8}, 1);
  assert.ok(empty.includes('自定义'));
  assert.match(empty, /font-size:93px/);
  assert.match(empty, /letter-spacing:8px/);
  assert.match(empty, /color:#12abcd/);
  assert.doesNotMatch(empty, /THIS EPISODE|更重要的事|data-editorial-rule/);
});

test('入场由局部时间计算；可关成静态，两张组件均不烘入背景', () => {
  assert.deepEqual(titleFrame(0, 1, .25, 8), {opacity: 0, translateY: 8});
  assert.deepEqual(titleFrame(1, 1, 0, 8), {opacity: 1, translateY: 0});
  assert.equal(titleFrame(1.25, 1, .25, 8).opacity, 1);
  const frame = render(editorialTitleDef, {enterAt: 1, enterDuration: .5}, 1.2);
  render(editorialTitleDef, {}, 10);
  assert.equal(render(editorialTitleDef, {enterAt: 1, enterDuration: .5}, 1.2), frame);
  for (const def of [editorialCountdownDef, editorialTitleDef]) {
    const markup = render(def, {}, 1);
    assert.doesNotMatch(markup, /<video|<img|<image|background-color:/);
    assert.doesNotMatch(markup, /setInterval|animation:/);
  }
});
