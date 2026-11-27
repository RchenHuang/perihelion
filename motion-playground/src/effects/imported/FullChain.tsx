import {useId} from 'react';
import type {EffectDef, EffectProps} from '../types';
import {FullChainFrame} from './full-chain/FullChainFrame';
import {sourceProps} from './full-chain/sourceProps';
import type {ImportedParams} from './runtime';
import {colorParam, importedStyle, numberParam, stringParam, useImportedAssets, useImportedTime} from './runtime';

function FullChain({params, playToken}: EffectProps<ImportedParams>) {
  const time = useImportedTime(params, playToken);
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const props = structuredClone(sourceProps);
  props.transparent = true;
  props.duration = numberParam(params.duration, 9.4, 1, 60);
  props.fontFamily = stringParam(params.fontFamily, 'PingFang SC');
  props.fontScale = numberParam(params.fontScale, 1, .6, 1.25);
  props.title = stringParam(params.title);
  props.subtitle = stringParam(params.subtitle);
  props.agentTitle = stringParam(params.agentTitle);
  props.agentIcon.src = stringParam(params.agentIconSrc);
  props.panelOpacity = numberParam(params.panelOpacity, .94, 0, 1);
  props.iris = params.iris !== false;
  for (const key of ['panelColor', 'textColor', 'mutedTextColor', 'topicColor', 'agentColor', 'chainColor'] as const)
    props[key] = colorParam(params[key], props[key]);
  for (const key of Object.keys(props.timing) as (keyof typeof props.timing)[])
    props.timing[key] = numberParam(params[key], props.timing[key], key.endsWith('Duration') ? .05 : 0, 60);
  props.rows = props.rows.map((row, index) => {
    const key = `row${index + 1}`;
    return {...row,
      title: stringParam(params[`${key}Title`]), subtitle: stringParam(params[`${key}Subtitle`]),
      value: numberParam(params[`${key}Value`], 0), unit: stringParam(params[`${key}Unit`]),
      decimals: Math.round(numberParam(params[`${key}Decimals`], 0, 0, 6)),
      color: colorParam(params[`${key}Color`], row.color),
      at: numberParam(params[`${key}At`], row.at, 0, 60),
      countAt: numberParam(params[`${key}CountAt`], row.countAt, 0, 60),
      countDuration: numberParam(params[`${key}CountDuration`], row.countDuration, .05, 60),
      icon: {...row.icon, src: stringParam(params[`${key}IconSrc`])},
    };
  });
  props.rows[1].icons = stringParam(params.platformIcons).split('\n').filter(line => line.trim()).slice(0, 6)
    .flatMap((line, index) => {
      const [label, src] = line.split('|').map(s => s.trim());
      return src ? [{id: `platform-${index}`, label, src}] : [];
    });
  const sources = [props.agentIcon.src, ...props.rows.flatMap(row => [row.icon.src, ...row.icons.map(icon => icon.src)])];
  const assets = useImportedAssets(sources, 'full-chain', props.fontFamily);
  return <div className="hud imported-motion" style={importedStyle(params)} data-motion-ready={assets.ready} data-motion-error={assets.error || undefined}>
    {assets.error ? <div role="alert" style={{color: '#ff5360', padding: 40}}>{assets.error}</div> : <FullChainFrame time={time} props={props} prefix={`fc-${prefix}`}/>}
  </div>;
}

export const fullChainDef: EffectDef<ImportedParams> = {
  id: "full-chain",
  name: "FullChain",
  description: "三层链路玻璃卡 · 数字计数、平台图标、分支连线",
  tags: ["滚动计数", "逐条落位", "玻璃虚化"],
  selfPosition: true,
  defaults: {
    duration: 9.4,
    fontFamily: "PingFang SC",
    fontScale: 1,
    offsetX: 0,
    offsetY: 0,
    localScale: 1,
    title: "FULL CHAIN",
    subtitle: "三个环节的变化",
    agentTitle: "Personal Agent",
    agentIconSrc: "",
    panelColor: "#27272d",
    panelOpacity: 0.94,
    textColor: "#f5f5f8",
    mutedTextColor: "#aaaab5",
    topicColor: "#3996ff",
    agentColor: "#62d4fa",
    chainColor: "#95e4ef",
    iris: true,
    platformIcons: "平台 A|assets/taobao.png\n平台 B|assets/douyin.png\n平台 C|assets/wechat.png",
    row1Title: "用户",
    row1Subtitle: "示例数据 · 请替换来源",
    row1Value: 100,
    row1Unit: "个",
    row1Decimals: 2,
    row1Color: "#409af7",
    row1At: 0.3,
    row1CountAt: 0.5,
    row1CountDuration: 1.45,
    row1IconSrc: "",
    row2Title: "平台",
    row2Subtitle: "示例数据 · 请替换来源",
    row2Value: 200,
    row2Unit: "个",
    row2Decimals: 2,
    row2Color: "#8972f8",
    row2At: 1.95,
    row2CountAt: 2.15,
    row2CountDuration: 1.22,
    row2IconSrc: "",
    row3Title: "商家",
    row3Subtitle: "示例数据 · 请替换来源",
    row3Value: 300,
    row3Unit: "个",
    row3Decimals: 1,
    row3Color: "#bc44eb",
    row3At: 3.94,
    row3CountAt: 4.17,
    row3CountDuration: 1.2,
    row3IconSrc: "",
    topicAt: 0,
    agentAt: 0.05,
    chainAt: 6.55,
    chainDuration: 0.8,
    branchesAt: 7.43,
    branchStagger: 0.11,
    irisAt: 8.8,
    irisDuration: 0.55
  },
  controls: [
    {key: "title", label: "左上标题", type: "text"},
    {key: "subtitle", label: "左上副标题", type: "text"},
    {key: "agentTitle", label: "主胶囊标题", type: "text"},
    {key: "agentIconSrc", label: "主胶囊图标（清除为内置）", type: "text"},
    {key: "row1Title", label: "第1层标题", type: "text"},
    {key: "row1Subtitle", label: "第1层来源说明", type: "text"},
    {key: "row1Value", label: "第1层最终数字", type: "text"},
    {key: "row1Unit", label: "第1层单位", type: "text"},
    {key: "row1Decimals", label: "第1层小数位", type: "range", min: 0, max: 6, step: 1},
    {key: "row1Color", label: "第1层颜色", type: "color"},
    {key: "row1At", label: "第1层入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "row1CountAt", label: "第1层计数开始", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "row1CountDuration", label: "第1层计数时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "row1IconSrc", label: "第1层图标（清除为内置）", type: "text"},
    {key: "row2Title", label: "第2层标题", type: "text"},
    {key: "row2Subtitle", label: "第2层来源说明", type: "text"},
    {key: "row2Value", label: "第2层最终数字", type: "text"},
    {key: "row2Unit", label: "第2层单位", type: "text"},
    {key: "row2Decimals", label: "第2层小数位", type: "range", min: 0, max: 6, step: 1},
    {key: "row2Color", label: "第2层颜色", type: "color"},
    {key: "row2At", label: "第2层入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "row2CountAt", label: "第2层计数开始", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "row2CountDuration", label: "第2层计数时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "row2IconSrc", label: "第2层图标（清除为内置）", type: "text"},
    {key: "row3Title", label: "第3层标题", type: "text"},
    {key: "row3Subtitle", label: "第3层来源说明", type: "text"},
    {key: "row3Value", label: "第3层最终数字", type: "text"},
    {key: "row3Unit", label: "第3层单位", type: "text"},
    {key: "row3Decimals", label: "第3层小数位", type: "range", min: 0, max: 6, step: 1},
    {key: "row3Color", label: "第3层颜色", type: "color"},
    {key: "row3At", label: "第3层入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "row3CountAt", label: "第3层计数开始", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "row3CountDuration", label: "第3层计数时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "row3IconSrc", label: "第3层图标（清除为内置）", type: "text"},
    {key: "platformIcons", label: "第二层平台图标", type: "textarea", rows: 6, help: "每行：名称|图片路径，最多6个。复制后的图片位于 /motion-imports/full-chain/assets/。也可使用 /demo/ 下的本地图片。"},
    {key: "panelColor", label: "玻璃底色", type: "color"},
    {key: "panelOpacity", label: "玻璃不透明度", type: "range", min: 0, max: 1, step: 0.01},
    {key: "textColor", label: "主文字色", type: "color"},
    {key: "mutedTextColor", label: "来源文字色", type: "color"},
    {key: "topicColor", label: "标题色", type: "color"},
    {key: "agentColor", label: "胶囊色", type: "color"},
    {key: "chainColor", label: "连线色", type: "color"},
    {key: "iris", label: "圆形退场", type: "toggle"},
    {key: "topicAt", label: "左上标题入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "agentAt", label: "主胶囊入场", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "chainAt", label: "主线开始", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "chainDuration", label: "主线描画时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "branchesAt", label: "分支开始", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "branchStagger", label: "分支间隔", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "irisAt", label: "圆形退场开始", type: "range", min: 0, max: 20, step: 0.05, unit: "s"},
    {key: "irisDuration", label: "圆形退场时长", type: "range", min: 0.05, max: 20, step: 0.05, unit: "s"},
    {key: "fontFamily", label: "字体名称", type: "text"},
    {key: "fontScale", label: "字号倍率", type: "range", min: 0.6, max: 1.25, step: 0.01},
    {key: "localScale", label: "整体缩放", type: "range", min: 0.25, max: 1.5, step: 0.01},
    {key: "offsetX", label: "水平偏移", type: "range", min: -960, max: 960, step: 1, unit: "px"},
    {key: "offsetY", label: "垂直偏移", type: "range", min: -540, max: 540, step: 1, unit: "px"},
    {key: "duration", label: "动效总时长（时间轴长度另改）", type: "range", min: 1, max: 60, step: 0.1, unit: "s"},
  ],
  Component: FullChain,
};
