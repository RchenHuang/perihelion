import type {CSSProperties} from 'react';
import {sourceProps} from './sourceProps';
import {resolveAsset} from '../runtime';
import './FullChain.css';
export type FullChainProps = typeof sourceProps;
type Row = FullChainProps['rows'][number];
type CssVariables = CSSProperties & {[key: `--${string}`]: string | number};
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const progress = (time: number, at: number, duration: number) => clamp((time - at) / duration);
const easeOut = (value: number) => 1 - (1 - value) ** 3;

export function assetUrl(src: string): string {
  if (/^(data:|https?:|blob:)/.test(src)) return src;
  return resolveAsset(src, 'full-chain');
}

function Icon({icon, x, y, size}: {icon: FullChainProps['agentIcon']; x: number; y: number; size: number}) {
  if (icon.src) return <image data-custom-icon={icon.src} href={assetUrl(icon.src)} x={x} y={y} width={size} height={size} preserveAspectRatio="xMidYMid meet"/>;
  return <g className="fc-icon" transform={`translate(${x} ${y}) scale(${size / 24})`}>
    {icon.name === 'bot' && <><rect x="3" y="7" width="18" height="14" rx="3"/><path d="M12 3v4M1 12h2M21 12h2M8 12h1M15 12h1M8 17h8"/></>}
    {icon.name === 'users' && <><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 13a5 5 0 0 1 3 5v2"/></>}
    {icon.name === 'building' && <><rect x="3" y="8" width="8" height="14" rx="1"/><rect x="11" y="3" width="10" height="19" rx="1"/><path d="M6 12h2M6 16h2M6 20h2M14 7h4M14 11h4M14 15h4M15 22v-4h3v4"/></>}
    {icon.name === 'store' && <path d="M3 9l2-6h14l2 6M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M4 12v10h16V12M9 22v-7h6v7"/>}
  </g>;
}

function DataRow({row, index, time, prefix, fontScale}: {row: Row; index: number; time: number; prefix: string; fontScale: number}) {
  const entrance = easeOut(progress(time, row.at, 0.3));
  if (!entrance) return null;
  const count = easeOut(progress(time, row.countAt, row.countDuration));
  const number = (row.value * count).toLocaleString('en-US', {minimumFractionDigits: count === 0 ? 0 : row.decimals, maximumFractionDigits: row.decimals});
  return <g className="fc-row" data-layer={row.id} data-value={row.value * count} opacity={entrance}
    style={{'--row-index': index, '--row-color': row.color, '--row-enter-y': `${(1 - entrance) * 17}px`} as CssVariables}>
    <rect className="fc-row-shadow" filter={`url(#${prefix}-shadow)`}/>
    <rect className="fc-row-panel"/>
    <rect className="fc-row-stripe"/>
    <rect className="fc-row-icon-panel"/>
    <Icon icon={row.icon} x={64} y={50} size={30}/>
    <text className="fc-row-title" x="124" y="80">{row.title}</text>
    {row.icons.map((brand, brandIndex) => {
      const p = easeOut(progress(time, row.iconsAt + brandIndex * row.iconStagger, 0.22));
      if (!p) return null;
      return <g key={brand.id} data-brand={brand.id} opacity={p}
        style={{'--brand-index': brandIndex, '--brand-enter-y': `${(1 - p) * 8}px`, '--brand-scale': 0.72 + 0.28 * p} as CssVariables} className="fc-brand">
        <rect className="fc-brand-panel"/>
        <image href={assetUrl(brand.src)} x="1" y="1" width="44" height="44" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${prefix}-brand)`}/>
      </g>;
    })}
    <text className="fc-counter" data-counter={row.id} x={1000 - 28 - Array.from(row.unit).length * 26 * fontScale - 9} y="71">{number}</text>
    <text className="fc-unit" x="973" y="71">{row.unit}</text>
    <text className="fc-source" x="973" y="112">{row.subtitle}</text>
  </g>;
}

// Pure frame component also allows a website Player to use this exact template.
export function FullChainFrame({time, props, prefix = 'full-chain'}: {time: number; props: FullChainProps; prefix?: string}) {
  if (!Number.isFinite(time) || time < 0 || time >= props.duration) return null;
  const {timing} = props;
  const shrink = props.iris ? progress(time, timing.irisAt, timing.irisDuration) : 0;
  const radius = 1520 * (1 - shrink) ** 2;
  const opacity = props.iris ? clamp((props.duration - time) / 0.07) : 1;
  const agentIn = easeOut(progress(time, timing.agentAt, 0.34));
  const chainProgress = easeOut(progress(time, timing.chainAt, timing.chainDuration));
  const variables: CssVariables = {
    '--fc-font': `${JSON.stringify(props.fontFamily)}, sans-serif`, '--fc-font-scale': props.fontScale,
    '--fc-background': props.backgroundColor, '--fc-panel': props.panelColor, '--fc-panel-opacity': props.panelOpacity,
    '--fc-text': props.textColor, '--fc-muted': props.mutedTextColor,
    '--fc-topic': props.topicColor, '--fc-agent': props.agentColor, '--fc-chain': props.chainColor,
  };
  return <svg xmlns="http://www.w3.org/2000/svg" className="full-chain" viewBox="0 0 1600 900" style={variables}>
    <defs>
      <filter id={`${prefix}-shadow`} x="-10%" y="-30%" width="120%" height="170%"><feGaussianBlur stdDeviation="5"/></filter>
      <pattern id={`${prefix}-grid`} width="68" height="68" patternUnits="userSpaceOnUse"><path className="fc-grid" d="M68 0H0V68"/></pattern>
      <clipPath id={`${prefix}-brand`}><rect x="1" y="1" width="44" height="44" rx="7"/></clipPath>
      <clipPath id={`${prefix}-iris`}><circle data-iris-radius={radius} cx="800" cy="155" r={radius}/></clipPath>
    </defs>
    {!props.transparent && <g data-background="true"><rect className="fc-background" width="1600" height="900"/><rect width="1600" height="900" fill={`url(#${prefix}-grid)`}/></g>}
    <g opacity={opacity} clipPath={`url(#${prefix}-iris)`}>
      <g className="fc-topic" opacity={easeOut(progress(time, timing.topicAt, 0.2))}>
        <rect className="fc-topic-panel"/><circle cx="14" cy="38" r="4" className="fc-topic-dot"/>
        <text className="fc-topic-title" x="27" y="31">{props.title}</text>
        <text className="fc-topic-subtitle" x="27" y="59">{props.subtitle}</text>
      </g>
      <g className="fc-agent" data-layer="agent" opacity={agentIn} style={{'--agent-enter-y': `${(1 - agentIn) * 10}px`} as CssVariables}>
        <rect className="fc-agent-shadow"/><rect className="fc-agent-panel"/>
        <Icon icon={props.agentIcon} x={29} y={24} size={28}/><text className="fc-agent-title" x="63" y="47">{props.agentTitle}</text>
      </g>
      <DataRow row={props.rows[0]} index={0} time={time} prefix={prefix} fontScale={props.fontScale}/>
      <DataRow row={props.rows[1]} index={1} time={time} prefix={prefix} fontScale={props.fontScale}/>
      <DataRow row={props.rows[2]} index={2} time={time} prefix={prefix} fontScale={props.fontScale}/>
      {chainProgress > 0 && <g className="fc-chain" data-chain={chainProgress}>
        <path d="M972 155H1315Q1327 155 1327 167V639" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - chainProgress}/>
        {props.rows.map((row, index) => {
          const p = easeOut(progress(time, timing.branchesAt + index * timing.branchStagger, 0.22));
          const y = 311 + index * 164;
          return p > 0 ? <g key={row.id} data-branch={row.id} opacity={p}><path d={`M1327 ${y}H${1327 - 27 * p}`}/>
            {p > 0.8 && <path d={`m1308 ${y - 6}-9 6 9 6`}/>}</g> : null;
        })}
      </g>}
    </g>
    {shrink > 0 && radius > 1 && <g opacity={opacity}><circle className="fc-rim" cx="800" cy="155" r={radius}/><circle className="fc-rim-inner" cx="800" cy="155" r={Math.max(0, radius - 8)}/></g>}
  </svg>;
}

