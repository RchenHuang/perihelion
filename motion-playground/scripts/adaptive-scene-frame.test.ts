import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {FxSpeedContext} from '../src/effects/useAnimation.js';
import {sceneAt} from '../src/effects/imported/scene-pack/model.js';

const previousReact = Reflect.get(globalThis, 'React');
Reflect.set(globalThis, 'React', React);
after(() => {
  if (previousReact === undefined) Reflect.deleteProperty(globalThis, 'React');
  else Reflect.set(globalThis, 'React', previousReact);
});
const {adaptiveSceneDef: def} = await import('../src/effects/imported/scene-pack/index.js');
function render(time: number, params: Record<string, unknown> = {}, speed = 1) {
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed},
    React.createElement(def.Component, {params: {...def.defaults, ...params, __start: 100, __t: 100 + time}, playToken: 0})));
}
const count = (html: string, marker: string) => html.split(marker).length - 1;
const allTypes = [
  'paper|paper|材料|原文内容|document||0|资料',
  'text|text|重点|正文说明|none||0|资料',
  'code|code|代码|print(1)|code||0|制作',
  'image|image|截图|本期图注|image||0|制作',
  'icon|icon|AI|整理|sparkles||0|制作',
  'metric|metric|数量|24\\n本期记录|none||0|结果',
  'bars|bars|测量|甲:8;乙:4|none||0|结果',
].join('\n');

test('实际SVG按输入增减元素，七种支持类型均渲染，不套用固定三项', () => {
  for (const length of [1, 3, 6, 12]) {
    const nodes = Array.from({length}, (_, i) => `item${i}|paper|项目${i}|本期内容|none||0|`).join('\n');
    const html = render(2, {nodes, cameraMode: 'overview'});
    assert.match(html, new RegExp(`data-scene-count="${length}"`));
    assert.equal(count(html, 'data-scene-node='), length);
    assert.doesNotMatch(html, /资料与需求|生成结果/);
  }
  const html = render(2, {nodes: allTypes, cameraMode: 'overview'});
  for (const type of ['paper', 'text', 'code', 'image', 'icon', 'metric', 'bars']) assert.match(html, new RegExp(`data-node-type="${type}"`));
  assert.match(html, />24<\/tspan>/);
  assert.match(html, /本期记录/);
  assert.match(html, /本期图注/);
});

test('横向、纵向与分组实际进入SVG，分组留空连线不会画成因果链', () => {
  for (const layout of ['horizontal', 'vertical', 'grouped']) {
    const html = render(3, {nodes: allTypes, layout, cameraMode: 'overview', edges: ''});
    assert.match(html, new RegExp(`data-scene-layout="${layout}"`));
    assert.equal(count(html, 'data-scene-edge='), layout === 'grouped' ? 0 : 6);
    assert.equal(count(html, 'data-scene-group='), layout === 'grouped' ? 3 : 0);
    assert.doesNotMatch(html, /NaN|Infinity/);
  }
});

test('颜色控件用于实际卡片、文字、数字、连线与聚焦描边', () => {
  const colors = {panelColor: '#112233', textColor: '#223344', mutedColor: '#334455', paperColor: '#445566', paperTextColor: '#556677', accentColor: '#667788', highlightColor: '#778899'};
  const html = render(3, {...colors, nodes: allTypes, cameraMode: 'script', shots: '0|focus|code|0.5'});
  for (const color of Object.values(colors)) assert.ok(html.includes(`="${color}"`), `颜色${color}没有进入渲染`);
});

test('图片和图标使用真实来源，库内相对路径解析到scene-pack且保留原图注', () => {
  const data = 'data:image/png;base64,aGVsbG8=';
  const nodes = `a|image|本期截图|清晰图注|none|assets/screen.png|0|\nb|icon|自选图标||none|${data}|0|\nc|image|外部图片||none|https://example.com/image.png|0|`;
  const html = render(2, {nodes, cameraMode: 'overview'});
  assert.match(html, /href="\/motion-imports\/scene-pack\/assets\/screen.png"/);
  assert.ok(html.includes(`href="${data}"`));
  assert.match(html, /href="https:\/\/example.com\/image.png"/);
  assert.match(html, /清晰图注/);
  assert.doesNotMatch(html, /添加本期图片/);
});

test('宿主绝对时间减卡片起点后仅应用一次倍速，回拖还原相同画面', () => {
  const params = {nodes: 'first|paper|先出现|内容|none||1|\nresult|code|后出现|正文|none||3|'};
  const early = render(1.5, params);
  assert.match(early, /data-scene-time="1.5"/);
  assert.match(early, /data-scene-node="result"[^>]*data-node-opacity="0"/);
  assert.equal(render(.75, params, 2), early);
  assert.match(render(2, params, 2), /data-scene-time="4"/);
  render(8, params);
  assert.equal(render(1.5, params), early);
  assert.match(render(-1, params), /data-scene-time="0"/);
});

test('时间轴实际长度与倍速决定自动镜头分配，库内预览仍使用duration参数', () => {
  const nodes = Array.from({length: 6}, (_, i) => `step${i}|paper|步骤${i}|讲述内容|none||0|`).join('\n');
  const params = {nodes, layout: 'vertical', cameraMode: 'auto', duration: 12};
  const check = (html: string, duration: number, time: number) => {
    const expected = sceneAt({...def.defaults, ...params, duration}, time);
    for (const axis of ['x', 'y', 'zoom'] as const) {
      const actual = Number(html.match(new RegExp(`data-camera-${axis}="([^"]+)"`))?.[1]);
      assert.equal(actual, expected.camera[axis]);
    }
    assert.ok(html.includes(`data-camera-target="${expected.activeTarget}"`));
    assert.ok(html.includes(`data-scene-time="${time}"`));
  };
  check(render(10, {...params, __end: 124}), 24, 10);
  check(render(10, {...params, __end: 124}, 2), 48, 20);
  check(render(10, {...params, duration: 18}), 18, 10);
  check(render(10, {...params, duration: 18, __end: 99}), 18, 10);
  check(render(1, {...params, __end: 104}, 3), 12, 3);
});

test('宿主偏移与整体大小仅应用一次，场景镜头不重复乘宿主scale', () => {
  const html = render(3, {offsetX: 137, offsetY: -49, localScale: .75, scale: 4});
  assert.equal(count(html, 'translate(137px, -49px)'), 1);
  assert.equal(count(html, 'scale(calc(var(--hud-scale, 1) * 0.75))'), 1);
  assert.doesNotMatch(html, /scale\(4\)/);
  const base = render(3, {offsetX: 0, offsetY: 0, localScale: 1});
  assert.equal(html.match(/data-scene-camera[^>]*transform="([^"]+)"/)?.[1], base.match(/data-scene-camera[^>]*transform="([^"]+)"/)?.[1]);
});

test('清空元素和非法类型不会补造默认内容，长文安全换行且没有非法坐标', () => {
  for (const nodes of ['', 'x|curve|不存在的曲线|1,2,3|none||0|']) {
    const html = render(3, {nodes});
    assert.match(html, /data-scene-count="0"/);
    assert.equal(count(html, 'data-scene-node='), 0);
    assert.doesNotMatch(html, /资料与需求|生成结果|NaN|Infinity/);
  }
  const nodes = `long|paper|${'长标题'.repeat(40)}|${'这是一段很长的可编辑内容'.repeat(80)}|none||0|\ncode|code|安全显示|<script>alert(1)</script>|none||0|`;
  const html = render(3, {nodes, fontSize: 'bad', nodeGap: 'bad'});
  assert.doesNotMatch(html, /NaN|Infinity|<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /…/);
});

test('能力示例只填写真实控件参数且每个示例都能实际渲染对应数量', () => {
  const keys = new Set(def.controls.map(control => control.key));
  for (const example of def.capability?.usageExamples ?? []) {
    for (const key of Object.keys(example.parameterOverrides)) assert.ok(keys.has(key), `示例${example.label}使用不存在参数${key}`);
    const expected = String(example.parameterOverrides.nodes).split('\n').filter(Boolean).length;
    const html = render(3, example.parameterOverrides);
    assert.equal(count(html, 'data-scene-node='), expected);
    assert.doesNotMatch(html, /NaN|Infinity/);
  }
});
