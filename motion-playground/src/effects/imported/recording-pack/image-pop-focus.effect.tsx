import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame0} from './image-pop-focus/src/Frame';
import defaults0 from './image-pop-focus/params.default.json';
import asset0_0 from './image-pop-focus/assets/sample-interface.svg';
export const imagePopFocusDef: EffectDef<ImportedParams> = {
 id: "image-pop-focus", name: "图片弹出聚焦", description: "录屏提取 · 图片弹出聚焦 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults0,duration:2}, controls: [
  {
    key: "imageSrc",
    label: "替换图片素材路径",
    type: "media",
    accept: "image/*",
    noun: "图片",
    help: "上传本期真实图片，支持PNG、JPEG与SVG。"
  },
  {
    key: "showCaption",
    label: "显示可编辑标题说明",
    type: "toggle"
  },
  {
    key: "title",
    label: "标题",
    type: "text"
  },
  {
    key: "subtitle",
    label: "说明",
    type: "text"
  },
  {
    key: "accent",
    label: "聚焦高光与强调线",
    type: "color"
  },
  {
    key: "borderColor",
    label: "图片外框",
    type: "color"
  },
  {
    key: "panelColor",
    label: "卡片底色",
    type: "color"
  },
  {
    key: "textColor",
    label: "标题颜色",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "说明颜色",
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
    label: "图片宽度",
    type: "range",
    min: 240,
    max: 1200,
    step: 10,
    unit: "px"
  },
  {
    key: "enterAt",
    label: "弹出起点",
    type: "range",
    min: 0,
    max: 3,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "放大入场时长",
    type: "range",
    min: 0.1,
    max: 2,
    step: 0.01,
    unit: "s"
  },
  {
    key: "exitAt",
    label: "缩回起点",
    type: "range",
    min: 0.2,
    max: 8,
    step: 0.01,
    unit: "s"
  },
  {
    key: "exitDuration",
    label: "缩回时长",
    type: "range",
    min: 0.1,
    max: 2,
    step: 0.01,
    unit: "s"
  },
  {
    key: "tilt",
    label: "起始倾角",
    type: "range",
    min: -20,
    max: 20,
    step: 1,
    unit: "°"
  },
  {
    key: "glow",
    label: "聚焦光晕",
    type: "range",
    min: 0,
    max: 1,
    step: 0.05
  },
  {
    key: "showSourceOutline",
    label: "显示来源虚线框",
    type: "toggle"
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
] as Control[], capability: {"contentKeys": ["imageSrc", "title", "subtitle"], "timingKeys": ["enterAt", "enterDuration", "exitAt", "exitDuration", "duration"], "relations": ["process"], "description": "图片弹出聚焦，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["仅重建运动机制；图片/视频需换成本期素材。"]},
 Component: component(Frame0 as unknown as PureFrame, defaults0, {"assets/sample-interface.svg":asset0_0}, ["imageSrc"]),
};
