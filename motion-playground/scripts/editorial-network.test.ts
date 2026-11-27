import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NETWORK_CENTER, networkFocusAt, networkLayoutAt, networkLine, parseNetworkFocus, parseNetworkNodes} from '../src/effects/imported/editorial-pack/network/model.js';
import {editorialNetworkDef} from '../src/effects/imported/editorial-pack/network/index.js';
import {FxSpeedContext} from '../src/effects/useAnimation.js';

Reflect.set(globalThis, 'React', React);
const defaults = editorialNetworkDef.defaults;
const render = (time: number, params: Record<string, unknown> = {}, speed = 1) => renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(editorialNetworkDef.Component, {params: {...params, __start: 100, __t: 100 + time}, playToken: 0})));

test('members are editable rows without a fixed six-member cap and clear means empty', () => {
  for (const count of [0, 2, 4, 12, 18]) {
    const nodes = Array.from({length: count}, (_, index) => `角色${index + 1}|职责${index + 1}|document|#aa88ff|${index * .2}`).join('\n');
    assert.equal(parseNetworkNodes(nodes).length, count);
    assert.equal((render(10, {nodes}).match(/data-network-node=/g) ?? []).length, count);
  }
  const edited = parseNetworkNodes('第一位|检索|search|#123456|2.8\n第二位||none||0', '#abcdef');
  assert.deepEqual(edited[0], {name: '第一位', subtitle: '检索', icon: 'search', color: '#123456', at: 2.8});
  assert.equal(edited[1].color, '#abcdef');
});

test('default local frames progress from list to orbit to responsibilities and permission orbit', () => {
  const expected = [[1, 'grid'], [4, 'orbit'], [8, 'sides'], [18, 'orbit']] as const;
  for (const [time, layout] of expected) assert.match(render(time), new RegExp(`data-network-layout="${layout}"`));
  assert.match(render(16), /data-network-permissions="open"/);
  assert.match(render(18), /data-network-permissions="locked"/);
  assert.match(render(18, {showPermissions: false}), /data-network-layout="sides"/);
  assert.match(render(18, {showPermissions: false}), /data-network-permissions="open"/);
  for (const layout of ['grid', 'orbit', 'sides']) assert.match(render(18, {layout}), new RegExp(`data-network-layout="${layout}"`));
});

test('dynamic layouts are finite for one, many and overlapping stage times', () => {
  for (const count of [1, 2, 6, 18, 30]) for (const t of [0, 2.5, 5.5, 17]) {
    const state = networkLayoutAt(defaults, t, count);
    for (let index = 0; index < count; index++) {
      const point = state.point(index);
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
      assert.doesNotMatch(networkLine(NETWORK_CENTER, point, 65, 40), /NaN|Infinity/);
    }
  }
  const early = networkLayoutAt({...defaults, lockAt: 1}, 3, 6);
  assert.equal(early.layout, 'orbit');
  assert.equal(early.lock, 1);
});

test('focus follows local seconds, supports restoring all and is reversible', () => {
  const events = parseNetworkFocus('5|2\n2|1\n8|0\n10|99');
  assert.equal(networkFocusAt(events, 1, 4, .3).target, 0);
  assert.equal(networkFocusAt(events, 3, 4, .3).target, 1);
  assert.equal(networkFocusAt(events, 6, 4, .3).weight(0), .25);
  assert.equal(networkFocusAt(events, 6, 4, .3).weight(1), 1);
  assert.equal(networkFocusAt(events, 9, 4, .3).weight(0), 1);
  assert.equal(networkFocusAt(events, 11, 4, .3).target, 0);
  const before = render(4);
  render(18);
  assert.equal(render(4), before);
  assert.match(render(4, {}, 2), /data-network-layout="sides"/);
});

test('links are optional and image replacement is explicit with no invented asset', () => {
  assert.doesNotMatch(render(18, {showConnections: false}), /data-network-link=/);
  const image = render(18, {centerImageSrc: '/motion-imports/user/real-image.png'});
  assert.match(image, /data-motion-image/);
  assert.match(image, /<image href="\/motion-imports\/user\/real-image.png"/);
  assert.doesNotMatch(render(18), /<image|data-motion-image|<rect[^>]*width="1920"/);
  assert.match(render(18, {keyColor: '#ff2211', lockColor: '#1122ff'}), /stroke="#ff2211"/);
  assert.match(render(18, {keyColor: '#ff2211', lockColor: '#1122ff'}), /stroke="#1122ff"/);
});
