import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {PipCameraFrame as Frame3} from './pip-camera/src/PipCamera';
import defaults3 from './pip-camera/params.default.json';
import asset3_0 from './pip-camera/assets/demo-media.svg';
export const pipCameraDef: EffectDef<ImportedParams> = {
 id: "pip-camera", name: "画中画运镜", description: "录屏提取 · 画中画运镜 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults3,duration:3.0,mediaIn:0}, controls: [
  {
    key: "mediaSrc",
    label: "图片或视频素材路径",
    type: "media",
    accept: "image/*,video/*,.mp4,.mov,.webm",
    noun: "图片或视频",
    help: "选择本期真实素材；视频预览与导出按时间轴对位。"
  },
  {
    key: "objectFit",
    label: "素材适配",
    type: "select",
    options: [
      {
        label: "裁切铺满",
        value: "cover"
      },
      {
        label: "完整适应",
        value: "contain"
      }
    ]
  },
  {
    key: "focalX",
    label: "素材水平焦点",
    type: "range",
    min: 0,
    max: 100,
    step: 1,
    unit: "%"
  },
  {
    key: "focalY",
    label: "素材垂直焦点",
    type: "range",
    min: 0,
    max: 100,
    step: 1,
    unit: "%"
  },
  {
    key: "mediaIn",
    label: "素材起播秒数",
    type: "range",
    min: 0,
    max: 3600,
    step: 0.05,
    unit: "s"
  },
  {
    key: "mediaRate",
    label: "素材倍速",
    type: "range",
    min: 0.1,
    max: 4,
    step: 0.05,
    unit: "×"
  },
  {
    key: "rightX",
    label: "右下窗左边",
    type: "range",
    min: -960,
    max: 1920,
    step: 1,
    unit: "px"
  },
  {
    key: "rightY",
    label: "右下窗顶部",
    type: "range",
    min: -540,
    max: 1080,
    step: 1,
    unit: "px"
  },
  {
    key: "rightWidth",
    label: "右下窗宽",
    type: "range",
    min: 100,
    max: 1600,
    step: 1,
    unit: "px"
  },
  {
    key: "rightHeight",
    label: "右下窗高",
    type: "range",
    min: 100,
    max: 1000,
    step: 1,
    unit: "px"
  },
  {
    key: "radius",
    label: "右下窗圆角",
    type: "range",
    min: 0,
    max: 300,
    step: 1,
    unit: "px"
  },
  {
    key: "bottomWidth",
    label: "底部窗宽",
    type: "range",
    min: 100,
    max: 1600,
    step: 1,
    unit: "px"
  },
  {
    key: "bottomHeight",
    label: "底部窗高",
    type: "range",
    min: 100,
    max: 1000,
    step: 1,
    unit: "px"
  },
  {
    key: "bottomY",
    label: "底部窗顶部",
    type: "range",
    min: -540,
    max: 1080,
    step: 1,
    unit: "px"
  },
  {
    key: "bottomRadius",
    label: "底部窗圆角",
    type: "range",
    min: 0,
    max: 300,
    step: 1,
    unit: "px"
  },
  {
    key: "shrinkAt",
    label: "开始缩框",
    type: "range",
    min: 0,
    max: 10,
    step: 0.05,
    unit: "s"
  },
  {
    key: "shrinkDuration",
    label: "首段缩框时长",
    type: "range",
    min: 0.05,
    max: 10,
    step: 0.05,
    unit: "s"
  },
  {
    key: "settleDuration",
    label: "继续缩框时长",
    type: "range",
    min: 0.05,
    max: 10,
    step: 0.05,
    unit: "s"
  },
  {
    key: "dockAt",
    label: "移至底部时刻",
    type: "range",
    min: 0,
    max: 10,
    step: 0.05,
    unit: "s"
  },
  {
    key: "dockDuration",
    label: "底部转位时长",
    type: "range",
    min: 0.05,
    max: 10,
    step: 0.05,
    unit: "s"
  },
  {
    key: "borderColor",
    label: "边框颜色",
    type: "color"
  },
  {
    key: "borderWidth",
    label: "边框粗细",
    type: "range",
    min: 0,
    max: 12,
    step: 0.5,
    unit: "px"
  },
  {
    key: "shadowColor",
    label: "阴影颜色",
    type: "color"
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
] as Control[], capability: {"contentKeys": ["mediaSrc"], "timingKeys": ["mediaIn", "mediaRate", "shrinkAt", "shrinkDuration", "settleDuration", "dockAt", "dockDuration"], "relations": ["process"], "description": "画中画运镜，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["仅重建运动机制；图片/视频需换成本期素材。"]},
 Component: component(Frame3 as unknown as PureFrame, defaults3, {"assets/demo-media.svg":asset3_0}, ["mediaSrc"]),
};
