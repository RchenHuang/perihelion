import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { stepTimelineDef, type StepTimelineParams } from '../src/effects/hud/StepTimeline.js';
import { blurTextDef, type BlurTextParams } from '../src/effects/hud/BlurText.js';
import { readItemTimesMs } from '../src/effects/hud/timedItems.js';
import { TEMPORAL_CONTROLS_BY_KIND } from '../src/overlay/temporal-controls.js';

// 旧动画 hook 在渲染期读 window；SSR 不执行效果或推进动画，只验证指定时间的组件输出。
const previousWindow = globalThis.window;
const previousReact = Reflect.get(globalThis, 'React');
Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
// 项目根 tsconfig 供 Node 使用 classic JSX；提供真实 React，不改变生产组件。
Object.defineProperty(globalThis, 'React', { value: React, configurable: true, writable: true });
test.after(() => {
  if (previousWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
  else Object.defineProperty(globalThis, 'window', { value: previousWindow, configurable: true, writable: true });
  if (previousReact === undefined) Reflect.deleteProperty(globalThis, 'React');
  else Object.defineProperty(globalThis, 'React', { value: previousReact, configurable: true, writable: true });
});

function step(params: Partial<StepTimelineParams>) {
  return renderToStaticMarkup(createElement(stepTimelineDef.Component, { params: { ...stepTimelineDef.defaults, ...params }, playToken: 0 }));
}
function blur(params: Partial<BlurTextParams>) {
  return renderToStaticMarkup(createElement(blurTextDef.Component, { params: { ...blurTextDef.defaults, ...params }, playToken: 0 }));
}
function styles(html: string, className: string) {
  return [...html.matchAll(new RegExp(`<[^>]+class="${className}(?: [^"]*)?"[^>]*?style="([^"]*)"`, 'g'))].map(match => match[1]);
}

test('完整时序严格校验，空值、错序、负值或缺项全部回退旧行为', () => {
  assert.deepEqual(readItemTimesMs('0，1500，4000', 3), [0, 1500, 4000]);
  assert.deepEqual(readItemTimesMs('0,0', 2), [0, 0]);
  for (const value of ['', '0,1500', '0,4000,1500', '-1,1500,4000', '0,NaN,4000']) assert.equal(readItemTimesMs(value, 3), null, value);
});

test('StepTimeline 在实际口播时点逐行出现、保留，回拖重建相同状态', () => {
  const params = { steps: 'TSX|CSS|JSON', revealed: 3, itemTimesMs: '0,1500,4000', __start: 10 };
  const first = step({ ...params, __t: 10.6 });
  const firstRows = styles(first, 'st-step');
  assert.match(firstRows[0], /opacity:1;/);
  assert.match(firstRows[1], /visibility:hidden/);
  assert.match(firstRows[2], /visibility:hidden/);
  const middle = styles(step({ ...params, __t: 12.2 }), 'st-step');
  assert.match(middle[0], /opacity:1;/);
  assert.match(middle[1], /opacity:1;/);
  assert.match(middle[2], /visibility:hidden/);
  for (const style of styles(step({ ...params, __t: 15 }), 'st-step')) assert.match(style, /opacity:1;/);
  assert.equal(step({ ...params, __t: 10.6 }), first);
});

test('StepTimeline 未提供时序仍保留 240ms 旧入场和空框规则，玻璃透明度实际生效', () => {
  const legacy = step({ steps: 'A|B|C', revealed: 2, itemTimesMs: '' });
  const rows = styles(legacy, 'st-step');
  assert.match(rows[1], /transition-delay:240ms/);
  assert.match(rows[2], /transition-delay:480ms/);
  assert.equal(rows.some(style => /visibility/.test(style)), false);
  assert.match(legacy, /class="st-chip is-empty"><\/div>/);
  assert.match(step({ glass: 'dark', glassAlpha: 0.4 }), /background:rgba\(18, 16, 26, 0.4\)/);
  assert.match(step({ glass: 'none' }), /background:transparent;backdrop-filter:none/);
});

test('BlurText 独立时点驱动词块和虚焦进度，而不是按普通 staggerMs 提前显示', () => {
  const params = { text: '文字*标红*|玻璃卡片', itemTimesMs: '0,2000', staggerMs: 150, __start: 10 };
  const first = blur({ ...params, __t: 10.8 });
  const firstChunks = styles(first, 'bt-w');
  assert.match(firstChunks[0], /opacity:1;/);
  assert.match(firstChunks[0], /filter:blur\(0px\)/);
  assert.match(firstChunks[1], /visibility:hidden/);
  const later = styles(blur({ ...params, __t: 12.8 }), 'bt-w');
  assert.match(later[0], /opacity:1;/);
  assert.match(later[1], /opacity:1;/);
  assert.equal(blur({ ...params, __t: 10.8 }), first);
  const halfway = styles(blur({ ...params, __t: 12.32 }), 'bt-w')[1];
  assert.match(halfway, /opacity:0.875/);
  const radius = Number(halfway.match(/filter:blur\(([\d.]+)px\)/)?.[1]);
  assert.ok(Math.abs(radius - 1.375) < 1e-9);
});

test('BlurText 玻璃底板、透明度和时序控件与后端共享定义一致', () => {
  assert.match(blur({ text: '*关键词*', glass: 'dark', glassAlpha: 0.35 }), /hud-glass--dark/);
  assert.match(blur({ text: '*关键词*', glass: 'dark', glassAlpha: 0.35 }), /--hud-glass-alpha:0.35/);
  for (const def of [stepTimelineDef, blurTextDef]) {
    for (const control of TEMPORAL_CONTROLS_BY_KIND[def.id]) assert.deepEqual(def.controls.find(c => c.key === control.key), control);
  }
  assert.equal(styles(blur({ itemTimesMs: '' }), 'bt-w').length, 0);
});
