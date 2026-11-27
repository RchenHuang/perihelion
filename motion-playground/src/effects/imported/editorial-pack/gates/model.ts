export type GateNodeState = 'auto' | 'pending' | 'current' | 'done' | 'blocked';
export interface GateStep { label: string; at: number; state: GateNodeState; gate: boolean }
export interface GatePoint { x: number; y: number }
export interface GateLayout {
  points: GatePoint[];
  labels: string[][];
  segmentLengths: number[];
  length: number;
  width: number;
  height: number;
  gap: number;
  rows: number;
}
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const gateEase = (value: number) => 1 - Math.pow(1 - clamp01(value), 3);
const finite = (value: unknown, fallback: number) => value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback;

/** Order is deliberate: reordering steps preserves a forward-only local timeline. */
export function parseGateSteps(value: unknown): GateStep[] {
  let previous = 0;
  return String(value ?? '').split('\n').filter(line => line.trim()).map((line, index) => {
    const [label = '', rawAt = '', rawState = 'auto', rawGate = 'gate'] = line.split('|');
    const at = Math.max(previous, Math.max(0, finite(rawAt, index ? previous + 2 : 0)));
    previous = at;
    const state = ['pending', 'current', 'done', 'blocked'].includes(rawState) ? rawState as GateNodeState : 'auto';
    return {label: label.trim() || `步骤 ${index + 1}`, at, state, gate: rawGate !== 'none'};
  });
}

/** Approximate glyph widths allow Chinese and long Latin labels to wrap together. */
export function wrapGateLabel(value: string, width: number, fontSize: number): string[] {
  const result: string[] = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let line = '', used = 0;
    for (const character of Array.from(paragraph)) {
      const unit = /[\u0000-\u007f]/.test(character) ? .58 : 1;
      if (line && used + unit > Math.max(1, width / fontSize)) { result.push(line); line = ''; used = 0; }
      line += character; used += unit;
    }
    result.push(line || ' ');
  }
  return result;
}

/** Extra steps continue on another row rather than overflowing the fixed video canvas. */
export function layoutGateFlow(steps: GateStep[], width: number, idealGap: number, rowGap: number, fontSize: number): GateLayout {
  const safeWidth = Math.max(100, width), safeGap = Math.max(90, idealGap);
  const capacity = Math.max(2, Math.floor(safeWidth / safeGap) + 1);
  const count = Math.min(steps.length, capacity), gap = count > 1 ? safeWidth / (count - 1) : 0;
  const labelWidth = Math.max(60, Math.min(gap ? gap * .76 : safeWidth, 440));
  const labels = steps.map(step => wrapGateLabel(step.label, labelWidth, fontSize));
  const pitch = Math.max(rowGap, ...labels.map(lines => lines.length * fontSize * 1.3 + 100));
  const rows = Math.ceil(steps.length / capacity);
  const points = steps.map((_, index) => {
    const row = Math.floor(index / capacity), column = index % capacity;
    return {x: count === 1 ? safeWidth / 2 : (row % 2 ? capacity - 1 - column : column) * gap, y: row * pitch};
  });
  const segmentLengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  return {points, labels, segmentLengths, length: segmentLengths.reduce((sum, length) => sum + length, 0), width: safeWidth, height: Math.max(0, rows - 1) * pitch + Math.max(0, ...labels.map(lines => lines.length * fontSize * 1.3)) + 60, gap, rows};
}

export interface GateMotion {
  visible: boolean;
  current: number;
  segment: number;
  fraction: number;
  x: number;
  y: number;
  progress: number;
  waiting: boolean;
  gateOpen: number[];
}

/** This pure function is shared by preview, timeline seeking, and frame export. */
export function resolveGateMotion(steps: GateStep[], layout: GateLayout, time: number, options: {showGates: boolean; pause: number; stopDistance: number}): GateMotion {
  const empty: GateMotion = {visible: false, current: -1, segment: -1, fraction: 0, x: layout.points[0]?.x ?? 0, y: layout.points[0]?.y ?? 0, progress: 0, waiting: false, gateOpen: steps.map(() => 0)};
  if (!steps.length || time < steps[0].at) return empty;
  let current = 0;
  for (let index = 1; index < steps.length; index++) if (time >= steps[index].at) current = index;
  const start = layout.points[current];
  const gateOpen: number[] = steps.map((_, index) => index > 0 && index <= current ? 1 : 0);
  if (current === steps.length - 1) return {...empty, visible: true, current, x: start.x, y: start.y, progress: layout.length ? 1 : 0, gateOpen};
  const target = current + 1, end = layout.points[target], interval = steps[target].at - steps[current].at;
  const elapsed = Math.max(0, time - steps[current].at);
  const gated = options.showGates && steps[target].gate;
  const pause = gated ? Math.min(Math.max(0, options.pause), interval * .65) : 0;
  const travelHalf = Math.max(.0001, (interval - pause) / 2);
  const stop = Math.max(.1, .5 - Math.max(0, options.stopDistance) / Math.max(1, layout.segmentLengths[current]));
  let fraction: number, waiting = false;
  if (!gated) fraction = clamp01(elapsed / Math.max(.0001, interval));
  else if (elapsed < travelHalf) fraction = gateEase(elapsed / travelHalf) * stop;
  else if (elapsed < travelHalf + pause) { fraction = stop; waiting = true; }
  else {
    fraction = stop + (1 - stop) * clamp01((elapsed - travelHalf - pause) / travelHalf);
    gateOpen[target] = gateEase((elapsed - travelHalf - pause) / Math.min(.25, travelHalf));
  }
  const completed = layout.segmentLengths.slice(0, current).reduce((sum, length) => sum + length, 0);
  return {visible: true, current, segment: current, fraction, x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction, progress: layout.length ? clamp01((completed + layout.segmentLengths[current] * fraction) / layout.length) : 0, waiting, gateOpen};
}
