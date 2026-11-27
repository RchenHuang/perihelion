import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {focusLayerAt, parseSpatialLayers, parseSpatialPointer, spatialFocusWeights, spatialLayerState, spatialPointerAt, spatialVideoTiming, type SpatialMediaOptions} from '../src/effects/imported/spatial-pack/media/model.js';

Reflect.set(globalThis, 'React', React);
const {spatialMediaStageDef} = await import('../src/effects/imported/spatial-pack/media/index.js');
const {FxSpeedContext} = await import('../src/effects/useAnimation.js');
const options: SpatialMediaOptions = {enterDuration: .6, focusDuration: .75, exitDuration: .65, enterScale: .94, enterRise: 65, focusZoom: 1.08, retreatScale: .92, foregroundDepth: 50, depthDistance: 180, depthShiftX: -35, depthShiftY: -12, backgroundBlur: 7, backgroundOpacity: .75, exitScale: .82, exitRise: -35};
function render(time: number, params: Record<string, unknown> = {}, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(spatialMediaStageDef.Component, {params: {...spatialMediaStageDef.defaults, ...params, __start: 90, __t: 90 + time}, playToken: 0})));
}
test('媒体层可增删重排，没有固定数量；空素材不参与焦点', () => {
  const layers = parseSpatialLayers(Array.from({length: 19}, (_, index) => `/layer-${index}.svg|层${index}|${index}|${index}||-30|120|600|400|0|1`).join('\n'));
  assert.equal(layers.length, 19);
  assert.equal(layers[0].x, -30);
  assert.equal(focusLayerAt(layers, 18.5), 18);
  assert.equal(parseSpatialLayers('').length, 0);
  assert.equal(focusLayerAt(parseSpatialLayers('|无素材|0|0\n/a.svg|实际素材|0|0'), 1), 1);
  const reordered = parseSpatialLayers('/a.svg|A|0|0\n/b.svg|B|0|0');
  assert.equal(focusLayerAt(reordered, 1), 1);
  assert.equal(focusLayerAt([...reordered].reverse(), 1), 1);
});
test('当前焦点始终清晰且置顶，旧整窗后退变模糊，前景离开后可恢复', () => {
  const layers = parseSpatialLayers('/base.svg|底窗|0|0\n/front.svg|前景|2|2|5\n/future.svg|未来层|10|10');
  const focused = spatialLayerState(layers, 1, 3, options), background = spatialLayerState(layers, 0, 3, options);
  assert.equal(focused.blur, 0);
  assert.equal(focused.active, true);
  assert.ok(focused.zIndex > spatialLayerState(layers, 2, 3, options).zIndex);
  assert.ok(background.blur > 0 && background.z < 0 && background.scale < focused.scale);
  assert.equal(focusLayerAt(layers, 5.8), 0);
  assert.equal(spatialLayerState(layers, 0, 5.8, options).blur, 0);
  assert.equal(spatialLayerState(layers, 1, 6, options).opacity, 0);
});
test('所有运动由局部时间重建；回拖、倍速、空表和相同聚焦秒稳定', () => {
  const rows = '/a.svg|A|0|0\n/b.svg|B|2|2|5';
  const original = render(3, {layers: rows});
  render(9, {layers: rows});
  assert.equal(render(3, {layers: rows}), original);
  assert.equal(render(1.5, {layers: rows}, 2), original);
  assert.doesNotMatch(render(3, {layers: ''}), /data-spatial-layer=/);
  const many = parseSpatialLayers('/a.svg|A|0|0\n/b.svg|B|0|0\n/c.svg|C|0|0');
  assert.equal(focusLayerAt(many, .5), 2);
  assert.ok(spatialFocusWeights(many, .5, .7).every(Number.isFinite));
});
test('每层录屏保留独立起播与倍速，并把入场延迟换算为全局同步起点', () => {
  const layer = parseSpatialLayers('/demo.mov|录屏|3|3||100|100|900|600|12|1.5')[0];
  assert.deepEqual(spatialVideoTiming(layer, 90, 2), {start: 91.5, clip: 12, rate: 3});
  const html = render(2, {layers: '/demo.mov|录屏|3|3||100|100|900|600|12|1.5'}, 2);
  assert.match(html, /<video[^>]+data-t-start="91.5"/);
  assert.match(html, /data-fx-clip="12"/);
  assert.match(html, /data-fx-rate="3"/);
  assert.match(render(1, {layers: '/photo.png|图片|0|0'}), /<img data-motion-image="true"/);
  assert.match(render(1, {layers: '/photo.png|图片|0|0', borderColor: '#112233', panelColor: '#445566', showLabels: true, textColor: '#778899'}), /border:1px solid #112233/);
});
test('模拟指针按时间平滑行进，点击光圈只在指定时段出现且可回拖', () => {
  const points = parseSpatialPointer('2|200|300|1\n0|0|100|0');
  assert.equal(spatialPointerAt(points, -1).visible, false);
  assert.deepEqual(spatialPointerAt(points, 1), {visible: true, x: 100, y: 200, clicks: []});
  assert.equal(spatialPointerAt(points, 2.2).clicks.length, 1);
  assert.equal(spatialPointerAt(points, 3).clicks.length, 0);
  assert.deepEqual(spatialPointerAt(points, 1), spatialPointerAt(points, 1));
  assert.doesNotMatch(render(4, {showPointer: false}), /data-spatial-pointer/);
});
