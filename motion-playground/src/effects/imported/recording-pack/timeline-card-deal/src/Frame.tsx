import './style.css';
export interface Params {
  headline1: string; headline2: string; cards: string; cardTimes: string; timelineLabel: string;
  card1Src: string; card2Src: string; card3Src: string; card4Src: string; card5Src: string; imageFit: string; showImageCaptions: boolean;
  selectedIndex: number; selectedTime: string; showHeading: boolean; showGuides: boolean;
  accent: string; underlineColor: string; textColor: string; headingTextColor: string;
  panelColor: string; paperColor: string; borderColor: string;
  position: string; offsetX: number; offsetY: number; scale: number;
  enterDuration: number; headingAt: number; underlineAt: number; cardEnterDuration: number; duration: number;
}
export const defaultParams: Params = {
  headline1: '根据这段内容，挑选合适的画面', headline2: '把每张卡放到正确的时间',
  cards: '内容提要|重点条目|#8c75ff\n截图佐证|真实素材|#28b5e7\n数据对比|变化趋势|#f05c4f', cardTimes: '2.55,2.95,3.35', timelineLabel: 'TIMELINE',
  card1Src: '', card2Src: '', card3Src: '', card4Src: '', card5Src: '', imageFit: 'cover', showImageCaptions: false,
  selectedIndex: 0, selectedTime: '00:08.4', showHeading: true, showGuides: true,
  accent: '#f2cf79', underlineColor: '#ec883e', textColor: '#faf9f4', headingTextColor: '#171923',
  panelColor: '#303643', paperColor: '#fff3cc', borderColor: '#f5f4ef',
  position: 'reference', offsetX: 0, offsetY: 0, scale: 1,
  enterDuration: .4, headingAt: 1.4, underlineAt: 1.75, cardEnterDuration: .5, duration: 4,
};
const num = (n: unknown, fallback: number) => typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => 1 - Math.pow(1 - clamp(n), 3);
const widthOf = (s: string) => [...s].reduce((sum, char) => sum + (/[\x00-\x7f]/.test(char) ? 22 : 40), 0);
export function Frame({ params, time }: { params: Partial<Params>; time: number }) {
  const p = { ...defaultParams, ...params };
  if (!Number.isFinite(time) || time < 0) return null;
  const cards = String(p.cards ?? '').split('\n').filter(row => row.trim()).slice(0, 5).map(row => { const [title = '', subtitle = '', color = ''] = row.split('|'); return { title, subtitle, color: /^#[0-9a-f]{6}$/i.test(color) ? color : p.accent }; });
  const images = [p.card1Src, p.card2Src, p.card3Src, p.card4Src, p.card5Src];
  const times = String(p.cardTimes ?? '').split(',').map(Number);
  const n = Math.max(1, cards.length), gap = 1120 / n, cardW = Math.min(248, gap - 42);
  const entered = ease(time / Math.max(.05, num(p.enterDuration, .4)));
  const heading = ease((time - num(p.headingAt, 1.4)) / .26);
  const anchor = p.position === 'center' ? [960, 520] : [960, 260];
  return <svg className="tcd-frame" width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
    <g transform={`translate(${anchor[0] + num(p.offsetX, 0)} ${anchor[1] + num(p.offsetY, 0)}) scale(${Math.max(.1, num(p.scale, 1))})`}>
      <g opacity={entered} transform={`translate(${(1 - entered) * 650} 0)`}>
        <rect x="-678" y="-20" width="1356" height="206" fill="#10131f" />
        <rect x="-664" y="-6" width="1328" height="178" fill={p.panelColor} stroke={p.borderColor} strokeWidth="8" />
        <rect x="-650" y="8" width="1300" height="30" fill="#171d29" />
        <text x="-628" y="30" fill={p.textColor} fontSize="15" fontWeight="800" letterSpacing="2">{String(p.timelineLabel ?? '')}</text>
        {Array.from({ length: 29 }, (_, i) => <line key={i} x1={-450 + i * 38} x2={-450 + i * 38} y1="9" y2={i % 5 === 0 ? 33 : 23} stroke={p.textColor} strokeOpacity=".38" strokeWidth="3" />)}
        {p.showGuides && cards.map((_, i) => <rect data-tcd-slot={i} key={i} x={-560 + gap * (i + .5) - cardW / 2} y="46" width={cardW} height="94" fill="none" stroke={p.accent} strokeWidth="4" strokeDasharray="9 6" />)}
      </g>
      {p.showHeading && <g opacity={heading} transform={`translate(0 ${-170 - 50 * (1 - heading)}) scale(${.65 + heading * .35} ${.8 + heading * .2})`}>
        <rect x="-790" y="-70" width="1580" height="200" fill="#111520" />
        <rect x="-776" y="-56" width="1552" height="172" fill={p.paperColor} stroke={p.borderColor} strokeWidth="7" />
        <text x="-724" y="4" fill={p.headingTextColor} fontSize="40" fontWeight="800">{String(p.headline1 ?? '')}</text>
        <text x="-724" y="78" fill={p.headingTextColor} fontSize="40" fontWeight="800">{String(p.headline2 ?? '')}</text>
        <text x="694" y="-20" fill={p.underlineColor} fontSize="14" fontWeight="800">SRT</text>
        {[p.headline1, p.headline2].map((line, i) => <rect key={i} x="-724" y={17 + i * 74} width={Math.min(1410, widthOf(String(line ?? ''))) * ease((time - num(p.underlineAt, 1.75) - i * .33) / .36)} height="8" fill={p.underlineColor} />)}
      </g>}
      {cards.map((card, i) => {
        const at = Number.isFinite(times[i]) ? times[i] : 2.55 + i * .4;
        const progress = clamp((time - at) / Math.max(.08, num(p.cardEnterDuration, .5)));
        if (!progress) return null;
        const travel = ease(progress), settled = clamp((progress - .65) / .35);
        const x = -560 + gap * (i + .5), y = 93 + (270 + [-8, -45, 45][i % 3]) * (1 - travel);
        const image = String(images[i] ?? "").trim();
        const rotate = (1 - travel) * (i % 2 ? 9 : -7), selected = i === Math.round(num(p.selectedIndex, 0));
        return <g data-tcd-card={i} key={i} opacity={clamp(progress * 7)} transform={`translate(${x} ${y}) rotate(${rotate}) scale(${.72 + .28 * travel})`} style={{ filter: selected ? `drop-shadow(0 0 ${22 * settled}px ${p.accent})` : 'none' }}>
          <rect x={-cardW / 2} y="-47" width={cardW} height="94" fill="#111622" stroke={selected ? p.borderColor : '#151a26'} strokeWidth={selected ? 6 : 4} />
          <rect x={-cardW / 2 + 6} y="-41" width={cardW - 12} height="14" fill={card.color} />
          {image ? <svg x={-cardW / 2 + 6} y="-24" width={cardW - 12} height="65" overflow="hidden">
            <image href={image} width={cardW - 12} height="65" preserveAspectRatio={p.imageFit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice'} />
            {p.showImageCaptions && <g>
              <rect x="0" y="34" width={cardW - 12} height="31" fill="#111622" fillOpacity=".8" />
              <text x="10" y="56" fill={p.textColor} fontSize="20" fontWeight="800">{card.title}</text>
            </g>}
          </svg> : <g>
            <text x={-cardW / 2 + 16} y="4" fill={p.textColor} fontSize="28" fontWeight="800">{card.title}</text>
            <text x={-cardW / 2 + 16} y="30" fill={p.textColor} fillOpacity=".65" fontSize="17">{card.subtitle}</text>
          </g>}
          {selected && <text x="0" y="71" textAnchor="middle" fill={p.accent} fontSize="17" fontWeight="800">{String(p.selectedTime ?? '')}</text>}
        </g>;
      })}
    </g>
  </svg>;
}
export default Frame;
