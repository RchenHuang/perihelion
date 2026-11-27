import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame2} from './badge-rise/src/Frame';
import defaults2 from './badge-rise/params.default.json';
export const badgeRiseDef: EffectDef<ImportedParams> = {
 id: "badge-rise", name: "标签顶出", description: "录屏提取 · 标签顶出 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults2,duration:2}, controls: [
  {
    key: "title",
    label: "徽标标题",
    type: "text"
  },
  {
    key: "subtitle",
    label: "徽标说明",
    type: "text"
  },
  {
    key: "accent",
    label: "顶部条带与画中画图标",
    type: "color"
  },
  {
    key: "panelColor",
    label: "标签底色",
    type: "color"
  },
  {
    key: "textColor",
    label: "标题与图标框",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "说明文字",
    type: "color"
  },
  {
    key: "position",
    label: "落位",
    type: "select",
    options: [
      {
        label: "参考位置",
        value: "reference"
      },
      {
        label: "画布居中",
        value: "center"
      }
    ]
  },
  {
    key: "offsetX",
    label: "水平偏移",
    type: "range",
    min: -960,
    max: 960,
    step: 1,
    unit: "px"
  },
  {
    key: "offsetY",
    label: "垂直偏移",
    type: "range",
    min: -540,
    max: 540,
    step: 1,
    unit: "px"
  },
  {
    key: "scale",
    label: "整体大小",
    type: "range",
    min: 0.4,
    max: 3,
    step: 0.05,
    unit: "×"
  },
  {
    key: "width",
    label: "标签宽度",
    type: "range",
    min: 230,
    max: 650,
    step: 10,
    unit: "px"
  },
  {
    key: "enterAt",
    label: "顶出起点",
    type: "range",
    min: 0,
    max: 5,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "顶出时长",
    type: "range",
    min: 0.1,
    max: 2,
    step: 0.01,
    unit: "s"
  },
  {
    key: "rise",
    label: "顶出高度",
    type: "range",
    min: 10,
    max: 300,
    step: 1,
    unit: "px"
  },
  {
    key: "overshoot",
    label: "回弹幅度",
    type: "range",
    min: 0,
    max: 45,
    step: 1,
    unit: "px"
  },
  {
    key: "duration",
    label: "持续时长",
    type: "range",
    min: 0.2,
    max: 15,
    step: 0.1,
    unit: "s"
  }
] as Control[], capability: {"contentKeys": ["title", "subtitle"], "timingKeys": ["enterAt", "enterDuration", "duration"], "relations": ["process"], "description": "标签顶出，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["示例文案可替换，入场与阶段时间按本期内容调整。"]},
 Component: component(Frame2 as unknown as PureFrame, defaults2, {}, []),
};
