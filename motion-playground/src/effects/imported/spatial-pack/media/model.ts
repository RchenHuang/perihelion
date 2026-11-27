export interface SpatialMediaLayer {
  src: string; label: string; enter: number; focus: number; leave: number;
  x: number; y: number; width: number; height: number; clip: number; rate: number;
}
export interface SpatialPointerPoint { at: number; x: number; y: number; click: boolean }
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const spatialEase = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const numeric = (value: unknown, fallback: number, min = -1e9, max = 1e9) => value !== '' && Number.isFinite(Number(value)) ? clamp(Number(value), min, max) : fallback;

export function parseSpatialLayers(value: unknown): SpatialMediaLayer[] {
  return String(value ?? '').split('\n').filter(line => line.trim()).map((line, index) => {
    const [src = '', label = '', enterRaw = '', focusRaw = '', leaveRaw = '', x = '', y = '', width = '', height = '', clip = '', rate = ''] = line.split('|');
    const enter = numeric(enterRaw, index * 3, 0), focus = Math.max(enter, numeric(focusRaw, enter, 0));
    return {
      src: src.trim(), label: label.trim(), enter, focus,
      leave: leaveRaw.trim() ? Math.max(enter, numeric(leaveRaw, Infinity, 0)) : Infinity,
      x: numeric(x, 280, -3840, 3840), y: numeric(y, 160, -2160, 2160),
      width: numeric(width, 1360, 32, 3840), height: numeric(height, 760, 32, 2160),
      clip: numeric(clip, 0, 0, 36000), rate: numeric(rate, 1, .05, 8),
    };
  });
}

export function focusLayerAt(layers: SpatialMediaLayer[], time: number): number {
  let active = -1;
  layers.forEach((layer, index) => {
    if (layer.src && time >= layer.focus && time < layer.leave && (active < 0 || layer.focus >= layers[active].focus)) active = index;
  });
  return active;
}

/** Rebuild focus transitions from event times, without keeping playback-dependent state. */
export function spatialFocusWeights(layers: SpatialMediaLayer[], time: number, duration: number): number[] {
  const events = [...new Set(layers.flatMap(layer => [layer.focus, layer.leave]).filter(at => Number.isFinite(at) && at <= time))].sort((a, b) => a - b);
  let from = layers.map(() => 0), target = [...from], start = 0;
  const interpolate = (at: number) => from.map((value, index) => value + (target[index] - value) * spatialEase((at - start) / Math.max(.001, duration)));
  for (const at of events) {
    const next = focusLayerAt(layers, at);
    const nextTarget = layers.map((_, index) => index === next ? 1 : 0);
    if (nextTarget.every((value, index) => value === target[index])) continue;
    from = interpolate(at); target = nextTarget; start = at;
  }
  return interpolate(time);
}

export interface SpatialMediaOptions {
  enterDuration: number; focusDuration: number; exitDuration: number;
  enterScale: number; enterRise: number; focusZoom: number; retreatScale: number;
  foregroundDepth: number; depthDistance: number; depthShiftX: number; depthShiftY: number;
  backgroundBlur: number; backgroundOpacity: number; exitScale: number; exitRise: number;
}
export interface SpatialMediaState {
  active: boolean; opacity: number; scale: number; blur: number; x: number; y: number; z: number; zIndex: number; enter: number; exit: number;
}

export function spatialLayerState(layers: SpatialMediaLayer[], index: number, time: number, options: SpatialMediaOptions): SpatialMediaState {
  const layer = layers[index], active = focusLayerAt(layers, time) === index;
  const weight = spatialFocusWeights(layers, time, options.focusDuration)[index] ?? 0;
  const enter = spatialEase((time - layer.enter) / Math.max(.001, options.enterDuration));
  const exit = spatialEase((time - layer.leave) / Math.max(.001, options.exitDuration));
  const otherFocused = focusLayerAt(layers, time) >= 0;
  const background = otherFocused && !active ? 1 - weight : 0;
  const baseScale = options.retreatScale + (options.focusZoom - options.retreatScale) * weight;
  return {
    active, enter, exit, opacity: enter * (1 - exit) * (1 - (1 - options.backgroundOpacity) * background),
    scale: baseScale * (options.enterScale + (1 - options.enterScale) * enter) * (1 + (options.exitScale - 1) * exit),
    blur: active ? 0 : options.backgroundBlur * background,
    x: options.depthShiftX * background,
    y: options.depthShiftY * background + (1 - enter) * options.enterRise + exit * options.exitRise,
    z: weight * options.foregroundDepth - background * options.depthDistance - exit * options.depthDistance,
    zIndex: active ? layers.length + 10 : index + 1,
  };
}

export function parseSpatialPointer(value: unknown): SpatialPointerPoint[] {
  return String(value ?? '').split('\n').filter(line => line.trim()).map(line => {
    const [at = '', x = '', y = '', click = ''] = line.split('|');
    return {at: numeric(at, 0, 0), x: numeric(x, 960, 0, 1920), y: numeric(y, 540, 0, 1080), click: /^(1|true|yes|click)$/i.test(click.trim())};
  }).sort((a, b) => a.at - b.at);
}
export function spatialPointerAt(points: SpatialPointerPoint[], time: number) {
  if (!points.length || time < points[0].at) return {visible: false, x: 0, y: 0, clicks: [] as {x: number; y: number; age: number}[]};
  let current = 0;
  for (let index = 1; index < points.length; index++) if (time >= points[index].at) current = index;
  const previous = points[current], next = points[current + 1];
  const progress = next ? spatialEase((time - previous.at) / Math.max(.001, next.at - previous.at)) : 0;
  return {
    visible: true, x: previous.x + ((next?.x ?? previous.x) - previous.x) * progress, y: previous.y + ((next?.y ?? previous.y) - previous.y) * progress,
    clicks: points.filter(point => point.click && time >= point.at && time < point.at + .65).map(point => ({x: point.x, y: point.y, age: (time - point.at) / .65})),
  };
}

export function spatialVideoTiming(layer: SpatialMediaLayer, cardStart: number, speed: number) {
  const safeSpeed = speed > 0 ? speed : 1;
  return {start: cardStart + layer.enter / safeSpeed, clip: layer.clip, rate: layer.rate * safeSpeed};
}
