import type { ReactNode } from 'react';
import defaults from '../params.default.json';
import './pip-camera.css';

type Params = Record<string, unknown>;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const number = (params: Params, key: string, min: number, max: number) => {
  const value = Number(params[key] ?? (defaults as Params)[key]);
  return clamp(Number.isFinite(value) ? value : Number((defaults as Params)[key]), min, max);
};
const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;
const mix = (a: number, b: number, ratio: number) => a + (b - a) * ratio;
export interface PipGeometry { left: number; top: number; width: number; height: number; radius: number; opacity: number }
export interface PipMediaProps { src: string; localTime: number; mediaTime: number; clipStart: number; rate: number; objectFit: 'cover' | 'contain'; objectPosition: string }
const rectMix = (a: PipGeometry, b: PipGeometry, ratio: number): PipGeometry => ({ left: mix(a.left, b.left, ratio), top: mix(a.top, b.top, ratio), width: mix(a.width, b.width, ratio), height: mix(a.height, b.height, ratio), radius: mix(a.radius, b.radius, ratio), opacity: mix(a.opacity, b.opacity, ratio) });

/** All geometry is in 1920×1080 stage pixels, before the outer offset/scale transform. */
export function pipGeometry(params: Params = {}, time = 0): PipGeometry {
  const t = Number.isFinite(time) ? Math.max(0, time) : 0;
  const full = { left: 0, top: 0, width: 1920, height: 1080, radius: 0, opacity: 1 };
  const first = { left: number(params, 'rightX', -1920, 1920) - 150, top: number(params, 'rightY', -1080, 1080) - 80, width: number(params, 'rightWidth', 100, 1600) + 150, height: number(params, 'rightHeight', 100, 1000) + 60, radius: number(params, 'radius', 0, 300), opacity: 1 };
  const right = { left: number(params, 'rightX', -1920, 1920), top: number(params, 'rightY', -1080, 1080), width: number(params, 'rightWidth', 100, 1600), height: number(params, 'rightHeight', 100, 1000), radius: number(params, 'radius', 0, 300), opacity: 1 };
  const bottom = { left: (1920 - number(params, 'bottomWidth', 100, 1600)) / 2, top: number(params, 'bottomY', -1080, 1080), width: number(params, 'bottomWidth', 100, 1600), height: number(params, 'bottomHeight', 100, 1000), radius: number(params, 'bottomRadius', 0, 300), opacity: 1 };
  const shrinkAt = number(params, 'shrinkAt', 0, 30), shrinkDuration = number(params, 'shrinkDuration', 0.05, 10);
  let result = rectMix(full, first, ease((t - shrinkAt) / shrinkDuration));
  result = rectMix(result, right, ease((t - shrinkAt - shrinkDuration) / number(params, 'settleDuration', 0.05, 10)));
  return rectMix(result, bottom, ease((t - number(params, 'dockAt', 0, 30)) / number(params, 'dockDuration', 0.05, 10)));
}

export function PipCameraFrame({ params = {}, time = 0, renderMedia }: { params?: Params; time: number; renderMedia?: (media: PipMediaProps) => ReactNode }) {
  const p = { ...defaults, ...params }, g = pipGeometry(p, time);
  const localTime = Number.isFinite(time) ? Math.max(0, time) : 0;
  const clipStart = number(p, 'clipStart', 0, 3600), rate = number(p, 'mediaRate', 0.1, 4);
  const fit = p.objectFit === 'contain' ? 'contain' : 'cover';
  const objectPosition = `${number(p, 'focalX', 0, 100)}% ${number(p, 'focalY', 0, 100)}%`;
  const src = String(p.mediaSrc || defaults.mediaSrc);
  const hostVideo = p.mediaMode === 'host-video';
  return <div className="omx-pip-camera" style={{ transform: `translate(${number(p, 'offsetX', -1920, 1920)}px,${number(p, 'offsetY', -1080, 1080)}px) scale(${number(p, 'scale', 0.1, 4)})` }}>
    <div className="omx-pip-camera__window" data-pip-left={g.left} data-pip-top={g.top} data-pip-width={g.width} data-pip-height={g.height} style={{ left: g.left, top: g.top, width: g.width, height: g.height, borderRadius: g.radius, opacity: g.opacity, color: String(p.borderColor), border: `${number(p, 'borderWidth', 0, 12)}px solid ${String(p.borderColor)}`, boxShadow: `0 18px 70px ${String(p.shadowColor)}` }}>
      {hostVideo && renderMedia ? renderMedia({ src, localTime, mediaTime: clipStart + localTime * rate, clipStart, rate, objectFit: fit, objectPosition }) : <img className="omx-pip-camera__media" src={hostVideo ? String(p.posterSrc || defaults.posterSrc) : src} alt="可替换的画中画素材" style={{ objectFit: fit, objectPosition }} />}
      {hostVideo && !renderMedia && <span className="omx-pip-camera__adapter-note">视频待宿主时钟适配</span>}
    </div>
  </div>;
}
