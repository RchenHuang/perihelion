import {useId} from 'react';
import type {EffectDef, EffectProps, Control} from '../../../types';
import {importedStyle, numberParam as n, stringParam as s, resolveAsset, useImportedTime, type ImportedParams} from '../../runtime';
import {IconGlyph, ICON_NAMES} from '../../insight-pack/semantic-feature-stack/src/icons';
import {commandLines, conveyorActive, conveyorCamera, conveyorLayout, conveyorMotion, conveyorSteps, ease, gearPath} from './model';

function Gear({x, y, radius, angle, fill, edge, hole, id}: {x: number; y: number; radius: number; angle: number; fill: string; edge: string; hole: string; id: string}) {
  const teeth = Math.max(10, Math.round(radius / 4)), shape = gearPath(radius, teeth);
  return <g data-conveyor-gear={id} data-angle={angle.toFixed(4)} transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d={shape} transform="translate(0 5)" fill={edge}/><path d={shape} fill={fill} stroke={edge} strokeWidth="2"/>
    <circle r={radius * .66} stroke={edge} strokeWidth="3"/><circle r={radius * .16} fill={hole}/>
    {Array.from({length: 5}, (_, i) => <circle key={i} cx={Math.cos(i * Math.PI * 2 / 5) * radius * .42} cy={Math.sin(i * Math.PI * 2 / 5) * radius * .42} r={radius * .09} fill={edge}/>)}
  </g>;
}
export function ConveyorFrame({params, time}: {params: ImportedParams; time: number}) {
  const p = {...conveyorFlowDef.defaults, ...params}, t = Math.max(0, Number.isFinite(time) ? time : 0), uid = useId().replaceAll(':', '');
  const steps = conveyorSteps(p.steps), cardWidth = n(p.cardWidth, 310, 150, 600), commandWidth = n(p.commandWidth, 450, 240, 750);
  const gap = Math.max(n(p.stepGap, 570, 180, 1000), p.showCommands !== false ? commandWidth + 30 : 0);
  const layout = conveyorLayout(steps.length, gap, cardWidth), active = conveyorActive(steps, t);
  const camera = conveyorCamera(steps, t, {mode: s(p.cameraMode, 'sequence'), gap, cardWidth, focusAt: n(p.focusAt, 2.4, 0), restoreAt: n(p.restoreAt, 7.5, 0), duration: n(p.cameraDuration, .75, .01), focusZoom: n(p.focusZoom, 1.16, .1, 3), manualX: n(p.cameraX, 0), manualZoom: n(p.cameraZoom, 1, .1, 3)});
  const motion = conveyorMotion(t, n(p.rotationSpeed, 32, -180, 180), 40, Boolean(p.missingGear), p.haltOnMissing === true);
  const cardY = n(p.stepY, 430), beltY = n(p.beltY, 650), commandY = n(p.commandY, 135), commandHeight = n(p.commandHeight, 235, 150, 430);
  const paper = s(p.paperColor), ink = s(p.textColor), muted = s(p.mutedColor), gold = s(p.goldColor), navy = s(p.panelColor), edge = s(p.gearEdgeColor);
  const images = steps.map(step => step.image ? resolveAsset(step.image, 'miniature-pack/conveyor') : '');
  const legCount = Math.max(3, Math.ceil(layout.beltWidth / 260));
  const show = ease(t / n(p.enterDuration, .55, .01));
  return <div className="hud miniature-conveyor" style={importedStyle(p)}>
    {images.filter(Boolean).map((src, i) => <img key={i} src={src} data-motion-image alt="" onError={event => {event.currentTarget.dataset.motionError = '步骤图片读取失败，请重新选择素材';}} onLoad={event => {delete event.currentTarget.dataset.motionError;}} style={{position: 'absolute', width: 1, height: 1, opacity: 0}}/>)}
    <svg width="100%" height="100%" viewBox="0 0 1920 1080" fill="none" style={{fontFamily: s(p.fontFamily)}} data-conveyor-active={active + 1} data-camera-x={camera.x.toFixed(4)} data-camera-zoom={camera.zoom.toFixed(4)}>
      <defs>
        <linearGradient id={uid + 'background'} x2="0" y2="1"><stop stopColor={s(p.backgroundColor)}/><stop offset="1" stopColor={s(p.floorColor)}/></linearGradient>
        <linearGradient id={uid + 'belt'} x2="0" y2="1"><stop stopColor={s(p.beltStripeColor)}/><stop offset="1" stopColor={s(p.beltColor)}/></linearGradient>
        <filter id={uid + 'shadow'} x="-40%" y="-50%" width="180%" height="220%"><feDropShadow dx="0" dy="9" stdDeviation="6" floodColor={s(p.shadowColor)} floodOpacity={n(p.shadowOpacity, .19, 0, 1)}/></filter>
        <clipPath id={uid + 'track'}><rect x={layout.left + 16} y={beltY - 25} width={layout.beltWidth - 32} height="40" rx="5"/></clipPath>
        {steps.map((_, i) => <clipPath key={i} id={uid + 'card' + i}><rect x={-cardWidth / 2} width={cardWidth} height={n(p.cardHeight, 140)} rx="16"/></clipPath>)}
      </defs>
      {p.showBackdrop !== false && <rect data-conveyor-backdrop width="1920" height="1080" fill={`url(#${uid}background)`}/>}
      {p.showTitle !== false && <g opacity={show}><text x="110" y="45" fill={muted} fontSize={n(p.eyebrowSize, 18)} fontWeight="650" letterSpacing="3">{s(p.eyebrow)}</text><text x="110" y="104" fill={ink} fontSize={n(p.titleSize, 43)} fontWeight="800">{s(p.title)}</text></g>}
      <g data-conveyor-camera opacity={show} transform={`translate(960 555) scale(${camera.zoom}) translate(${-camera.x} -555)`}>
        <ellipse cx="960" cy={beltY + 220} rx={layout.beltWidth * .47} ry="26" fill={s(p.shadowColor)} opacity=".08"/>
        {Array.from({length: legCount}, (_, i) => {
          const x = layout.left + 110 + i / Math.max(1, legCount - 1) * (layout.beltWidth - 220);
          return <g key={i} fill={s(p.legColor)}><rect x={x - 5} y={beltY + 18} width="10" height="138"/><rect x={x - 23} y={beltY + 150} width="46" height="10" rx="4"/></g>;
        })}
        <rect x={layout.left} y={beltY - 5} width={layout.beltWidth} height="39" rx="18" fill={s(p.beltColor)}/>
        <rect x={layout.left} y={beltY - 29} width={layout.beltWidth} height="44" rx="18" fill={`url(#${uid}belt)`}/>
        <g clipPath={`url(#${uid}track)`} data-conveyor-belt-offset={motion.beltOffset.toFixed(4)}>
          {Array.from({length: Math.ceil(layout.beltWidth / 40) + 3}, (_, i) => <path key={i} d={`M${layout.left - 45 + i * 40 + motion.beltOffset} ${beltY - 24}v30`} stroke={s(p.beltColor)} strokeWidth="5" opacity=".7"/>)}
        </g>
        {Array.from({length: Math.ceil(layout.beltWidth / 130)}, (_, i) => <g key={i}><circle cx={layout.left + 60 + i * 130} cy={beltY + 19} r="7" fill={gold}/><circle cx={layout.left + 60 + i * 130} cy={beltY + 19} r="2.4" fill={edge}/></g>)}
        {[layout.left, layout.left + layout.beltWidth].map((x, i) => <g key={i} transform={`translate(${x} ${beltY - 5}) rotate(${motion.angle})`}><circle r="32" fill={edge}/><circle r="26" fill={gold}/><path d="M0-23V23" stroke={edge} strokeWidth="5"/><circle r="6" fill={navy}/></g>)}
        <g transform={`translate(960 ${beltY + 120})`}>
          <rect x="-245" y="-76" width="490" height="200" rx="20" fill={navy} filter={`url(#${uid}shadow)`}/>
          <Gear id="left" x={-160} y={8} radius={66} angle={motion.angle} fill={gold} edge={edge} hole={navy}/>
          <Gear id="right" x={152} y={8} radius={58} angle={-motion.angle * 66 / 58} fill={gold} edge={edge} hole={navy}/>
          <Gear id="upper" x={207} y={-68} radius={36} angle={motion.angle * 66 / 36} fill={gold} edge={edge} hole={navy}/>
          {p.missingGear ? <g data-conveyor-missing="true"><circle cy="30" r="77" stroke={s(p.missingColor)} strokeWidth="4" strokeDasharray="12 7"/><circle cy="30" r="28" fill={s(p.missingColor)}/><path d="M-12 18l24 24m0-24l-24 24" stroke={navy} strokeWidth="5" strokeLinecap="round"/></g> : <Gear id="center" x={0} y={30} radius={85} angle={-motion.angle * 66 / 85} fill={gold} edge={edge} hole={navy}/>}
          {Boolean(p.missingGear) && s(p.missingLabel) && <g transform="translate(-460 5)"><rect width="205" height="56" rx="24" fill={navy}/><circle cx="27" cy="28" r="10" stroke={s(p.missingColor)} strokeWidth="2" strokeDasharray="3 3"/><text x="48" y="35" fill={s(p.missingColor)} fontSize="22" fontWeight="750">{s(p.missingLabel)}</text></g>}
        </g>
        {steps.map((step, index) => {
          const progress = ease((t - step.at) / n(p.stepEnterDuration, .45, .01));
          const visible = p.showFutureSteps !== false ? 1 : progress;
          const opacity = index > active && p.showFutureSteps !== false ? n(p.futureOpacity, .42, 0, 1) : 1;
          const x = layout.point(index), signHeight = n(p.cardHeight, 140, 80, 260), symbolSize = Math.min(62, cardWidth * .2), titleSize = Math.min(n(p.stepTitleSize, 29, 10, 80), (cardWidth - symbolSize - 42) / Math.max(1, Array.from(step.title).length) * .92);
          const commandEnter = ease((t - step.commandAt) / n(p.commandEnterDuration, .5, .01));
          const body = commandLines(step.command, step.highlight, commandWidth - 52, n(p.commandFontSize, 23, 10, 50), commandHeight - 100);
          return <g key={index} data-conveyor-step={index + 1} data-step-state={index === active ? 'active' : index < active ? 'done' : 'future'}>
            <g opacity={visible * opacity} transform={`translate(${x} ${cardY + (p.showFutureSteps === false ? (1 - progress) * 28 : 0)})`}>
              <g fill={s(p.legColor)}><rect x={-cardWidth * .32} y={signHeight} width="9" height={Math.max(0, beltY - cardY - signHeight - 28)}/><rect x={cardWidth * .32 - 9} y={signHeight} width="9" height={Math.max(0, beltY - cardY - signHeight - 28)}/></g>
              <rect x={-cardWidth / 2} y="5" width={cardWidth} height={signHeight} rx="16" fill={s(p.paperEdgeColor)}/>
              <rect x={-cardWidth / 2} width={cardWidth} height={signHeight} rx="16" fill={paper} filter={`url(#${uid}shadow)`}/>
              {images[index] && step.imageMode === 'card' ? <image data-conveyor-screenshot={index + 1} href={images[index]} x={-cardWidth / 2} width={cardWidth} height={signHeight} clipPath={`url(#${uid}card${index})`} preserveAspectRatio="xMidYMid meet"/> : <>
                <circle cx={-cardWidth / 2 + symbolSize / 2 + 20} cy={signHeight / 2} r={symbolSize / 2} fill={gold}/>
                <g transform={`translate(${-cardWidth / 2 + 31} ${signHeight / 2 - (symbolSize - 22) / 2})`}>{images[index] ? <image href={images[index]} width={symbolSize - 22} height={symbolSize - 22} preserveAspectRatio="xMidYMid meet"/> : step.icon !== 'none' && <IconGlyph name={step.icon} label={step.title} color={s(p.iconColor)} size={symbolSize - 22}/>}</g>
                <text x={-cardWidth / 2 + symbolSize + 33} y={signHeight / 2 - 5} fill={ink} fontWeight="850" fontSize={titleSize}>{p.showNumbers !== false ? `${index + 1} ` : ''}{step.title}</text>
                <text x={-cardWidth / 2 + symbolSize + 33} y={signHeight / 2 + 31} fill={muted} fontWeight="650" fontSize={Math.min(n(p.stepSubtitleSize, 23, 10, 50), (cardWidth - symbolSize - 48) / Math.max(1, Array.from(step.subtitle).length))}>{step.subtitle}</text>
              </>}
            </g>
            {p.showCommands !== false && step.command && <g data-conveyor-command={index + 1} opacity={commandEnter} transform={`translate(${x - commandWidth / 2} ${commandY - (1 - commandEnter) * 36}) rotate(${n(p.commandTilt, -1.2)} ${commandWidth / 2} ${commandHeight / 2})`}>
              <rect y="7" width={commandWidth} height={commandHeight} rx="17" fill={s(p.paperEdgeColor)}/><rect width={commandWidth} height={commandHeight} rx="17" fill={paper} filter={`url(#${uid}shadow)`}/>
              <path d="M28 47l15-15 7 7-15 15-10 3Z M40 35l7 7" stroke={ink} strokeWidth="3" strokeLinejoin="round"/>
              <text x="62" y="52" fill={ink} fontSize={Math.min(n(p.commandTitleSize, 24), (commandWidth * .55 - 70) / Math.max(1, Array.from(`${s(p.commandTitle)} ${index + 1}`).length))} fontWeight="850">{s(p.commandTitle)} {index + 1}</text><text x={commandWidth - 24} y="49" fill={muted} fontSize="12" fontWeight="750" textLength={Math.min(commandWidth * .37, Array.from(s(p.commandEyebrow)).length * 9)} lengthAdjust="spacingAndGlyphs" textAnchor="end">{s(p.commandEyebrow)}</text>
              <path d={`M25 73H${commandWidth - 25}`} stroke={s(p.paperEdgeColor)} strokeWidth="2"/>
              {body.lines.map((runs, line) => <g key={line} transform={`translate(26 ${106 + line * body.lineHeight})`}>{runs.map((run, i) => <g key={i}>{run.highlight && <rect x={run.x - 3} y={-body.fontSize * .91} width={run.width + 6} height={body.fontSize * 1.25} rx="5" fill={s(p.highlightColor)}/>}<text x={run.x} fill={run.highlight ? s(p.highlightTextColor) : ink} fontSize={body.fontSize} fontWeight="700" textLength={run.width} lengthAdjust="spacingAndGlyphs">{run.text}</text></g>)}</g>)}
            </g>}
          </g>;
        })}
      </g>
    </svg>
  </div>;
}
function ConveyorFlow({params, playToken}: EffectProps<ImportedParams>) {return <ConveyorFrame params={params} time={useImportedTime(params, playToken)}/>;}
export const conveyorFlowDef: EffectDef<ImportedParams> = {
  id: "miniature-conveyor-flow", name: "传送带齿轮与指令联动", description: "微缩流程 · 可增减步骤与上方指令卡 · 镜头推进、齿轮与皮带联动", selfPosition: true, tags: ['3D 浮屏', '逐条落位', '取景重构'],
  defaults: {
    title: '把目标拆成可执行步骤', eyebrow: 'WORKFLOW / STEP BY STEP', showTitle: true,
    steps: '明确目标|设定范围|target||icon|整理目标、输入与约束。重点是让所有步骤使用一致信息。|一致信息|0|8.4\n拆分任务|逐项推进|layers||icon|把工作拆成可检查的步骤，每一项都写清输入与输出。|输入,输出|3.5|8.75\n完成交付|统一检查|check||icon|核对结果，再按约定格式整理和交付。|约定格式|5.4|9.1',
    showNumbers: true, showFutureSteps: true, futureOpacity: .42, showCommands: true, commandTitle: '阶段指令', commandEyebrow: 'PROMPT TEMPLATE',
    cameraMode: 'sequence', focusAt: 2.4, restoreAt: 7.5, cameraDuration: .8, focusZoom: 1.16, cameraX: 0, cameraZoom: 1,
    stepGap: 570, cardWidth: 310, cardHeight: 140, stepY: 430, beltY: 650, stepTitleSize: 29, stepSubtitleSize: 23,
    commandY: 135, commandWidth: 450, commandHeight: 235, commandFontSize: 23, commandTitleSize: 24, commandTilt: -1.2,
    missingGear: false, haltOnMissing: false, missingLabel: '缺少部件', rotationSpeed: 32,
    backgroundColor: '#eee8da', floorColor: '#dcd3c0', showBackdrop: true,
    paperColor: '#f4efe3', paperEdgeColor: '#d4cbb7', textColor: '#242a30', mutedColor: '#7d7a70', goldColor: '#c6a04c', gearEdgeColor: '#937331', iconColor: '#f4efe3',
    panelColor: '#243142', beltColor: '#28394b', beltStripeColor: '#596778', legColor: '#9b978b', missingColor: '#ddd7c8', highlightColor: '#d7b460', highlightTextColor: '#252d33', shadowColor: '#17202a', shadowOpacity: .19,
    fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif', titleSize: 43, eyebrowSize: 18, enterDuration: .55, stepEnterDuration: .45, commandEnterDuration: .5,
    duration: 12, localScale: 1, offsetX: 0, offsetY: 0,
  },
  controls: [
    {key: "steps", label: "步骤、截图与联动指令（可增减重排）", type: "textarea", rows: 5,
      help: '每行：标题|副标题|图标|图片|图片用法|指令文本|强调词|进入秒|指令出现秒\n图标可自动或手选；图片用法 icon 替换图标，card 替换整张步骤牌。图片里的字不会自动变成可编辑文字。\n强调词可用中英文逗号分隔；指令中输入\\n可主动换行。所有时间相对本卡起点。进入秒按列表顺序推进，早于前项按前项处理。显示未来步骤时，会先压暗显示，讲到时变亮；关闭后按进入秒出现。\n添加较多步骤时请使用跟随镜头并调整时间，宽镜头会缩小以展示全景。清空列表会隐藏步骤及指令，但保留传送带。',
      rowEditor: {itemLabel: '步骤', defaultRow: ['新步骤', '步骤说明', 'auto', '', 'icon', '在这里填写指令内容。', '', '2', '8.5'], fields: [
        {label: "步骤标题", type: 'text'}, {label: "副标题", type: 'text'}, {label: "图标", type: 'select', options: [...ICON_NAMES.map(value => ({label: value, value})), {label: '无图标', value: 'none'}]},
        {label: "替换图片或截图", type: 'media', accept: 'image/*'}, {label: "图片用法", type: 'select', options: [{label: '替换图标', value: 'icon'}, {label: '替换整张步骤牌', value: 'card'}]},
        {label: "上方指令", type: 'text'}, {label: "强调词（逗号分隔）", type: 'text'}, {label: "进入／讲解秒", type: 'number'}, {label: "指令出现秒", type: 'number'},
      ]}},
    {key: "showTitle", label: "显示场景标题", type: 'toggle'}, {key: "title", label: "场景标题", type: 'text'}, {key: "eyebrow", label: "英文眉题", type: 'text'},
    {key: "showNumbers", label: "步骤自动编号", type: 'toggle'}, {key: "showFutureSteps", label: "先压暗显示未来步骤", type: 'toggle'},
    {key: "showCommands", label: "显示上方指令卡", type: 'toggle'}, {key: "commandTitle", label: "指令卡标题", type: 'text'}, {key: "commandEyebrow", label: "指令卡英文标签", type: 'text'},
    {key: "cameraMode", label: "镜头方式", type: 'select', options: [{label: '推进跟随后拉回全景', value: 'sequence'}, {label: '始终全景', value: 'wide'}, {label: '持续跟随当前步骤', value: 'follow'}, {label: '手动位置与大小', value: 'manual'}]},
    {key: "missingGear", label: "显示缺齿轮状态", type: 'toggle'}, {key: "haltOnMissing", label: "缺齿轮时停止皮带和齿轮", type: 'toggle'}, {key: "missingLabel", label: "缺齿轮说明", type: 'text'},
    {key: "showBackdrop", label: "显示场景背景（关闭即透明）", type: 'toggle'}, {key: "fontFamily", label: "文字字体", type: 'text'},
    {key: "focusAt", label: "镜头开始聚焦秒", type: "range", min: 0, max: 120, step: .1},
    {key: "restoreAt", label: "镜头拉回全景秒", type: "range", min: 0, max: 120, step: .1},
    {key: "cameraDuration", label: "镜头转位时长", type: "range", min: .05, max: 4, step: .05},
    {key: "focusZoom", label: "聚焦镜头大小", type: "range", min: .4, max: 2, step: .01},
    {key: "cameraX", label: "手动镜头水平中心偏移", type: "range", min: -6000, max: 6000, step: 10},
    {key: "cameraZoom", label: "手动镜头大小", type: "range", min: .1, max: 2, step: .01},
    {key: "rotationSpeed", label: "齿轮每秒旋转角度", type: "range", min: -180, max: 180, step: 1},
    {key: "futureOpacity", label: "未来步骤可见度", type: "range", min: .1, max: 1, step: .05},
    {key: "stepGap", label: "步骤中心间距", type: "range", min: 180, max: 1000, step: 10},
    {key: "cardWidth", label: "步骤牌宽度", type: "range", min: 150, max: 600, step: 10},
    {key: "cardHeight", label: "步骤牌高度", type: "range", min: 80, max: 260, step: 5},
    {key: "stepY", label: "步骤牌顶部", type: "range", min: 300, max: 700, step: 5},
    {key: "beltY", label: "传送带高度", type: "range", min: 450, max: 800, step: 5},
    {key: "stepTitleSize", label: "步骤标题字号", type: "range", min: 10, max: 80, step: 1},
    {key: "stepSubtitleSize", label: "步骤副标题字号", type: "range", min: 10, max: 50, step: 1},
    {key: "commandY", label: "指令卡顶部", type: "range", min: 40, max: 400, step: 5},
    {key: "commandWidth", label: "指令卡宽度", type: "range", min: 240, max: 750, step: 10},
    {key: "commandHeight", label: "指令卡高度", type: "range", min: 150, max: 430, step: 5},
    {key: "commandFontSize", label: "指令正文字号", type: "range", min: 10, max: 50, step: 1},
    {key: "commandTitleSize", label: "指令标题字号", type: "range", min: 14, max: 50, step: 1},
    {key: "commandTilt", label: "指令卡倾角", type: "range", min: -8, max: 8, step: .2},
    {key: "titleSize", label: "场景标题字号", type: "range", min: 18, max: 90, step: 1},
    {key: "eyebrowSize", label: "眉题字号", type: "range", min: 10, max: 40, step: 1},
    {key: "enterDuration", label: "整场入场时长", type: "range", min: .05, max: 3, step: .05},
    {key: "stepEnterDuration", label: "步骤入场时长", type: "range", min: .05, max: 3, step: .05},
    {key: "commandEnterDuration", label: "指令卡入场时长", type: "range", min: .05, max: 3, step: .05},
    {key: "localScale", label: "整体大小", type: "range", min: .25, max: 1.5, step: .05},
    {key: "offsetX", label: "整体水平微调", type: "range", min: -960, max: 960, step: 1},
    {key: "offsetY", label: "整体垂直微调", type: "range", min: -540, max: 540, step: 1},
    {key: "shadowOpacity", label: "阴影深浅", type: "range", min: 0, max: .6, step: .02},
    {key: "backgroundColor", label: "背景上方颜色", type: "color"},
    {key: "floorColor", label: "背景下方颜色", type: "color"},
    {key: "paperColor", label: "步骤和指令纸色", type: "color"},
    {key: "paperEdgeColor", label: "纸张边缘与分隔线", type: "color"},
    {key: "textColor", label: "标题与正文颜色", type: "color"},
    {key: "mutedColor", label: "副题与英文颜色", type: "color"},
    {key: "goldColor", label: "齿轮滑轮和图标底色", type: "color"},
    {key: "gearEdgeColor", label: "齿轮暗边与孔位", type: "color"},
    {key: "iconColor", label: "步骤图标颜色", type: "color"},
    {key: "panelColor", label: "齿轮箱底色", type: "color"},
    {key: "beltColor", label: "皮带与刻槽颜色", type: "color"},
    {key: "beltStripeColor", label: "皮带上表面颜色", type: "color"},
    {key: "legColor", label: "支架颜色", type: "color"},
    {key: "missingColor", label: "缺齿轮标记颜色", type: "color"},
    {key: "highlightColor", label: "指令强调底色", type: "color"},
    {key: "highlightTextColor", label: "指令强调文字色", type: "color"},
    {key: "shadowColor", label: "阴影颜色", type: "color"},
  ] as Control[],
  capability: {visualFamily: 'miniature-conveyor', description: '可增减步骤的微缩传送带流程，联动上方可编辑指令卡；纸牌、滚动皮带、旋转金色齿轮、缺齿轮状态与镜头推进横移均可按局部时间复用。', relations: ['process', 'enumeration'], contentKeys: ['steps', 'title', 'eyebrow', 'commandTitle', 'missingLabel'], timingKeys: ['steps', 'focusAt', 'restoreAt', 'cameraDuration', 'enterDuration', 'commandEnterDuration'], limits: ['指令与步骤均为演示，不会实际执行指令。替换截图只改变图片外观，不能修改图片内部文字。', '步骤无固定三项上限；较多步骤请用持续跟随镜头并重新安排时点。所有时间相对卡片起点。', '齿轮是可改色矢量示意，不是任意可编辑三维机械模型。背景可关闭为透明；不内置原作者人物、字幕或软件素材。']},
  Component: ConveyorFlow,
};
