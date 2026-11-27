import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {BottomStepRailFrame as Frame4} from './bottom-step-rail/src/BottomStepRail';
import defaults4 from './bottom-step-rail/params.default.json';
export const bottomStepRailDef: EffectDef<ImportedParams> = {
 id: "bottom-step-rail", name: "底部四步流程", description: "录屏提取 · 底部四步流程 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults4,duration:3.0}, controls: [
  {
    key: "steps",
    label: "四步标题|说明（每行一步）",
    type: "textarea",
    rows: 4
  },
  {
    key: "stepAt",
    label: "各步局部秒数（|分隔）",
    type: "text"
  },
  {
    key: "revealDuration",
    label: "逐步显现时长",
    type: "range",
    min: 0.05,
    max: 3,
    step: 0.05,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "面板入场时长",
    type: "range",
    min: 0.05,
    max: 3,
    step: 0.05,
    unit: "s"
  },
  {
    key: "width",
    label: "整体宽",
    type: "range",
    min: 640,
    max: 1800,
    step: 10,
    unit: "px"
  },
  {
    key: "height",
    label: "面板高",
    type: "range",
    min: 150,
    max: 350,
    step: 1,
    unit: "px"
  },
  {
    key: "railY",
    label: "底部面板顶部",
    type: "range",
    min: -350,
    max: 1080,
    step: 1,
    unit: "px"
  },
  {
    key: "radius",
    label: "玻璃圆角",
    type: "range",
    min: 0,
    max: 100,
    step: 1,
    unit: "px"
  },
  {
    key: "position",
    label: "快捷落位",
    type: "select",
    options: [
      {
        label: "参考底部",
        value: "reference"
      },
      {
        label: "画布居中",
        value: "center"
      }
    ]
  },
  {
    key: "accent",
    label: "线环与步骤强调色",
    type: "color"
  },
  {
    key: "textColor",
    label: "标题及说明颜色",
    type: "color"
  },
  {
    key: "panelColor",
    label: "玻璃面板色",
    type: "color"
  },
  {
    key: "panelOpacity",
    label: "玻璃填充不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "trackColor",
    label: "未推进轨道颜色",
    type: "color"
  },
  {
    key: "stepFontSize",
    label: "STEP字号",
    type: "range",
    min: 12,
    max: 40,
    step: 1,
    unit: "px"
  },
  {
    key: "titleFontSize",
    label: "标题字号",
    type: "range",
    min: 18,
    max: 60,
    step: 1,
    unit: "px"
  },
  {
    key: "descriptionFontSize",
    label: "说明字号",
    type: "range",
    min: 12,
    max: 40,
    step: 1,
    unit: "px"
  },
  {
    key: "offsetX",
    label: "水平微调",
    type: "range",
    min: -960,
    max: 960,
    step: 1,
    unit: "px"
  },
  {
    key: "offsetY",
    label: "垂直微调",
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
  }
] as Control[], capability: {"contentKeys": ["steps", "stepAt"], "timingKeys": ["revealDuration", "enterDuration"], "relations": ["process"], "description": "底部四步流程，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["示例文案可替换，入场与阶段时间按本期内容调整。"]},
 Component: component(Frame4 as unknown as PureFrame, defaults4, {}, []),
};
