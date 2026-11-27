import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame1} from './timeline-card-deal/src/Frame';
import defaults1 from './timeline-card-deal/params.default.json';
export const timelineCardDealDef: EffectDef<ImportedParams> = {
 id: "timeline-card-deal", name: "选卡排入时间轴", description: "录屏提取 · 选卡排入时间轴 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults1,duration:4}, controls: [
  {
    key: "headline1",
    label: "说明第一行",
    type: "text"
  },
  {
    key: "headline2",
    label: "说明第二行",
    type: "text"
  },
  {
    key: "cards",
    label: "卡片列表",
    type: "textarea",
    rows: 4,
    help: "每行一张，最多5张：标题|说明|#条带颜色；使用换行分卡。"
  },
  {
    key: "card1Src",
    label: "第 1 张卡片图片",
    type: "media",
    help: "替换卡片列表第1行的画面，留空保留原标题和说明。第4、5张需先在卡片列表增加对应行。",
    accept: "image/*",
    noun: "图片"
  },
  {
    key: "card2Src",
    label: "第 2 张卡片图片",
    type: "media",
    help: "替换卡片列表第2行的画面，留空保留原标题和说明。第4、5张需先在卡片列表增加对应行。",
    accept: "image/*",
    noun: "图片"
  },
  {
    key: "card3Src",
    label: "第 3 张卡片图片",
    type: "media",
    help: "替换卡片列表第3行的画面，留空保留原标题和说明。第4、5张需先在卡片列表增加对应行。",
    accept: "image/*",
    noun: "图片"
  },
  {
    key: "card4Src",
    label: "第 4 张卡片图片",
    type: "media",
    help: "替换卡片列表第4行的画面，留空保留原标题和说明。第4、5张需先在卡片列表增加对应行。",
    accept: "image/*",
    noun: "图片"
  },
  {
    key: "card5Src",
    label: "第 5 张卡片图片",
    type: "media",
    help: "替换卡片列表第5行的画面，留空保留原标题和说明。第4、5张需先在卡片列表增加对应行。",
    accept: "image/*",
    noun: "图片"
  },
  {
    key: "imageFit",
    label: "卡片图片适配",
    type: "select",
    options: [
      {
        label: "裁切铺满",
        value: "cover"
      },
      {
        label: "完整显示",
        value: "contain"
      }
    ]
  },
  {
    key: "showImageCaptions",
    label: "在图片上显示卡片标题",
    type: "toggle"
  },
  {
    key: "cardTimes",
    label: "每张卡起始秒",
    type: "text"
  },
  {
    key: "timelineLabel",
    label: "轨道小标题",
    type: "text"
  },
  {
    key: "selectedIndex",
    label: "高亮卡序号（从0开始）",
    type: "range",
    min: 0,
    max: 4,
    step: 1
  },
  {
    key: "selectedTime",
    label: "高亮卡时间文字",
    type: "text"
  },
  {
    key: "showHeading",
    label: "显示说明框",
    type: "toggle"
  },
  {
    key: "showGuides",
    label: "显示时间槽虚线",
    type: "toggle"
  },
  {
    key: "accent",
    label: "槽位与选中光晕",
    type: "color"
  },
  {
    key: "underlineColor",
    label: "文字下划线",
    type: "color"
  },
  {
    key: "textColor",
    label: "卡片文字与刻度",
    type: "color"
  },
  {
    key: "headingTextColor",
    label: "说明文字",
    type: "color"
  },
  {
    key: "panelColor",
    label: "轨道底色",
    type: "color"
  },
  {
    key: "paperColor",
    label: "说明框底色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "外框颜色",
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
    key: "enterDuration",
    label: "轨道入场时长",
    type: "range",
    min: 0.1,
    max: 2,
    step: 0.01,
    unit: "s"
  },
  {
    key: "headingAt",
    label: "说明框出现秒",
    type: "range",
    min: 0,
    max: 5,
    step: 0.01,
    unit: "s"
  },
  {
    key: "underlineAt",
    label: "下划线开始秒",
    type: "range",
    min: 0,
    max: 5,
    step: 0.01,
    unit: "s"
  },
  {
    key: "cardEnterDuration",
    label: "单卡入场时长",
    type: "range",
    min: 0.1,
    max: 2,
    step: 0.01,
    unit: "s"
  },
  {
    key: "duration",
    label: "持续时长",
    type: "range",
    min: 1,
    max: 20,
    step: 0.1,
    unit: "s"
  }
] as Control[], capability: {"contentKeys": ["headline1", "headline2", "cards", "card1Src", "card2Src", "card3Src", "card4Src", "card5Src", "cardTimes", "timelineLabel", "selectedTime"], "timingKeys": ["selectedIndex", "enterDuration", "headingAt", "underlineAt", "cardEnterDuration", "duration"], "relations": ["process"], "description": "选卡排入时间轴，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["仅重建运动机制；图片/视频需换成本期素材。"]},
 Component: component(Frame1 as unknown as PureFrame, defaults1, {}, ["card1Src", "card2Src", "card3Src", "card4Src", "card5Src"]),
};
