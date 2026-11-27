export const SHOWCASE_PHASES = {
  floating: [0, 2.38], platforms: [2.38, 3.5], swap: [3.5, 4.42],
  highlight: [4.42, 5.82], status: [5.82, 6.96], takeover: [6.96, 8.8],
} as const;
export type ShowcaseMode = 'sequence' | keyof typeof SHOWCASE_PHASES;
export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export const ease = (p: number) => 1 - Math.pow(1 - clamp(p), 3);
export const progress = (time: number, from: number, to: number) => ease((time - from) / (to - from));

/** 逐帧按绝对时间求值；同一帧在回拖、预览和导出中使用同一个状态。 */
export function showcaseTime(elapsed: number, duration: number, mode: ShowcaseMode): number {
  const [from, to] = mode === 'sequence' ? [0, 8.8] : SHOWCASE_PHASES[mode] ?? [0, 8.8];
  return mix(from, to, clamp(elapsed / Math.max(.1, duration)));
}

/** 某个阶段在当前模式下的实际入场秒数，供视频同步使用。 */
export function showcasePhaseStart(at: number, duration: number, mode: ShowcaseMode): number {
  const [from, to] = mode === 'sequence' ? [0, 8.8] : SHOWCASE_PHASES[mode] ?? [0, 8.8];
  return clamp((at - from) / (to - from)) * duration;
}
