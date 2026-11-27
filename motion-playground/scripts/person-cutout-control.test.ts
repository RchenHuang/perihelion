import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PersonCutoutControl, personCutoutMatches} from '../src/components/PersonCutoutControl.js';
Reflect.set(globalThis, 'React', React);
test('更换素材、起播、时长、帧率和处理宽度均使旧人物前景不匹配', () => {
  const request = {src: '/demo/person.mp4?v=1', start: 2.5, duration: 4, fps: 12, maxWidth: 1920};
  const metadata = {sourceSrc: request.src, sourceStart: request.start, requestedDuration: request.duration, fps: request.fps, requestedMaxWidth: request.maxWidth};
  assert.equal(personCutoutMatches(metadata, request), true);
  for (const changed of [{...request, src: '/demo/person.mp4?v=2'}, {...request, start: 2}, {...request, duration: 3}, {...request, fps: 24}, {...request, maxWidth: 960}]) assert.equal(personCutoutMatches(metadata, changed), false);
});
test('控件在没有原片时解释先选素材，不会声称已有前景成功或自动生成', () => {
  const markup = renderToStaticMarkup(React.createElement(PersonCutoutControl, {value: '', onChange() {}, sourceSrc: ''}));
  assert.match(markup, /分离人物前景/); assert.match(markup, /先选择/); assert.match(markup, /disabled/); assert.doesNotMatch(markup, /人物前景已就绪/);
});
