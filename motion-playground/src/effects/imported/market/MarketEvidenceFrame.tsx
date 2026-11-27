import {MarketReactionFrame} from './MarketReactionFrame';
import {EvidenceCardFrame} from './EvidenceCardFrame';
import {sourceProps} from './sourceProps';
import './MarketEvidence.css';
export type MarketEvidenceProps = typeof sourceProps;
export function MarketEvidenceFrame({time,props,prefix='combined'}:{time:number;props:MarketEvidenceProps;prefix?:string}) {
  const {chart,evidence,...canvas}=props;
  return <svg xmlns="http://www.w3.org/2000/svg" className="market-evidence" viewBox="0 0 1600 900">
    {!props.transparent&&<rect width="1600" height="900" fill={props.backgroundColor}/>}
    <MarketReactionFrame time={time} props={{...canvas,...chart}} prefix={`${prefix}-chart`}/>
    <EvidenceCardFrame time={time} props={{...canvas,...evidence}} prefix={`${prefix}-evidence`}/>
  </svg>;
}

