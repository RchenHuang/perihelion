import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deviceGrid, deviceMode, deviceRows, terminalLines, terminalViewport} from '../src/effects/imported/spatial-pack/devices/model.js';

Reflect.set(globalThis, 'React', React);
const {deviceSceneDef} = await import('../src/effects/imported/spatial-pack/devices/DeviceScene.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
function render(time: number, params: Record<string, unknown> = {}, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(deviceSceneDef.Component, {params: {...deviceSceneDef.defaults, ...params, __start: 90, __t: 90 + time}, playToken: 0})));
}
const members = (count: number) => Array.from({length: count}, (_, index) => `角色${index + 1}|#12aabb|||${index * .1}`).join('\n');

test('工位数量1、3、8、20均自适应，空列表稳定且可以显式指定列数', () => {
  for (const count of [1, 3, 8, 20]) {
    const rows = deviceRows(members(count)), grid = deviceGrid(rows.length, 1620);
    assert.equal(rows.length, count);
    assert.ok([grid.cols, grid.rows, grid.cellWidth, grid.cellHeight, grid.scale].every(Number.isFinite));
    assert.ok(grid.scale > 0 && grid.scale <= 1);
    assert.ok(grid.cols * grid.rows >= count);
    assert.ok(340 + (grid.rows - 1) * grid.cellHeight + 325 * grid.scale <= 1080);
    assert.equal((render(5, {mode: 'desks', devices: members(count)}).match(/data-workstation=/g) ?? []).length, count);
  }
  assert.deepEqual(deviceRows(''), []);
  assert.equal(deviceGrid(0, 1620).rows, 0);
  assert.doesNotMatch(render(5, {mode: 'desks', devices: ''}), /data-workstation=/);
  assert.equal(deviceGrid(20, 1620, 4).cols, 4);
});
test('连续场景在边界切换，单独模式不受连续时刻影响，回拖和倍速一致', () => {
  assert.equal(deviceMode(3.999, 'sequence', 4, 8, 12), 'desks');
  assert.equal(deviceMode(4, 'sequence', 4, 8, 12), 'cloud');
  assert.equal(deviceMode(8, 'sequence', 4, 8, 12), 'terminal');
  assert.equal(deviceMode(12, 'sequence', 4, 8, 12), 'links');
  for (const mode of ['desks', 'cloud', 'terminal', 'links', 'compare']) {
    assert.equal(deviceMode(99, mode, 4, 8, 12), mode);
    assert.match(render(2, {mode}), new RegExp(`data-device-mode="${mode}"`));
  }
  const early = render(5);
  render(15);
  assert.equal(render(5), early);
  assert.equal(render(2.5, {}, 2), early);
  assert.match(render(8), /data-device-mode="terminal"/);
});
test('终端在每行实际起点逐字出现，Unicode与回拖不泄漏后续文字', () => {
  const commands = '0|打开 🌍\n2|检查文件\n4|完成';
  const early = terminalLines(commands, .4, 5);
  assert.equal(early[0].shown, '打开');
  assert.equal(early[1].visible, false);
  assert.equal(terminalLines(commands, 1, 5)[0].shown, '打开 🌍');
  assert.equal(terminalLines(commands, 2.5, 5)[1].shown, '检查');
  terminalLines(commands, 9, 5);
  assert.deepEqual(terminalLines(commands, .4, 5), early);
  assert.match(render(1, {mode: 'terminal', commands: '0|ABCD', cps: 2}), />AB<\/text>/);
  assert.doesNotMatch(render(1, {mode: 'terminal', commands: '0|ABCD', cps: 2}), />ABCD<\/text>/);
});
test('头像、屏幕和设备造型替换有预载位，颜色进入实际SVG，关闭背景可透明叠加', () => {
  const html = render(1, {mode: 'desks', devices: '自定义角色|#112233|/avatar.svg|/screen.png|0', bezelColor: '#445566', screenColor: '#778899', showBackdrop: false});
  assert.match(html, /data-motion-image="true" src="\/avatar.svg"/);
  assert.match(html, /data-motion-image="true" src="\/screen.png"/);
  assert.match(html, /href="\/avatar.svg"/);
  assert.match(html, /href="\/screen.png"/);
  assert.match(html, /fill="#445566"/);
  assert.match(html, /fill="#778899"/);
  assert.doesNotMatch(html, /<rect width="1920" height="1080"/);
  assert.match(render(1, {mode: 'desks', devices: '角色|#112233|||0'}), /fill="#112233"/);
  const links = render(2, {mode: 'links', cloudSrc: '/cloud.svg', laptopSrc: '/laptop.svg', phoneSrc: '/phone.svg', accent: '#aabbcc'});
  for (const src of ['/cloud.svg', '/laptop.svg', '/phone.svg']) assert.ok(links.includes(`href="${src}"`));
  assert.match(links, /stroke="#aabbcc"/);
});
test('较长终端文字保持完整，不静默截掉用户写入的尾部内容', () => {
  const line = `这是用户需要保留的完整演示内容${'文字'.repeat(50)}完整尾部`;
  assert.match(render(100, {mode: 'terminal', commands: `0|${line}`, cps: 80}), /完整尾部/);
  const rows = terminalViewport(Array.from({length: 12}, (_, index) => `0|行${index + 1}`).join('\n'), 100, 80);
  assert.equal(rows.length, 7);
  assert.equal(rows.at(-1)?.text, '行12');
  const early = terminalViewport('0|ABCD\n2|EFGH', 1, 2);
  terminalViewport('0|ABCD\n2|EFGH', 10, 2);
  assert.deepEqual(terminalViewport('0|ABCD\n2|EFGH', 1, 2), early);
});
test('终端中文与混排按可见列宽折行，窗口内各行不超宽', () => {
  const line = `中英混排 / ${'中文'.repeat(60)} END`;
  const rows = terminalViewport(`0|${line}`, 100, 80, 68, 7);
  for (const row of rows) {
    const columns = Array.from(row.text).reduce((width, char) => width + (/[\u0000-\u007f]/.test(char) ? 1 : 2), 0);
    assert.ok(columns <= 68, `该行包含 ${columns} 个半角列，超出 68 列`);
  }
  assert.ok(rows.map(row => row.text).join('').endsWith(' END'));
});
