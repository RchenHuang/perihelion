import {useContext, useEffect, useState} from 'react';
import type {CSSProperties} from 'react';
import {FxSpeedContext} from '../useAnimation';
import {useTimelineTime} from '../hud/useTimelineTime';

export interface ImportedParams extends Record<string, unknown> {
  __t?: number;
  __start?: number;
}

export function numberParam(value: unknown, fallback: number, min = -1e9, max = 1e9): number {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
export function stringParam(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}
export function colorParam(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : fallback;
}
export function resolveAsset(src: string, namespace: string): string {
  if (/^(data:|https?:|blob:|\/)/.test(src)) return src;
  return `/motion-imports/${namespace}/${src.replace(/^public\//, '')}`;
}
export function useImportedTime(params: ImportedParams, playToken: number): number {
  const time = useTimelineTime(params, playToken);
  const speed = useContext(FxSpeedContext);
  return Math.max(0, time - (typeof params.__t === 'number' ? params.__start ?? 0 : 0)) * (speed > 0 ? speed : 1);
}
export function importedStyle(params: ImportedParams): CSSProperties {
  return {
    position: 'absolute', inset: 0, width: '100%', height: '100%',
    transform: `translate(${numberParam(params.offsetX, 0)}px, ${numberParam(params.offsetY, 0)}px) scale(calc(var(--hud-scale, 1) * ${numberParam(params.localScale, 1, .25, 1.5)}))`,
    transformOrigin: 'center', pointerEvents: 'none',
  };
}

/** Preload SVG image references before the existing screenshot exporter captures a frame. */
export function useImportedAssets(sources: string[], namespace: string, fontFamily: string) {
  const key = JSON.stringify([namespace, fontFamily, [...new Set(sources.filter(Boolean))]]);
  const [state, setState] = useState({key: '', error: ''});
  useEffect(() => {
    let active = true;
    const [, font, files] = JSON.parse(key) as [string, string, string[]];
    const load = async () => {
      await Promise.all(files.map(src => new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve();
        image.onerror = () => reject(new Error(`图片加载失败：${resolveAsset(src, namespace)}`));
        image.src = resolveAsset(src, namespace);
      })));
      await document.fonts.load(`700 48px ${JSON.stringify(font)}`);
      await document.fonts.ready;
    };
    load().then(() => {if (active) setState({key, error: ''});})
      .catch(error => {if (active) setState({key, error: String(error)});});
    return () => {active = false;};
  }, [key, namespace]);
  return {ready: state.key === key, error: state.key === key ? state.error : ''};
}
