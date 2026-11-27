import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Params as TimelineParams } from '../src/effects/imported/recording-pack/timeline-card-deal/src/Frame.js';

// Use the real frames and registered adapters. Node only skips browser CSS loading
// and represents imported SVG assets by a stable URL; no component is replaced.
register('data:text/javascript,' + encodeURIComponent(`
export async function load(url, context, nextLoad) {
  const pathname = new URL(url).pathname;
  if (pathname.endsWith('.css')) return { format: 'module', source: 'export default {};', shortCircuit: true };
  if (pathname.endsWith('.svg')) return { format: 'module', source: 'export default ' + JSON.stringify('asset:' + pathname.split('/').pop()) + ';', shortCircuit: true };
  return nextLoad(url, context);
}`));
// The Node test configuration uses classic JSX; keep production components intact.
const previousReact = Reflect.get(globalThis, 'React');
Reflect.set(globalThis, 'React', React);
test.after(() => {
  if (previousReact === undefined) Reflect.deleteProperty(globalThis, 'React');
  else Reflect.set(globalThis, 'React', previousReact);
});

const { Frame: TimelineFrame } = await import('../src/effects/imported/recording-pack/timeline-card-deal/src/Frame.js');
const { timelineCardDealDef } = await import('../src/effects/imported/recording-pack/timeline-card-deal.effect.js');
const { imagePopFocusDef } = await import('../src/effects/imported/recording-pack/image-pop-focus.effect.js');

function fixture(count: number): Partial<TimelineParams> {
  return {
    cards: Array.from({ length: count }, (_, i) => `卡片${i + 1}|说明${i + 1}|#8877cc`).join('\n'),
    cardTimes: Array.from({ length: count }, (_, i) => .5 + i * .4).join(','),
    cardEnterDuration: .6, duration: 8, showHeading: false,
  };
}
function timeline(params: Partial<TimelineParams>, time = 3.2) {
  return renderToStaticMarkup(React.createElement(TimelineFrame, { params, time }));
}
function registeredTimeline(params: Partial<TimelineParams>, time = 3.2) {
  return renderToStaticMarkup(React.createElement(timelineCardDealDef.Component, {
    params: { ...timelineCardDealDef.defaults, ...params, __start: 10, __t: 10 + time }, playToken: 0,
  }));
}
function pop(params: Record<string, unknown>) {
  return renderToStaticMarkup(React.createElement(imagePopFocusDef.Component, {
    params: { ...imagePopFocusDef.defaults, ...params, __start: 10, __t: 11 }, playToken: 0,
  }));
}
function attributes(tag: string): Record<string, string> {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
}
function tags(markup: string, name: string) {
  return [...markup.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map(match => attributes(match[0]));
}
function cardGroup(markup: string, index: number): string {
  const opening = new RegExp(`<g\\b[^>]*data-tcd-card="${index}"[^>]*>`).exec(markup);
  assert.ok(opening, `缺少第 ${index + 1} 张已入场卡片`);
  const groups = /<\/?g\b[^>]*>/g;
  groups.lastIndex = opening.index;
  let depth = 0, match: RegExpExecArray | null;
  while ((match = groups.exec(markup))) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (!depth) return markup.slice(opening.index, groups.lastIndex);
  }
  throw new Error(`第 ${index + 1} 张卡片 SVG 组未闭合`);
}
function pose(group: string) {
  const transform = attributes(group.slice(0, group.indexOf('>') + 1)).transform;
  const parts = /^translate\(([-+\d.eE]+) ([-+\d.eE]+)\) rotate\(([-+\d.eE]+)\) scale\(([-+\d.eE]+)\)$/.exec(transform);
  assert.ok(parts, '卡片缺少可解析的实际 SVG 变换');
  const [x, y, rotate, scale] = parts.slice(1).map(Number);
  return { x, y, rotate, scale };
}
function close(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${label}: ${actual} != ${expected}`);
}

for (const count of [3, 5]) test(`${count} 张卡稳定后四条边与各自槽位对齐，不再保持上下错位`, () => {
  const markup = timeline(fixture(count));
  const slots = tags(markup, 'rect').filter(rect => rect['data-tcd-slot'] !== undefined);
  assert.equal(slots.length, count);
  for (let i = 0; i < count; i++) {
    const group = cardGroup(markup, i), transform = pose(group), card = tags(group, 'rect')[0], slot = slots[i];
    close(transform.rotate, 0, `卡片${i + 1}旋转`); close(transform.scale, 1, `卡片${i + 1}缩放`);
    // Both shapes share the same outer canvas transform. Compare their actual
    // local SVG bounds, rather than asserting a copied landing-y constant.
    close(transform.x + Number(card.x), Number(slot.x), `卡片${i + 1}左边`);
    close(transform.y + Number(card.y), Number(slot.y), `卡片${i + 1}上边`);
    close(transform.x + Number(card.x) + Number(card.width), Number(slot.x) + Number(slot.width), `卡片${i + 1}右边`);
    close(transform.y + Number(card.y) + Number(card.height), Number(slot.y) + Number(slot.height), `卡片${i + 1}下边`);
  }
});

test('卡片未完成入场时仍从下方移动、转正和放大，并按各自时刻依次出现', () => {
  const params = fixture(3);
  assert.doesNotMatch(timeline(params, .49), /data-tcd-card=/);
  const first = timeline(params, .65), later = timeline(params, .85);
  assert.equal(tags(first, 'g').filter(group => group['data-tcd-card'] !== undefined).length, 1);
  const early = pose(cardGroup(first, 0)), moving = pose(cardGroup(later, 0)), settled = pose(cardGroup(timeline(params), 0));
  assert.ok(early.y > moving.y && moving.y > settled.y, '入场途中应逐渐向上落入槽位');
  assert.ok(early.scale < moving.scale && moving.scale < settled.scale, '入场缩放仍在变化');
  assert.ok(Math.abs(early.rotate) > Math.abs(moving.rotate) && Math.abs(moving.rotate) > 0, '入场倾斜逐渐转正');
  assert.equal(tags(timeline(params, .95), 'g').filter(group => group['data-tcd-card'] !== undefined).length, 2);
});

const imageKeys = ['card1Src', 'card2Src', 'card3Src', 'card4Src', 'card5Src'] as const;
const images = Object.fromEntries(imageKeys.map((key, i) => [key, `/test/card-${i + 1}.png`])) as Pick<TimelineParams, typeof imageKeys[number]>;

test('效果库播放完成后保持最终画面：第30秒三张图片仍可见且全部对齐槽位', () => {
  // Keep the registered three-card defaults and original four-second duration.
  const params = { card1Src: images.card1Src, card2Src: images.card2Src, card3Src: images.card3Src };
  const markup = registeredTimeline(params, 30);
  assert.equal(markup, registeredTimeline(params, 4.1), '完成后不应消失或继续漂移');
  const slots = tags(markup, 'rect').filter(rect => rect['data-tcd-slot'] !== undefined);
  assert.equal(slots.length, 3);
  for (let i = 0; i < 3; i++) {
    const group = cardGroup(markup, i), transform = pose(group), card = tags(group, 'rect')[0], slot = slots[i];
    assert.deepEqual(tags(group, 'image').map(image => image.href), [images[imageKeys[i]]]);
    close(transform.rotate, 0, `卡片${i + 1}旋转`); close(transform.scale, 1, `卡片${i + 1}缩放`);
    close(transform.x + Number(card.x), Number(slot.x), `卡片${i + 1}左边`);
    close(transform.y + Number(card.y), Number(slot.y), `卡片${i + 1}上边`);
    close(transform.x + Number(card.x) + Number(card.width), Number(slot.x) + Number(slot.width), `卡片${i + 1}右边`);
    close(transform.y + Number(card.y) + Number(card.height), Number(slot.y) + Number(slot.height), `卡片${i + 1}下边`);
  }
});

test('五个图片上传控件分别接到对应卡片；清除任意一张后仅该卡恢复标题和说明', () => {
  const params = { ...fixture(5), ...images };
  const full = registeredTimeline(params);
  for (let i = 0; i < imageKeys.length; i++) {
    assert.equal(timelineCardDealDef.controls.find(control => control.key === imageKeys[i])?.type, 'media', '每个图片槽都有实际上传控件');
    const group = cardGroup(full, i);
    assert.deepEqual(tags(group, 'image').map(image => image.href), [images[imageKeys[i]]]);
    assert.ok(!group.includes(`卡片${i + 1}`), '默认不在图片上叠加标题');
    const cleared = registeredTimeline({ ...params, [imageKeys[i]]: '' });
    for (let j = 0; j < imageKeys.length; j++) {
      const current = cardGroup(cleared, j);
      if (j === i) {
        assert.equal(tags(current, 'image').length, 0);
        assert.ok(current.includes(`卡片${j + 1}`) && current.includes(`说明${j + 1}`), '空图片恢复原卡文字');
      } else assert.deepEqual(tags(current, 'image').map(image => image.href), [images[imageKeys[j]]], '清除一张不能改动其他图片');
    }
  }
});

test('图片适配与标题开关改变实际 SVG，contain完整适应、cover裁切铺满', () => {
  for (const [imageFit, aspect] of [['contain', 'xMidYMid meet'], ['cover', 'xMidYMid slice']]) {
    const markup = registeredTimeline({ ...fixture(5), ...images, imageFit });
    for (let i = 0; i < 5; i++) assert.equal(tags(cardGroup(markup, i), 'image')[0].preserveAspectRatio, aspect);
  }
  const captions = registeredTimeline({ ...fixture(5), ...images, showImageCaptions: true });
  for (let i = 0; i < 5; i++) {
    const group = cardGroup(captions, i);
    assert.equal(tags(group, 'image').length, 1);
    assert.ok(group.includes(`卡片${i + 1}`), '开启标题后仍保留图片并绘制对应标题');
  }
});

test('图片弹出可替换实际图片，清除后不再悄悄恢复示例图', () => {
  assert.equal(tags(pop({}), 'image').length, 1, '初始示例图仍可展示');
  assert.deepEqual(tags(pop({ imageSrc: '/test/authored.png' }), 'image').map(image => image.href), ['/test/authored.png']);
  const cleared = pop({ imageSrc: '' });
  assert.equal(tags(cleared, 'image').length, 0);
  assert.doesNotMatch(cleared, /sample-interface\.svg|data-motion-image/);
  assert.ok(cleared.includes('关键画面'), '清除媒体不应同时删除可编辑标题');
});

test('图片弹出的标题遮罩仅覆盖底部区域，关掉标题后遮罩消失', () => {
  for (const width of [760, 1000]) {
    const markup = pop({ imageSrc: '/test/authored.png', width, showCaption: true });
    const image = tags(markup, 'image')[0];
    const masks = tags(markup, 'rect').filter(rect => Number(rect['fill-opacity']) === .8);
    assert.equal(masks.length, 1);
    const mask = masks[0];
    assert.ok(Number(mask.height) <= 100 && Number(mask.height) < Number(image.height), '遮罩不能盖住整张图');
    assert.ok(Number(mask.y) > Number(image.y), '图片上部应保持无遮挡');
    close(Number(mask.y) + Number(mask.height), Number(image.y) + Number(image.height), '遮罩贴图片底边');
  }
  assert.equal(tags(pop({ showCaption: false }), 'rect').filter(rect => Number(rect['fill-opacity']) === .8).length, 0);
});
