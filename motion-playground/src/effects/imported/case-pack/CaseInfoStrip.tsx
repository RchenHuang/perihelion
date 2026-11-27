import type {EffectDef, EffectProps} from '../../types';
import {numberParam as num, stringParam as str, useImportedTime, type ImportedParams} from '../runtime';
import {CaseRoot, caseLayoutControls} from './shared';
import {CaseIcon} from './CaseIcon';
import {ease, parseBlocks} from './model';

export function CaseInfoStrip({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...caseInfoStripDef.defaults, ...params};
  const time = useImportedTime(p, playToken), blocks = parseBlocks(p.blocks);
  const enter = ease(time / num(p.enterDuration, .35, .01));
  return <CaseRoot params={p}>
    <div className="case-info" style={{position: 'absolute', left: 60, top: 137, width: num(p.width, 1800, 240, 1800), gap: `${num(p.rowGap, 18)}px ${num(p.gap, 22)}px`}}>
      {Boolean(p.title) && <div className="case-badge" style={{opacity: enter, transform: `translateY(${(1 - enter) * 10}px)`, fontSize: num(p.titleSize, 27)}}><CaseIcon name={str(p.titleIcon)} color={str(p.accent)} size={25} />{str(p.title)}</div>}
      {blocks.map((block, index) => {
        const reveal = ease((time - block.at) / num(p.itemDuration, .4, .01));
        // Reserve the final size while hidden so later arrivals never shift earlier content.
        const color = block.tone === 'accent' ? str(p.accent) : block.tone === 'muted' ? str(p.mutedColor) : str(p.textColor);
        return <div className="case-item-group" data-case-block={index + 1} data-kind={block.kind} key={index} style={{opacity: reveal, transform: `translateY(${(1 - reveal) * 14}px)`, gap: num(p.gap, 22)}}>
          {Boolean(p.showArrows) && index > 0 && block.kind === 'box' && blocks[index - 1].kind === 'box' && <span className="case-arrow">→</span>}
          {block.kind === 'metric' ? <div className="case-metric" style={{fontSize: block.size || num(p.metricSize, 66), color}}>
            <span className="case-metric-value">{block.value}<span className="case-metric-unit">{block.unit}</span></span>
            {block.caption && <span className="case-metric-caption">{block.caption}</span>}
          </div> : <div className="case-box" style={{fontSize: block.size || num(p.boxSize, 23), color}}>
            <CaseIcon name={block.icon} color={str(p.accent)} size={23} /><span className="case-box-copy">{block.value}{block.unit}{block.caption && <span style={{color: str(p.mutedColor), marginLeft: 8}}>{block.caption}</span>}</span>
          </div>}
        </div>;
      })}
    </div>
  </CaseRoot>;
}

export const caseInfoStripDef: EffectDef<ImportedParams> = {
  id: "case-info-strip", name: "小标题与数量内容条", description: "录屏提取 · 小标题＋数量级 · 框与数据可切换、增减及混排", selfPosition: true,
  defaults: {
    title: '素材资料 APP', titleIcon: 'disc',
    blocks: 'metric|1000|张|素材库|none|0|white\nbox|拍一下封面|||camera|1.2|white\nbox|向量检索|||search|2.4|white',
    showArrows: true, width: 1800, gap: 22, rowGap: 18, titleSize: 27, metricSize: 66, boxSize: 23,
    accent: '#1498ff', textColor: '#ffffff', mutedColor: '#96989c', panelColor: '#070b12', borderColor: '#30343b',
    enterDuration: .35, itemDuration: .4, duration: 8, offsetX: 0, offsetY: 0,
  },
  controls: [
    {key: "title", label: "左侧小标题（留空隐藏）", type: "text"},
    {key: "titleIcon", label: "小标题图标", type: "select", options: [{label: '唱片', value: 'disc'}, {label: '游戏', value: 'game'}, {label: '商店', value: 'store'}, {label: '应用', value: 'app'}, {label: '对话', value: 'chat'}, {label: '无', value: 'none'}]},
    {key: "blocks", label: "内容块（框／数据自由混排）", type: "textarea", rows: 6,
      help: "每行：类型|文字或数值|单位|补充说明|图标|出现秒|颜色|单项字号\n类型：box 框 / metric 大数字；出现秒相对卡片起点。\n图标：none/camera/search/disc/game/chat/store/app/check。\n颜色：white/accent/muted；单项字号 0 跟随整体。\n添加、删除或移动一行就是操作一个内容块。文字支持 千万、300+、3.5 等，不强行转成数值。",
      rowEditor: {itemLabel: '内容块', defaultRow: ['box', '新内容', '', '', 'none', '.6', 'white', '0'], fields: [
        {label: '显示形式', type: 'select', options: [{label: '小框', value: 'box'}, {label: '大数字／数量级', value: 'metric'}]},
        {label: '文字或数值', type: 'text'}, {label: '单位', type: 'text'}, {label: '补充说明', type: 'text'},
        {label: '图标', type: 'select', options: [{label: '无', value: 'none'}, {label: '拍照', value: 'camera'}, {label: '检索', value: 'search'}, {label: '唱片', value: 'disc'}, {label: '游戏', value: 'game'}, {label: '对话', value: 'chat'}, {label: '门店', value: 'store'}, {label: '应用', value: 'app'}, {label: '勾选', value: 'check'}]},
        {label: '出现秒', type: 'number'}, {label: '文字颜色', type: 'select', options: [{label: '主文字色', value: 'white'}, {label: '强调色', value: 'accent'}, {label: '次要色', value: 'muted'}]},
        {label: '单项字号（0＝跟随整体）', type: 'number'},
      ]}},
    {key: "showArrows", label: "框之间显示流程箭头", type: "toggle"},
    {key: "accent", label: "图标与强调文字颜色", type: "color"},
    {key: "textColor", label: "主文字颜色", type: "color"},
    {key: "mutedColor", label: "补充文字颜色", type: "color"},
    {key: "panelColor", label: "小框底色", type: "color"},
    {key: "borderColor", label: "小框边线颜色", type: "color"},
    {key: "width", label: "内容行最大宽度（超出换行）", type: "range", min: 300, max: 1800, step: 10, unit: "px"},
    {key: "gap", label: "内容块间距", type: "range", min: 4, max: 80, step: 1, unit: "px"},
    {key: "rowGap", label: "换行间距", type: "range", min: 4, max: 80, step: 1, unit: "px"},
    {key: "titleSize", label: "小标题字号", type: "range", min: 14, max: 50, step: 1, unit: "px"},
    {key: "metricSize", label: "数量级字号", type: "range", min: 24, max: 120, step: 1, unit: "px"},
    {key: "boxSize", label: "内容框字号", type: "range", min: 14, max: 50, step: 1, unit: "px"},
    {key: "enterDuration", label: "小标题入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
    {key: "itemDuration", label: "内容块入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
    ...caseLayoutControls,
  ],
  capability: {description: '小标题后接可增删、重排的框与数量级，按各项局部秒数入场。可关闭箭头作并列信息，也可混排多项数据。', relations: ['metric', 'process', 'enumeration'], contentKeys: ['title', 'titleIcon', 'blocks'], timingKeys: ['blocks', 'enterDuration', 'itemDuration'], limits: ['数量级是可编辑文字，不做没有依据的计数；时间相对卡片起点。超过最大宽度自动换行，需按内容调整画中画的垂直位置。']},
  Component: CaseInfoStrip,
};
