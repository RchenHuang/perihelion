import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame} from './focus-agenda/src/Frame';
import defaults from './focus-agenda/params.default.json';
export const focusAgendaDef:EffectDef<ImportedParams>={
 id:"focus-agenda",name:"三项焦点目录",description:"三项焦点目录 · 可改文案、图标、颜色、位置与节奏",selfPosition:true,
 defaults: {...defaults,duration:9},controls:[
  {
    key: "showHeading",
    label: "显示上方标题",
    type: "toggle"
  },
  {
    key: "heading",
    label: "上方英文标题",
    type: "text"
  },
  {
    key: "subheading",
    label: "上方中文说明",
    type: "text"
  },
  {
    key: "hideHeadingOnFocus",
    label: "聚焦后隐藏上方标题",
    type: "toggle"
  },
  {
    key: "title1",
    label: "第1项中文标题",
    type: "text"
  },
  {
    key: "english1",
    label: "第1项英文说明",
    type: "text"
  },
  {
    key: "accent1",
    label: "第1项编号 / 图标 / 焦点色",
    type: "color"
  },
  {
    key: "title1Color",
    label: "第1项标题颜色",
    type: "color"
  },
  {
    key: "english1Color",
    label: "第1项英文颜色",
    type: "color"
  },
  {
    key: "icon1",
    label: "第1项内置图标",
    type: "select",
    options: [
      {
        label: "自动匹配文字",
        value: "auto"
      },
      {
        label: "猫",
        value: "cat"
      },
      {
        label: "音频波形",
        value: "waveform"
      },
      {
        label: "相机",
        value: "camera"
      },
      {
        label: "图片",
        value: "image"
      },
      {
        label: "搜索",
        value: "search"
      },
      {
        label: "代码",
        value: "code"
      },
      {
        label: "文档",
        value: "document"
      },
      {
        label: "图表",
        value: "chart"
      },
      {
        label: "数据库",
        value: "database"
      },
      {
        label: "链接",
        value: "link"
      },
      {
        label: "星光",
        value: "sparkles"
      },
      {
        label: "问号",
        value: "question"
      },
      {
        label: "金币",
        value: "coins"
      },
      {
        label: "天平",
        value: "scale"
      },
      {
        label: "目标",
        value: "target"
      },
      {
        label: "核对",
        value: "check"
      },
      {
        label: "闪电",
        value: "zap"
      },
      {
        label: "盾牌",
        value: "shield"
      },
      {
        label: "地球",
        value: "globe"
      },
      {
        label: "层级",
        value: "layers"
      },
      {
        label: "方盒",
        value: "box"
      },
      {
        label: "设置",
        value: "settings"
      },
      {
        label: "大脑",
        value: "brain"
      }
    ]
  },
  {
    key: "icon1Src",
    label: "第1项替换图标图片",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "item1At",
    label: "第1项入场时间",
    type: "range",
    min: 0,
    max: 30,
    step: 0.05,
    unit: "s"
  },
  {
    key: "title2",
    label: "第2项中文标题",
    type: "text"
  },
  {
    key: "english2",
    label: "第2项英文说明",
    type: "text"
  },
  {
    key: "accent2",
    label: "第2项编号 / 图标 / 焦点色",
    type: "color"
  },
  {
    key: "title2Color",
    label: "第2项标题颜色",
    type: "color"
  },
  {
    key: "english2Color",
    label: "第2项英文颜色",
    type: "color"
  },
  {
    key: "icon2",
    label: "第2项内置图标",
    type: "select",
    options: [
      {
        label: "自动匹配文字",
        value: "auto"
      },
      {
        label: "猫",
        value: "cat"
      },
      {
        label: "音频波形",
        value: "waveform"
      },
      {
        label: "相机",
        value: "camera"
      },
      {
        label: "图片",
        value: "image"
      },
      {
        label: "搜索",
        value: "search"
      },
      {
        label: "代码",
        value: "code"
      },
      {
        label: "文档",
        value: "document"
      },
      {
        label: "图表",
        value: "chart"
      },
      {
        label: "数据库",
        value: "database"
      },
      {
        label: "链接",
        value: "link"
      },
      {
        label: "星光",
        value: "sparkles"
      },
      {
        label: "问号",
        value: "question"
      },
      {
        label: "金币",
        value: "coins"
      },
      {
        label: "天平",
        value: "scale"
      },
      {
        label: "目标",
        value: "target"
      },
      {
        label: "核对",
        value: "check"
      },
      {
        label: "闪电",
        value: "zap"
      },
      {
        label: "盾牌",
        value: "shield"
      },
      {
        label: "地球",
        value: "globe"
      },
      {
        label: "层级",
        value: "layers"
      },
      {
        label: "方盒",
        value: "box"
      },
      {
        label: "设置",
        value: "settings"
      },
      {
        label: "大脑",
        value: "brain"
      }
    ]
  },
  {
    key: "icon2Src",
    label: "第2项替换图标图片",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "item2At",
    label: "第2项入场时间",
    type: "range",
    min: 0,
    max: 30,
    step: 0.05,
    unit: "s"
  },
  {
    key: "title3",
    label: "第3项中文标题",
    type: "text"
  },
  {
    key: "english3",
    label: "第3项英文说明",
    type: "text"
  },
  {
    key: "accent3",
    label: "第3项编号 / 图标 / 焦点色",
    type: "color"
  },
  {
    key: "title3Color",
    label: "第3项标题颜色",
    type: "color"
  },
  {
    key: "english3Color",
    label: "第3项英文颜色",
    type: "color"
  },
  {
    key: "icon3",
    label: "第3项内置图标",
    type: "select",
    options: [
      {
        label: "自动匹配文字",
        value: "auto"
      },
      {
        label: "猫",
        value: "cat"
      },
      {
        label: "音频波形",
        value: "waveform"
      },
      {
        label: "相机",
        value: "camera"
      },
      {
        label: "图片",
        value: "image"
      },
      {
        label: "搜索",
        value: "search"
      },
      {
        label: "代码",
        value: "code"
      },
      {
        label: "文档",
        value: "document"
      },
      {
        label: "图表",
        value: "chart"
      },
      {
        label: "数据库",
        value: "database"
      },
      {
        label: "链接",
        value: "link"
      },
      {
        label: "星光",
        value: "sparkles"
      },
      {
        label: "问号",
        value: "question"
      },
      {
        label: "金币",
        value: "coins"
      },
      {
        label: "天平",
        value: "scale"
      },
      {
        label: "目标",
        value: "target"
      },
      {
        label: "核对",
        value: "check"
      },
      {
        label: "闪电",
        value: "zap"
      },
      {
        label: "盾牌",
        value: "shield"
      },
      {
        label: "地球",
        value: "globe"
      },
      {
        label: "层级",
        value: "layers"
      },
      {
        label: "方盒",
        value: "box"
      },
      {
        label: "设置",
        value: "settings"
      },
      {
        label: "大脑",
        value: "brain"
      }
    ]
  },
  {
    key: "icon3Src",
    label: "第3项替换图标图片",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "item3At",
    label: "第3项入场时间",
    type: "range",
    min: 0,
    max: 30,
    step: 0.05,
    unit: "s"
  },
  {
    key: "focusIndex",
    label: "焦点序号（0=无焦点，1–3=对应项）",
    type: "range",
    min: 0,
    max: 3,
    step: 1
  },
  {
    key: "focusAt",
    label: "开始聚焦时间",
    type: "range",
    min: 0,
    max: 60,
    step: 0.05,
    unit: "s"
  },
  {
    key: "focusSchedule",
    label: "可选自动焦点时间表",
    type: "textarea",
    rows: 5,
    help: "每行：局部秒数|焦点序号。0=恢复全亮，1/2/3=对应项。空白使用上方焦点与开始时间；填表后整表优先。例如：6.7|1\n10|2\n13|3\n16|0。无效行忽略，同秒最后一行优先。"
  },
  {
    key: "focusTransition",
    label: "焦点切换时长",
    type: "range",
    min: 0.05,
    max: 2,
    step: 0.05,
    unit: "s"
  },
  {
    key: "focusDip",
    label: "首次聚焦前短暂淡出（原片节奏）",
    type: "toggle"
  },
  {
    key: "inactiveOpacity",
    label: "其他项整体亮度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.02
  },
  {
    key: "headingColor",
    label: "上方标题颜色",
    type: "color"
  },
  {
    key: "subheadingColor",
    label: "上方说明颜色",
    type: "color"
  },
  {
    key: "panelColor",
    label: "面板底色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "普通细边框",
    type: "color"
  },
  {
    key: "numberTextColor",
    label: "聚焦后编号文字",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "失焦图标灰色",
    type: "color"
  },
  {
    key: "panelOpacity",
    label: "面板透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.02
  },
  {
    key: "enterDuration",
    label: "逐项入场时长",
    type: "range",
    min: 0.05,
    max: 3,
    step: 0.05,
    unit: "s"
  },
  {
    key: "enterDistance",
    label: "入场上移距离",
    type: "range",
    min: 0,
    max: 120,
    step: 1,
    unit: "px"
  },
  {
    key: "rowHeight",
    label: "单项高度",
    type: "range",
    min: 64,
    max: 140,
    step: 1,
    unit: "px"
  },
  {
    key: "rowGap",
    label: "项目间距",
    type: "range",
    min: 0,
    max: 48,
    step: 1,
    unit: "px"
  },
  {
    key: "width",
    label: "整组宽度",
    type: "range",
    min: 420,
    max: 1200,
    step: 10,
    unit: "px"
  },
  {
    key: "titleFontSize",
    label: "中文标题字号",
    type: "range",
    min: 18,
    max: 44,
    step: 1,
    unit: "px"
  },
  {
    key: "englishFontSize",
    label: "英文说明字号",
    type: "range",
    min: 10,
    max: 24,
    step: 1,
    unit: "px"
  },
  {
    key: "headingFontSize",
    label: "上方标题字号",
    type: "range",
    min: 16,
    max: 44,
    step: 1,
    unit: "px"
  },
  {
    key: "position",
    label: "快捷落位",
    type: "select",
    options: [
      {
        label: "原片左上",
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
    label: "整组大小",
    type: "range",
    min: 0.4,
    max: 3,
    step: 0.05,
    unit: "×"
  },
  {
    key: "duration",
    label: "建议卡片时长（核心完成后保持）",
    type: "range",
    min: 1,
    max: 60,
    step: 0.1,
    unit: "s"
  }
] as Control[],capability:{"visualFamily": "focus-agenda", "relations": ["enumeration"], "description": "三项焦点目录，按参考视频重建，支持修改文案、颜色、布局及阶段时间。", "contentKeys": ["heading", "subheading", "title1", "english1", "icon1", "icon1Src", "title2", "english2", "icon2", "icon2Src", "title3", "english3", "icon3", "icon3Src", "focusSchedule", "position"], "timingKeys": ["item1At", "item2At", "item3At", "focusAt", "focusSchedule", "enterDuration", "duration"], "limits": ["图标支持auto按本期文案匹配、AI指定select目录中的图标名，以及真实上传图片优先覆盖；不要编造图标网络地址或品牌标识。", "各时间参数为卡片局部秒数，卡片起止时间由实际字幕安排。", "focusIndex=0表示不选中；1/2/3选择对应项。选择后其他项变暗；focusSchedule可以按本期讲解轮换，不能把变暗解释为删除或否定。"]},
 Component:component(Frame as unknown as PureFrame,defaults,["icon1Src", "icon2Src", "icon3Src"]),
};
