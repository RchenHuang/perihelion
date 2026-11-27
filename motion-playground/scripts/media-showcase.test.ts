import test from 'node:test';
import assert from 'node:assert/strict';
import { showcaseTime, showcasePhaseStart } from '../src/effects/hud/mediaShowcaseTiming.js';
import { collectVideoUses } from './video-uses.mjs';

test('独立片段从对应动作开始；回拖和延长时间轴仍准确对时', () => {
  assert.equal(showcaseTime(0, 4, 'highlight'), 4.42);
  assert.equal(showcaseTime(4, 4, 'highlight'), 5.82);
  assert.equal(showcaseTime(8.8, 17.6, 'sequence'), 4.4);
  assert.equal(showcaseTime(0, 8.8, 'sequence'), 0);
  assert.equal(showcasePhaseStart(3.88, 8.8, 'sequence'), 3.88);
  assert.equal(showcasePhaseStart(3.88, 4, 'highlight'), 0);
  assert.ok(Math.abs(showcasePhaseStart(7.56, 1.84, 'takeover') - .6) < .0001);
});

test('替换后的界面、人物与结尾视频都参与导出并覆盖素材起播秒数', () => {
  const uses = collectVideoUses({ cam: '/demo/main.mp4', cards: [
    { start: 10, end: 20, params: { mediaASrc: '/demo/screen.mp4', mediaAIn: 30, mediaBSrc: '/demo/screen.mp4', mediaBIn: 5, presenterSrc: '/demo/person.mov', outroSrc: '/demo/outro.webm', outroIn: 4, icon1Src: '/demo/icon.png', callout: '示例.mp4' } },
    { start: 0, end: 3, params: { camSrc: '/demo/main.mp4' } },
  ] }, 24);
  assert.deepEqual([...uses], [['/demo/screen.mp4', 50], ['/demo/person.mov', 20], ['/demo/outro.webm', 24], ['/demo/main.mp4', 24]]);
});

test('视频预抽帧覆盖素材起点以及素材、单卡和全局倍速', () => {
  const doc = { cards: [{ start: 0, end: 3, params: { mediaSrc: '/demo/pip.mp4', mediaIn: 1, mediaRate: 1.5, speed: 2 } }] };
  assert.equal(collectVideoUses(doc, 3).get('/demo/pip.mp4'), 10);
  assert.equal(collectVideoUses(doc, 3, 2).get('/demo/pip.mp4'), 19);
  doc.cards[0].params.speed = 1;
  assert.equal(collectVideoUses(doc, 3).get('/demo/pip.mp4'), 5.5);
});
