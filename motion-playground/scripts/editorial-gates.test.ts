import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {layoutGateFlow, parseGateSteps, resolveGateMotion, wrapGateLabel} from '../src/effects/imported/editorial-pack/gates/model.ts';

Reflect.set(globalThis, 'React', React);
const {editorialGateFlowDef} = await import('../src/effects/imported/editorial-pack/gates/index.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
function render(time: number, params: Record<string, unknown> = {}, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(editorialGateFlowDef.Component, {params: {...editorialGateFlowDef.defaults, ...params, __start: 90, __t: 90 + time}, playToken: 0})));
}

const options = {showGates: true, pause: .6, stopDistance: 20};
test('可增减重排，抵达时间保持顺序，无门与状态可各自填写', () => {
  const steps = parseGateSteps('起点|0|auto|none\n第二项|3|blocked|gate\n第三项|2|done|none\n|bad|pending|gate');
  assert.deepEqual(steps.map(step => step.at), [0, 3, 3, 5]);
  assert.equal(steps[2].gate, false);
  assert.equal(steps[1].state, 'blocked');
  assert.equal(steps[3].label, '步骤 4');
  assert.deepEqual(parseGateSteps(''), []);
});
test('亮点在门前停留、依次抵达，回拖结果完全一致', () => {
  const steps = parseGateSteps('A|0|auto|none\nB|2|auto|gate\nC|4|auto|gate');
  const layout = layoutGateFlow(steps, 1000, 400, 180, 28);
  const paused = resolveGateMotion(steps, layout, 1, options);
  assert.equal(paused.waiting, true);
  assert.equal(paused.x, 230);
  assert.equal(resolveGateMotion(steps, layout, 1.2, options).x, paused.x);
  assert.equal(resolveGateMotion(steps, layout, 2, options).current, 1);
  assert.equal(resolveGateMotion(steps, layout, 2, options).x, 500);
  assert.equal(resolveGateMotion(steps, layout, 4, options).progress, 1);
  assert.deepEqual(resolveGateMotion(steps, layout, 1, options), paused);
});
test('关闭闸门后连续推进，单项、空表、相同抵达秒均可稳定回放', () => {
  const steps = parseGateSteps('A|0\nB|2');
  const layout = layoutGateFlow(steps, 1000, 400, 180, 28);
  const ordinary = resolveGateMotion(steps, layout, 1, {...options, showGates: false});
  assert.equal(ordinary.x, 500);
  assert.equal(ordinary.waiting, false);
  const duplicate = parseGateSteps('A|1\nB|1\nC|2');
  const equal = resolveGateMotion(duplicate, layoutGateFlow(duplicate, 1000, 400, 180, 28), 1, options);
  assert.equal(equal.current, 1);
  assert.ok(Number.isFinite(equal.x));
  const single = parseGateSteps('唯一项|3');
  assert.equal(resolveGateMotion(single, layoutGateFlow(single, 1000, 400, 180, 28), 2, options).visible, false);
  assert.equal(resolveGateMotion(single, layoutGateFlow(single, 1000, 400, 180, 28), 3, options).x, 500);
  assert.equal(resolveGateMotion([], layoutGateFlow([], 1000, 400, 180, 28), 8, options).visible, false);
});
test('新增大量节点会连续换行，长文字分行，无固定四项上限', () => {
  const steps = parseGateSteps(Array.from({length: 23}, (_, i) => `这是可以改的较长步骤名称 ${i + 1}|${i * 2}`).join('\n'));
  const layout = layoutGateFlow(steps, 1400, 350, 180, 32);
  assert.equal(layout.points.length, 23);
  assert.equal(layout.rows, 5);
  assert.ok(layout.labels.every(lines => lines.length > 1));
  assert.ok(layout.points.every(point => point.x >= 0 && point.x <= 1400));
  assert.ok(layout.segmentLengths.every(length => length > 0));
  assert.deepEqual(wrapGateLabel('ABC中文测试', 64, 32), ['ABC', '中文', '测试']);
});

test('组件实际使用局部时间和倍速，回拖可重建相同画面，门开关及换色进入SVG', () => {
  const params = {steps: '起点|0|auto|none\n核对|2|auto|gate\n完成|4|auto|gate', accentColor: '#22aacc', gateColor: '#9955ee', textColor: '#fafafa', gatePause: .6};
  const first = render(1, params);
  assert.match(first, /data-gate-current="0"/);
  assert.match(first, /data-gate-waiting="true"/);
  assert.match(first, /stroke="#22aacc"/);
  assert.match(first, /stroke="#9955ee"/);
  assert.match(first, /fill="#fafafa"/);
  assert.match(render(1, params, 2), /data-gate-current="1"/);
  render(6, params);
  assert.equal(render(1, params), first);
  assert.doesNotMatch(render(1, {...params, showGates: false}), /data-gate-open/);
  assert.match(render(1, {...params, showGates: false}), /data-gate-waiting="false"/);
  assert.doesNotMatch(render(1, {steps: ''}), /data-gate-step=/);
});
