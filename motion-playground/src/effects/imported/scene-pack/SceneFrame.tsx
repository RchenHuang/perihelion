import {useId} from 'react';
import {colorParam, numberParam, resolveAsset, stringParam} from '../runtime';
import {IconGlyph} from '../insight-pack/semantic-feature-stack/src/icons';
import {sceneAt, type Params, type SceneNode} from './model';

const measure = (text: string, size: number) => [...text].reduce((width,ch)=>width+size*(/[\u0000-\u007f]/.test(ch)?.57:1),0);
function wrap(text: string, width: number, size: number): string[] {
  return text.split('\n').flatMap(line=>{
    const rows:string[]=[];let current='';
    for(const ch of line){if(current&&measure(current+ch,size)>width){rows.push(current);current='';}current+=ch;}
    rows.push(current);return rows;
  });
}
function Text({text,x,y,width,height,size,color,weight=450,mono=false,center=false}:{text:string;x:number;y:number;width:number;height:number;size:number;color:string;weight?:number;mono?:boolean;center?:boolean}) {
  let fontSize=size,rows=wrap(text,width,fontSize);
  while(fontSize>14&&rows.length*fontSize*1.45>height){fontSize--;rows=wrap(text,width,fontSize);}
  const count=Math.max(1,Math.floor(height/(fontSize*1.45))),visible=rows.slice(0,count);
  if(rows.length>count)visible[count-1]=(visible[count-1] || '').slice(0,-1)+'…';
  return <text x={x} y={y+fontSize} fill={color} fontSize={fontSize} fontWeight={weight} textAnchor={center?'middle':undefined} fontFamily={mono?'SFMono-Regular,Consolas,monospace':undefined}>
    {visible.map((row,i)=><tspan key={i} x={x} dy={i?fontSize*1.45:0}>{row}</tspan>)}
  </text>;
}

/** Only world/camera transforms live here. The host adapter applies global placement once. */
export function SceneFrame({params,time}:{params:Params;time:number}) {
  const scene=sceneAt(params,time),uid=useId().replace(/:/g,'');
  const p={
    panel:colorParam(params.panelColor,'#242428'),ink:colorParam(params.textColor,'#f4f5f7'),muted:colorParam(params.mutedColor,'#b1b4bc'),paper:colorParam(params.paperColor,'#f4f3ed'),paperInk:colorParam(params.paperTextColor,'#25272d'),accent:colorParam(params.accentColor,'#50d3ee'),highlight:colorParam(params.highlightColor,'#f5d85b'),font:numberParam(params.fontSize,28,16,60),
  };
  const byId=new Map(scene.nodes.map(node=>[node.id,node]));
  const groups=[...new Set(scene.nodes.map(node=>node.group).filter(Boolean))];
  return <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 1920 1080" aria-label="可编辑场景与连续运镜" data-adaptive-scene data-scene-time={time} data-scene-layout={scene.layout} data-scene-count={scene.nodes.length} data-camera-x={scene.camera.x} data-camera-y={scene.camera.y} data-camera-zoom={scene.camera.zoom} data-camera-target={scene.activeTarget} style={{display:'block',overflow:'hidden',fontFamily:`${stringParam(params.fontFamily,'PingFang SC')},system-ui,sans-serif`}}>
    <defs><filter id={`${uid}-shadow`} x="-25%" y="-30%" width="150%" height="180%"><feDropShadow dx="0" dy="14" stdDeviation="18" floodColor="#000" floodOpacity=".24"/></filter></defs>
    <g data-scene-camera transform={`translate(960 500) scale(${scene.camera.zoom}) translate(${-scene.camera.x} ${-scene.camera.y})`}>
      {scene.layout==='grouped'&&groups.map(group=>{
        const members=scene.nodes.filter(node=>node.group===group),x=Math.min(...members.map(node=>node.x)),y=Math.min(...members.map(node=>node.y)),width=Math.max(...members.map(node=>node.width));
        const opacity=Math.max(...members.map(node=>scene.nodeStates[node.id].opacity));
        return <g key={group} data-scene-group={group} opacity={opacity}><path d={`M${x} ${y-26}h38`} stroke={p.accent} strokeWidth="4"/><Text text={group} x={x+52} y={y-54} width={Math.max(64,width-52)} height={50} size={24} color={p.ink} weight={650}/></g>;
      })}
      {scene.edges.map((edge,i)=>{
        const a=byId.get(edge.from)!,b=byId.get(edge.to)!,progress=scene.edgeProgress[i];
        const ax=a.x+a.width/2,ay=a.y+a.height/2,bx=b.x+b.width/2,by=b.y+b.height/2,horizontal=Math.abs(bx-ax)>=Math.abs(by-ay);
        const forward=horizontal?bx>=ax:by>=ay;
        const x1=horizontal?(forward?a.x+a.width+12:a.x-12):ax,y1=horizontal?ay:(forward?a.y+a.height+12:a.y-12);
        const x2=horizontal?(forward?b.x-14:b.x+b.width+14):bx,y2=horizontal?by:(forward?b.y-14:b.y+b.height+14);
        const path=horizontal?`M${x1} ${y1}C${(x1+x2)/2} ${y1},${(x1+x2)/2} ${y2},${x2} ${y2}`:`M${x1} ${y1}C${x1} ${(y1+y2)/2},${x2} ${(y1+y2)/2},${x2} ${y2}`;
        const angle=horizontal?(forward?0:180):(forward?90:-90),opacity=Math.min(scene.nodeStates[a.id].opacity,scene.nodeStates[b.id].opacity);
        return <g key={`${edge.from}-${edge.to}`} data-scene-edge={`${edge.from}:${edge.to}`} data-edge-progress={progress} opacity={opacity*(progress>0?1:0)}>
          <path d={path} fill="none" stroke={p.accent} strokeWidth="3.5" pathLength="1" strokeDasharray="1" strokeDashoffset={1-progress}/>
          <path d="M-12 -8L0 0-12 8" transform={`translate(${x2} ${y2}) rotate(${angle})`} fill="none" stroke={p.accent} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity={Math.max(0,(progress-.85)/.15)}/>
          {edge.label&&<g opacity={Math.max(0,(progress-.75)*4)}><Text text={edge.label} x={(x1+x2)/2+(horizontal?0:26)} y={(y1+y2)/2-42} width={180} height={36} size={21} center={horizontal} color={p.ink}/></g>}
        </g>;
      })}
      {scene.nodes.map(node=>{
        const state=scene.nodeStates[node.id],paper=node.type==='paper'||node.type==='icon',ink=paper?p.paperInk:p.ink;
        const entering=Math.max(0,Math.min(1,(time-node.at)/numberParam(params.enterDuration,.5,.01,10)));
        const src=node.src?resolveAsset(node.src,'scene-pack'):'';
        return <g key={node.id} data-scene-node={node.id} data-node-type={node.type} data-node-opacity={state.opacity} opacity={state.opacity} transform={`translate(${node.x} ${node.y+24*(1-entering)})`}>
          {node.type!=='text'&&<rect data-scene-panel width={node.width} height={node.height} rx={node.type==='icon'?24:14} fill={paper?p.paper:p.panel} stroke={state.emphasis>0?p.highlight:paper?'#ffffff22':'#ffffff0d'} strokeWidth={state.emphasis>0?1.5:1} strokeOpacity={state.emphasis>0?state.emphasis:1} filter={`url(#${uid}-shadow)`}/>}
          {node.type==='icon' ? <>
            <g transform={`translate(${node.width/2-34} 24)`}><IconGlyph name={node.icon || 'auto'} label={node.title} src={src} color={p.paperInk} size={68}/></g>
            <Text text={node.title} x={node.width/2} y={104} width={node.width-20} height={50} size={Math.min(p.font,25)} color={ink} weight={650} center/>
            {node.body&&<Text text={node.body} x={node.width/2} y={145} width={node.width-18} height={30} size={17} color={p.paperInk} center/>}
          </> : node.type==='image' ? <>
            {src?<image data-motion-image href={src} x="14" y="14" width={node.width-28} height={node.height-(node.body?125:85)} preserveAspectRatio="xMidYMid meet"/>:<g><IconGlyph name="image" color={p.muted} size={50}/><Text text="添加本期图片" x={30} y={65} width={node.width-60} height={45} size={24} color={p.muted}/></g>}
            <Text text={node.title} x={22} y={node.height-(node.body?105:59)} width={node.width-44} height={42} size={Math.min(p.font,25)} color={ink} weight={650}/>
            {node.body&&<Text text={node.body} x={22} y={node.height-62} width={node.width-44} height={44} size={20} color={p.muted}/>}
          </> : node.type==='code' ? <>
            {['#e78185','#edcb61','#75c59a'].map((fill,i)=><circle key={fill} cx={20+i*15} cy="24" r="4" fill={fill}/>)}
            <Text text={node.title} x={76} y={9} width={node.width-100} height={36} size={22} color={ink} weight={650}/>
            <path d={`M0 48H${node.width}`} stroke="#ffffff10"/>
            <Text text={node.body} x={25} y={68} width={node.width-50} height={node.height-85} size={p.font} color={p.accent} mono/>
          </> : node.type==='metric' ? <>
            <Text text={node.title} x={24} y={23} width={node.width-48} height={50} size={24} color={p.muted}/>
            <Text text={node.body.split('\n')[0] || ''} x={24} y={76} width={node.width-48} height={90} size={68} color={p.accent} weight={750}/>
            {node.body.includes('\n')&&<Text text={node.body.split('\n').slice(1).join('\n')} x={24} y={174} width={node.width-48} height={node.height-188} size={22} color={ink}/>}
          </> : node.type==='bars' ? <BarNode node={node} color={p.accent} ink={ink} font={p.font}/> : <>
            {node.icon!=='none'&&<g transform="translate(24 25)"><IconGlyph name={node.icon || 'auto'} label={node.title} src={src} color={paper?p.highlight:p.accent} size={28}/></g>}
            <Text text={node.title} x={node.icon==='none'?24:66} y={22} width={node.width-(node.icon==='none'?48:90)} height={66} size={Math.min(32,p.font+3)} color={ink} weight={700}/>
            <Text text={node.body} x={24} y={100} width={node.width-48} height={node.height-118} size={p.font} color={ink}/>
          </>}
        </g>;
      })}
    </g>
  </svg>;
}

function BarNode({node,color,ink,font}:{node:SceneNode;color:string;ink:string;font:number}) {
  const rows=node.body.split(/[;；\n]/).map(row=>{const [title,value]=row.split(/[:：]/);return{title,value:Number(value)};}).filter(row=>row.title&&Number.isFinite(row.value)&&row.value>=0).slice(0,4);
  const max=Math.max(1,...rows.map(row=>row.value)),line=(node.height-95)/Math.max(1,rows.length);
  return <><Text text={node.title} x={24} y={20} width={node.width-48} height={48} size={Math.min(font,28)} color={ink} weight={650}/>{rows.map((row,i)=><g key={i} transform={`translate(24 ${80+i*line})`}>
    <Text text={row.title} x={0} y={0} width={110} height={32} size={21} color={ink}/><rect x="115" y="8" width={node.width-210} height="12" rx="6" fill={color} fillOpacity=".15"/><rect x="115" y="8" width={(node.width-210)*row.value/max} height="12" rx="6" fill={color}/><text x={node.width-48} y="25" textAnchor="end" fill={ink} fontSize="21">{row.value}</text>
  </g>)}</>;
}
