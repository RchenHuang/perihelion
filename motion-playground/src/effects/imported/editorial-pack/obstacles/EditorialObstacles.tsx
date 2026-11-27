import type {CSSProperties} from 'react';
import type {EffectDef, EffectProps} from '../../../types';
import {importedStyle, numberParam as n, stringParam as s, useImportedTime, type ImportedParams} from '../../runtime';
import {ease, obstacleItems, obstacleLayout, obstacleState} from './model';

const shapes: Record<string, string[]> = {
  sprout: ['M0 120V-18', 'M0 30C-52 30-94 3-94-48C-48-48 0-20 0 30', 'M0 2C51 2 92-31 92-82C43-82 0-51 0 2', 'M-44 120H44'],
  idea: ['M-27 65C-27 34-67 7-67-35A67 67 0 1 1 67-35C67 7 27 34 27 65Z', 'M-27 88H27 M-20 108H20', 'M-19 65V3L0 20L19 3V65'],
  check: ['M-75 5L-22 59L86-65'],
  target: ['M85 0A85 85 0 1 1-85 0A85 85 0 1 1 85 0', 'M49 0A49 49 0 1 1-49 0A49 49 0 1 1 49 0', 'M12 0A12 12 0 1 1-12 0A12 12 0 1 1 12 0'],
};

export function EditorialObstacles({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...editorialObstaclesDef.defaults, ...params}, time = useImportedTime(p, playToken);
  const items = obstacleItems(p.items), layout = obstacleLayout(items.length, n(p.width, 1500, 240, 1800), n(p.cardWidth, 210, 30, 500), n(p.cardGap, 170, 0, 400));
  const revealAt = n(p.revealAt, 4.8, 0), releaseAt = n(p.releaseAt, 5.7, 0);
  const state = obstacleState(time, revealAt, releaseAt, n(p.drawDuration, 1.4, .01), n(p.releaseDuration, 1, .01));
  const enter = ease(time / n(p.enterDuration, .45, .01));
  const changed = Boolean(p.nextTitle || p.nextEmphasis) && time >= n(p.changeAt, 3.8, 0);
  const title = s(changed ? p.nextTitle : p.title), emphasis = s(changed ? p.nextEmphasis : p.emphasis);
  const align = changed && p.centerSecondTitle !== false ? 'middle' : p.titleAlign === 'center' ? 'middle' : 'start';
  const titleX = align === 'middle' ? 960 : n(p.titleX, 110, 0, 1800);
  const titleY = n(p.titleY, 120, 0, 700), titleSize = n(p.titleSize, 40, 16, 100);
  const src = s(p.subjectSrc), paths = shapes[s(p.subject, 'sprout')] ?? shapes.sprout;
  const style: CSSProperties = {...importedStyle(p), color: s(p.textColor), fontFamily: 'var(--hud-font, "PingFang SC", sans-serif)'};
  return <div className="hud editorial-obstacles" style={style}>
    {src && <img data-motion-image src={src} alt="" style={{position: 'absolute', width: 1, height: 1, opacity: 0}} />}
    <svg width="1920" height="1080" viewBox="0 0 1920 1080" fill="none" style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
      <g opacity={enter} transform={`translate(0 ${(1 - enter) * 12})`}>
        {Boolean(p.eyebrow) && <text x={titleX} y={titleY - 38} fill={s(p.eyebrowColor)} textAnchor={align} fontFamily="ui-monospace, monospace" fontSize={14} fontWeight={700} letterSpacing={3}>{s(p.eyebrow)}</text>}
        <text x={titleX} y={titleY} fill={s(p.textColor)} textAnchor={align} fontSize={titleSize} fontWeight={850}>{title}</text>
        <text x={titleX} y={titleY + titleSize * 1.28} fill={s(changed ? p.secondAccent : p.accent)} textAnchor={align} fontSize={titleSize} fontWeight={850}>{emphasis}</text>
      </g>
      {items.map((item, index) => {
        const progress = ease((time - item.at) / n(p.enterDuration, .45, .01));
        const x = 960 - layout.total / 2 + index * (layout.cardWidth + layout.gap);
        const y = n(p.cardY, 300) + (1 - progress) * 24 + state.release * n(p.releaseDistance, 110);
        const tilt = items.length > 1 ? (index - (items.length - 1) / 2) * 9 * state.release : 12 * state.release;
        const fontSize = Math.min(n(p.itemSize, 30, 12, 60), layout.cardWidth / Math.max(1, Array.from(item.title).length) * .85);
        return <g key={index} data-obstacle-item={index + 1} opacity={progress * (1 - state.release)} transform={`translate(${x + layout.cardWidth / 2} ${y + n(p.cardHeight, 360) / 2}) rotate(${tilt})`}>
          <rect x={-layout.cardWidth / 2} y={-n(p.cardHeight, 360) / 2} width={layout.cardWidth} height={n(p.cardHeight, 360)} rx={n(p.radius, 14)} stroke={s(p.outlineColor)} strokeWidth={n(p.strokeWidth, 2, .5, 8)} fill={s(p.panelColor)} fillOpacity={n(p.panelOpacity, .12, 0, 1)} />
          <text textAnchor="middle" dominantBaseline="central" fill={s(p.textColor)} fontSize={fontSize} fontWeight={750}>{item.title}</text>
        </g>;
      })}
      <g data-obstacle-subject data-progress={state.subject.toFixed(4)} transform={`translate(960 ${n(p.subjectY, 785)}) scale(${n(p.subjectScale, 1)})`} opacity={src ? state.subject : 1}>
        {src ? <image href={src} x="-130" y="-130" width="260" height="260" preserveAspectRatio="xMidYMid meet" /> : paths.map((path, index) => {
          const progress = ease((time - revealAt - index * .16) / n(p.drawDuration, 1.4, .01));
          return <path key={index} d={path} stroke={s(p.subjectColor)} strokeWidth={n(p.subjectStroke, 4, 1, 12)} strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} opacity={progress > 0 ? 1 : 0} />;
        })}
      </g>
    </svg>
  </div>;
}

export const editorialObstaclesDef: EffectDef<ImportedParams> = {
  id: "editorial-obstacles", name: "障碍退开与主体显现", description: "青紫叙事 · 多项限制退开 · 中心图形描画显现", selfPosition: true,
  defaults: {
    eyebrow: 'IDEAS / BEYOND LIMITS', title: '创意与想象力', emphasis: '让想法被看见', nextTitle: '给新的想法', nextEmphasis: '留出成长空间',
    items: '约束一|0\n约束二|.4\n约束三|.8', subject: 'sprout', subjectSrc: '',
    textColor: '#f4f4f5', accent: '#62e6f3', secondAccent: '#9d79f2', eyebrowColor: '#9d79f2', outlineColor: '#9d79f2', panelColor: '#15151d', panelOpacity: .12, subjectColor: '#4de3b1',
    titleAlign: 'left', centerSecondTitle: true, titleX: 110, titleY: 120, titleSize: 40, itemSize: 30,
    width: 1500, cardWidth: 210, cardHeight: 360, cardGap: 170, cardY: 300, radius: 14, strokeWidth: 2,
    subjectY: 785, subjectScale: 1, subjectStroke: 4, changeAt: 3.8, revealAt: 4.8, releaseAt: 5.7,
    drawDuration: 1.1, releaseDuration: 1, releaseDistance: 110, enterDuration: .45, duration: 9, offsetX: 0, offsetY: 0,
  },
  controls: [
    {key: "eyebrow", label: "英文眉题（留空隐藏）", type: "text"},
    {key: "title", label: "首段白色标题", type: "text"},
    {key: "emphasis", label: "首段强调标题", type: "text"},
    {key: "nextTitle", label: "后段白色标题（可留空）", type: "text"},
    {key: "nextEmphasis", label: "后段强调标题（可留空）", type: "text"},
    {key: "items", label: "障碍卡片（可增减）", type: "textarea", rows: 4,
      help: "每行：文字|出现秒。时间相对卡片起点；列表可增删和上下移动。全部删除后只显示中心主体。",
      rowEditor: {itemLabel: '障碍卡片', defaultRow: ['新条目', '.4'], fields: [{label: "卡片文字", type: 'text'}, {label: "出现秒", type: 'number'}]}},
    {key: "subject", label: "中心图形", type: "select", options: [{label: "幼苗", value: 'sprout'}, {label: "灯泡", value: 'idea'}, {label: "打勾", value: 'check'}, {label: "目标", value: 'target'}]},
    {key: "subjectSrc", label: "替换中心图片", type: "media", accept: "image/*", noun: "中心图片", help: "留空使用内置线条图形；上传图片使用淡入显现，图片本身不会被自动描边或改色。"},
    {key: "changeAt", label: "切换后段标题秒", type: "range", min: 0, max: 60, step: .1, unit: "s"},
    {key: "revealAt", label: "中心图形出现秒", type: "range", min: 0, max: 60, step: .1, unit: "s"},
    {key: "releaseAt", label: "障碍退开秒", type: "range", min: 0, max: 60, step: .1, unit: "s"},
    {key: "drawDuration", label: "中心图形描画时长", type: "range", min: .1, max: 5, step: .1, unit: "s"},
    {key: "releaseDuration", label: "障碍退开时长", type: "range", min: .1, max: 5, step: .1, unit: "s"},
    {key: "enterDuration", label: "卡片入场时长", type: "range", min: .1, max: 5, step: .1, unit: "s"},
    {key: "textColor", label: "主文字颜色", type: "color"},
    {key: "accent", label: "首段强调色", type: "color"},
    {key: "secondAccent", label: "后段强调色", type: "color"},
    {key: "eyebrowColor", label: "眉题颜色", type: "color"},
    {key: "outlineColor", label: "障碍边框颜色", type: "color"},
    {key: "panelColor", label: "障碍填充颜色", type: "color"},
    {key: "panelOpacity", label: "障碍填充透明度", type: "range", min: 0, max: 1, step: .05},
    {key: "subjectColor", label: "中心线条颜色", type: "color"},
    {key: "titleAlign", label: "首段标题对齐", type: "select", options: [{label: "左对齐", value: 'left'}, {label: "居中", value: 'center'}]},
    {key: "centerSecondTitle", label: "后段标题居中", type: "toggle"},
    {key: "titleSize", label: "标题字号", type: "range", min: 16, max: 100, step: 1, unit: "px"},
    {key: "itemSize", label: "障碍卡片字号", type: "range", min: 12, max: 60, step: 1, unit: "px"},
    {key: "width", label: "总宽度", type: "range", min: 240, max: 1800, step: 10, unit: "px"},
    {key: "cardWidth", label: "单张卡片最大宽度", type: "range", min: 30, max: 500, step: 10, unit: "px"},
    {key: "cardHeight", label: "障碍卡片高度", type: "range", min: 80, max: 600, step: 10, unit: "px"},
    {key: "cardGap", label: "障碍间距", type: "range", min: 0, max: 400, step: 10, unit: "px"},
    {key: "cardY", label: "障碍顶部", type: "range", min: 150, max: 650, step: 1, unit: "px"},
    {key: "subjectY", label: "中心图形高度", type: "range", min: 300, max: 950, step: 1, unit: "px"},
    {key: "subjectScale", label: "中心图形大小", type: "range", min: .3, max: 2, step: .05, unit: "×"},
    {key: "offsetX", label: "水平微调", type: "range", min: -960, max: 960, step: 1, unit: "px"},
    {key: "offsetY", label: "垂直微调", type: "range", min: -540, max: 540, step: 1, unit: "px"},
  ],
  capability: {visualFamily: 'obstacle-release', description: "多张限制卡片先出现，随后中心主体描画显现、限制卡片倾斜退开。可替换条目和中心图形，构成语义比喻。", relations: ['enumeration', 'contrast', 'conclusion'], contentKeys: ['title', 'emphasis', 'nextTitle', 'nextEmphasis', 'items', 'subject', 'subjectSrc'], timingKeys: ['changeAt', 'revealAt', 'releaseAt', 'drawDuration', 'releaseDuration', 'enterDuration'], limits: ['内置线条支持描画；替换图片仅淡入，不自动生成可描边路径。', '原片幼苗的隐喻需按本期文意选择，不是所有障碍解决都适用幼苗。全部时间是卡片局部秒。']},
  Component: EditorialObstacles,
};
