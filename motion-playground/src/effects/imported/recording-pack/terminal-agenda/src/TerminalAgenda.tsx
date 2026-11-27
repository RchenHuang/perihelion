import { clamp, number, text, color, smooth, out, mix, times, rows, safeTime } from './math';
export const DEFAULTS = {"position": "left", "offsetX": 0, "offsetY": 0, "scale": 1, "file": "4-steps.sh", "steps": "准备参考素材|整理本期内容|确认素材可用\n建立制作方案|选择表现方式|安排出现顺序\n核对实际画面|检查文字与节奏|确认改动\n导出制作结果|保留编辑源文件|完成交付", "stepStarts": "0,4,8,12", "finishAt": 16, "introZoom": 1.7, "zoomDuration": 1.2, "focusZoom": 1.06, "focusDuration": 0.9, "commandCps": 16, "accent": "#39c7be", "successColor": "#7bd13f", "commandColor": "#72bdf0", "textColor": "#f4f5f7", "mutedColor": "#626b7a", "panelColor": "#10141b", "activePanelColor": "#1b2030", "borderColor": "#2d3441", "panelOpacity": 0.95, "width": 340, "height": 870, "fontSize": 23};
export type TerminalAgendaParams = Partial<typeof DEFAULTS>;
export function TerminalAgendaFrame({ params = {}, time = 0 }: { params?: TerminalAgendaParams; time?: number }) {
  const p = { ...DEFAULTS, ...params }, t = safeTime(time);
  const entries = rows(p.steps, DEFAULTS.steps, 4).map(row => row.split('|').map(part => part.trim()));
  const rawStarts = times(p.stepStarts, [0,4,8,12]);
  const starts = entries.reduce<number[]>((result,_,i) => { result.push(i===0?0:Math.max(rawStarts[i]??i*4,result[i-1]+.05)); return result; }, []);
  const finish = Math.max(number(p.finishAt,16,0,120), starts.at(-1) ?? 0);
  const w=number(p.width,340,280,650), h=number(p.height,870,650,1000), fs=number(p.fontSize,23,16,38);
  const active = t >= finish ? entries.length : starts.reduce((last, start, i) => t >= start ? i : last, 0);
  const accent=color(p.accent,DEFAULTS.accent), success=color(p.successColor,DEFAULTS.successColor), command=color(p.commandColor,DEFAULTS.commandColor), ink=color(p.textColor,DEFAULTS.textColor), muted=color(p.mutedColor,DEFAULTS.mutedColor), panel=color(p.panelColor,DEFAULTS.panelColor), activePanel=color(p.activePanelColor,DEFAULTS.activePanelColor), border=color(p.borderColor,DEFAULTS.borderColor);
  const intro = out(t / number(p.zoomDuration,1.2,.15,4));
  const start = starts[Math.min(active,entries.length-1)] ?? 0;
  const pulse = active > 0 && active < entries.length ? Math.sin(Math.PI*clamp((t-start)/number(p.focusDuration,.9,.2,3))) : 0;
  const zoom=mix(number(p.introZoom,1.7,1,2.5),1,intro)*(1+(number(p.focusZoom,1.06,1,1.3)-1)*pulse);
  const targetX=p.position==='center'?960:p.position==='right'?1920-64-w/2:64+w/2;
  const centerX=mix(960,targetX,intro), centerY=mix(280+h*number(p.introZoom,1.7,1,2.5)/2,88+h/2,intro);
  let cursor=70;
  const layout=entries.map((entry,i)=>{
    const weight=(i===0?1:smooth((t-starts[i])/.32))*(1-smooth((t-(starts[i+1]??finish))/.32));
    const height=74+148*weight, y=cursor;cursor+=height+12;return {entry,i,y,height,weight};
  });
  const percent=Math.round(Math.min(active,entries.length)/Math.max(entries.length,1)*100);
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="100%" height="100%" aria-label="步骤目录演示" style={{position:'absolute',inset:0,overflow:'visible',fontFamily:'Menlo, Monaco, PingFang SC, sans-serif'}}>
    <g transform={`translate(${number(p.offsetX,0,-960,960)} ${number(p.offsetY,0,-540,540)})`}>
      <g transform={`translate(${centerX} ${centerY}) scale(${number(p.scale,1,.25,3)*zoom}) translate(${-w/2} ${-h/2})`} style={{filter:'drop-shadow(0 14px 28px rgba(0,0,0,.22))'}}>
        <rect x="0" y="0" width={w} height={h} rx="20" fill={panel} fillOpacity={number(p.panelOpacity,.95,0,1)} stroke={border} strokeWidth="1.6"/>
        <path d={`M1 49 H${w-1}`} stroke={border} opacity=".7"/>
        {[['#fa615d',28],['#f7bd42',49],['#35c65a',70]].map(([fill,x])=><circle key={x} cx={x} cy="25" r="6" fill={String(fill)}/>)}
        <text x="92" y="32" fill={muted} fontSize="19" fontWeight="700">{text(p.file,DEFAULTS.file).slice(0,28)}</text>
        {layout.map(({entry,i,y,height,weight})=>{
          const past=active>i, current=active===i, titleColor=past?success:current?ink:muted;
          const elapsed=Math.max(0,t-starts[i]-.35), cps=number(p.commandCps,16,2,60);
          const commands=entry.slice(1,3);let delay=0;
          return <g key={i} transform={`translate(14 ${y})`}>
            <rect width={w-28} height={height} rx="12" fill={activePanel} opacity={weight}/>
            <rect width={w-28} height={height} rx="12" fill="none" stroke={accent} strokeWidth="1.2" opacity={weight*.48}/>
            <rect width="5" height={height} rx="2.5" fill={accent} opacity={weight}/>
            <text x="14" y="39" fill={past?success:current?accent:muted} fontSize={fs-3} fontWeight="700">{String(i+1).padStart(2,'0')}</text>
            <text x="58" y="39" fill={titleColor} fontSize={Math.min(fs,(w-98)/Math.max(entry[0].length,1))} fontWeight="700">{entry[0]}</text>
            <g opacity={weight}>
              {commands.map((line,n)=>{const at=elapsed-delay;const chars=Array.from(line);const count=Math.max(0,Math.min(chars.length,Math.floor(at*cps)));const done=at>chars.length/cps+.3;delay+=chars.length/cps+.6;const visible=at>=0;return <g key={n} opacity={visible?1:0} transform={`translate(58 ${83+n*35})`}>
                <text fill={command} fontSize="17" fontWeight="600">$ {chars.slice(0,count).join('')}{!done&&count<chars.length&&Math.floor(t*2)%2===0?'▌':''}</text>
                {done&&<path d={`M${Math.min(w-105,35+chars.length*15)} -5 l4 4 8 -11`} fill="none" stroke={success} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>}
              </g>;})}
            </g>
          </g>;
        })}
        <text x="22" y={h-61} fill={muted} fontSize="16" fontWeight="600">progress {percent}%</text>
        {Array.from({length:12},(_,i)=><rect key={i} x={22+i*23} y={h-44} width="18" height="18" rx="1" fill={i<Math.round(percent/100*12)?accent:border} opacity={i<Math.round(percent/100*12)?1:.65}/>)}
      </g>
    </g>
  </svg>;
}
export default TerminalAgendaFrame;
