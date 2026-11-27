import { number, text, color, smooth, out, safeTime } from './math';
export const DEFAULTS = {"position": "left", "offsetX": 0, "offsetY": 0, "scale": 1, "eyebrow": "WORKFLOW COST", "subtitle": "流程对比 · 长度为视觉示意", "topLabel": "重复生成", "topKicker": "REROLL", "topNote": "反复尝试", "bottomLabel": "可编辑复用", "bottomKicker": "EDITABLE", "bottomNote": "修改后继续用", "emphasis": "把时间留给创作", "emphasisKicker": "KEEP CREATING", "topLength": 1, "bottomLength": 0.14, "topStart": 0.05, "bottomStart": 1.25, "emphasisStart": 2.1, "barDuration": 0.65, "accent": "#e2a15b", "textColor": "#e8e5df", "mutedColor": "#aaa39a", "trackColor": "#ddd8cf", "width": 650, "fontSize": 26, "showIllustrationNote": true};
export type CostCompareBarsParams = Partial<typeof DEFAULTS>;
export function CostCompareBarsFrame({ params = {}, time = 0 }: { params?: CostCompareBarsParams; time?: number }) {
  const p={...DEFAULTS,...params},t=safeTime(time),w=number(p.width,650,360,1100),fs=number(p.fontSize,26,18,40),duration=number(p.barDuration,.65,.1,3);
  const accent=color(p.accent,DEFAULTS.accent),ink=color(p.textColor,DEFAULTS.textColor),muted=color(p.mutedColor,DEFAULTS.mutedColor),track=color(p.trackColor,DEFAULTS.trackColor);
  const x=p.position==='center'?960-w/2:p.position==='right'?1790-w:120,y=p.position==='center'?390:390;
  const first=out((t-number(p.topStart,.05,0,15))/duration),second=out((t-number(p.bottomStart,1.25,0,15))/duration),emphasis=out((t-number(p.emphasisStart,2.1,0,15))/.4);
  const arrow=smooth((t-number(p.bottomStart,1.25,0,15)-.35)/.35),enter=smooth(t/.18);
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="100%" height="100%" aria-label="说明性成本流程对比，条长不代表实测数值" style={{position:'absolute',inset:0,overflow:'visible',fontFamily:'PingFang SC, Noto Sans CJK SC, Arial, sans-serif'}}>
    <g transform={`translate(${number(p.offsetX,0,-960,960)} ${number(p.offsetY,0,-540,540)}) translate(${x+w/2} ${y+155}) scale(${number(p.scale,1,.25,3)}) translate(${-w/2} -155)`}>
      <g opacity={enter} transform={`translate(0 ${(1-enter)*10})`}>
        <text y="0" fontSize="14" fontFamily="Menlo,monospace" fontWeight="700" letterSpacing="3" fill={accent}>{text(p.eyebrow,DEFAULTS.eyebrow)}</text>
        <text x="155" y="0" fontSize="15" fill={muted}>{text(p.subtitle,DEFAULTS.subtitle)}</text>
        <g opacity={smooth((t-number(p.topStart,.05,0,15))/.18)}>
          <text y="46" fill={ink} fontSize={fs} fontWeight="600">{text(p.topLabel,DEFAULTS.topLabel)}</text>
          <text x={Math.max(130,Array.from(text(p.topLabel,DEFAULTS.topLabel)).length*fs+20)} y="46" fill={muted} fontSize="12" letterSpacing="2" fontFamily="Menlo,monospace">{text(p.topKicker,DEFAULTS.topKicker)}</text>
          <rect y="66" width={w} height="12" rx="6" fill={track} opacity=".15"/>
          <rect y="66" width={w*number(p.topLength,1,0,1)*first} height="12" rx="6" fill={ink}/>
          <text x={w+18} y="77" fontSize="15" fill={muted}>{text(p.topNote,DEFAULTS.topNote)}</text>
        </g>
        <path d="M0 -8 V6 M-5 1 L0 6 5 1" transform={`translate(${w*.58} 106)`} stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={arrow*.85}/>
        <g opacity={smooth((t-number(p.bottomStart,1.25,0,15))/.2)} transform={`translate(0 ${(1-second)*6})`}>
          <path d="M8 128 L3 139 H9 L5 149 L17 134 H10 L15 128 Z" fill={accent}/>
          <text x="28" y="148" fill={ink} fontSize={fs} fontWeight="600">{text(p.bottomLabel,DEFAULTS.bottomLabel)}</text>
          <text x={28+Math.max(130,Array.from(text(p.bottomLabel,DEFAULTS.bottomLabel)).length*fs+20)} y="148" fill={muted} fontSize="12" letterSpacing="2" fontFamily="Menlo,monospace">{text(p.bottomKicker,DEFAULTS.bottomKicker)}</text>
          <rect y="168" width={w} height="12" rx="6" fill={track} opacity=".15"/>
          <rect y="168" width={w*number(p.bottomLength,.14,0,1)*second} height="12" rx="6" fill={accent}/>
          <text x={w+18} y="179" fontSize="15" fill={accent}>{text(p.bottomNote,DEFAULTS.bottomNote)}</text>
        </g>
        <g opacity={emphasis} transform={`translate(0 ${(1-emphasis)*12})`}>
          <text y="248" fill={accent} fontSize={Math.min(46,w/Math.max(Array.from(text(p.emphasis,DEFAULTS.emphasis)).length,1))} fontWeight="700">{text(p.emphasis,DEFAULTS.emphasis)}</text>
          <text y="278" fill={muted} fontSize="12" letterSpacing="3" fontFamily="Menlo,monospace">{text(p.emphasisKicker,DEFAULTS.emphasisKicker)}</text>
          {p.showIllustrationNote!==false&&<text y="306" fill={muted} fontSize="14">长度仅作视觉示意，非实测数据</text>}
        </g>
      </g>
    </g>
  </svg>;
}
export default CostCompareBarsFrame;
