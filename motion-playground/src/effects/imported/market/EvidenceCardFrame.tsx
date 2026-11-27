import {assetUrl, easeOut, progress} from './Canvas';
import type {CssVariables, CanvasParams} from './Canvas';
import {sourceProps} from './sourceProps';
import './EvidenceCard.css';
export type EvidenceContent = typeof sourceProps.evidence;
export type EvidenceProps = CanvasParams & EvidenceContent;
export function EvidenceCardFrame({time,props,prefix='evidence'}:{time:number;props:EvidenceProps;prefix?:string}) {
  if(!Number.isFinite(time)||time<0||time>=props.duration)return null;
  const p=easeOut(progress(time,props.at,props.enterDuration));
  if(!p)return null;
  const style:CssVariables={'--ec-font':`${JSON.stringify(props.fontFamily)},sans-serif`,'--ec-font-scale':props.fontScale,
    '--ec-panel':props.panelColor,'--ec-opacity':props.panelOpacity,'--ec-text':props.textColor,'--ec-accent':props.accentColor};
  return <g data-evidence="true" className="evidence-card" style={style} opacity={p}
    transform={`translate(${props.x} ${props.y+(1-p)*12}) translate(${props.width/2} ${props.height/2}) scale(${0.975+0.025*p}) translate(${-props.width/2} ${-props.height/2})`}>
    <defs>
      <linearGradient id={`${prefix}-edge`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff7ff" stopOpacity="0.87"/><stop offset="0.25" stopColor="#dac6df" stopOpacity="0.3"/><stop offset="0.9" stopColor="#b9a9c7" stopOpacity="0.5"/><stop offset="1" stopColor="#fff5ff" stopOpacity="0.9"/></linearGradient>
      <linearGradient id={`${prefix}-reflection`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff" stopOpacity="0.16"/><stop offset="0.08" stopColor="#fff" stopOpacity="0"/></linearGradient>
      <clipPath id={`${prefix}-image`}><rect x="13" y="108" width={props.width-26} height={props.height-121} rx="8"/></clipPath>
    </defs>
    <rect className="ec-shadow" y="8" width={props.width} height={props.height} rx="25"/>
    <rect className="ec-panel" width={props.width} height={props.height} rx="24" stroke={`url(#${prefix}-edge)`}/>
    <rect width={props.width} height={props.height} rx="24" fill={`url(#${prefix}-reflection)`}/>
    <circle className="ec-dot" cx="18" cy="28" r="4"/>
    <text className="ec-title" x="31" y="40">{props.title}</text>
    <text className="ec-subtitle" x="18" y="73">{props.subtitle}</text>
    <text className="ec-source" x="18" y="95">{props.source}</text>
    {props.imageSrc && <image data-evidence-image={props.imageSrc} href={assetUrl(props.imageSrc)} x="13" y="108" width={props.width-26} height={props.height-121} preserveAspectRatio="xMidYMid meet" clipPath={`url(#${prefix}-image)`}/>}
  </g>;
}
