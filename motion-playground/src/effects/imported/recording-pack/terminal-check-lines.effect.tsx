import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {TerminalCheckLinesFrame as Frame6} from './terminal-check-lines/src/TerminalCheckLines';
import defaults6 from './terminal-check-lines/params.default.json';
export const terminalCheckLinesDef: EffectDef<ImportedParams> = {
 id: "terminal-check-lines", name: "逐字命令打勾", description: "录屏提取 · 逐字命令打勾 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults6,duration:4}, controls: [
  {
    key: "title",
    label: "任务标题",
    type: "text"
  },
  {
    key: "file",
    label: "终端标题",
    type: "text"
  },
  {
    key: "lines",
    label: "命令行文字",
    type: "textarea",
    rows: 5,
    help: "每行一条，最多6条。勾选是视觉演示，不会执行命令。"
  },
  {
    key: "lineStarts",
    label: "各行开始秒数",
    type: "textarea",
    help: "逗号分隔，本动效局部秒数。"
  },
  {
    key: "checkTimes",
    label: "各行打勾时刻",
    type: "textarea",
    help: "逗号分隔的绝对局部秒数，实际勾选不会早于该行文字打完。"
  },
  {
    key: "cps",
    label: "逐字速度",
    type: "range",
    min: 2,
    max: 60,
    step: 1,
    unit: "字/s"
  },
  {
    key: "width",
    label: "卡片宽度",
    type: "range",
    min: 300,
    max: 1000,
    step: 10,
    unit: "px"
  },
  {
    key: "fontSize",
    label: "命令字号",
    type: "range",
    min: 16,
    max: 48,
    step: 1,
    unit: "px"
  },
  {
    key: "lineGap",
    label: "命令行距",
    type: "range",
    min: 30,
    max: 100,
    step: 2,
    unit: "px"
  },
  {
    key: "showWindowBar",
    label: "显示终端标题栏",
    type: "toggle"
  },
  {
    key: "enterDuration",
    label: "淡入时长",
    type: "range",
    min: 0.05,
    max: 2,
    step: 0.05,
    unit: "s"
  },
  {
    key: "accent",
    label: "左侧强调线",
    type: "color"
  },
  {
    key: "commandColor",
    label: "逐字命令蓝色",
    type: "color"
  },
  {
    key: "successColor",
    label: "完成勾选绿色",
    type: "color"
  },
  {
    key: "textColor",
    label: "标题文字",
    type: "color"
  },
  {
    key: "panelColor",
    label: "面板底色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "窗口边线",
    type: "color"
  },
  {
    key: "panelOpacity",
    label: "面板不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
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
] as Control[], capability: {"contentKeys": ["title", "file", "lines", "lineStarts", "checkTimes"], "timingKeys": ["cps", "lineGap", "enterDuration"], "relations": ["process"], "description": "逐字命令打勾，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["示例文案可替换，入场与阶段时间按本期内容调整。"]},
 Component: component(Frame6 as unknown as PureFrame, defaults6, {}, []),
};
