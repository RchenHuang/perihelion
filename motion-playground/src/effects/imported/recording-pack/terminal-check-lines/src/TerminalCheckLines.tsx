import { number, text, color, smooth, out, times, rows, safeTime } from './math';
export const DEFAULTS = {"position": "left", "offsetX": 0, "offsetY": 0, "scale": 1, "title": "准备制作素材", "file": "task-check.sh", "lines": "整理参考片段\n保存本期录音", "lineStarts": "0.15,1.85", "checkTimes": "1.7,3.65", "cps": 12, "accent": "#39c7be", "commandColor": "#72bdf0", "successColor": "#7bd13f", "textColor": "#f4f5f7", "panelColor": "#1b2030", "borderColor": "#2c3442", "panelOpacity": 0.96, "width": 560, "fontSize": 29, "lineGap": 64, "showWindowBar": true, "enterDuration": 0.25};
export type TerminalCheckLinesParams = Partial<typeof DEFAULTS>;
export function TerminalCheckLinesFrame({ params = {}, time = 0 }: { params?: TerminalCheckLinesParams; time?: number }) {
  const p={...DEFAULTS,...params},t=safeTime(time),lines=rows(p.lines,DEFAULTS.lines,6),starts=times(p.lineStarts,[.15,1.85]),checks=times(p.checkTimes,[1.7,3.65]);
  const w=number(p.width,560,300,1000),fs=number(p.fontSize,29,16,48),gap=number(p.lineGap,64,30,100),header=p.showWindowBar===false?0:48,h=header+112+Math.max(1,lines.length)*gap;
  const x=p.position==='center'?960-w/2:p.position==='right'?1840-w:80,y=p.position==='center'?540-h/2:210;
  const accent=color(p.accent,DEFAULTS.accent),blue=color(p.commandColor,DEFAULTS.commandColor),green=color(p.successColor,DEFAULTS.successColor),ink=color(p.textColor,DEFAULTS.textColor),panel=color(p.panelColor,DEFAULTS.panelColor),border=color(p.borderColor,DEFAULTS.borderColor);
  const enter=out(t/number(p.enterDuration,.25,.05,2)),cps=number(p.cps,12,2,60);
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="100%" height="100%" aria-label="逐字命令与完成勾选演示" style={{position:'absolute',inset:0,overflow:'visible',fontFamily:'Menlo, Monaco, PingFang SC, sans-serif'}}>
    <g transform={`translate(${number(p.offsetX,0,-960,960)} ${number(p.offsetY,0,-540,540)}) translate(${x+w/2} ${y+h/2}) scale(${number(p.scale,1,.25,3)}) translate(${-w/2} ${-h/2})`}>
      <g opacity={enter} transform={`translate(0 ${(1-enter)*14})`} style={{filter:'drop-shadow(0 12px 22px rgba(0,0,0,.2))'}}>
        <rect width={w} height={h} rx="15" fill={panel} fillOpacity={number(p.panelOpacity,.96,0,1)} stroke={border} strokeWidth="1.5"/>
        <rect width="5" height={h} rx="2.5" fill={accent}/>
        {header>0&&<g><path d={`M1 48 H${w-1}`} stroke={border}/>{['#fa615d','#f7bd42','#35c65a'].map((fill,i)=><circle key={i} cx={28+i*21} cy="25" r="6" fill={fill}/>)}<text x="98" y="32" fontSize="18" fill={ink} opacity=".65">{text(p.file,DEFAULTS.file).slice(0,32)}</text></g>}
        <text x="28" y={header+43} fill={ink} fontSize={Math.min(fs,(w-65)/Math.max(Array.from(text(p.title,DEFAULTS.title)).length,1))} fontWeight="700">{text(p.title,DEFAULTS.title)}</text>
        {lines.map((line,i)=>{
          const begin=starts[i]??i*1.8,chars=Array.from(line),elapsed=t-begin,count=Math.max(0,Math.min(chars.length,Math.floor(elapsed*cps))),end=begin+chars.length/cps,checkAt=Math.max(checks[i]??end+.3,end+.12),done=smooth((t-checkAt)/.22),appeared=smooth(elapsed/.14);
          const textSize=Math.min(fs,(w-102)/Math.max(chars.length+2,1));
          const checkX=Math.min(w-36,32+(chars.length+2)*textSize*.93),checkY=header+100+i*gap;
          return <g key={i} opacity={appeared}>
            <text x="30" y={checkY} fill={blue} fontSize={textSize} fontWeight="600">$ {chars.slice(0,count).join('')}{count<chars.length&&Math.floor(t*2)%2===0?'▌':''}</text>
            <path d="M-7 0 L-1 6 L10 -9" transform={`translate(${checkX} ${checkY-textSize*.3}) scale(${.7+.3*done})`} fill="none" stroke={green} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1-done} opacity={done}/>
          </g>;
        })}
      </g>
    </g>
  </svg>;
}
export default TerminalCheckLinesFrame;
