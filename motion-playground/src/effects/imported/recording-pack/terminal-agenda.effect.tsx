import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {TerminalAgendaFrame as Frame5} from './terminal-agenda/src/TerminalAgenda';
import defaults5 from './terminal-agenda/params.default.json';
export const terminalAgendaDef: EffectDef<ImportedParams> = {
 id: "terminal-agenda", name: "终端目录聚焦", description: "录屏提取 · 终端目录聚焦 · 可改文字、颜色、位置与节奏", selfPosition: true,
 defaults: {...defaults5,duration:17}, controls: [
  {
    key: "file",
    label: "窗口标题",
    type: "text"
  },
  {
    key: "steps",
    label: "步骤与命令",
    type: "textarea",
    rows: 6,
    help: "每行一个步骤：标题|命令一|命令二。最多4步；完成状态仅用于流程演示。"
  },
  {
    key: "stepStarts",
    label: "步骤开始秒数",
    type: "textarea",
    help: "逗号分隔，使用本动效局部秒数，逐项递增。"
  },
  {
    key: "finishAt",
    label: "全部完成时刻",
    type: "range",
    min: 0.5,
    max: 120,
    step: 0.1,
    unit: "s"
  },
  {
    key: "introZoom",
    label: "开场局部放大倍数",
    type: "range",
    min: 1,
    max: 2.5,
    step: 0.05
  },
  {
    key: "zoomDuration",
    label: "放大归位时长",
    type: "range",
    min: 0.15,
    max: 4,
    step: 0.05,
    unit: "s"
  },
  {
    key: "focusZoom",
    label: "切步骤强调放大",
    type: "range",
    min: 1,
    max: 1.3,
    step: 0.01
  },
  {
    key: "focusDuration",
    label: "步骤强调时长",
    type: "range",
    min: 0.2,
    max: 3,
    step: 0.05,
    unit: "s"
  },
  {
    key: "commandCps",
    label: "命令逐字速度",
    type: "range",
    min: 2,
    max: 60,
    step: 1,
    unit: "字/s"
  },
  {
    key: "accent",
    label: "当前步骤青色",
    type: "color"
  },
  {
    key: "successColor",
    label: "已完成绿色",
    type: "color"
  },
  {
    key: "commandColor",
    label: "命令蓝色",
    type: "color"
  },
  {
    key: "textColor",
    label: "当前文字色",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "未来步骤文字",
    type: "color"
  },
  {
    key: "panelColor",
    label: "窗口底色",
    type: "color"
  },
  {
    key: "activePanelColor",
    label: "展开区域底色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "窗口边线",
    type: "color"
  },
  {
    key: "panelOpacity",
    label: "窗口不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "width",
    label: "窗口宽度",
    type: "range",
    min: 280,
    max: 650,
    step: 10,
    unit: "px"
  },
  {
    key: "height",
    label: "窗口高度",
    type: "range",
    min: 650,
    max: 1000,
    step: 10,
    unit: "px"
  },
  {
    key: "fontSize",
    label: "步骤文字大小",
    type: "range",
    min: 16,
    max: 38,
    step: 1,
    unit: "px"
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
] as Control[], capability: {"contentKeys": ["file", "steps", "stepStarts"], "timingKeys": ["finishAt", "introZoom", "zoomDuration", "focusDuration", "commandCps"], "relations": ["process"], "description": "终端目录聚焦，从指定录屏重建；文案、布局和阶段时间均可调整。", "limits": ["示例文案可替换，入场与阶段时间按本期内容调整。"]},
 Component: component(Frame5 as unknown as PureFrame, defaults5, {}, []),
};
