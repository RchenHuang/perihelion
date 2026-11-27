import type {Control, EffectDef, EffectProps} from '../../../types';
import {numberParam as n, stringParam as s, useImportedTime, type ImportedParams} from '../../runtime';
import {cardLayout, fontFit, metricFocus, metricTransform, parseMetricRows, phase} from './model';
import {appearanceControls, appearanceDefaults, iconOptions, layoutControls, layoutDefaults, MiniIcon, NarrativeMedia, NarrativeRoot, Palette, panelStyle} from './shared';

export function MiniatureMetricCards({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...miniatureMetricCardsDef.defaults, ...params}, time = useImportedTime(p, playToken), rows = parseMetricRows(p.cards), c = Palette(p);
  const rects = cardLayout(rows.length, {x: n(p.x, 140), y: n(p.y, 410), width: n(p.width, 1640), height: n(p.cardHeight, 280), gap: n(p.gap, 30), columns: n(p.columns, 0), minWidth: 330});
  const focus = metricFocus(rows, time, p.focusEvents), dim = phase(time, n(p.dimOthersAt, 999), .3);
  return <NarrativeRoot params={p}>{rows.map((row, i) => {
    const rect = rects[i], scale = Math.min(rect.width / 390, rect.height / 280), reveal = phase(time, row.reveal, n(p.revealDuration, .3));
    const state = metricTransform(row, rect, time, i, rows.length, {sourceX: n(p.sourceX, 970), sourceY: n(p.sourceY, 500), sourceScale: n(p.sourceScale, .04), flyDuration: n(p.flyDuration, .65), spreadAt: n(p.spreadAt, .6), spreadDuration: n(p.spreadDuration, .6), stairX: n(p.stairX, 240), stairY: n(p.stairY, 34), centerX: n(p.centerX, 960), centerY: n(p.centerY, 530)});
    const active = focus === i, opacity = state.opacity * (active ? 1 : 1 - dim * (1 - n(p.dimOpacity, .35)));
    return <div key={i} data-metric-card={i + 1} data-metric-focus={active} data-metric-revealed={reveal >= 1} style={{...panelStyle(p), left: state.x, top: state.y, width: rect.width, height: rect.height, opacity, transform: `scale(${state.scale * (active ? n(p.focusScale, 1.015) : 1)})`, transformOrigin: 'center', zIndex: active ? rows.length + 2 : i + 1, overflow: 'visible', outline: active ? `${n(p.focusStroke, 2)}px solid ${c.accent}` : 'none', outlineOffset: n(p.focusGap, 7)}}>
      <div style={{position: 'absolute', inset: 0, borderRadius: n(p.radius, 14), overflow: 'hidden'}}>{row.src ? <NarrativeMedia src={row.src} time={time} at={row.enter} clip={row.clip} rate={row.rate} params={p}/> : <div style={{position: 'absolute', inset: 0, padding: 24 * scale, boxSizing: 'border-box'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 9 * scale, color: c.textColor, fontWeight: 850, fontSize: fontFit(row.title, rect.width - 80 * scale, 45 * scale, 29 * scale)}}><span style={{display: 'inline-grid', placeItems: 'center', flexShrink: 0, width: 34 * scale, height: 34 * scale, background: c.accent, color: c.panelColor, borderRadius: '50%', fontSize: 24 * scale}}>{i + 1}</span><span style={{overflowWrap: 'anywhere'}}>{row.title}</span></div>
        <div style={{position: 'absolute', left: 42 * scale, top: 110 * scale}}><MiniIcon name={row.icon} color={c.textColor} size={68 * scale}/></div>
        {row.value !== '' && <div style={{position: 'absolute', right: 24 * scale, top: 103 * scale, width: rect.width - 155 * scale, height: 100 * scale, textAlign: 'right', fontWeight: 900, lineHeight: 1.1}}>
          <div style={{position: 'absolute', inset: 0, opacity: 1 - reveal, color: c.mutedColor, fontSize: 90 * scale}}>{s(p.placeholder, '?')}</div>
          <div style={{position: 'absolute', inset: 0, opacity: reveal, color: c.accent, transform: `translateY(${(1 - reveal) * 12 * scale}px)`, fontSize: fontFit(row.value + row.unit, rect.width - 155 * scale, 98 * scale, n(p.valueSize, 90) * scale), overflowWrap: 'anywhere'}}>{row.value}<span style={{fontSize: '.36em', marginLeft: 5 * scale}}>{row.unit}</span></div>
        </div>}
        <div style={{position: 'absolute', bottom: 23 * scale, left: 24 * scale, right: 24 * scale, color: c.textColor, opacity: .78, fontSize: fontFit(row.note, rect.width - 48 * scale, 45 * scale, 20 * scale), fontWeight: 650, lineHeight: 1.35, overflowWrap: 'anywhere'}}>{row.note}</div>
      </div>}</div>
    </div>;
  })}</NarrativeRoot>;
}

export const miniatureMetricCardsDef: EffectDef<ImportedParams> = {
  id: "miniature-metric-cards", name: "编号卡飞出与数据揭示", description: "来源点飞出 · 阶梯展开横排 · 问号变数值文字 · 金边聚焦", selfPosition: true, tags: ['聚散飞行', '逐条落位', '扫过点亮'],
  defaults: {
    ...appearanceDefaults, ...layoutDefaults, cardHeight: 280,
    cards: '资料|table|1|份|整理当前资料|0|1.5|1.5||||0|1\n方案|box|3|项|列出可选方向|.14|3|3||||0|1\n样例|image|8|张|对应每一个要点|.28|4.5|4.5||||0|1\n结论|file|完成||总结下一步|.42|6|6||||0|1',
    placeholder: '?', focusEvents: '', revealDuration: .3, valueSize: 90,
    sourceX: 970, sourceY: 500, sourceScale: .04, flyDuration: .65, spreadAt: .6, spreadDuration: .6, stairX: 240, stairY: 34, centerX: 960, centerY: 530,
    focusScale: 1.015, focusStroke: 2, focusGap: 7, dimOthersAt: 999, dimOpacity: .35, duration: 9,
  },
  controls: [
    {key: "cards", label: "编号卡片（可增减排序）", type: 'textarea', rows: 5, help: "每行：标题|图标|数字或短字|单位|脚注|入场秒|揭示秒|聚焦秒|来源X|来源Y|整图/录屏|视频起播|视频倍速\n所有时间相对本卡起点。数字可填任意短字，留空主数字可只显示图标和脚注。\n上传整图/录屏后原生文字隐藏，聚焦框仍保留；清空素材恢复可编辑排版。来源点留空使用统一值。", rowEditor: {itemLabel: "编号卡", defaultRow: ['新项', 'file', '1', '项', '简短说明', '.14', '2', '2', '', '', '', '0', '1'], fields: [
      {label: "标题", type: 'text'}, {label: "图标", type: 'select', options: iconOptions}, {label: "数字或短字", type: 'text'}, {label: "单位", type: 'text'}, {label: "脚注", type: 'text'}, {label: "入场秒", type: 'number'}, {label: "揭示秒", type: 'number'}, {label: "聚焦秒", type: 'number'}, {label: "来源X", type: 'number', min: -1920, step: 1}, {label: "来源Y", type: 'number', min: -1080, step: 1}, {label: "整图或录屏替换", type: 'media', accept: 'image/*,video/*'}, {label: "视频起播秒", type: 'number'}, {label: "视频倍速", type: 'number', min: .05},
    ]}},
    {key: "focusEvents", label: "追加焦点时间表（可回到任意卡）", type: 'textarea', help: '每行：局部秒|卡序号（从1开始）。与各卡聚焦秒合并；同秒此表优先。', rowEditor: {itemLabel: "焦点", defaultRow: ['2', '1'], fields: [{label: "切换秒", type: 'number'}, {label: "卡序号", type: 'number', min: 1, step: 1}]}},
    {key: "placeholder", label: "揭示前占位符号", type: 'text'}, ...layoutControls,
    {key: "flyDuration", label: "来源点飞出时长", type: 'range', min: .05, max: 3, step: .05}, {key: "spreadAt", label: "展开为横排秒", type: 'range', min: 0, max: 60, step: .05}, {key: "spreadDuration", label: "阶梯展开时长", type: 'range', min: .05, max: 3, step: .05}, {key: "sourceScale", label: "来源缩略卡比例", type: 'range', min: .01, max: 1, step: .01}, {key: "sourceX", label: "统一来源X", type: 'range', min: -1000, max: 2900, step: 1}, {key: "sourceY", label: "统一来源Y", type: 'range', min: -500, max: 1600, step: 1}, {key: "stairX", label: "阶梯水平错开", type: 'range', min: 30, max: 500, step: 1}, {key: "stairY", label: "阶梯垂直错开", type: 'range', min: -150, max: 150, step: 1}, {key: "centerX", label: "阶梯中心X", type: 'range', min: 0, max: 1920, step: 1}, {key: "centerY", label: "阶梯中心Y", type: 'range', min: 0, max: 1080, step: 1},
    {key: "revealDuration", label: "数字或文字揭示时长", type: 'range', min: .05, max: 2, step: .05}, {key: "valueSize", label: "主数字基准字号", type: 'range', min: 30, max: 140, step: 1}, {key: "focusScale", label: "聚焦卡放大比例", type: 'range', min: 1, max: 1.15, step: .005}, {key: "focusStroke", label: "金边粗细", type: 'range', min: 0, max: 8, step: .5}, {key: "focusGap", label: "金边与卡片距离", type: 'range', min: 0, max: 16, step: 1}, {key: "dimOthersAt", label: "非焦点卡开始压暗秒", type: 'range', min: 0, max: 999, step: .1}, {key: "dimOpacity", label: "非焦点卡保留亮度", type: 'range', min: 0, max: 1, step: .05},
    ...appearanceControls,
  ] as Control[],
  capability: {visualFamily: 'miniature-metric-cards', relations: ['enumeration', 'metric', 'process'], description: '可增减的编号卡从来源点飞至阶梯队列，再展开横排；主数字或短文字从占位符中揭示，金边跟随讲述切换，可多次聚焦同一卡。', contentKeys: ['cards', 'placeholder'], timingKeys: ['cards', 'focusEvents', 'spreadAt', 'spreadDuration', 'flyDuration', 'dimOthersAt'], itemListKey: 'cards', limits: ['主数据仅作用户填写内容的揭示，不测量或推导真实指标。每项整图替换后图中文字不再单独可改。详情板与本卡独立，组合时锚点布局和焦点时刻需对应。']},
  Component: MiniatureMetricCards,
};
