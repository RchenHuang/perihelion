import type {Control, EffectDef, EffectProps} from '../../../types';
import {numberParam as n, useImportedTime, type ImportedParams} from '../../runtime';
import {cardLayout, fontFit, parseStoryRows, phase, storyTransform} from './model';
import {appearanceControls, appearanceDefaults, iconOptions, layoutControls, layoutDefaults, MiniIcon, NarrativeMedia, NarrativeRoot, Palette, panelStyle} from './shared';

export function MiniatureStoryCards({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...miniatureStoryCardsDef.defaults, ...params}, time = useImportedTime(p, playToken), rows = parseStoryRows(p.cards), c = Palette(p);
  const rects = cardLayout(rows.length, {x: n(p.x, 140), y: n(p.y, 410), width: n(p.width, 1640), height: n(p.cardHeight, 240), gap: n(p.gap, 30), columns: n(p.columns, 0), minWidth: 440});
  return <NarrativeRoot params={p}>{rows.map((row, i) => {
    const rect = rects[i], scale = Math.min(rect.width / 540, rect.height / 240);
    const state = storyTransform(row, rect, time, {sourceX: n(p.sourceX, 960), sourceY: n(p.sourceY, 540), enterDuration: n(p.enterDuration, .4), exitDuration: n(p.exitDuration, .55), sourceScale: n(p.sourceScale, .06), enterRise: n(p.enterRise, 24), exitAt: n(p.exitAt, 8), exitStagger: n(p.exitStagger, .08)}, i);
    const first = phase(time, row.times[0] ?? row.enter, n(p.highlightDuration, .25));
    const iconProgress = phase(time, row.times.at(-1) ?? row.enter, n(p.gridDuration, .8));
    const fontSize = fontFit(row.lines.join(''), rect.width - (row.icon === 'none' ? 54 : 168) * scale, rect.height - 90 * scale, n(p.fontSize, 28) * scale);
    return <div key={i} data-story-card={i + 1} data-story-lit={row.times.filter(at => phase(time, at, n(p.highlightDuration, .25)) > .75).length} style={{...panelStyle(p), left: state.x, top: state.y, width: rect.width, height: rect.height, transform: `scale(${state.scale})`, transformOrigin: 'center', opacity: state.opacity, zIndex: i + 1}}>
      {row.src ? <NarrativeMedia src={row.src} time={time} at={row.enter} clip={row.clip} rate={row.rate} params={p}/> : <div style={{position: 'absolute', inset: 0, padding: 26 * scale, boxSizing: 'border-box'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 12 * scale, marginBottom: 17 * scale}}>
          <span style={{display: 'inline-block', padding: `${4 * scale}px ${12 * scale}px`, borderRadius: 99, fontWeight: 800, fontSize: 24 * scale, color: `color-mix(in srgb, ${c.mutedColor} ${(1 - first) * 100}%, ${c.panelColor})`, background: `color-mix(in srgb, ${c.accent} ${first * 100}%, ${c.mutedColor}30)`}}>{row.label}</span>
          <span style={{fontFamily: 'Menlo, Monaco, monospace', letterSpacing: 2 * scale, color: c.mutedColor, fontSize: 13 * scale, fontWeight: 700, overflowWrap: 'anywhere'}}>{row.en}</span>
        </div>
        <div style={{width: row.icon === 'none' ? '100%' : rect.width - 155 * scale, fontSize, fontWeight: 800, lineHeight: 1.55, overflowWrap: 'anywhere'}}>{row.lines.map((line, j) => {const lit = phase(time, row.times[j], n(p.highlightDuration, .25));return <div key={j} style={{color: `color-mix(in srgb, ${c.textColor} ${lit * 100}%, ${c.mutedColor})`}}>{line}</div>;})}</div>
        {row.icon !== 'none' && <div style={{position: 'absolute', right: 25 * scale, bottom: 32 * scale, opacity: .3 + .7 * first}}><MiniIcon name={row.icon} color={c.accent} size={88 * scale} progress={iconProgress} cells={n(p.gridCells, 9, 1, 100)}/></div>}
      </div>}
    </div>;
  })}</NarrativeRoot>;
}

export const miniatureStoryCardsDef: EffectDef<ImportedParams> = {
  id: "miniature-story-cards", name: "叙事卡逐行点亮", description: "开始转折结束卡列 · 逐行激活与图标联动 · 依次缩回来源点", selfPosition: true,
  tags: ['逐条落位', '聚散飞行', '扫过点亮'],
  defaults: {
    ...appearanceDefaults, ...layoutDefaults,
    cards: '开始|BEGIN|提出问题/找到缺口|.5,1.2|gear|0|||||0|1\n转折|TURN|换个角度/尝试一个动作/给出新方案|2.2,3,3.8|none|.08|||||0|1\n结果|RESULT|让每一步都看得见|5.2|grid|.16|||||0|1',
    fontSize: 28, gridCells: 9, gridDuration: .8, highlightDuration: .25,
    enterDuration: .4, enterRise: 24, exitAt: 8, exitStagger: .08, exitDuration: .55, sourceScale: .06, sourceX: 960, sourceY: 540, duration: 9,
  },
  controls: [
    {key: "cards", label: "叙事卡片（可增减排序）", type: "textarea", rows: 5, help: "每行：徽章|英文|正文(/分行)|各行点亮秒(逗号分隔)|图标|入场秒|退场秒|来源X|来源Y|整图/录屏|视频起播|视频倍速\n全部为局部秒；退场留空跟随统一退场秒。来源留空用统一来源点。正文与点亮时间一一对应，缺的时间自动顺延。\n上传整图/录屏后整张卡显示素材，清空素材恢复可编辑原生排版。图片内部的文字不会自动改写。", rowEditor: {itemLabel: "叙事卡", defaultRow: ['新卡', 'NEXT', '要点一/要点二', '1,2', 'none', '.1', '', '', '', '', '0', '1'], fields: [
      {label: "中文徽章", type: 'text'}, {label: "英文小标", type: 'text'}, {label: "正文（/分行）", type: 'text'}, {label: "各行点亮秒（逗号分隔）", type: 'text'}, {label: "联动图标", type: 'select', options: iconOptions}, {label: "入场秒", type: 'number'}, {label: "退场秒（空用统一）", type: 'number'}, {label: "来源X（空用统一）", type: 'number', min: -1920, step: 1}, {label: "来源Y（空用统一）", type: 'number', min: -1080, step: 1}, {label: "整图或录屏替换", type: 'media', accept: 'image/*,video/*'}, {label: "视频起播秒", type: 'number'}, {label: "视频倍速", type: 'number', min: .05},
    ]}},
    ...layoutControls,
    {key: "fontSize", label: "正文基准字号", type: 'range', min: 12, max: 60, step: 1}, {key: "gridCells", label: "点亮网格数量", type: 'text'}, {key: "gridDuration", label: "网格点亮时长", type: 'range', min: .05, max: 5, step: .05}, {key: "highlightDuration", label: "单行点亮过渡", type: 'range', min: .05, max: 2, step: .05},
    {key: "enterDuration", label: "卡片入场时长", type: 'range', min: .05, max: 3, step: .05}, {key: "enterRise", label: "入场上移距离", type: 'range', min: -150, max: 150, step: 1}, {key: "exitAt", label: "统一开始回收秒", type: 'range', min: 0, max: 120, step: .1}, {key: "exitStagger", label: "逐卡回收错开", type: 'range', min: 0, max: 1, step: .02}, {key: "exitDuration", label: "缩小回收时长", type: 'range', min: .05, max: 3, step: .05}, {key: "sourceScale", label: "回到来源时比例", type: 'range', min: .01, max: 1, step: .01}, {key: "sourceX", label: "统一来源X", type: 'range', min: -1000, max: 2900, step: 1}, {key: "sourceY", label: "统一来源Y", type: 'range', min: -500, max: 1600, step: 1},
    ...appearanceControls,
  ] as Control[],
  capability: {visualFamily: 'miniature-narrative-cards', relations: ['process', 'enumeration'], description: '可增减的叙事卡横排或换行，多行短句按局部秒由灰点亮，图标联动，退场按各来源点依次缩小回收。', contentKeys: ['cards'], timingKeys: ['cards', 'exitAt', 'exitStagger', 'exitDuration', 'highlightDuration'], itemListKey: 'cards', limits: ['整图替换后图片内部文字不再由卡片字段控制；视频静音。卡片过多时自动换行缩小，需预览可读性。来源点坐标是1920×1080舞台坐标。']},
  Component: MiniatureStoryCards,
};
