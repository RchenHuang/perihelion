import {assetUrl, easeOut, progress} from './Canvas';
import type {CssVariables, CanvasParams} from './Canvas';
import {sourceProps} from './sourceProps';
import './MarketReaction.css';
export type MarketContent = typeof sourceProps.chart;
export type MarketProps = CanvasParams & MarketContent;
export function MarketReactionFrame({time,props,prefix='market'}:{time:number;props:MarketProps;prefix?:string}) {
  if(!Number.isFinite(time)||time<0||time>=props.duration)return null;
  const header=easeOut(progress(time,props.headerAt,0.36));
  const headline=easeOut(progress(time,props.headlineAt,0.3));
  const finalCountAt=props.rowsAt+(props.rows.length-1)*props.rowStagger+props.countDuration;
  const sourceIn=easeOut(progress(time,finalCountAt-0.1,0.35));
  const style:CssVariables={'--mr-font':`${JSON.stringify(props.fontFamily)},sans-serif`,'--mr-font-scale':props.fontScale,
    '--mr-title':props.titleColor,'--mr-positive':props.positiveColor,'--mr-text':props.textColor};
  return <g className="market-reaction" style={style} transform={`translate(${props.x} ${props.y}) scale(${props.scale})`}>
    <defs>
      <linearGradient id={`${prefix}-glass`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e5e0f2" stopOpacity="0.17"/><stop offset="0.35" stopColor="#331725" stopOpacity="0.47"/><stop offset="1" stopColor="#201a28" stopOpacity="0.6"/></linearGradient>
      <linearGradient id={`${prefix}-edge`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff6fb" stopOpacity="0.86"/><stop offset="0.6" stopColor="#c4b3c9" stopOpacity="0.38"/><stop offset="1" stopColor="#fff6fb" stopOpacity="0.7"/></linearGradient>
      <clipPath id={`${prefix}-icon`}><rect x="0" y="0" width="30" height="30" rx="6"/></clipPath>
    </defs>
    <g className="mr-header" opacity={header} style={{'--header-enter-y':`${(1-header)*8}px`} as CssVariables}>
      <rect className="mr-header-panel" fill={`url(#${prefix}-glass)`} stroke={`url(#${prefix}-edge)`}/>
      <circle className="mr-header-dot" cx="13" cy="32" r="4"/>
      <text className="mr-title" x="24" y="26">{props.title}</text>
      <text className="mr-subtitle" x="24" y="52">{props.subtitle}</text>
    </g>
    <g opacity={headline} className="mr-headline" style={{'--headline-scale':0.96+0.04*headline} as CssVariables}>
      {props.headline.iconSrc&&<image href={assetUrl(props.headline.iconSrc)} x="0" y="91" width="40" height="40"/>}
      <text className="mr-headline-value" data-headline={props.headline.value} x="55" y="132">{props.headline.value>0?'+':''}{props.headline.value.toFixed(props.headline.decimals)}{props.headline.unit}</text>
      <text className="mr-headline-label" x="384" y="132">{props.headline.label}</text>
    </g>
    {props.rows.map((row,index)=>{
      const at=props.rowsAt+index*props.rowStagger;
      const entrance=easeOut(progress(time,at,0.22));
      if(!entrance)return null;
      const count=easeOut(progress(time,at,props.countDuration));
      const value=row.value*count;
      const display=count===1&&row.finalLabel?row.finalLabel:`${value.toFixed(row.decimals)}${row.unit}`;
      const magnitude=Math.min(1,Math.abs(value)/props.maxMagnitude);
      return <g key={row.id} data-row={row.id} data-value={value} className="mr-row" opacity={entrance}
        style={{'--row-index':index,'--row-enter-y':`${(1-entrance)*8}px`,'--row-color':row.color} as CssVariables}>
        {row.iconSrc?<image data-icon={row.id} href={assetUrl(row.iconSrc)} width="30" height="30" clipPath={`url(#${prefix}-icon)`}/>:
          <g className="mr-bank-icon"><path d="M2 10 15 3l13 7H2M4 26h22M6 23V13m6 10V13m6 10V13m6 10V13"/></g>}
        <text className="mr-row-label" x="44" y="23">{row.label}</text>
        <text className="mr-row-value" data-counter={row.id} x="530" y="23">{display}</text>
        <rect className="mr-track"/>
        <rect className="mr-bar" data-bar-width={488*magnitude} width={488*magnitude}/>
        <path className="mr-bar-sheen" d={`M44 37H${44+488*magnitude}`}/>
        {magnitude>0.001&&<path className="mr-bar-cap" d={`M${44+488*magnitude} 35V45`}/>}
      </g>;
    })}
    <text className="mr-source" x="0" y={244+props.rows.length*63} opacity={sourceIn}>{props.source}</text>
  </g>;
}

