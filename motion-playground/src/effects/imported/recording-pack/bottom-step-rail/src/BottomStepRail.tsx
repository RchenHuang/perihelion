import defaults from '../params.default.json';
import './bottom-step-rail.css';

type Params = Record<string, unknown>;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;
const number = (p: Params, key: string, min: number, max: number) => { const v = Number(p[key] ?? (defaults as Params)[key]); return clamp(Number.isFinite(v) ? v : Number((defaults as Params)[key]), min, max); };
const alpha = (color: unknown, opacity: number) => {
  const value = String(color).replace('#', '');
  return /^[a-f\d]{6}$/i.test(value) ? `rgba(${parseInt(value.slice(0, 2), 16)},${parseInt(value.slice(2, 4), 16)},${parseInt(value.slice(4, 6), 16)},${opacity})` : String(color);
};

export function BottomStepRailFrame({ params = {}, time = 0 }: { params?: Params; time: number }) {
  const p = { ...defaults, ...params }, t = Number.isFinite(time) ? Math.max(0, time) : 0;
  const rows = String(p.steps).split(/\r?\n/).filter(line => line.trim()).slice(0, 4).map(line => { const [title = '', description = ''] = line.split('|'); return { title: title.trim(), description: description.trim() }; });
  const times = String(p.stepAt).split('|').map(Number);
  const at = rows.map((_, index) => Number.isFinite(times[index]) ? Math.max(0, times[index]) : index * 0.3);
  const width = number(p, 'width', 640, 1800), height = number(p, 'height', 150, 350), edge = width * 0.09;
  const x = rows.map((_, index) => rows.length < 2 ? width / 2 : edge + index * (width - edge * 2) / (rows.length - 1));
  const reveal = number(p, 'revealDuration', 0.05, 3);
  let progressX = x[0] ?? edge;
  for (let index = 1; index < rows.length; index++) progressX += (x[index] - x[index - 1]) * ease((t - at[index]) / reveal);
  const enter = ease((t + 0.25) / number(p, 'enterDuration', 0.05, 3));
  const left = (1920 - width) / 2;
  const top = p.position === 'center' ? (1080 - height) / 2 : number(p, 'railY', -350, 1080);
  return <div className="omx-bottom-step-rail" style={{ transform: `translate(${number(p, 'offsetX', -1920, 1920)}px,${number(p, 'offsetY', -1080, 1080)}px) scale(${number(p, 'scale', 0.1, 4)})` }}>
    <div className="omx-bottom-step-rail__panel" style={{ left, top: top + (1 - enter) * 20, width, height, opacity: enter, background: alpha(p.panelColor, number(p, 'panelOpacity', 0, 1)), borderColor: alpha(p.textColor, 0.13), borderRadius: number(p, 'radius', 0, 100) }}>
      <div className="omx-bottom-step-rail__track" style={{ left: 36, right: 36, background: alpha(p.trackColor, 0.65) }} />
      <div className="omx-bottom-step-rail__progress" style={{ left: 36, width: Math.max(0, progressX - 36), background: String(p.accent), boxShadow: `0 0 10px ${alpha(p.accent, 0.35)}` }} />
      {rows.map((row, index) => {
        const amount = index === 0 ? 1 : ease((t - at[index]) / reveal);
        return <div className="omx-bottom-step-rail__step" key={index} data-step={index + 1} data-reveal={amount} style={{ left: x[index], width: Math.min(width / Math.max(1, rows.length) - 20, 350), opacity: amount, transform: `translateX(-50%) translateY(${(1 - amount) * 13}px)`, color: String(p.textColor) }}>
          <span className="omx-bottom-step-rail__ring" style={{ borderColor: String(p.accent), background: alpha(p.panelColor, 0.9), boxShadow: `0 0 12px ${alpha(p.accent, 0.4)}` }}><i style={{ background: String(p.accent) }} /></span>
          <div className="omx-bottom-step-rail__number" style={{ color: String(p.accent), fontSize: number(p, 'stepFontSize', 12, 40) }}>STEP {String(index + 1).padStart(2, '0')}</div>
          <div className="omx-bottom-step-rail__title" style={{ fontSize: number(p, 'titleFontSize', 18, 60) }}>{row.title}</div>
          <div className="omx-bottom-step-rail__description" style={{ color: alpha(p.textColor, 0.76), fontSize: number(p, 'descriptionFontSize', 12, 40) }}>{row.description}</div>
        </div>;
      })}
    </div>
  </div>;
}
