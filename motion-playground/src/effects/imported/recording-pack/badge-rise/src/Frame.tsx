import './style.css';
export interface Params {
  title: string; subtitle: string; accent: string; panelColor: string; textColor: string; mutedColor: string;
  position: string; offsetX: number; offsetY: number; scale: number; width: number;
  enterAt: number; enterDuration: number; rise: number; overshoot: number; duration: number;
}
export const defaultParams: Params = {
  title: '区域聚焦', subtitle: '放大细节 · 突出重点', accent: '#f5a43e', panelColor: '#171d29', textColor: '#f4f4ef', mutedColor: '#a3a9b5',
  position: 'reference', offsetX: 0, offsetY: 0, scale: 1, width: 300,
  enterAt: 1.36, enterDuration: .34, rise: 112, overshoot: 13, duration: 2,
};
const num = (n: unknown, fallback: number) => typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function Frame({ params, time }: { params: Partial<Params>; time: number }) {
  const p = { ...defaultParams, ...params };
  if (!Number.isFinite(time) || time < 0 || time >= Math.max(.1, num(p.duration, defaultParams.duration))) return null;
  const progress = clamp((time - num(p.enterAt, 1.36)) / Math.max(.06, num(p.enterDuration, .34)));
  if (!progress) return null;
  const travel = 1 - Math.pow(1 - progress, 3), bounce = Math.sin(progress * Math.PI) * Math.max(0, num(p.overshoot, 13));
  const x = 960 + num(p.offsetX, 0), y = (p.position === 'center' ? 540 : 415) + num(p.offsetY, 0);
  const w = Math.max(230, Math.min(650, num(p.width, 300))), h = 122;
  return <svg className="br-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
    <g transform={`translate(${x} ${y}) scale(${Math.max(.1, num(p.scale, 1))})`}>
      <g opacity={Math.min(1, progress * 7)} transform={`translate(0 ${(1 - travel) * num(p.rise, 112) - bounce}) scale(${.85 + .15 * travel})`}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={p.panelColor} stroke="#0e1320" strokeWidth="7" />
        <rect x={-w / 2 + 5} y={-h / 2 + 5} width={w - 10} height="18" fill={p.accent} />
        <rect x={-w / 2 + 21} y="-22" width="74" height="49" fill="none" stroke={p.textColor} strokeWidth="3" />
        <rect x={-w / 2 + 67} y="-9" width="21" height="30" fill={p.accent} />
        <text x={-w / 2 + 110} y="7" fill={p.textColor} fontSize="27" fontWeight="800">{String(p.title ?? '')}</text>
        <text x={-w / 2 + 110} y="36" fill={p.mutedColor} fontSize="15">{String(p.subtitle ?? '')}</text>
      </g>
    </g>
  </svg>;
}
export default Frame;
