import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {commandLines, conveyorActive, conveyorCamera, conveyorLayout, conveyorMotion, conveyorSteps, gearPath} from '../src/effects/imported/miniature-pack/conveyor/model.js';
Reflect.set(globalThis, 'React', React);
const {conveyorFlowDef} = await import('../src/effects/imported/miniature-pack/conveyor/index.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
const rows = (count: number) => Array.from({length: count}, (_, i) => `步骤${i + 1}|说明|target||icon|第${i + 1}项指令与关键字。|关键字|${i * 2}|${6 + i * .2}`).join('\n');
const render = (time: number, params: Record<string, unknown> = {}, speed = 1) => renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(conveyorFlowDef.Component, {params: {...conveyorFlowDef.defaults, ...params, __start: 100, __t: 100 + time}, playToken: 0})));
const cameraOptions = {mode: 'sequence', gap: 570, cardWidth: 310, focusAt: 1, restoreAt: 6, duration: .8, focusZoom: 1.16, manualX: 0, manualZoom: 1};

test('步骤1、2、3、8、20项皆保留，布局对称并在全景内，列表清空不回填默认步骤', () => {
  for (const count of [1, 2, 3, 8, 20]) {
    const steps = conveyorSteps(rows(count)), layout = conveyorLayout(count);
    assert.equal(steps.length, count);
    assert.ok(layout.wideScale > 0 && layout.wideScale <= 1);
    assert.ok(layout.beltWidth * layout.wideScale <= 1720 + 1e-6);
    assert.equal((layout.point(0) + layout.point(count - 1)) / 2, 960);
    assert.equal((render(12, {steps: rows(count)}).match(/data-conveyor-step=/g) ?? []).length, count);
  }
  assert.deepEqual(conveyorSteps(''), []);
  const empty = render(5, {steps: ''}); assert.doesNotMatch(empty, /data-conveyor-step=|data-conveyor-command=/); assert.doesNotMatch(empty, /NaN|Infinity/);
});

test('独立进入/指令时点生效，错序步骤时间向前钳制，未来步骤可隐藏', () => {
  const steps = '甲|一|target||icon|指令甲|甲|0|3\n乙|二|check||icon|指令乙|乙|5|7\n丙|三|none||icon|||2|8';
  assert.deepEqual(conveyorSteps(steps).map(s => s.at), [0, 5, 5]);
  assert.equal(conveyorActive(conveyorSteps(steps), 4.9), 0);
  const html = render(4, {steps, showFutureSteps: false});
  assert.match(html, /data-conveyor-step="2" data-step-state="future"><g opacity="0"/);
  assert.match(html, /data-conveyor-command="1" opacity="1"/);
  assert.match(html, /data-conveyor-command="2" opacity="0"/);
});

test('镜头依时点聚焦横移再回全景；快速连切仍连续且回拖确定', () => {
  const steps = conveyorSteps(rows(3));
  assert.deepEqual(conveyorCamera(steps, 0, cameraOptions), {x: 960, zoom: conveyorLayout(3).wideScale});
  assert.ok(conveyorCamera(steps, 1.8, cameraOptions).x < 960);
  assert.equal(conveyorCamera(steps, 4.9, cameraOptions).x, conveyorLayout(3).point(2));
  assert.deepEqual(conveyorCamera(steps, 7, cameraOptions), {x: 960, zoom: conveyorLayout(3).wideScale});
  const fast = conveyorSteps('A|||0|icon|||0|8\nB|||0|icon|||1.2|8\nC|||0|icon|||1.3|8');
  const before = conveyorCamera(fast, 1.3 - 1e-7, cameraOptions), after = conveyorCamera(fast, 1.3 + 1e-7, cameraOptions);
  assert.ok(Math.abs(before.x - after.x) < .01);
  const early = render(1.5); render(12); assert.equal(render(1.5), early);
  assert.equal(render(1.5, {}, 2), render(3));
  assert.deepEqual(conveyorCamera([], 10, cameraOptions), {x: 960, zoom: 1});
});

test('皮带连续滚动且有范围约束；缺齿轮停转为明确选项，齿轮的真实几何与转角可变', () => {
  assert.notEqual(conveyorMotion(1, 32, 40, false, false).angle, conveyorMotion(2, 32, 40, false, false).angle);
  for (const time of [0, .1, 12, 100000]) for (const speed of [-180, 0, 32, 180]) {const motion = conveyorMotion(time, speed, 40, false, false); assert.ok(motion.beltOffset >= 0 && motion.beltOffset < 40);}
  assert.deepEqual(conveyorMotion(3, 32, 40, true, true), {angle: 0, beltOffset: 0});
  assert.notEqual(conveyorMotion(3, 32, 40, true, false).angle, 0);
  assert.notEqual(gearPath(60, 16), gearPath(40, 10)); assert.doesNotMatch(gearPath(60, 16), /NaN|Infinity/);
  assert.match(render(3, {missingGear: true}), /data-conveyor-missing="true"/);
  assert.doesNotMatch(render(3, {missingGear: true}), /data-conveyor-gear="center"/);
  assert.match(render(3, {missingGear: false}), /data-conveyor-gear="center"/);
});

test('长指令完整保留并换行，强调词跨行不会丢失，Unicode与主动换行可复用', () => {
  const text = `保持统一设定并明确输入与输出。${'完整内容🌍'.repeat(30)}尾部`;
  const layout = commandLines(text, '统一设定,输入与输出,🌍', 340, 25, 150);
  assert.equal(layout.lines.flat().map(run => run.text).join(''), text);
  assert.ok(layout.fontSize <= 25);
  assert.ok(layout.lines.every(line => line.every(run => run.x >= 0 && run.x + run.width <= 340 + 1e-6)));
  assert.ok(layout.lines.flat().some(run => run.highlight && run.text.includes('🌍')));
  assert.equal(commandLines('第一行\n第二行', '', 500, 24, 150).lines.length, 2);
  assert.equal(conveyorSteps('标题|||||甲\\n乙|||0')[0].command, '甲\n乙');
});

test('替换图标/整张截图路径真实进入SVG并预载，颜色/透明背景/指令开关生效', () => {
  const steps = '图标示例|可编辑|none|/demo/icon.png|icon|保持输入一致。|输入|0|0\n截图示例|截图不可改字|none|demo-step-screen.svg|card|核对输出。|输出|0|0';
  const html = render(12, {steps, goldColor: '#123456', paperColor: '#abcdef', textColor: '#234567', beltColor: '#345678', highlightColor: '#fedcba', showBackdrop: false});
  assert.match(html, /data-motion-image="true"/); assert.match(html, /href="\/demo\/icon.png"/);
  assert.match(html, /data-conveyor-screenshot="2" href="\/motion-imports\/miniature-pack\/conveyor\/demo-step-screen.svg"/);
  for (const color of ['#123456', '#abcdef', '#234567', '#345678', '#fedcba']) assert.ok(html.includes(color));
  assert.doesNotMatch(html, /data-conveyor-backdrop/);
  assert.doesNotMatch(render(12, {steps, showCommands: false}), /data-conveyor-command=/);
  assert.doesNotMatch(html, /<video|animation:|setInterval/);
});
