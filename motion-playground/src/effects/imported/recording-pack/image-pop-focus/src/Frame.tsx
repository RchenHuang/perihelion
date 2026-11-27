import sample from '../assets/sample-interface.svg';
import './style.css';

export interface Params {
  imageSrc: string; title: string; subtitle: string; showCaption: boolean;
  accent: string; borderColor: string; panelColor: string; textColor: string; mutedColor: string;
  position: string; offsetX: number; offsetY: number; scale: number; width: number;
  enterAt: number; enterDuration: number; exitAt: number; exitDuration: number;
  tilt: number; glow: number; showSourceOutline: boolean; duration: number;
}
export const defaultParams: Params = {
  imageSrc: 'assets/sample-interface.svg', title: '关键画面', subtitle: '用真实素材解释这一步', showCaption: true,
  accent: '#f2cf79', borderColor: '#f7f6f1', panelColor: '#151824', textColor: '#f8f8f5', mutedColor: '#aab3c5',
  position: 'reference', offsetX: 0, offsetY: 0, scale: 1, width: 760,
  enterAt: 0.23, enterDuration: 0.48, exitAt: 1.56, exitDuration: 0.32,
  tilt: -5, glow: 0.65, showSourceOutline: true, duration: 2,
};
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const num = (n: unknown, fallback: number) => typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const ease = (n: number) => 1 - Math.pow(1 - clamp(n), 3);
const mix = (a: number, b: number, n: number) => a + (b - a) * n;

export function Frame({ params, time }: { params: Partial<Params>; time: number }) {
  const p = { ...defaultParams, ...params };
  if (!Number.isFinite(time) || time < 0 || time >= Math.max(.1, num(p.duration, defaultParams.duration))) return null;
  const enter = ease((time - num(p.enterAt, .23)) / Math.max(.05, num(p.enterDuration, .48)));
  const exitProgress = clamp((time - num(p.exitAt, 1.56)) / Math.max(.05, num(p.exitDuration, .32)));
  const leave = ease(exitProgress);
  const centered = p.position === 'center';
  const anchor = centered ? [960, 500] : [665, 405];
  const w = Math.max(240, Math.min(1200, num(p.width, 760))), h = w * .46;
  const x = mix(-170, 0, enter) + 420 * leave, y = mix(-195, 0, enter) + 225 * leave;
  const zoom = mix(.66, 1, enter) * mix(1, .38, leave);
  const opacity = clamp((time - num(p.enterAt, .23)) / .07) * (1 - clamp((exitProgress - .84) / .16));
  const src = p.imageSrc === defaultParams.imageSrc ? sample : String(p.imageSrc ?? "").trim();
  const captionH = Math.min(100, Math.max(0, h - 96)), captionY = h / 2 - 48 - captionH;
  return <svg className="ipf-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
    <g transform={`translate(${anchor[0] + num(p.offsetX, 0)} ${anchor[1] + num(p.offsetY, 0)}) scale(${Math.max(.1, num(p.scale, 1))})`}>
      {p.showSourceOutline && <rect x={-w * .7} y={-h * .05} width={w * .49} height={h * .28} fill="none" stroke={p.accent} strokeWidth="4" strokeDasharray="13 9" opacity={.8 * (1 - enter * .75)} />}
      <g opacity={opacity} transform={`translate(${x} ${y}) rotate(${num(p.tilt, -5) * (1 - enter)}) scale(${zoom})`}>
        <g style={{ filter: `drop-shadow(0px 0px ${num(p.glow, .65) * 44}px ${p.accent}) drop-shadow(0px 20px 18px #00000066)` }}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={p.panelColor} />
          <rect x={-w / 2 + 20} y={-h / 2 + 20} width={w - 40} height={h - 40} fill="none" stroke={p.borderColor} strokeWidth="22" />
          {src && <image href={src} x={-w / 2 + 48} y={-h / 2 + 48} width={w - 96} height={h - 96} preserveAspectRatio="xMidYMid slice" />}
        </g>
        {p.showCaption && <g>
          <rect x={-w / 2 + 48} y={captionY} width={w - 96} height={captionH} fill={p.panelColor} fillOpacity=".8" />
          <rect x={-w / 2 + 64} y={captionY + 14} width="5" height={Math.max(0, captionH - 28)} fill={p.accent} />
          <text x={-w / 2 + 90} y={captionY + 36} fill={p.textColor} fontSize="28" fontWeight="700">{String(p.title ?? '')}</text>
          <text x={-w / 2 + 90} y={captionY + 70} fill={p.mutedColor} fontSize="20">{String(p.subtitle ?? '')}</text>
        </g>}
      </g>
    </g>
  </svg>;
}
export default Frame;
