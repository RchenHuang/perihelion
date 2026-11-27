import {useId} from 'react';
import type {EffectDef, EffectProps} from '../types';
import {MarketEvidenceFrame} from './market/MarketEvidenceFrame';
import {sourceProps} from './market/sourceProps';
import type {ImportedParams} from './runtime';
import {colorParam, importedStyle, numberParam, stringParam, useImportedAssets, useImportedTime} from './runtime';

function MarketEvidence({params, playToken}: EffectProps<ImportedParams>) {
  const time = useImportedTime(params, playToken);
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const props = structuredClone(sourceProps);
  props.transparent = true;
  props.duration = numberParam(params.duration, 7.9, 1, 60);
  props.fontFamily = stringParam(params.fontFamily, 'PingFang SC');
  props.fontScale = numberParam(params.fontScale, 1, .6, 1.25);
  const chart = props.chart;
  chart.title = stringParam(params.chartTitle);
  chart.subtitle = stringParam(params.chartSubtitle);
  chart.source = stringParam(params.chartSource);
  chart.headline = {
    value: numberParam(params.headlineValue, 0),
    decimals: Math.round(numberParam(params.headlineDecimals, 1, 0, 6)),
    unit: stringParam(params.headlineUnit), label: stringParam(params.headlineLabel),
    iconSrc: stringParam(params.headlineIconSrc),
  };
  chart.rows = stringParam(params.rows).split('\n').filter(line => line.trim()).slice(0, 6).map((line, index) => {
    const [label, value, decimals, unit, color, iconSrc, finalLabel] = line.split('|').map(s => s.trim());
    return {id: `row-${index}`, label: label || `项目 ${index + 1}`, value: numberParam(value, 0),
      decimals: Math.round(numberParam(decimals, 1, 0, 6)), unit: unit ?? '%',
      color: colorParam(color, '#ff4b59'), iconSrc: iconSrc ?? '', finalLabel: finalLabel ?? ''};
  });
  for (const key of ['x', 'y', 'scale', 'headerAt', 'headlineAt', 'rowsAt', 'rowStagger', 'countDuration', 'maxMagnitude'] as const) {
    const positive = ['scale', 'countDuration', 'maxMagnitude'].includes(key);
    chart[key] = numberParam(params[`chart${key[0].toUpperCase()}${key.slice(1)}`], chart[key], positive ? .05 : key === 'x' || key === 'y' ? -1600 : 0);
  }
  for (const key of ['titleColor', 'positiveColor', 'textColor'] as const)
    chart[key] = colorParam(params[`chart${key[0].toUpperCase()}${key.slice(1)}`], chart[key]);
  const evidence = props.evidence;
  evidence.title = stringParam(params.evidenceTitle);
  evidence.subtitle = stringParam(params.evidenceSubtitle);
  evidence.source = stringParam(params.evidenceSource);
  evidence.imageSrc = stringParam(params.evidenceImageSrc);
  for (const key of ['x', 'y', 'width', 'height', 'at', 'enterDuration', 'panelOpacity'] as const) {
    const min = key === 'width' ? 200 : key === 'height' ? 220 : key === 'enterDuration' ? .05 : key === 'x' || key === 'y' ? -1600 : 0;
    evidence[key] = numberParam(params[`evidence${key[0].toUpperCase()}${key.slice(1)}`], evidence[key], min, key === 'panelOpacity' ? 1 : 1e6);
  }
  for (const key of ['panelColor', 'textColor', 'accentColor'] as const)
    evidence[key] = colorParam(params[`evidence${key[0].toUpperCase()}${key.slice(1)}`], evidence[key]);
  const assets = useImportedAssets([chart.headline.iconSrc, ...chart.rows.map(row => row.iconSrc), evidence.imageSrc], 'market-reaction', props.fontFamily);
  return <div className="hud imported-motion" style={importedStyle(params)} data-motion-ready={assets.ready} data-motion-error={assets.error || undefined}>
    {assets.error ? <div role="alert" style={{color: '#ff5360', padding: 40}}>{assets.error}</div> : <MarketEvidenceFrame time={time} props={props} prefix={`mr-${prefix}`}/>}
  </div>;
}

export const marketEvidenceDef: EffectDef<ImportedParams> = {
  id: "market-evidence",
  name: "MarketEvidence",
  description: "市场数据 + 证据玻璃卡 · 条形计数与报告入场",
  tags: ["滚动计数", "逐条落位", "玻璃虚化"],
  selfPosition: true,
  defaults: {
    duration: 7.9,
    fontFamily: "PingFang SC",
    fontScale: 1,
    offsetX: 0,
    offsetY: 0,
    localScale: 1,
    chartTitle: "MARKET REACTION",
    chartSubtitle: "数据变化对比",
    chartSource: "示例数据 · 请替换来源",
    headlineValue: 11.3,
    headlineDecimals: 1,
    headlineUnit: "%",
    headlineLabel: "变化",
    headlineIconSrc: "assets/meta.png",
    rows: "项目 A|-7.7|1|%|#ff4b59|assets/expedia.png|\n项目 B|-6.7|1|%|#ff4b59|assets/schwab.png|\n项目 C|-6|1|%|#ff4b59|assets/airbnb.png|",
    evidenceTitle: "来源资料",
    evidenceSubtitle: "请替换为你的报告说明",
    evidenceSource: "SOURCE",
    evidenceImageSrc: "assets/sample-report.svg",
    chartX: 40,
    chartY: 60,
    chartScale: 1,
    chartTitleColor: "#ff5360",
    chartPositiveColor: "#ffe16a",
    chartTextColor: "#f8f6fb",
    chartHeaderAt: 0,
    chartHeadlineAt: 0.18,
    chartRowsAt: 2.12,
    chartRowStagger: 0.18,
    chartCountDuration: 1.05,
    chartMaxMagnitude: 8,
    evidenceX: 978,
    evidenceY: 35,
    evidenceWidth: 554,
    evidenceHeight: 680,
    evidenceAt: 3.34,
    evidenceEnterDuration: 0.48,
    evidencePanelColor: "#100e16",
    evidencePanelOpacity: 0.58,
    evidenceTextColor: "#faf7fd",
    evidenceAccentColor: "#ff7786"
  },
  controls: [
    {key: "chartTitle", label: "图表标题", type: "text"},
    {key: "chartSubtitle", label: "图表副标题", type: "text"},
    {key: "chartSource", label: "图表来源", type: "text"},
    {key: "headlineValue", label: "主数字", type: "text"},
    {key: "headlineDecimals", label: "主数字小数位", type: "range", min: 0, max: 6, step: 1},
    {key: "headlineUnit", label: "主数字单位", type: "text"},
    {key: "headlineLabel", label: "主数字说明", type: "text"},
    {key: "headlineIconSrc", label: "主数字图标", type: "text"},
    {key: "rows", label: "对比数据（每行一项）", type: "textarea", rows: 6, help: "名称|数值|小数位|单位|颜色|图标路径|最终显示\n示例：项目 A|-7.7|1|%|#ff4b59|assets/expedia.png|\n最多6行。图标可留空；最终显示留空则自动计数。"},
    {key: "evidenceTitle", label: "证据标题", type: "text"},
    {key: "evidenceSubtitle", label: "证据副标题", type: "text"},
    {key: "evidenceSource", label: "证据来源", type: "text"},
    {key: "evidenceImageSrc", label: "证据图片", type: "text"},
    {key: "chartX", label: "图表水平位置", type: "text"},
    {key: "chartY", label: "图表垂直位置", type: "text"},
    {key: "chartScale", label: "图表缩放", type: "range", min: 0.25, max: 1.5, step: 0.01},
    {key: "chartTitleColor", label: "图表标题色", type: "color"},
    {key: "chartPositiveColor", label: "图表主数字色", type: "color"},
    {key: "chartTextColor", label: "图表文字色", type: "color"},
    {key: "chartHeaderAt", label: "图表标题入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "chartHeadlineAt", label: "图表主数字入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "chartRowsAt", label: "图表数据入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "chartRowStagger", label: "图表数据间隔", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "chartCountDuration", label: "图表计数时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "chartMaxMagnitude", label: "图表条形刻度上限", type: "text"},
    {key: "evidenceX", label: "证据水平位置", type: "text"},
    {key: "evidenceY", label: "证据垂直位置", type: "text"},
    {key: "evidenceWidth", label: "证据宽度", type: "text"},
    {key: "evidenceHeight", label: "证据高度", type: "text"},
    {key: "evidenceAt", label: "证据入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "evidenceEnterDuration", label: "证据入场时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "evidencePanelColor", label: "证据玻璃底色", type: "color"},
    {key: "evidencePanelOpacity", label: "证据玻璃不透明度", type: "range", min: 0, max: 1, step: 0.01},
    {key: "evidenceTextColor", label: "证据文字色", type: "color"},
    {key: "evidenceAccentColor", label: "证据强调色", type: "color"},
    {key: "fontFamily", label: "字体名称", type: "text"},
    {key: "fontScale", label: "字号倍率", type: "range", min: 0.6, max: 1.25, step: 0.01},
    {key: "localScale", label: "整体缩放", type: "range", min: 0.25, max: 1.5, step: 0.01},
    {key: "offsetX", label: "水平偏移", type: "range", min: -960, max: 960, step: 1, unit: "px"},
    {key: "offsetY", label: "垂直偏移", type: "range", min: -540, max: 540, step: 1, unit: "px"},
    {key: "duration", label: "动效总时长（时间轴长度另改）", type: "range", min: 1, max: 60, step: 0.1, unit: "s"},
  ],
  Component: MarketEvidence,
};
