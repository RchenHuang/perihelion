import {useId} from 'react';
import type {EffectDef, EffectProps} from '../../../types';
import {colorParam as color, importedStyle, numberParam as num, stringParam as str, useImportedTime, type ImportedParams} from '../../runtime';
import {gateEase, layoutGateFlow, parseGateSteps, resolveGateMotion, wrapGateLabel} from './model';

export function EditorialGateFlow({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...editorialGateFlowDef.defaults, ...params};
  const time = useImportedTime(p, playToken);
  const id = `editorial-gate-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const steps = parseGateSteps(p.steps);
  const width = num(p.flowWidth, 1420, 160, 1720), fontSize = num(p.labelSize, 28, 12, 80);
  const layout = layoutGateFlow(steps, width, num(p.stepGap, 350, 90, 700), num(p.rowGap, 205, 90, 500), fontSize);
  const flowX = num(p.flowX, 160, 30, 1720), flowY = num(p.flowY, 530, 180, 940);
  const bodyScale = Math.min(1, (1860 - flowX) / (width + fontSize), (1010 - flowY) / Math.max(1, layout.height));
  const gateHeight = num(p.gateHeight, 66, 20, 160), gateWidth = num(p.gateWidth, 16, 4, 60), dotRadius = num(p.dotRadius, 9, 3, 30);
  const motion = resolveGateMotion(steps, layout, time, {showGates: p.showGates !== false, pause: num(p.gatePause, .65, 0, 10), stopDistance: gateWidth / 2 + dotRadius + 8});
  const ink = color(p.textColor, '#f4f4f5'), accent = color(p.accentColor, '#62e6f3'), gateColor = color(p.gateColor, '#62e6f3'), track = color(p.trackColor, '#9d79f2'), muted = color(p.mutedColor, '#96969f');
  const dotColor = color(p.dotColor, '#f4f4f5');
  const enter = gateEase(time / num(p.enterDuration, .45, .05, 5));
  const draw = gateEase((time - num(p.drawAt, .25, 0)) / num(p.drawDuration, 1, .05, 20));
  const path = layout.points.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ');
  const titleX = num(p.titleX, 110, 30, 1800), titleY = num(p.titleY, 120, 35, 850), titleSize = num(p.titleSize, 50, 16, 100);
  const titleWidth = Math.max(80, Math.min(num(p.titleWidth, 1200, 160, 1720), 1840 - titleX));
  const topLines = wrapGateLabel(str(p.title), titleWidth, titleSize), bottomLines = wrapGateLabel(str(p.highlightTitle), titleWidth, titleSize);
  const headingHeight = (topLines.length + bottomLines.length) * titleSize * 1.28;
  const titleFit = Math.min(1, (Math.max(titleSize * 2, flowY - titleY - 85)) / headingHeight);
  const noteAt = num(p.noteAt, 9.3, 0), noteOpacity = gateEase((time - noteAt) / .4);
  const noteY = Math.min(1015, flowY + layout.height * bodyScale + num(p.noteGap, 65, 0, 250));
  const noteText = [str(p.note), str(p.noteHighlight)].filter(Boolean).join('  ');
  const noteLines = wrapGateLabel(noteText, Math.min(width, 1750), num(p.noteSize, 29, 12, 80));
  const noteHighlightAt = str(p.note) ? str(p.note).length + 2 : 0;
  const noteFit = Math.min(1, 100 / Math.max(1, noteLines.length * num(p.noteSize, 29, 12, 80) * 1.3));
  return <div className="hud editorial-gate-flow" style={importedStyle(p)} data-motion-ready="true">
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 1920 1080" role="img" aria-label="按顺序逐站推进的可编辑流程" data-gate-current={motion.current} data-gate-waiting={motion.waiting} style={{position: 'absolute', inset: 0, overflow: 'visible', fontFamily: str(p.fontFamily, 'PingFang SC, Microsoft YaHei, sans-serif')}}>
      <defs><filter id={`${id}-glow`} x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="5" /></filter></defs>
      <g opacity={enter} transform={`translate(0,${(1 - enter) * 12})`}>
        {p.showTitle !== false && <g transform={`translate(${titleX},${titleY}) scale(${titleFit})`}>
          <text fill={accent} fontSize={num(p.eyebrowSize, 16, 10, 36)} letterSpacing={num(p.letterSpacing, 3, 0, 12)} fontWeight="700" fontFamily="Menlo, Monaco, monospace">{str(p.eyebrow)}</text>
          {topLines.map((line, index) => <text key={`title-${index}`} x="0" y={34 + titleSize + index * titleSize * 1.28} fill={ink} fontSize={titleSize} fontWeight="850">{line}</text>)}
          {bottomLines.map((line, index) => <text key={`highlight-${index}`} x="0" y={34 + titleSize + (topLines.length + index) * titleSize * 1.28} fill={accent} fontSize={titleSize} fontWeight="850">{line}</text>)}
        </g>}
        {!!steps.length && <g transform={`translate(${flowX},${flowY}) scale(${bodyScale})`}>
          {path && <path d={path} fill="none" stroke={track} strokeWidth={num(p.lineWidth, 2, .5, 8)} pathLength="1" strokeDasharray="1" strokeDashoffset={1 - draw} strokeLinecap="round" opacity=".55" />}
          {path && <path d={path} fill="none" stroke={accent} strokeWidth={num(p.lineWidth, 2, .5, 8)} pathLength="1" strokeDasharray="1" strokeDashoffset={1 - Math.min(draw, motion.progress)} strokeLinecap="round" opacity=".75" />}
          {steps.map((step, index) => {
            const point = layout.points[index], previous = layout.points[index - 1];
            const state = step.state === 'auto' ? index < motion.current ? 'done' : index === motion.current ? 'current' : 'pending' : step.state;
            const stateColor = state === 'pending' ? muted : state === 'blocked' ? gateColor : state === 'done' ? accent : ink;
            const visible = gateEase((time - num(p.drawAt, .25, 0) - index * num(p.nodeStagger, .08, 0, 2)) / .35);
            const open = motion.gateOpen[index] ?? 0;
            const gateTurn = previous && previous.x === point.x ? 90 : 0;
            const gateX = previous ? (previous.x + point.x) / 2 : point.x, gateY = previous ? (previous.y + point.y) / 2 : point.y;
            return <g key={index} opacity={visible} data-gate-step={index + 1} data-state={state}>
              {!!index && p.showGates !== false && step.gate && <g transform={`translate(${gateX},${gateY}) rotate(${gateTurn})`} fill="none" stroke={gateColor} strokeWidth={num(p.gateStroke, 2, .5, 6)} opacity={1 - open * .2} data-gate-open={open}>
                <path d={`M${-gateWidth / 2},0 v${-gateHeight / 2} h${gateWidth} v${gateHeight / 2}`} transform={`translate(0,${-open * gateHeight * .3})`} strokeLinejoin="round" />
                <path d={`M${-gateWidth / 2},0 v${gateHeight / 2} h${gateWidth} v${-gateHeight / 2}`} transform={`translate(0,${open * gateHeight * .3})`} strokeLinejoin="round" />
              </g>}
              <circle cx={point.x} cy={point.y} r={num(p.nodeRadius, 11, 4, 30) + 5} fill="none" stroke={stateColor} opacity={state === 'current' ? .35 : .13} strokeWidth="4" />
              <circle cx={point.x} cy={point.y} r={num(p.nodeRadius, 11, 4, 30)} fill={state === 'done' ? accent : 'none'} fillOpacity=".2" stroke={stateColor} strokeWidth="2.5" />
              {layout.labels[index].map((line, row) => <text key={row} x={point.x} y={42 + point.y + row * fontSize * 1.3} textAnchor="middle" fill={stateColor} fontSize={fontSize} fontWeight="750">{line}</text>)}
            </g>;
          })}
          {motion.visible && <g data-gate-dot-x={motion.x} data-gate-dot-y={motion.y} opacity={draw}>
            <circle cx={motion.x} cy={motion.y} r={dotRadius * 1.8} fill={dotColor} opacity=".7" filter={`url(#${id}-glow)`} />
            <circle cx={motion.x} cy={motion.y} r={dotRadius} fill={dotColor} />
          </g>}
        </g>}
        {p.showNote !== false && <g opacity={noteOpacity} fill={ink} fontSize={num(p.noteSize, 29, 12, 80)} fontWeight="750" textAnchor="middle" transform={`translate(${flowX + width * bodyScale / 2},${Math.min(noteY, 1050 - noteLines.length * num(p.noteSize, 29, 12, 80) * 1.3 * noteFit)}) scale(${noteFit})`}>
          {noteLines.map((line, index) => {
            const offset = noteLines.slice(0, index).reduce((sum, item) => sum + item.length, 0);
            const cut = Math.max(0, Math.min(line.length, noteHighlightAt - offset));
            return <text key={index} x="0" y={index * num(p.noteSize, 29, 12, 80) * 1.3}><tspan fill={ink}>{line.slice(0, cut)}</tspan><tspan fill={accent}>{line.slice(cut)}</tspan></text>;
          })}
        </g>}
      </g>
    </svg>
  </div>;
}

export const editorialGateFlowDef: EffectDef<ImportedParams> = {
  id: "editorial-gate-flow", name: "逐关流程轨道", description: "录屏提取 · 白亮点逐站推进、门前停留；步骤与闸门自由增减", selfPosition: true,
  tags: ['生长描画', '扫过点亮', '逐条落位'],
  defaults: {
    eyebrow: 'PROCESS GATES / NO SKIPPING', title: '推进步骤', highlightTitle: '一关一关推进', showTitle: true,
    steps: '收集|0.8|auto|none\n整理|2.8|auto|gate\n核对|4.8|auto|gate\n确认|6.8|auto|gate\n完成|8.8|auto|gate',
    showGates: true, gatePause: .65, enterDuration: .45, drawAt: .25, drawDuration: 1, nodeStagger: .08,
    note: '按顺序推进', noteHighlight: '每一步都算数', showNote: true, noteAt: 9.3, noteGap: 65,
    accentColor: '#62e6f3', gateColor: '#62e6f3', textColor: '#f4f4f5', mutedColor: '#96969f', trackColor: '#9d79f2', dotColor: '#f4f4f5',
    titleX: 110, titleY: 120, titleSize: 50, titleWidth: 1200, eyebrowSize: 16, letterSpacing: 3,
    flowX: 160, flowY: 530, flowWidth: 1420, stepGap: 350, rowGap: 205, labelSize: 28, noteSize: 29,
    gateWidth: 16, gateHeight: 66, gateStroke: 2, lineWidth: 2, nodeRadius: 11, dotRadius: 9,
    fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif', localScale: 1, offsetX: 0, offsetY: 0, duration: 12,
  },
  controls: [
    {key: "title", label: "标题第一行", type: 'text'},
    {key: "highlightTitle", label: "标题强调行", type: 'text'},
    {key: "eyebrow", label: "英文小眉题", type: 'text'},
    {key: "showTitle", label: "显示标题", type: 'toggle'},
    {key: "steps", label: "流程步骤（可增减、排序）", type: 'textarea', rows: 5,
      help: '每行：名称|抵达秒|状态|前方闸门\n抵达秒相对本卡起点，按列表顺序推进；早于前项按前项处理。\nauto=跟随时间，pending/current/done/blocked 只覆盖该节点的显示状态。\ngate=此项前有门，none=无门；第一项没有前门。可用总开关隐藏全部闸门。\n亮点会在相邻抵达时间之间移动；有门的区间在门前停留，抵达时刻保持不变。\n步骤过多自动换行，长名称自动折行；没有步骤时不显示轨道。',
      rowEditor: {itemLabel: '步骤', defaultRow: ['新步骤', '2', 'auto', 'gate'], fields: [
        {label: "名称", type: 'text'}, {label: "抵达秒", type: 'number'},
        {label: "显示状态", type: 'select', options: [{label: "跟随时间", value: 'auto'}, {label: "未到达", value: 'pending'}, {label: "当前项", value: 'current'}, {label: "已完成", value: 'done'}, {label: "需确认", value: 'blocked'}]},
        {label: "前方闸门", type: 'select', options: [{label: "有闸门", value: 'gate'}, {label: "无闸门", value: 'none'}]},
      ]}},
    {key: "showGates", label: "显示闸门（关闭即普通流程）", type: 'toggle'},
    {key: "gatePause", label: "每道门前停留", type: 'range', min: 0, max: 5, step: .05, unit: 's'},
    {key: "enterDuration", label: "整体入场时长", type: 'range', min: .05, max: 3, step: .05, unit: 's'},
    {key: "drawAt", label: "轨道开始绘制", type: 'range', min: 0, max: 30, step: .05, unit: 's'},
    {key: "drawDuration", label: "轨道绘制时长", type: 'range', min: .05, max: 10, step: .05, unit: 's'},
    {key: "nodeStagger", label: "节点入场间隔", type: 'range', min: 0, max: 1, step: .02, unit: 's'},
    {key: "note", label: "底部说明", type: 'text'},
    {key: "noteHighlight", label: "底部补充", type: 'text'},
    {key: "showNote", label: "显示底部说明", type: 'toggle'},
    {key: "noteAt", label: "底部说明出现秒", type: 'range', min: 0, max: 60, step: .1, unit: 's'},
    {key: "accentColor", label: "强调文字与已走轨道色", type: 'color'},
    {key: "gateColor", label: "闸门颜色", type: 'color'},
    {key: "textColor", label: "主要文字色", type: 'color'},
    {key: "mutedColor", label: "未到节点文字色", type: 'color'},
    {key: "trackColor", label: "未走轨道色", type: 'color'},
    {key: "dotColor", label: "亮点颜色", type: 'color'},
    {key: "flowX", label: "流程左边位置", type: 'range', min: 40, max: 1000, step: 1, unit: 'px'},
    {key: "flowY", label: "流程上边位置", type: 'range', min: 180, max: 900, step: 1, unit: 'px'},
    {key: "flowWidth", label: "流程宽度", type: 'range', min: 200, max: 1700, step: 10, unit: 'px'},
    {key: "stepGap", label: "步骤理想间距（不足自动换行）", type: 'range', min: 90, max: 700, step: 5, unit: 'px'},
    {key: "rowGap", label: "多行之间的间距", type: 'range', min: 90, max: 500, step: 5, unit: 'px'},
    {key: "labelSize", label: "步骤字号", type: 'range', min: 14, max: 64, step: 1, unit: 'px'},
    {key: "titleX", label: "标题水平位置", type: 'range', min: 40, max: 1400, step: 1, unit: 'px'},
    {key: "titleY", label: "标题垂直位置", type: 'range', min: 40, max: 700, step: 1, unit: 'px'},
    {key: "titleSize", label: "标题字号", type: 'range', min: 20, max: 100, step: 1, unit: 'px'},
    {key: "titleWidth", label: "标题折行宽度", type: 'range', min: 160, max: 1700, step: 10, unit: 'px'},
    {key: "eyebrowSize", label: "眉题字号", type: 'range', min: 10, max: 36, step: 1, unit: 'px'},
    {key: "letterSpacing", label: "眉题字距", type: 'range', min: 0, max: 12, step: .5, unit: 'px'},
    {key: "gateWidth", label: "闸门宽度", type: 'range', min: 4, max: 50, step: 1, unit: 'px'},
    {key: "gateHeight", label: "闸门高度", type: 'range', min: 20, max: 150, step: 1, unit: 'px'},
    {key: "gateStroke", label: "闸门线粗", type: 'range', min: .5, max: 6, step: .5, unit: 'px'},
    {key: "lineWidth", label: "轨道线粗", type: 'range', min: .5, max: 8, step: .5, unit: 'px'},
    {key: "nodeRadius", label: "节点圆圈半径", type: 'range', min: 4, max: 30, step: 1, unit: 'px'},
    {key: "dotRadius", label: "亮点半径", type: 'range', min: 3, max: 30, step: 1, unit: 'px'},
    {key: "noteSize", label: "说明字号", type: 'range', min: 14, max: 64, step: 1, unit: 'px'},
    {key: "noteGap", label: "说明与流程的间距", type: 'range', min: 0, max: 200, step: 1, unit: 'px'},
    {key: "fontFamily", label: "中文字体名称", type: 'text'},
    {key: "localScale", label: "整体大小", type: 'range', min: .25, max: 1.5, step: .05},
    {key: "offsetX", label: "整体水平微调", type: 'range', min: -960, max: 960, step: 1, unit: 'px'},
    {key: "offsetY", label: "整体垂直微调", type: 'range', min: -540, max: 540, step: 1, unit: 'px'},
  ],
  capability: {
    visualFamily: 'editorial-gated-process', relations: ['process', 'enumeration'],
    description: "可增减步骤的横向轨道，亮点按每项抵达时间逐站移动，在可选闸门前停留后通过；超过横向空间会自动换行。",
    contentKeys: ['eyebrow', 'title', 'highlightTitle', 'steps', 'note', 'noteHighlight'], timingKeys: ['steps', 'gatePause', 'drawAt', 'drawDuration', 'nodeStagger', 'noteAt'], itemListKey: 'steps',
    limits: ['每项抵达秒相对卡片起点，按列表顺序处理。状态选项仅覆盖显示；不会改变抵达时间或代替真实完成证明。', '关闭全部闸门或某项前门后，对应区间不再停留。停留时长最多为该区间的 65%，抵达时刻不变。', '这是顺序流程，不支持任意分叉或跳转。步骤过多时自动换行并缩小以适应画布，仍需预览字号。'],
  },
  Component: EditorialGateFlow,
};
