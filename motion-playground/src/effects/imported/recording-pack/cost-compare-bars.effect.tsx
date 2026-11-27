import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {CostCompareBarsFrame as Frame7} from './cost-compare-bars/src/CostCompareBars';
import defaults7 from './cost-compare-bars/params.default.json';
export const costCompareBarsDef: EffectDef<ImportedParams> = {
 id: "cost-compare-bars", name: "长短条对比", description: "录屏提取 · 长短条对比 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults7,duration:3}, controls: [
  {
    key: "eyebrow",
    label: "眉题",
    type: "text"
  },
  {
    key: "subtitle",
    label: "说明",
    type: "text"
  },
  {
    key: "topLabel",
    label: "上条标题",
    type: "text"
  },
  {
    key: "topKicker",
    label: "上条英文",
    type: "text"
  },
  {
    key: "topNote",
    label: "上条尾注",
    type: "text"
  },
  {
    key: "bottomLabel",
    label: "下条标题",
    type: "text"
  },
  {
    key: "bottomKicker",
    label: "下条英文",
    type: "text"
  },
  {
    key: "bottomNote",
    label: "下条尾注",
    type: "text"
  },
  {
    key: "emphasis",
    label: "强调文案",
    type: "text"
  },
  {
    key: "emphasisKicker",
    label: "强调英文",
    type: "text"
  },
  {
    key: "topLength",
    label: "上条视觉长度（非测量数据）",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "bottomLength",
    label: "下条视觉长度（非测量数据）",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "topStart",
    label: "上条出现秒数",
    type: "range",
    min: 0,
    max: 15,
    step: 0.05,
    unit: "s"
  },
  {
    key: "bottomStart",
    label: "下条出现秒数",
    type: "range",
    min: 0,
    max: 15,
    step: 0.05,
    unit: "s"
  },
  {
    key: "emphasisStart",
    label: "强调句出现秒数",
    type: "range",
    min: 0,
    max: 15,
    step: 0.05,
    unit: "s"
  },
  {
    key: "barDuration",
    label: "条形生长时长",
    type: "range",
    min: 0.1,
    max: 3,
    step: 0.05,
    unit: "s"
  },
  {
    key: "accent",
    label: "下条与强调句颜色",
    type: "color"
  },
  {
    key: "textColor",
    label: "上条与正文颜色",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "说明与英文颜色",
    type: "color"
  },
  {
    key: "trackColor",
    label: "轨道颜色",
    type: "color"
  },
  {
    key: "width",
    label: "条形宽度",
    type: "range",
    min: 360,
    max: 1100,
    step: 10,
    unit: "px"
  },
  {
    key: "fontSize",
    label: "正文大小",
    type: "range",
    min: 18,
    max: 40,
    step: 1,
    unit: "px"
  },
  {
    key: "showIllustrationNote",
    label: "标注非实测数据",
    type: "toggle"
  },
  {
    key: "position",
    label: "整体落位",
    type: "select",
    options: [
      {
        label: "参考左侧",
        value: "left"
      },
      {
        label: "居中",
        value: "center"
      },
      {
        label: "右侧",
        value: "right"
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
    min: 0.25,
    max: 3,
    step: 0.05,
    unit: "×"
  }
] as Control[], capability: {"contentKeys": ["eyebrow", "subtitle", "topLabel", "topKicker", "topNote", "bottomLabel", "bottomKicker", "bottomNote", "emphasis", "emphasisKicker"], "timingKeys": ["barDuration"], "relations": ["comparison"], "description": "长短条对比，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["示例文案可替换，入场与阶段时间按本期内容调整。"]},
 Component: component(Frame7 as unknown as PureFrame, defaults7, {}, []),
};
