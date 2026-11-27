import type {CSSProperties} from 'react';
import type {EffectDef, EffectProps} from '../../../types';
import {colorParam as color, importedStyle, numberParam as num, stringParam as str, useImportedTime, type ImportedParams} from '../../runtime';
import {titleFrame} from './model';

export function EditorialTitle({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...editorialTitleDef.defaults, ...params};
  const time = useImportedTime(p, playToken), compact = p.layout === 'compact';
  const entrance = titleFrame(time, num(p.enterAt, 0, 0), num(p.enterDuration, .25, 0), num(p.rise, 8, 0, 100));
  const ink = color(p.textColor, '#f5f5f6'), emphasis = color(p.emphasisColor, '#9d79f2');
  const align = p.align === 'center' || compact ? 'center' : 'left';
  const typography: CSSProperties = {margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'};
  return <div className="hud editorial-title" data-editorial-layout={compact ? 'compact' : 'statement'} style={importedStyle(p)}>
    <div style={{position: 'absolute', left: num(p.x, 1120), top: num(p.y, 300), width: num(p.width, 650, 100, 1800), textAlign: align, color: ink, opacity: entrance.opacity, transform: `translateY(${entrance.translateY}px)`, fontFamily: str(p.fontFamily, 'Inter, PingFang SC, Microsoft YaHei, sans-serif')}}>
      {str(p.eyebrow) && <p style={{...typography, color: color(p.eyebrowColor, '#9d79f2'), fontFamily: str(p.englishFontFamily, 'SFMono-Regular, Consolas, monospace'), fontSize: num(p.eyebrowSize, 20, 8, 100), fontWeight: 700, letterSpacing: num(p.eyebrowTracking, 5, 0, 30), lineHeight: 1.5, marginBottom: num(p.eyebrowGap, 28, 0, 150)}}>{str(p.eyebrow)}</p>}
      {str(p.line1) && <p style={{...typography, color: ink, fontSize: num(p.titleSize, 76, 12, 220), fontWeight: num(p.fontWeight, 900, 100, 900), lineHeight: num(p.lineHeight, 1.17, .8, 2), letterSpacing: num(p.titleTracking, 0, -10, 30)}}>{str(p.line1)}</p>}
      {str(p.line2) && <p style={{...typography, marginTop: num(p.lineGap, 2, 0, 80), color: emphasis, fontSize: num(p.emphasisSize, 76, 12, 220), fontWeight: num(p.fontWeight, 900, 100, 900), lineHeight: num(p.lineHeight, 1.17, .8, 2), letterSpacing: num(p.titleTracking, 0, -10, 30)}}>{str(p.line2)}</p>}
      {p.showRule !== false && <div data-editorial-rule style={{height: num(p.ruleHeight, 3, 1, 15), width: `${num(p.ruleWidth, 100, 5, 100)}%`, marginTop: num(p.ruleGap, 24, 0, 100), marginLeft: align === 'center' ? 'auto' : 0, marginRight: align === 'center' ? 'auto' : 0, background: `linear-gradient(90deg, ${color(p.ruleStartColor, '#9d79f2')} 0%, ${color(p.ruleEndColor, '#62e6f3')} 65%, transparent 100%)`}} />}
      {(str(p.metaAccent) || str(p.footnote)) && <div style={{display: 'flex', justifyContent: align === 'center' ? 'center' : 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: num(p.metaGap, 14, 0, 100), marginTop: num(p.footnoteGap, 16, 0, 100), fontFamily: str(p.englishFontFamily, 'SFMono-Regular, Consolas, monospace'), fontSize: num(p.footnoteSize, 16, 8, 80), fontWeight: 700, letterSpacing: num(p.footnoteTracking, 3, 0, 20), lineHeight: 1.5}}>
        {str(p.metaAccent) && <span style={{color: color(p.metaAccentColor, '#62e6f3'), whiteSpace: 'pre-wrap'}}>{str(p.metaAccent)}</span>}
        {str(p.footnote) && <span style={{color: color(p.footnoteColor, '#a5a7b3'), whiteSpace: 'pre-wrap'}}>{str(p.footnote)}</span>}
      </div>}
    </div>
  </div>;
}

export const editorialTitleDef: EffectDef<ImportedParams> = {
  id: "editorial-title", name: "青紫编辑式标题", description: "录屏提取 · 紧凑眉题或双行大字 · 白青紫文字与细线", selfPosition: true,
  defaults: {layout: 'statement', align: 'left', eyebrow: 'KEY POINT / KEEP IT CLEAR', line1: '把重点', line2: '说得更清楚', metaAccent: '', footnote: '', showRule: true,
    x: 1120, y: 300, width: 650, titleSize: 76, emphasisSize: 76, titleTracking: 0, lineHeight: 1.17, lineGap: 2, fontWeight: 900,
    fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif', englishFontFamily: 'SFMono-Regular, Consolas, monospace', eyebrowSize: 20, eyebrowTracking: 5, eyebrowGap: 28,
    footnoteSize: 16, footnoteTracking: 3, footnoteGap: 16, metaGap: 14, ruleHeight: 3, ruleWidth: 100, ruleGap: 24,
    textColor: '#f5f5f6', emphasisColor: '#9d79f2', eyebrowColor: '#9d79f2', metaAccentColor: '#62e6f3', footnoteColor: '#a5a7b3', ruleStartColor: '#9d79f2', ruleEndColor: '#62e6f3',
    enterAt: 0, enterDuration: .25, rise: 8, offsetX: 0, offsetY: 0, localScale: 1, duration: 6},
  controls: [
    {key: "layout", label: "标题排版", type: 'select', options: [{label: "双行大字标题", value: 'statement'}, {label: "紧凑居中眉题", value: 'compact'}]},
    {key: "align", label: "大字标题对齐", type: 'select', options: [{label: "左对齐", value: 'left'}, {label: "居中", value: 'center'}]},
    {key: "eyebrow", label: "顶部英文眉题（可留空）", type: 'text'},
    {key: "line1", label: "第一行主文", type: 'text'}, {key: "line2", label: "第二行强调文（可留空）", type: 'text'},
    {key: "metaAccent", label: "底部强调标签（如 EP.02）", type: 'text'}, {key: "footnote", label: "底部说明（可留空）", type: 'text'},
    {key: "showRule", label: "显示青紫细线", type: 'toggle'},
    {key: "textColor", label: "第一行颜色", type: 'color'}, {key: "emphasisColor", label: "第二行颜色", type: 'color'},
    {key: "eyebrowColor", label: "英文眉题颜色", type: 'color'}, {key: "metaAccentColor", label: "底部标签颜色", type: 'color'},
    {key: "footnoteColor", label: "底部说明颜色", type: 'color'}, {key: "ruleStartColor", label: "细线起始颜色", type: 'color'}, {key: "ruleEndColor", label: "细线结束颜色", type: 'color'},
    {key: "fontFamily", label: "主文字体（输入本机字体）", type: 'text'}, {key: "englishFontFamily", label: "英文字体（输入本机字体）", type: 'text'},
    {key: "fontWeight", label: "主文字重", type: 'range', min: 100, max: 900, step: 100},
    {key: "titleSize", label: "第一行字号", type: 'range', min: 12, max: 220, step: 1, unit: 'px'},
    {key: "emphasisSize", label: "第二行字号", type: 'range', min: 12, max: 220, step: 1, unit: 'px'},
    {key: "titleTracking", label: "主文字距", type: 'range', min: -10, max: 30, step: .5, unit: 'px'},
    {key: "lineHeight", label: "主文行高", type: 'range', min: .8, max: 2, step: .01, unit: '×'},
    {key: "lineGap", label: "两行间距", type: 'range', min: 0, max: 80, step: 1, unit: 'px'},
    {key: "eyebrowSize", label: "英文眉题字号", type: 'range', min: 8, max: 100, step: 1, unit: 'px'},
    {key: "eyebrowTracking", label: "英文眉题字距", type: 'range', min: 0, max: 30, step: .5, unit: 'px'},
    {key: "eyebrowGap", label: "眉题与主文间距", type: 'range', min: 0, max: 150, step: 1, unit: 'px'},
    {key: "footnoteSize", label: "底部文字字号", type: 'range', min: 8, max: 80, step: 1, unit: 'px'},
    {key: "footnoteTracking", label: "底部文字字距", type: 'range', min: 0, max: 20, step: .5, unit: 'px'},
    {key: "footnoteGap", label: "底注上方间距", type: 'range', min: 0, max: 100, step: 1, unit: 'px'},
    {key: "metaGap", label: "底部两项间距", type: 'range', min: 0, max: 100, step: 1, unit: 'px'},
    {key: "ruleHeight", label: "细线粗细", type: 'range', min: 1, max: 15, step: .5, unit: 'px'},
    {key: "ruleWidth", label: "细线相对宽度", type: 'range', min: 5, max: 100, step: 1, unit: '%'},
    {key: "ruleGap", label: "主文与细线间距", type: 'range', min: 0, max: 100, step: 1, unit: 'px'},
    {key: "x", label: "标题左边横坐标", type: 'range', min: 0, max: 1920, step: 1, unit: 'px'},
    {key: "y", label: "标题上边纵坐标", type: 'range', min: 0, max: 1080, step: 1, unit: 'px'},
    {key: "width", label: "文字区域宽度", type: 'range', min: 100, max: 1800, step: 10, unit: 'px'},
    {key: "enterAt", label: "入场局部秒数", type: 'range', min: 0, max: 60, step: .05, unit: 's'},
    {key: "enterDuration", label: "淡入时长（0＝静态）", type: 'range', min: 0, max: 3, step: .05, unit: 's'},
    {key: "rise", label: "淡入上移距离", type: 'range', min: 0, max: 100, step: 1, unit: 'px'},
    {key: "localScale", label: "整体大小", type: 'range', min: .25, max: 1.5, step: .05, unit: '×'},
    {key: "offsetX", label: "整体水平微调", type: 'range', min: -960, max: 960, step: 1, unit: 'px'},
    {key: "offsetY", label: "整体垂直微调", type: 'range', min: -540, max: 540, step: 1, unit: 'px'},
  ],
  capability: {description: "透明编辑式标题：紧凑眉题或双行白色／青紫大字，附可选底部标签、说明与渐变细线。", relations: ['title'], contentKeys: ['eyebrow', 'line1', 'line2', 'metaAccent', 'footnote'], timingKeys: ['enterAt', 'enterDuration'], limits: ['静态感为主，入场可关闭。layout=compact 强制居中；需要更小的紧凑标题时一并调整字号、行间距与宽度。']},
  Component: EditorialTitle,
};
