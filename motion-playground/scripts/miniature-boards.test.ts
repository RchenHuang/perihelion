import test from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {miniatureMapBoardDef, miniaturePaperRailDef} from "../src/effects/imported/miniature-pack/boards/index.js";
import {paperCardState, paperRailState, paperViewGrid, parseMapNodes, parsePaperCards, parsePaperViews} from "../src/effects/imported/miniature-pack/boards/model.js";
import {FxSpeedContext} from "../src/effects/useAnimation.js";

Reflect.set(globalThis, "React", React);
const render = (kind: "map" | "rail", time: number, params: Record<string, unknown> = {}, speed = 1) => {
  const def = kind === "map" ? miniatureMapBoardDef : miniaturePaperRailDef;
  return renderToStaticMarkup(React.createElement(FxSpeedContext.Provider, {value: speed}, React.createElement(def.Component, {params: {...params, __start: 40, __t: 40 + time}, playToken: 0})));
};

test("native map nodes can be added, removed and repositioned without a fixed count", () => {
  for (const count of [0, 2, 5, 12, 24]) {
    const nodes = Array.from({length: count}, (_, i) => `0|地点${i + 1}|book|${600 + i * 20}|500`).join("\n");
    assert.equal(parseMapNodes(nodes).length, count);
    assert.equal((render("map", 1, {nodes}).match(/data-map-node=/g) ?? []).length, count);
  }
  const node = parseMapNodes("1.5|自由地点|lamp|721|643")[0];
  assert.deepEqual(node, {enter: 1.5, label: "自由地点", icon: "lamp", x: 721, y: 643});
  assert.match(render("map", 3, {nodes: "0|自由地点|lamp|721|643"}), /transform="translate\(721 643\)"/);
  assert.doesNotMatch(render("map", 1, {nodes: "2|稍后出现|book|900|500"}), /data-map-node=/);
});

test("SVG nodes expose the agreed row dragging protocol and only internal scale", () => {
  const markup = render("map", 3, {localScale: .6, startScale: 1, nodes: "0|可拖动|book|900|500"});
  assert.match(markup, /data-drag-row-key="nodes" data-drag-row-index="0" data-drag-row-x="3" data-drag-row-y="4" data-drag-factor="1"/);
  assert.match(markup, /pointer-events:auto;cursor:grab/);
  const rail = render("rail", 3, {localScale: .6, startScale: 1, nodes: "0|可拖动|book|900|500"});
  assert.match(rail, /data-drag-factor="1"/);
  assert.doesNotMatch(rail, /data-drag-factor="0\.6"/);
});

test("whole-map replacement hides native nodes by default and can retain editable annotations", () => {
  const params = {mapImageSrc: "/motion-imports/miniature-pack/boards/demo-map.svg", nodes: "0|注释点|pin|900|500"};
  const image = render("map", 2, params);
  assert.match(image, /data-map-whole-image="true"/);
  assert.match(image, /src="\/motion-imports\/miniature-pack\/boards\/demo-map.svg"/);
  assert.doesNotMatch(image, /data-map-node=/);
  assert.match(render("map", 2, {...params, nodesOnImage: true}), /data-map-node="1"/);
  assert.match(render("map", 2, {...params, mapImageSrc: ""}), /data-map-node="1"/);
});

test("arbitrary paper cards and time-zero ties reproduce the source carousel", () => {
  const cards = parsePaperCards("0|前一张|grid|\n0|地图|map|\n5.4|角色|views|");
  assert.equal(paperRailState(cards, 0, .6).active, 1);
  assert.equal(paperRailState(cards, 0, .6).position, 1);
  assert.ok(Math.abs(paperRailState(cards, 5.7, .6).position - 1.5) < 1e-9);
  assert.equal(paperRailState(cards, 6.1, .6).position, 2);
  const center = paperCardState(1, 1, 900, 90, .94, .32), side = paperCardState(0, 1, 900, 90, .94, .32);
  assert.equal(center.opacity, 1); assert.equal(center.scale, 1);
  assert.equal(side.opacity, .32); assert.equal(side.scale, .94);
  for (const count of [0, 1, 4, 13]) {
    const rows = Array.from({length: count}, (_, i) => `${i}|第${i + 1}张|blank|`).join("\n");
    assert.equal((render("rail", 3, {cards: rows}).match(/data-paper-card=/g) ?? []).length, count);
  }
});

test("multi-view images can be independently replaced, removed and expanded past three", () => {
  const rows = "0|1|侧面|/motion-imports/miniature-pack/boards/figure-side.svg|side\n.7|1|正面|/motion-imports/miniature-pack/boards/figure-front.svg|front\n1.4|1|背面|/motion-imports/miniature-pack/boards/figure-back.svg|back\n2.1|1|补充视图||group";
  assert.equal(parsePaperViews(rows).length, 4);
  const markup = render("rail", 3, {cards: "0|各个视图|views|", viewItems: rows});
  assert.equal((markup.match(/data-paper-view=/g) ?? []).length, 4);
  for (const view of ["front", "side", "back"]) assert.match(markup, new RegExp(`href="/motion-imports/miniature-pack/boards/figure-${view}\\.svg"`));
  assert.doesNotMatch(render("rail", 3, {cards: "0|空视图|views|", viewItems: ""}), /data-paper-view=/);
  const grid = paperViewGrid(18, 900, 560);
  assert.ok(grid.cols > 0 && grid.rows > 0 && grid.cellWidth > 0);
});

test("carousel animation, item appearances and scale restore exactly after rewinding", () => {
  const early = render("rail", 3);
  const late = render("rail", 7.5);
  assert.match(early, /data-paper-active="2"/);
  assert.match(late, /data-paper-active="3"/);
  assert.equal(render("rail", 3), early);
  assert.equal(render("rail", 1.5, {}, 2), early);
  assert.equal(render("rail", 3, {cards: ""}).includes("data-paper-card="), false);
  assert.doesNotMatch(late, /animation:|transition:/);
});
