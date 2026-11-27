import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {KeywordImpactFrame as Frame} from './keyword-impact/src/KeywordImpact';
import defaults from './keyword-impact/params.default.json';
export const keywordImpactDef:EffectDef<ImportedParams>={
 id:"keyword-impact",name:"特点大字强调",description:"特点大字强调 · 可改文字、颜色、位置与节奏",selfPosition:true,
 defaults: {...defaults,duration:7},controls:[
  {
    key: "keyword",
    label: "主词（建议1–4字，长字自动缩小）",
    type: "text"
  },
  {
    key: "subtitle",
    label: "英文 / 辅助短句",
    type: "text"
  },
  {
    key: "showSubtitle",
    label: "显示辅助短句",
    type: "toggle"
  },
  {
    key: "showHeader",
    label: "显示顶部章节眉题",
    type: "toggle"
  },
  {
    key: "headerEyebrow",
    label: "眉题英文",
    type: "text"
  },
  {
    key: "headerSubtitle",
    label: "眉题中文",
    type: "text"
  },
  {
    key: "accent",
    label: "主词强调色",
    type: "color"
  },
  {
    key: "textColor",
    label: "辅助短句颜色",
    type: "color"
  },
  {
    key: "headerAccent",
    label: "眉题强调色（文字及竖线）",
    type: "color"
  },
  {
    key: "headerTextColor",
    label: "眉题中文颜色",
    type: "color"
  },
  {
    key: "shadowColor",
    label: "阴影颜色",
    type: "color"
  },
  {
    key: "shadowBlur",
    label: "阴影柔化",
    type: "range",
    min: 0,
    max: 24,
    step: 1,
    unit: "px"
  },
  {
    key: "shadowY",
    label: "阴影垂直距离",
    type: "range",
    min: -20,
    max: 20,
    step: 1,
    unit: "px"
  },
  {
    key: "fontSize",
    label: "主词字号",
    type: "range",
    min: 40,
    max: 220,
    step: 1,
    unit: "px"
  },
  {
    key: "subtitleSize",
    label: "辅助短句字号",
    type: "range",
    min: 12,
    max: 56,
    step: 1,
    unit: "px"
  },
  {
    key: "subtitleSpacing",
    label: "英文字符间距",
    type: "range",
    min: 0,
    max: 12,
    step: 0.5,
    unit: "px"
  },
  {
    key: "subtitleGap",
    label: "主词与辅助短句间距",
    type: "range",
    min: 0,
    max: 100,
    step: 1,
    unit: "px"
  },
  {
    key: "delay",
    label: "入场等待",
    type: "range",
    min: 0,
    max: 20,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "收缩落定时长",
    type: "range",
    min: 0.05,
    max: 5,
    step: 0.01,
    unit: "s"
  },
  {
    key: "fadeDuration",
    label: "淡入时长",
    type: "range",
    min: 0.03,
    max: 5,
    step: 0.01,
    unit: "s"
  },
  {
    key: "startScale",
    label: "起始冲击倍率",
    type: "range",
    min: 1,
    max: 2,
    step: 0.01,
    unit: "×"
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
    min: 0.15,
    max: 3,
    step: 0.05,
    unit: "×"
  }
] as Control[],capability:{"visualFamily": "keyword-impact", "relations": ["statement"], "description": "特点大字强调，按参考视频重建，支持修改文案、颜色、布局及阶段时间。", "contentKeys": ["keyword", "subtitle", "headerEyebrow", "headerSubtitle"], "timingKeys": ["enterDuration", "fadeDuration"], "limits": ["强调词是本期给定的特点，不自动推断评价或造出百分比。", "各时间参数为卡片局部秒数，卡片起止时间由实际字幕安排。"]},
 Component:component(Frame as unknown as PureFrame,defaults,[]),
};
