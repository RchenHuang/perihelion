import type { CSSProperties } from 'react';
import { parseItemTimes } from '../../overlay/editing-domain.mjs';

/** 显式口播时点不跟入场倍速走；四框模板仍使用其动画时钟。 */
export function itemTimingSpeed(kind: string, speed: unknown): number {
  if (['step-timeline', 'blur-text', 'pin-board', 'checklist'].includes(kind)) return 1;
  const value = Number(speed);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/** 仅完整有效的逐项时序参与渲染，否则整组回退旧节奏，避免混用两种时间。 */
export function readItemTimesMs(value: unknown, count: number): number[] | null {
  if (!String(value ?? '').trim() || count < 1) return null;
  try {
    const times = parseItemTimes(value);
    return times.length === count ? times : null;
  } catch { return null; }
}

/** 显式时间只由当前卡内毫秒决定，回拖、重播与逐帧导出使用相同状态。 */
export function timedItemStyle(elapsedMs: number, atMs: number, mode: 'step-left' | 'step-right' | 'blur'): CSSProperties {
  const duration = mode === 'blur' ? 640 : 560;
  const u = Math.max(0, Math.min(1, (elapsedMs - atMs) / duration));
  const eased = 1 - (1 - u) ** 3;
  return {
    opacity: eased, visibility: elapsedMs < atMs ? 'hidden' : 'visible',
    transform: mode === 'blur' ? `translateY(${18 * (1 - eased)}px)` : `translateX(${(mode === 'step-right' ? 48 : -48) * (1 - eased)}px)`,
    ...(mode === 'blur' ? { filter: `blur(${11 * (1 - eased)}px)` } : {}),
    transition: 'none', transitionDelay: '0ms',
  };
}
