import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame} from './storage-contrast/src/Frame';
import defaults from './storage-contrast/params.default.json';
export const storageContrastDef:EffectDef<ImportedParams>={
 id:"storage-contrast",name:"双列递进对照",description:"双列递进对照 · 可改文案、图标、颜色、位置与节奏",selfPosition:true,
 defaults: {...defaults,duration:6},controls:[
  {
    key: "kicker",
    label: "章节英文眉题",
    type: "text"
  },
  {
    key: "header",
    label: "章节中文说明",
    type: "text"
  },
  {
    key: "leftTitle",
    label: "左侧标题",
    type: "text"
  },
  {
    key: "rightTitle",
    label: "右侧标题",
    type: "text"
  },
  {
    key: "leftRows",
    label: "左侧条目",
    type: "textarea",
    rows: 3,
    help: "每行一条：短标签|说明，最多三条；可按本期内容增减。"
  },
  {
    key: "rightRows",
    label: "右侧条目",
    type: "textarea",
    rows: 3,
    help: "每行一条：短标签|说明，最多三条；可按本期内容增减。"
  },
  {
    key: "leftIcon",
    label: "左侧图标",
    type: "select",
    options: [
      {
        label: "自动匹配文案",
        value: "auto"
      },
      {
        label: "cat",
        value: "cat"
      },
      {
        label: "waveform",
        value: "waveform"
      },
      {
        label: "camera",
        value: "camera"
      },
      {
        label: "image",
        value: "image"
      },
      {
        label: "search",
        value: "search"
      },
      {
        label: "code",
        value: "code"
      },
      {
        label: "document",
        value: "document"
      },
      {
        label: "chart",
        value: "chart"
      },
      {
        label: "database",
        value: "database"
      },
      {
        label: "link",
        value: "link"
      },
      {
        label: "sparkles",
        value: "sparkles"
      },
      {
        label: "question",
        value: "question"
      },
      {
        label: "coins",
        value: "coins"
      },
      {
        label: "scale",
        value: "scale"
      },
      {
        label: "target",
        value: "target"
      },
      {
        label: "check",
        value: "check"
      },
      {
        label: "zap",
        value: "zap"
      },
      {
        label: "shield",
        value: "shield"
      },
      {
        label: "globe",
        value: "globe"
      },
      {
        label: "layers",
        value: "layers"
      },
      {
        label: "box",
        value: "box"
      },
      {
        label: "settings",
        value: "settings"
      },
      {
        label: "brain",
        value: "brain"
      }
    ]
  },
  {
    key: "leftIconSrc",
    label: "左侧自选图标",
    type: "media",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。",
    accept: "image/*",
    noun: "图标"
  },
  {
    key: "rightIcon",
    label: "右侧图标",
    type: "select",
    options: [
      {
        label: "自动匹配文案",
        value: "auto"
      },
      {
        label: "cat",
        value: "cat"
      },
      {
        label: "waveform",
        value: "waveform"
      },
      {
        label: "camera",
        value: "camera"
      },
      {
        label: "image",
        value: "image"
      },
      {
        label: "search",
        value: "search"
      },
      {
        label: "code",
        value: "code"
      },
      {
        label: "document",
        value: "document"
      },
      {
        label: "chart",
        value: "chart"
      },
      {
        label: "database",
        value: "database"
      },
      {
        label: "link",
        value: "link"
      },
      {
        label: "sparkles",
        value: "sparkles"
      },
      {
        label: "question",
        value: "question"
      },
      {
        label: "coins",
        value: "coins"
      },
      {
        label: "scale",
        value: "scale"
      },
      {
        label: "target",
        value: "target"
      },
      {
        label: "check",
        value: "check"
      },
      {
        label: "zap",
        value: "zap"
      },
      {
        label: "shield",
        value: "shield"
      },
      {
        label: "globe",
        value: "globe"
      },
      {
        label: "layers",
        value: "layers"
      },
      {
        label: "box",
        value: "box"
      },
      {
        label: "settings",
        value: "settings"
      },
      {
        label: "brain",
        value: "brain"
      }
    ]
  },
  {
    key: "rightIconSrc",
    label: "右侧自选图标",
    type: "media",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。",
    accept: "image/*",
    noun: "图标"
  },
  {
    key: "leftTimes",
    label: "左侧每条出现秒",
    type: "text"
  },
  {
    key: "rightTimes",
    label: "右侧每条出现秒",
    type: "text"
  },
  {
    key: "leftAt",
    label: "左列标题出现",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "rightAt",
    label: "右列标题出现",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "入场时长",
    type: "range",
    min: 0.05,
    max: 2,
    step: 0.01,
    unit: "s"
  },
  {
    key: "showHeader",
    label: "显示章节眉题",
    type: "toggle"
  },
  {
    key: "accent",
    label: "右列与眉题强调色",
    type: "color"
  },
  {
    key: "textColor",
    label: "左列与标题文字",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "条目短标签颜色",
    type: "color"
  },
  {
    key: "panelColor",
    label: "半透明面板颜色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "左列面板边框",
    type: "color"
  },
  {
    key: "panelOpacity",
    label: "面板透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.05
  },
  {
    key: "width",
    label: "整组宽度",
    type: "range",
    min: 360,
    max: 1400,
    step: 10
  },
  {
    key: "columnGap",
    label: "两列间距",
    type: "range",
    min: 10,
    max: 150,
    step: 2
  },
  {
    key: "rowHeight",
    label: "条目高度",
    type: "range",
    min: 40,
    max: 110,
    step: 2
  },
  {
    key: "rowGap",
    label: "条目间距",
    type: "range",
    min: 4,
    max: 40,
    step: 1
  },
  {
    key: "titleSize",
    label: "列标题字号",
    type: "range",
    min: 18,
    max: 70,
    step: 1
  },
  {
    key: "bodySize",
    label: "条目字号",
    type: "range",
    min: 16,
    max: 56,
    step: 1
  },
  {
    key: "position",
    label: "落位",
    type: "select",
    options: [
      {
        label: "参考左侧",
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
    step: 1
  },
  {
    key: "offsetY",
    label: "垂直偏移",
    type: "range",
    min: -540,
    max: 540,
    step: 1
  },
  {
    key: "scale",
    label: "整体大小",
    type: "range",
    min: 0.25,
    max: 3,
    step: 0.05
  }
] as Control[],capability:{"visualFamily": "storage-contrast", "relations": ["comparison"], "description": "双列递进对照，按参考视频重建，支持修改文案、颜色、布局及阶段时间。", "contentKeys": ["kicker", "header", "leftTitle", "rightTitle", "leftRows", "rightRows", "leftIcon", "leftIconSrc", "rightIcon", "rightIconSrc", "leftTimes", "rightTimes", "position"], "timingKeys": ["leftTimes", "rightTimes", "leftAt", "rightAt", "enterDuration"], "limits": ["图标支持auto按本期文案匹配、AI指定select目录中的图标名，以及真实上传图片优先覆盖；不要编造图标网络地址或品牌标识。", "各时间参数为卡片局部秒数，卡片起止时间由实际字幕安排。"]},
 Component:component(Frame as unknown as PureFrame,defaults,["leftIconSrc", "rightIconSrc"]),
};
