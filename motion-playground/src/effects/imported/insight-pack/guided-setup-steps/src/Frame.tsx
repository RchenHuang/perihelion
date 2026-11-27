import defaults from '../params.default.json';
import { IconGlyph } from './icons';
import './style.css';
export type Params = Record<string, unknown>;
export const defaultParams: Params = defaults;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const num = (p: Params, key: string, fallback: number, min = -100000, max = 100000) => {
  const value = p[key]; return clamp(typeof value === 'number' && Number.isFinite(value) ? value : fallback, min, max);
};
const text = (value: unknown) => String(value ?? '');
const ease = (value: number) => 1 - Math.pow(1 - clamp(value), 3);
const fit = (value: string, size: number, width: number) => Math.min(size, width / Math.max(1, [...value].reduce((sum, char) => sum + (/[^\x00-\xff]/.test(char) ? 1 : .6), 0)));

/** Pure local time; no exit timer. The host unmounts the card at its timeline end. */
export function Frame({ params = {}, time }: { params?: Params; time: number }) {
  if (!Number.isFinite(time) || time < 0) return null;
  const p: Params = { ...defaults, ...params };
  const width = num(p, 'width', 500, 320, 1000), height = num(p, 'rowHeight', 100, 84, 150), gap = num(p, 'rowGap', 66, 20, 140);
  const listTop = 125, fullHeight = listTop + height * 3 + gap * 2;
  const anchorX = p.position === 'center' ? 960 : 60 + width / 2;
  const anchorY = p.position === 'center' ? 540 : 55 + fullHeight / 2;
  const duration = num(p, 'enterDuration', .32, .05, 3);
  const header = clamp((time - num(p, 'headerAt', .12)) / duration), headerEase = ease(header);
  const iconSize = num(p, 'iconSize', 34, 18, 54);
  return <svg className="gss-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
    <g transform={`translate(${anchorX + num(p, 'offsetX', 0)} ${anchorY + num(p, 'offsetY', 0)}) scale(${num(p, 'scale', 1, .1, 4)}) translate(${-width / 2} ${-fullHeight / 2})`}>
      {p.showHeader !== false && <g data-gss-header opacity={header} transform={`translate(0 ${(1 - headerEase) * 8})`}>
        <rect width="266" height="86" rx="13" fill={text(p.panelColor)} fillOpacity={num(p, 'panelOpacity', .86, 0, 1)} stroke={text(p.borderColor)} strokeOpacity={num(p, 'borderOpacity', .38, 0, 1)} strokeWidth="1.2" />
        <path d="M16 27V57" stroke={text(p.accent)} strokeWidth="4" strokeLinecap="round" />
        <text x="32" y="36" fontSize="24" fontWeight="800" letterSpacing="4.1" fill={text(p.accent)}>{text(p.headerEyebrow)}</text>
        <text x="32" y="68" fontSize="22" fontWeight="750" fill={text(p.headerTextColor)}>{text(p.headerSubtitle)}</text>
      </g>}
      {[1, 2, 3].map(index => {
        const at = num(p, `item${index}At`, [1.10, 2.65, 4.18][index - 1]);
        const raw = clamp((time - at) / duration);
        if (raw <= 0) return null;
        const progress = ease(raw), y = listTop + (index - 1) * (height + gap) + (1 - progress) * num(p, 'enterDistance', 14, 0, 80);
        const title = text(p[`title${index}`]), english = text(p[`english${index}`]), iconColor = text(p[`icon${index}Color`]);
        return <g key={index} data-gss-step={index} opacity={raw} transform={`translate(0 ${y})`}>
          <rect width={width} height={height} rx="15" fill={text(p.panelColor)} fillOpacity={num(p, 'panelOpacity', .86, 0, 1)} stroke={text(p.borderColor)} strokeOpacity={num(p, 'borderOpacity', .38, 0, 1)} strokeWidth="1.2" style={{ filter: 'drop-shadow(0 9px 9px #00000040)' }} />
          <circle cx="42" cy={height / 2} r="22" fill={text(p.panelColor)} fillOpacity=".8" stroke={text(p.accent)} strokeWidth="2.3" />
          <text x="42" y={height / 2 + 8} textAnchor="middle" fill={text(p.accent)} fontSize="22" fontWeight="800">{text(p[`number${index}`])}</text>
          <g transform={`translate(${90 - iconSize / 2} ${(height - iconSize) / 2})`}>
            <IconGlyph name={text(p[`icon${index}`])} label={`${title} ${english}`} src={text(p[`icon${index}Src`]).trim()} color={iconColor} size={iconSize} />
          </g>
          <text x="129" y={height / 2 - 6} fontSize={fit(title, num(p, 'titleSize', 29, 18, 48), width - 150)} fontWeight="780" fill={text(p.textColor)}>{title}</text>
          <text x="129" y={height / 2 + 27} fontSize={fit(english, num(p, 'englishSize', 14, 10, 24), width - 150)} fontWeight="750" letterSpacing="2.6" fill={text(p.mutedColor)}>{english}</text>
        </g>;
      })}
      {[1, 2].map(index => {
        if (p.showLines === false) return null;
        const progress = ease((time - num(p, `line${index}At`, index === 1 ? 3.25 : 4.85)) / num(p, 'lineDuration', .75, .05, 3));
        const length = num(p, 'lineLength', 70, 10, height + gap) * progress;
        if (length <= 22) return null;
        const y = listTop + (index - 1) * (height + gap) + height / 2;
        return <line data-gss-progress={index} key={index} x1="42" x2="42" y1={y + 22} y2={y + length} stroke={text(p.lineColor)} strokeWidth="3" strokeOpacity={num(p, 'lineOpacity', .62, 0, 1)} strokeLinecap="round" />;
      })}
    </g>
  </svg>;
}
export default Frame;
