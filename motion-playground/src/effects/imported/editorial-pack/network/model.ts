import {numberParam, stringParam} from '../../runtime';
import type {ImportedParams} from '../../runtime';

export type NetworkLayout = 'grid' | 'orbit' | 'sides';
export interface NetworkNode {name: string; subtitle: string; icon: string; color: string; at: number}
export interface NetworkFocus {at: number; target: number}
export interface NetworkPoint {x: number; y: number}

export const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const ease = (value: number) => {const x = clamp(value); return x * x * (3 - 2 * x);};
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
const pointMix = (a: NetworkPoint, b: NetworkPoint, amount: number): NetworkPoint => ({x: mix(a.x, b.x, amount), y: mix(a.y, b.y, amount)});
export const networkColor = (value: unknown, fallback: string) => typeof value === 'string' && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) ? value.trim() : fallback;

/** Rows remain editable text; deleting all rows deliberately produces no members. */
export function parseNetworkNodes(value: unknown, fallbackColor = '#6be1ec'): NetworkNode[] {
  return stringParam(value).split('\n').filter(line => line.trim()).map((line, index) => {
    const [name = '', subtitle = '', icon = 'auto', color = '', at = '0'] = line.split('|').map(part => part.trim());
    return {name: name || `成员 ${index + 1}`, subtitle, icon: icon || 'auto', color: networkColor(color, fallbackColor), at: numberParam(at, 0, 0)};
  });
}

/** target=0 restores all members. Member numbers follow the current row order. */
export function parseNetworkFocus(value: unknown): NetworkFocus[] {
  return stringParam(value).split('\n').filter(line => line.trim()).map(line => {
    const [at, target] = line.split('|');
    return {at: numberParam(at, 0, 0), target: Math.floor(numberParam(target, 0, 0))};
  }).sort((a, b) => a.at - b.at);
}

export function networkFocusAt(events: NetworkFocus[], time: number, count: number, duration: number) {
  const validTarget = (target: number) => target <= count ? target : 0;
  let previous = 0, current = 0, at = 0;
  for (const event of events) {
    if (event.at > time) break;
    previous = current; current = validTarget(event.target); at = event.at;
  }
  const progress = ease((time - at) / Math.max(.01, duration));
  return {target: current, weight: (index: number) => mix(previous > 0 && previous !== index + 1 ? .25 : 1, current > 0 && current !== index + 1 ? .25 : 1, progress)};
}

export const NETWORK_CENTER: NetworkPoint = {x: 960, y: 550};
export function networkPoint(layout: NetworkLayout, index: number, count: number): NetworkPoint {
  if (layout === 'grid') {
    const columns = Math.max(1, Math.ceil(Math.sqrt(count * 1.5))), rows = Math.ceil(count / columns);
    const row = Math.floor(index / columns), items = Math.min(columns, count - row * columns);
    const gap = Math.min(410, 1260 / Math.max(1, columns - 1));
    return {x: 960 + (index % columns - (items - 1) / 2) * gap, y: 550 + (row - (rows - 1) / 2) * Math.min(250, 570 / Math.max(1, rows - 1))};
  }
  if (layout === 'sides') {
    const leftCount = Math.ceil(count / 2), isLeft = index < leftCount;
    const groupCount = isLeft ? leftCount : count - leftCount, row = isLeft ? index : index - leftCount;
    return {x: isLeft ? 520 : 1400, y: 550 + (row - (groupCount - 1) / 2) * Math.min(210, 600 / Math.max(1, groupCount - 1))};
  }
  const angle = -Math.PI / 2 + index * Math.PI * 2 / Math.max(1, count);
  return {x: 960 + Math.cos(angle) * 500, y: 550 + Math.sin(angle) * 285};
}

export function networkLayoutAt(params: ImportedParams, time: number, count: number) {
  const duration = numberParam(params.layoutDuration, .85, .01);
  const layout = params.layout;
  const orbitAt = numberParam(params.orbitAt, 2.4, 0);
  const sidesAt = Math.max(orbitAt, numberParam(params.sidesAt, 5, 0));
  const lockAt = numberParam(params.lockAt, 16.5, 0);
  const permissions = params.showPermissions !== false;
  const lock = permissions ? ease((time - lockAt) / numberParam(params.permissionDuration, .5, .01)) : 0;
  if (!count) return {layout: 'orbit' as const, point: (_index: number) => NETWORK_CENTER, centerOpacity: 1, lock};
  if (layout === 'grid' || layout === 'orbit' || layout === 'sides') {
    return {layout, point: (index: number) => networkPoint(layout, index, count), centerOpacity: layout === 'grid' ? 0 : 1, lock};
  }
  // This component deliberately supports only center-to-member relationships.
  // These stages describe a visual explanation, not real business permissions.
  const stages: {at: number; layout: NetworkLayout}[] = [{at: orbitAt, layout: 'orbit'}, {at: sidesAt, layout: 'sides'}]
    .filter(stage => !permissions || stage.at < lockAt) as {at: number; layout: NetworkLayout}[];
  if (permissions) stages.push({at: lockAt, layout: 'orbit'});
  const activeLayout = stages.filter(stage => stage.at <= time).at(-1)?.layout ?? 'grid';
  const firstCenterAt = Math.min(orbitAt, permissions ? lockAt : Infinity);
  const point = (index: number) => {
    let from = networkPoint('grid', index, count), to = from, at = 0;
    for (const stage of stages) {
      if (stage.at > time) break;
      from = pointMix(from, to, ease((stage.at - at) / duration));
      to = networkPoint(stage.layout, index, count); at = stage.at;
    }
    return pointMix(from, to, ease((time - at) / duration));
  };
  return {layout: activeLayout, point, centerOpacity: ease((time - firstCenterAt) / duration), lock};
}

export function networkLine(from: NetworkPoint, to: NetworkPoint, centerRadius: number, memberRadius: number) {
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy) || 1;
  const start = {x: from.x + dx / length * (centerRadius + 8), y: from.y + dy / length * (centerRadius + 8)};
  const end = {x: to.x - dx / length * (memberRadius + 8), y: to.y - dy / length * (memberRadius + 8)};
  return `M${start.x} ${start.y} Q${(start.x + end.x) / 2} ${(start.y + end.y) / 2 - Math.abs(dx) * .1} ${end.x} ${end.y}`;
}
