import {numberParam as num, stringParam as str} from "../../runtime";

export interface MapNode {enter: number; label: string; icon: string; x: number; y: number}
export type PaperKind = "blank" | "grid" | "map" | "image" | "views";
export interface PaperCard {focusAt: number; title: string; kind: PaperKind; imageSrc: string}
export interface PaperView {enter: number; card: number; label: string; src: string; pose: "front" | "side" | "back" | "group"}
export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const ease = (value: number) => {const t = clamp(value); return t * t * (3 - 2 * t);};
export const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
export const boardColor = (value: unknown, fallback: string) => typeof value === "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) ? value.trim() : fallback;
export const isBoardImage = (value: string) => /^(?:\/|https?:|data:|blob:)|\.(?:svg|png|jpe?g|webp|gif)(?:[?#].*)?$/i.test(value);

/** Coordinates are in the shared 1920×1080 stage, not percentages of the paper. */
export function parseMapNodes(value: unknown): MapNode[] {
  return str(value).split("\n").filter(line => line.trim()).map(line => {
    const [enter = "0", label = "", icon = "pin", x = "960", y = "570"] = line.split("|").map(item => item.trim());
    return {enter: num(enter, 0, 0), label, icon: icon || "pin", x: num(x, 960, -3840, 5760), y: num(y, 570, -2160, 3240)};
  });
}
export function parsePaperCards(value: unknown): PaperCard[] {
  return str(value).split("\n").filter(line => line.trim()).map(line => {
    const [at = "0", title = "", kind = "blank", imageSrc = ""] = line.split("|").map(item => item.trim());
    return {focusAt: num(at, 0, 0), title, kind: ["blank", "grid", "map", "image", "views"].includes(kind) ? kind as PaperKind : "blank", imageSrc};
  });
}
export function parsePaperViews(value: unknown): PaperView[] {
  return str(value).split("\n").filter(line => line.trim()).map(line => {
    const [enter = "0", card = "1", label = "", src = "", pose = "front"] = line.split("|").map(item => item.trim());
    return {enter: num(enter, 0, 0), card: Math.floor(num(card, 1, 1)), label, src, pose: ["front", "side", "back", "group"].includes(pose) ? pose as PaperView["pose"] : "front"};
  });
}

/** Reconstruct interrupted moves from event times; time-zero ties choose the last card. */
export function paperRailState(cards: PaperCard[], time: number, duration: number) {
  if (!cards.length) return {position: 0, active: -1};
  const events = cards.map((card, index) => ({at: card.focusAt, index})).sort((a, b) => a.at - b.at || a.index - b.index);
  const first = events.filter(event => event.at === 0).at(-1)?.index ?? 0;
  let from = first, to = first, at = 0, active = first;
  for (const event of events) {
    if (event.at <= 0) continue;
    if (event.at > time) break;
    from = mix(from, to, ease((event.at - at) / Math.max(.01, duration)));
    to = event.index; at = event.at; active = event.index;
  }
  return {position: mix(from, to, ease((time - at) / Math.max(.01, duration))), active};
}
export function paperCardState(index: number, position: number, width: number, gap: number, sideScale: number, sideOpacity: number) {
  const distance = index - position, focus = ease(1 - Math.abs(distance));
  return {x: 960 + distance * (width + gap), focus, scale: mix(sideScale, 1, focus), opacity: mix(sideOpacity, 1, focus)};
}
export function paperViewGrid(count: number, width: number, height: number, columns = 0) {
  const cols = Math.max(1, Math.min(count || 1, columns > 0 ? Math.floor(columns) : count <= 4 ? count : Math.ceil(Math.sqrt(count * 1.8))));
  const rows = Math.max(1, Math.ceil(count / cols));
  return {cols, rows, cellWidth: (width - 100) / cols, cellHeight: (height - 100) / rows};
}
