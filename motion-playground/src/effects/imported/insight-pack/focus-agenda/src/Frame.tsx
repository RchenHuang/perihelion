import defaults from '../params.default.json';
import { IconGlyph } from './icons';
import { clamp, ease, focusState, numeric, type Params } from './timing';
import './style.css';

const text = (value: unknown, fallback = '') => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : fallback;
const expandHex = (value: string) => /^#[\da-f]{3}$/i.test(value) ? '#' + [...value.slice(1)].map(char => char + char).join('') : value;
function mixColor(a: string, b: string, amount: number) {
  const from = expandHex(a), to = expandHex(b);
  if (!/^#[\da-f]{6}$/i.test(from) || !/^#[\da-f]{6}$/i.test(to)) return amount > .5 ? b : a;
  const channels = [1, 3, 5].map(index => Math.round(parseInt(from.slice(index, index + 2), 16) * (1 - amount) + parseInt(to.slice(index, index + 2), 16) * amount));
  return `rgb(${channels.join(',')})`;
}
const compactFont = (value: string, size: number, available: number) => Math.min(size, Math.max(10, available / Math.max(1, [...value].reduce((sum, char) => sum + (/[^\x00-\xff]/.test(char) ? 1 : .64), 0))));

/** Transparent 1920×1080 stage; offset is stage px and scale pivots at the group anchor. */
export function Frame({ params = {}, time = 0 }: { params?: Params; time: number }) {
  const p: Params = { ...defaults, ...params };
  const t = Number.isFinite(time) ? Math.max(0, time) : 0;
  const width = numeric(p, 'width', 420, 1200), height = numeric(p, 'rowHeight', 64, 140), gap = numeric(p, 'rowGap', 0, 48);
  const listTop = 141, fullHeight = listTop + height * 3 + gap * 2;
  const anchorX = p.position === 'center' ? (1920 - width) / 2 : 60;
  const anchorY = p.position === 'center' ? (1080 - fullHeight) / 2 : 74;
  const state = focusState(p, t), noFocus = state.weights[0];
  const panel = text(p.panelColor), border = text(p.borderColor), muted = text(p.mutedColor);
  const opacity = numeric(p, 'panelOpacity', 0, 1);
  return <svg className="ofa-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg" data-focus-target={state.targetIndex}>
    <g transform={`translate(${anchorX + numeric(p, 'offsetX', -1920, 1920)} ${anchorY + numeric(p, 'offsetY', -1080, 1080)}) scale(${numeric(p, 'scale', .1, 4)})`} opacity={state.dip}>
      {p.showHeading !== false && <g className="ofa-heading" opacity={p.hideHeadingOnFocus !== false ? noFocus : 1}>
        <rect x="0" y="8" width="4" height="32" rx="2" fill={text(p.headingColor)} />
        <text x="18" y="20" fontSize={numeric(p, 'headingFontSize', 16, 44)} letterSpacing="4.3" fontWeight="800" fill={text(p.headingColor)}>{text(p.heading)}</text>
        <text x="18" y="53" fontSize="20" fontWeight="650" fill={text(p.subheadingColor)}>{text(p.subheading)}</text>
      </g>}
      {[1, 2, 3].map(index => {
        const reveal = ease((t - numeric(p, `item${index}At`, 0, 600)) / numeric(p, 'enterDuration', .05, 5));
        const focused = state.weights[index], inactive = clamp(1 - noFocus - focused);
        const rowOpacity = reveal * (1 - inactive * (1 - numeric(p, 'inactiveOpacity', 0, 1)));
        const accent = text(p[`accent${index}`]);
        const iconColor = mixColor(accent, muted, inactive);
        const centerY = height / 2;
        const y = listTop + (index - 1) * (height + gap) + (1 - reveal) * numeric(p, 'enterDistance', 0, 120);
        const title = text(p[`title${index}`]), english = text(p[`english${index}`]);
        return <g key={index} data-agenda-row={index} data-reveal={reveal} data-focus={focused} data-inactive={inactive} opacity={rowOpacity} transform={`translate(0 ${y})`}>
          <rect x="0" y="0" width={width} height={height} rx="14" fill={panel} fillOpacity={opacity} stroke={border} strokeOpacity=".16" strokeWidth="1.2" />
          <rect x="0" y="0" width={width} height={height} rx="14" fill="none" stroke={accent} strokeWidth="1.8" opacity={focused} style={{ filter: `drop-shadow(0 0 8px ${accent})` }} />
          <circle cx="33" cy={centerY} r="17" fill="none" stroke={iconColor} strokeWidth="2" />
          <circle cx="33" cy={centerY} r="17" fill={accent} opacity={focused} />
          <text x="33" y={centerY + 7} textAnchor="middle" fontSize="20" fontWeight="800" fill={mixColor(iconColor, text(p.numberTextColor), focused)}>{String(index).padStart(2, '0')}</text>
          <text x="64" y={centerY + 1} fontSize={compactFont(title, numeric(p, 'titleFontSize', 18, 44), width - 128)} fontWeight={700 + 100 * focused} fill={text(p[`title${index}Color`])}>{title}</text>
          <text className="ofa-english" x="64" y={centerY + 22} fontSize={compactFont(english, numeric(p, 'englishFontSize', 10, 24), width - 128)} fontWeight="750" letterSpacing="2" fill={mixColor(text(p[`english${index}Color`]), accent, focused)}>{english}</text>
          <g transform={`translate(${width - 38} ${centerY - 12})`}>
            <IconGlyph name={text(p[`icon${index}`], 'auto')} label={`${title} ${english}`} src={text(p[`icon${index}Src`])} color={iconColor} size={24} />
          </g>
        </g>;
      })}
    </g>
  </svg>;
}
export default Frame;
