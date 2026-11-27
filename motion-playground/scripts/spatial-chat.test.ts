import test from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {activeChatRole, chatMessageLayout, chatSceneState, parseChatMessages, parseChatRoles, parseChatSwitches, wrapChatText} from "../src/effects/imported/spatial-pack/chat/model.js";
import {spatialChatDemoDef} from "../src/effects/imported/spatial-pack/chat/index.js";
import {FxSpeedContext} from "../src/effects/useAnimation.js";

Reflect.set(globalThis, "React", React);
const defaults = spatialChatDemoDef.defaults;
const render = (time: number, params: Record<string, unknown> = {}, speed = 1) => renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(spatialChatDemoDef.Component, {params: {...params, __start: 50, __t: 50 + time}, playToken: 0})));

test("roles and messages are editable lists with no fixed member cap", () => {
  for (const count of [0, 2, 7, 18]) {
    const roles = Array.from({length: count}, (_, i) => `角色${i + 1}|职责${i + 1}||#45bda8|0|role`).join("\n");
    assert.equal(parseChatRoles(roles).length, count);
    assert.equal((render(2, {roles, messages: "", showProfile: false}).match(/data-chat-role=/g) ?? []).length, count);
  }
  assert.deepEqual(parseChatMessages(""), []);
  assert.doesNotMatch(render(8, {messages: ""}), /data-chat-message=/);
  const rows = "1|1|0|text|第一条|||0\n2|1|1|text|第二条|||0";
  assert.equal(parseChatMessages(rows).length, 2);
  assert.equal((render(3, {messages: rows, switchSchedule: "0|1"}).match(/data-chat-message=/g) ?? []).length, 2);
  assert.equal((render(3, {messages: rows.split("\n")[1], switchSchedule: "0|1"}).match(/data-chat-message=/g) ?? []).length, 1);
});

test("room switching follows local time and ignores absent or future roles", () => {
  const roles = parseChatRoles("甲|||#45bda8|0|role\n乙|||#45bda8|4|role\n项目群|||#45bda8|0|group");
  const switches = parseChatSwitches("2|2\n1|99\n6|3");
  assert.equal(activeChatRole(roles, switches, 3), 0);
  assert.equal(activeChatRole(roles, switches, 5), 1);
  assert.equal(activeChatRole(roles, switches, 7), 2);
  assert.equal(chatSceneState(defaults, 1).active, 0);
  assert.equal(chatSceneState(defaults, 3).active, 1);
  assert.equal(chatSceneState(defaults, 8).active, 3);
});

test("group replies, metric bars and summary cards appear at their own seconds", () => {
  assert.doesNotMatch(render(6), /data-chat-message-type="metric"/);
  const later = render(8);
  assert.match(later, /data-chat-message-type="metric"/);
  assert.match(later, /data-chat-message-type="summary"/);
  assert.match(later, /data-chat-speaker="2"/);
  assert.match(later, /data-chat-speaker="3"/);
  assert.match(later, /width:67%/);
  const parsed = parseChatMessages("0|1|1|metric|指标|说明|3.5 条|300")[0];
  assert.equal(parsed.bar, 100);
  assert.equal(parsed.value, "3.5 条");
});

test("profile appears separately, expands, blurs only the interface and types editable prompt", () => {
  const before = chatSceneState(defaults, 8), side = chatSceneState(defaults, 9.6), enlarged = chatSceneState(defaults, 11);
  assert.equal(before.profile, 0);
  assert.equal(side.profile, 1);
  assert.equal(side.zoom, 0);
  assert.equal(enlarged.zoom, 1);
  assert.ok(enlarged.typed.length > 0);
  assert.equal(chatSceneState({...defaults, profilePrompt: "abcdef", profileTypeAt: 2, profileCps: 2}, 3).typed, "ab");
  assert.match(render(11), /data-chat-blur="10.000"/);
  assert.match(render(11), /data-chat-profile-zoom="1.000"/);
  assert.doesNotMatch(render(11, {showProfile: false}), /data-chat-profile="true"/);
  assert.match(render(11, {showProfile: false}), /data-chat-blur="0.000"/);
});

test("timeline rewind, speed and uploaded avatars use the same deterministic scene", () => {
  const early = render(3);
  render(13);
  assert.equal(render(3), early);
  assert.match(render(5.5, {}, 2), /data-chat-profile-zoom="1.000"/);
  const image = render(12, {profileAvatarSrc: "/motion-imports/user/avatar.png", profileName: "自定义角色"});
  assert.match(image, /src="\/motion-imports\/user\/avatar.png"/);
  assert.match(image, /自定义角色/);
  assert.doesNotMatch(render(12), /data-motion-image|<video|<iframe/);
});

test("long mixed text receives deterministic wrapping and finite message heights", () => {
  assert.ok(wrapChatText("这是可自由修改的长文字 ABC 123。".repeat(8), 18).length > 4);
  for (const message of parseChatMessages(defaults.messages)) {
    const layout = chatMessageLayout(message, 26, 720, true);
    assert.ok(Number.isFinite(layout.totalHeight) && layout.totalHeight > 0);
    assert.ok(layout.width <= 720);
  }
});

test("simulated pointer and click rings follow local time and restore on rewind", () => {
  const params = {pointer: "1|100|200|1\n3|500|600|0"};
  const first = render(1.2, params);
  assert.match(first, /data-chat-pointer="true"/);
  assert.match(first, /data-chat-click="true"/);
  assert.match(first, /data-pointer-x="111\.2/);
  assert.doesNotMatch(render(.5, params), /data-chat-pointer="true"/);
  assert.doesNotMatch(render(3, params), /data-chat-click="true"/);
  assert.equal(render(1.2, params), first);
  assert.equal(render(.6, params, 2), first);
});

test("pointer is a non-interactive SVG overlay with an explicit hide switch", () => {
  const params = {pointer: "0|300|400|1", pointerColor: "#123456", clickColor: "#fedcba"};
  const markup = render(.2, params);
  assert.match(markup, /fill="#123456"/);
  assert.match(markup, /stroke="#fedcba"/);
  assert.match(markup, /data-chat-pointer="true"[^>]*pointer-events:none/);
  assert.doesNotMatch(markup, /onclick=|onmousedown=|onpointerdown=/i);
  assert.doesNotMatch(render(.2, {...params, showPointer: false}), /data-chat-pointer=|data-chat-click=/);
});
