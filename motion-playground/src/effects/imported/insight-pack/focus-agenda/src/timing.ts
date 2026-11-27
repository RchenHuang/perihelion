import defaults from '../params.default.json';

export type Params = Record<string, unknown>;
export interface FocusEvent { at: number; index: number }
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;
export function numeric(params: Params, key: string, min: number, max: number): number {
  const fallback = Number((defaults as Params)[key]);
  const value = Number(params[key] ?? fallback);
  return clamp(Number.isFinite(value) ? value : fallback, min, max);
}
export function focusEvents(params: Params): FocusEvent[] {
  const rows = String(params.focusSchedule ?? '').split(/[\n;]/).map((line, order) => {
    const pieces = line.trim().split('|');
    const at = Number(pieces[0]), index = Number(pieces[1]);
    return pieces.length === 2 && pieces.every(piece => piece.trim()) && Number.isFinite(at) && at >= 0 && Number.isInteger(index) && index >= 0 && index <= 3 ? { at, index, order } : undefined;
  }).filter((row): row is FocusEvent & { order: number } => Boolean(row));
  if (rows.length) return rows.sort((a, b) => a.at - b.at || a.order - b.order).map(({ at, index }) => ({ at, index }));
  return [{ at: numeric(params, 'focusAt', 0, 600), index: Math.round(numeric(params, 'focusIndex', 0, 3)) }];
}
const oneHot = (index: number) => [0, 1, 2, 3].map(value => Number(value === index));
const blend = (from: number[], to: number[], amount: number) => from.map((value, index) => value + (to[index] - value) * amount);

/** Pure reconstruction of all events up to time; supports seeking and overlapping transitions. */
export function focusState(params: Params, time: number) {
  const events = focusEvents(params), duration = numeric(params, 'focusTransition', .05, 5);
  let from = oneHot(0), target = oneHot(0), started = 0, targetIndex = 0;
  for (const event of events) {
    if (event.at > time) break;
    from = blend(from, target, ease((event.at - started) / duration));
    target = oneHot(event.index);
    started = event.at;
    targetIndex = event.index;
  }
  const weights = blend(from, target, ease((time - started) / duration));
  const firstFocus = events.find(event => event.index > 0)?.at;
  let dip = 1;
  if (params.focusDip !== false && firstFocus !== undefined && time > firstFocus - .2 && time < firstFocus + duration) {
    dip = time < firstFocus ? 1 - ease((time - firstFocus + .2) / .2) : ease((time - firstFocus) / duration);
  }
  return { weights, targetIndex, dip };
}
