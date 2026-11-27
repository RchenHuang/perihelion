import { IconGlyph } from './icons';
import './style.css';

export interface Params {
  title1: string; english1: string; icon1: string; icon1Src: string;
  title2: string; english2: string; icon2: string; icon2Src: string;
  title3: string; english3: string; icon3: string; icon3Src: string;
  position: string; offsetX: number; offsetY: number; scale: number;
  cardWidth: number; cardHeight: number; rowGap: number;
  titleSize: number; englishSize: number; iconSize: number;
  item1At: number; item2At: number; item3At: number;
  enterDuration: number; enterDistance: number; enterBlur: number;
  accent: string; textColor: string; mutedColor: string;
  panelColor: string; borderColor: string; iconPanelColor: string;
  panelOpacity: number; borderOpacity: number; iconPanelOpacity: number;
}
export const defaultParams: Params = {
  title1: '搜索内容', english1: 'CONTENT SEARCH', icon1: 'auto', icon1Src: '',
  title2: '识别声音', english2: 'AUDIO INPUT', icon2: 'auto', icon2Src: '',
  title3: '拍照识别', english3: 'CAMERA INPUT', icon3: 'auto', icon3Src: '',
  position: 'reference', offsetX: 0, offsetY: 0, scale: 1,
  cardWidth: 430, cardHeight: 94, rowGap: 21,
  titleSize: 31, englishSize: 15, iconSize: 29,
  item1At: .30, item2At: 2.94, item3At: 4.10,
  enterDuration: .28, enterDistance: 12, enterBlur: 3,
  accent: '#248bff', textColor: '#f3f4f6', mutedColor: '#7c8087',
  panelColor: '#0a0d12', borderColor: '#4b515c', iconPanelColor: '#0a213a',
  panelOpacity: .88, borderOpacity: .42, iconPanelOpacity: .58,
};
const num = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const ease = (value: number) => 1 - Math.pow(1 - clamp(value), 3);

/** Pure local-time frame. Completed cards hold; the host owns timeline end/unmount. */
export function Frame({ params, time }: { params: Partial<Params>; time: number }) {
  const p = { ...defaultParams, ...params };
  if (!Number.isFinite(time) || time < 0) return null;
  const width = clamp(num(p.cardWidth, 430), 260, 820), height = clamp(num(p.cardHeight, 94), 80, 180);
  const gap = clamp(num(p.rowGap, 21), 0, 100), groupHeight = height * 3 + gap * 2;
  const iconSlot = Math.min(52, height - 28), icon = clamp(num(p.iconSize, 29), 18, iconSlot - 8);
  const centered = p.position === 'center';
  // The source cards begin at (120,362) on a 3840x2160 frame, not on a portrait crop.
  const anchorX = centered ? 960 : 60 + width / 2, anchorY = centered ? 540 : 181 + groupHeight / 2;
  const rows = [
    { title: p.title1, english: p.english1, icon: p.icon1, src: p.icon1Src, at: p.item1At },
    { title: p.title2, english: p.english2, icon: p.icon2, src: p.icon2Src, at: p.item2At },
    { title: p.title3, english: p.english3, icon: p.icon3, src: p.icon3Src, at: p.item3At },
  ];
  return <svg className="sfs-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
    <g transform={`translate(${anchorX + num(p.offsetX, 0)} ${anchorY + num(p.offsetY, 0)}) scale(${clamp(num(p.scale, 1), .1, 4)})`}>
      <g transform={`translate(${-width / 2} ${-groupHeight / 2})`}>
        {rows.map((row, index) => {
          const raw = clamp((time - num(row.at, defaultParams.item1At)) / Math.max(.05, num(p.enterDuration, .28)));
          if (raw <= 0) return null;
          const progress = ease(raw), y = index * (height + gap) + (1 - progress) * num(p.enterDistance, 12);
          const title = String(row.title ?? ''), english = String(row.english ?? '');
          const src = String(row.src ?? '').trim(), name = String(row.icon ?? 'auto');
          return <g key={index} data-sfs-card={index} opacity={raw} transform={`translate(0 ${y})`} style={{ filter: `blur(${(1 - progress) * Math.max(0, num(p.enterBlur, 3))}px)` }}>
            <rect x="0" y="0" width={width} height={height} rx="16" fill={p.panelColor} fillOpacity={clamp(num(p.panelOpacity, .88))} stroke={p.borderColor} strokeOpacity={clamp(num(p.borderOpacity, .42))} strokeWidth="1.2" />
            <rect x="23" y={(height - iconSlot) / 2} width={iconSlot} height={iconSlot} rx="13" fill={p.iconPanelColor} fillOpacity={clamp(num(p.iconPanelOpacity, .58))} stroke={p.accent} strokeOpacity=".36" strokeWidth="1.2" />
            <g data-sfs-icon={index} transform={`translate(${23 + (iconSlot - icon) / 2} ${(height - icon) / 2})`}>
              <IconGlyph name={name} label={`${title} ${english}`} src={src} color={p.accent} size={icon} />
            </g>
            <text x="93" y={height / 2 - 2} fill={p.textColor} fontSize={clamp(num(p.titleSize, 31), 16, 54)} fontWeight="750" letterSpacing="-.4">{title}</text>
            <text x="93" y={height / 2 + 30} fill={p.mutedColor} fontSize={clamp(num(p.englishSize, 15), 10, 28)} fontWeight="650" letterSpacing="3.1">{english}</text>
          </g>;
        })}
      </g>
    </g>
  </svg>;
}
export default Frame;
