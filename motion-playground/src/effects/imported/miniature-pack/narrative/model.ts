export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
export const phase = (t: number, at: number, duration: number) => ease((t - at) / Math.max(.001, duration));
export const finite = (v: unknown, fallback: number, min = -1e6, max = 1e6) => v !== '' && v != null && Number.isFinite(Number(v)) ? clamp(Number(v), min, max) : fallback;
const lines = (v: unknown) => String(v ?? '').split('\n').filter(line => line.trim());
export interface Rect { x: number; y: number; width: number; height: number }
export interface StoryRow { label: string; en: string; lines: string[]; times: number[]; icon: string; enter: number; leave: number; sourceX?: number; sourceY?: number; src: string; clip: number; rate: number }
export interface MetricRow { title: string; icon: string; value: string; unit: string; note: string; enter: number; reveal: number; focus: number; sourceX?: number; sourceY?: number; src: string; clip: number; rate: number }
export interface DetailRow { src: string; title: string; at: number; clip: number; rate: number }
export function parseStoryRows(value: unknown): StoryRow[] {
  return lines(value).map((line, i) => {
    const [label = '', en = '', content = '', timing = '', icon = 'none', enterRaw = '', leaveRaw = '', x = '', y = '', src = '', clip = '', rate = ''] = line.split('|');
    const enter = finite(enterRaw, i * .1, 0), text = content ? content.split('/') : [], times = timing.split(',');
    return {label, en, lines: text, times: text.map((_, j) => finite(times[j], enter + j * .8, 0)), icon, enter, leave: finite(leaveRaw, Infinity, 0), sourceX: x === '' ? undefined : finite(x, 960), sourceY: y === '' ? undefined : finite(y, 540), src: src.trim(), clip: finite(clip, 0, 0), rate: finite(rate, 1, .05, 8)};
  });
}
export function parseMetricRows(value: unknown): MetricRow[] {
  return lines(value).map((line, i) => {
    const [title = '', icon = 'file', value = '', unit = '', note = '', enter = '', reveal = '', focus = '', x = '', y = '', src = '', clip = '', rate = ''] = line.split('|');
    const at = finite(enter, i * .14, 0), revealAt = finite(reveal, 1.7 + i * 1.2, 0);
    return {title, icon, value, unit, note, enter: at, reveal: revealAt, focus: finite(focus, revealAt, 0), sourceX: x === '' ? undefined : finite(x, 960), sourceY: y === '' ? undefined : finite(y, 540), src: src.trim(), clip: finite(clip, 0, 0), rate: finite(rate, 1, .05, 8)};
  });
}
export function parseDetailRows(value: unknown): DetailRow[] {
  return lines(value).map((line, i) => {const [src = '', title = '', at = '', clip = '', rate = ''] = line.split('|');return {src: src.trim(), title, at: finite(at, 1.7 + i * .7, 0), clip: finite(clip, 0, 0), rate: finite(rate, 1, .05, 8)};});
}
export function cardLayout(count: number, options: {x: number; y: number; width: number; height: number; gap: number; columns: number; minWidth: number; maxHeight?: number}): Rect[] {
  if (count <= 0) return [];
  const width = Math.max(60, options.width), available = Math.max(20, options.maxHeight ?? 980 - options.y);
  const columns = Math.max(1, Math.min(count, options.columns > 0 ? Math.round(options.columns) : Math.max(1, Math.floor((width + options.gap) / (options.minWidth + options.gap)))));
  const rows = Math.ceil(count / columns), gapX = Math.min(Math.max(0, options.gap), width / (columns * 3)), gapY = Math.min(Math.max(0, options.gap), available / (rows * 3));
  const w = (width - gapX * (columns - 1)) / columns, h = Math.min(Math.max(12, options.height), (available - gapY * (rows - 1)) / rows);
  return Array.from({length: count}, (_, i) => ({x: options.x + i % columns * (w + gapX), y: options.y + Math.floor(i / columns) * (h + gapY), width: w, height: h}));
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function storyTransform(row: StoryRow, rect: Rect, time: number, o: {sourceX: number; sourceY: number; enterDuration: number; exitDuration: number; sourceScale: number; enterRise: number; exitAt: number; exitStagger: number}, index: number) {
  const enter = phase(time, row.enter, o.enterDuration), leaveAt = Number.isFinite(row.leave) ? row.leave : o.exitAt + index * o.exitStagger, exit = phase(time, leaveAt, o.exitDuration);
  const sourceX = row.sourceX ?? o.sourceX, sourceY = row.sourceY ?? o.sourceY;
  return {x: mix(rect.x, sourceX - rect.width / 2, exit), y: mix(rect.y + (1 - enter) * o.enterRise, sourceY - rect.height / 2, exit), scale: mix(.97, 1, enter) * mix(1, o.sourceScale, exit), opacity: enter * (1 - exit), enter, exit};
}
export function metricFocus(rows: MetricRow[], time: number, schedule: unknown = '') {
  const events = rows.map((row, index) => ({at: row.focus, index})).concat(lines(schedule).map(line => {const [at, index] = line.split('|');return {at: finite(at, 0, 0), index: Math.round(finite(index, 0)) - 1};}));
  return events.filter(event => event.index >= 0 && event.index < rows.length && time >= event.at).sort((a, b) => a.at - b.at).at(-1)?.index ?? -1;
}
export function metricTransform(row: MetricRow, rect: Rect, time: number, index: number, count: number, o: {sourceX: number; sourceY: number; sourceScale: number; flyDuration: number; spreadAt: number; spreadDuration: number; stairX: number; stairY: number; centerX: number; centerY: number}) {
  const enter = phase(time, row.enter, o.flyDuration), spread = phase(time, o.spreadAt, o.spreadDuration), offset = index - (count - 1) / 2;
  const stairX = o.centerX + offset * o.stairX - rect.width / 2, stairY = o.centerY - offset * o.stairY - rect.height / 2;
  return {x: mix((row.sourceX ?? o.sourceX) - rect.width / 2, mix(stairX, rect.x, spread), enter), y: mix((row.sourceY ?? o.sourceY) - rect.height / 2, mix(stairY, rect.y, spread), enter), scale: mix(o.sourceScale, 1, enter), opacity: enter, enter, spread};
}
export function detailTransform(time: number, target: Rect, anchor: Rect, o: {openAt: number; openDuration: number; closeAt: number; closeDuration: number; sourceWidth: number; sourceHeight: number}) {
  const enter = phase(time, o.openAt, o.openDuration), exit = phase(time, o.closeAt, o.closeDuration), expand = enter * (1 - exit);
  const source = {x: anchor.x + anchor.width / 2 - o.sourceWidth / 2, y: anchor.y + anchor.height / 2 - o.sourceHeight / 2, width: o.sourceWidth, height: o.sourceHeight};
  return {x: mix(source.x, target.x, expand), y: mix(source.y, target.y, expand), width: mix(source.width, target.width, expand), height: mix(source.height, target.height, expand), opacity: Math.min(1, enter * 5) * (1 - exit), expand, enter, exit};
}
export function fontFit(text: string, width: number, height: number, preferred: number) {
  const units = Array.from(text).reduce((sum, char) => sum + (/^[\x00-\x7f]$/.test(char) ? .58 : 1), 0);
  let size = Math.max(1, preferred);
  while (size > 3 && Math.ceil(units * size / Math.max(1, width)) * size * 1.35 > height) size -= .5;
  return size;
}
