import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame} from './guided-setup-steps/src/Frame';
import defaults from './guided-setup-steps/params.default.json';
export const guidedSetupStepsDef:EffectDef<ImportedParams>={
 id:"guided-setup-steps",name:"开通步骤导轨",description:"开通步骤导轨 · 可改文案、图标、颜色、位置与节奏",selfPosition:true,
 defaults: {...defaults,duration:8},controls:[
  {
    key: "headerEyebrow",
    label: "章节英文标签",
    type: "text"
  },
  {
    key: "headerSubtitle",
    label: "章节中文说明",
    type: "text"
  },
  {
    key: "showHeader",
    label: "显示章节玻璃标签",
    type: "toggle"
  },
  {
    key: "number1",
    label: "第1步编号",
    type: "text"
  },
  {
    key: "title1",
    label: "第1步标题",
    type: "text"
  },
  {
    key: "english1",
    label: "第1步英文小字",
    type: "text"
  },
  {
    key: "icon1",
    label: "第1步内置图标",
    type: "select",
    options: [
      {
        label: "按本条文案自动判断",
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
        label: "连接",
        value: "link"
      },
      {
        label: "星光",
        value: "sparkles"
      },
      {
        label: "疑问",
        value: "question"
      },
      {
        label: "费用",
        value: "coins"
      },
      {
        label: "权衡",
        value: "scale"
      },
      {
        label: "目标",
        value: "target"
      },
      {
        label: "完成",
        value: "check"
      },
      {
        label: "速度",
        value: "zap"
      },
      {
        label: "安全",
        value: "shield"
      },
      {
        label: "网络",
        value: "globe"
      },
      {
        label: "分层",
        value: "layers"
      },
      {
        label: "容器（通用图形）",
        value: "box"
      },
      {
        label: "设置",
        value: "settings"
      },
      {
        label: "思考",
        value: "brain"
      }
    ]
  },
  {
    key: "icon1Src",
    label: "第1步替换图标或真实Logo",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "number2",
    label: "第2步编号",
    type: "text"
  },
  {
    key: "title2",
    label: "第2步标题",
    type: "text"
  },
  {
    key: "english2",
    label: "第2步英文小字",
    type: "text"
  },
  {
    key: "icon2",
    label: "第2步内置图标",
    type: "select",
    options: [
      {
        label: "按本条文案自动判断",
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
        label: "连接",
        value: "link"
      },
      {
        label: "星光",
        value: "sparkles"
      },
      {
        label: "疑问",
        value: "question"
      },
      {
        label: "费用",
        value: "coins"
      },
      {
        label: "权衡",
        value: "scale"
      },
      {
        label: "目标",
        value: "target"
      },
      {
        label: "完成",
        value: "check"
      },
      {
        label: "速度",
        value: "zap"
      },
      {
        label: "安全",
        value: "shield"
      },
      {
        label: "网络",
        value: "globe"
      },
      {
        label: "分层",
        value: "layers"
      },
      {
        label: "容器（通用图形）",
        value: "box"
      },
      {
        label: "设置",
        value: "settings"
      },
      {
        label: "思考",
        value: "brain"
      }
    ]
  },
  {
    key: "icon2Src",
    label: "第2步替换图标或真实Logo",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "number3",
    label: "第3步编号",
    type: "text"
  },
  {
    key: "title3",
    label: "第3步标题",
    type: "text"
  },
  {
    key: "english3",
    label: "第3步英文小字",
    type: "text"
  },
  {
    key: "icon3",
    label: "第3步内置图标",
    type: "select",
    options: [
      {
        label: "按本条文案自动判断",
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
        label: "连接",
        value: "link"
      },
      {
        label: "星光",
        value: "sparkles"
      },
      {
        label: "疑问",
        value: "question"
      },
      {
        label: "费用",
        value: "coins"
      },
      {
        label: "权衡",
        value: "scale"
      },
      {
        label: "目标",
        value: "target"
      },
      {
        label: "完成",
        value: "check"
      },
      {
        label: "速度",
        value: "zap"
      },
      {
        label: "安全",
        value: "shield"
      },
      {
        label: "网络",
        value: "globe"
      },
      {
        label: "分层",
        value: "layers"
      },
      {
        label: "容器（通用图形）",
        value: "box"
      },
      {
        label: "设置",
        value: "settings"
      },
      {
        label: "思考",
        value: "brain"
      }
    ]
  },
  {
    key: "icon3Src",
    label: "第3步替换图标或真实Logo",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "position",
    label: "整体落位",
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
    label: "步骤卡宽度",
    type: "range",
    min: 320,
    max: 1000,
    step: 10,
    unit: "px"
  },
  {
    key: "rowHeight",
    label: "步骤卡高度",
    type: "range",
    min: 84,
    max: 150,
    step: 2,
    unit: "px"
  },
  {
    key: "rowGap",
    label: "步骤间距",
    type: "range",
    min: 20,
    max: 140,
    step: 2,
    unit: "px"
  },
  {
    key: "titleSize",
    label: "标题字号",
    type: "range",
    min: 18,
    max: 48,
    step: 1,
    unit: "px"
  },
  {
    key: "englishSize",
    label: "英文小字字号",
    type: "range",
    min: 10,
    max: 24,
    step: 1,
    unit: "px"
  },
  {
    key: "iconSize",
    label: "步骤图标大小",
    type: "range",
    min: 18,
    max: 54,
    step: 1,
    unit: "px"
  },
  {
    key: "headerAt",
    label: "章节标签入场秒",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "item1At",
    label: "第1步入场秒",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "item2At",
    label: "第2步入场秒",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "item3At",
    label: "第3步入场秒",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "单项入场时长",
    type: "range",
    min: 0.05,
    max: 3,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDistance",
    label: "入场上移距离",
    type: "range",
    min: 0,
    max: 80,
    step: 1,
    unit: "px"
  },
  {
    key: "showLines",
    label: "显示编号下方推进竖线",
    type: "toggle"
  },
  {
    key: "line1At",
    label: "第一段竖线起始秒",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "line2At",
    label: "第二段竖线起始秒",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "lineDuration",
    label: "竖线描画时长",
    type: "range",
    min: 0.05,
    max: 3,
    step: 0.01,
    unit: "s"
  },
  {
    key: "lineLength",
    label: "圆心到竖线末端长度",
    type: "range",
    min: 24,
    max: 160,
    step: 1,
    unit: "px"
  },
  {
    key: "accent",
    label: "章节与编号橙色",
    type: "color"
  },
  {
    key: "textColor",
    label: "步骤标题颜色",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "步骤英文颜色",
    type: "color"
  },
  {
    key: "headerTextColor",
    label: "章节中文颜色",
    type: "color"
  },
  {
    key: "icon1Color",
    label: "第一步内置图标颜色",
    type: "color"
  },
  {
    key: "icon2Color",
    label: "第二步内置图标颜色",
    type: "color"
  },
  {
    key: "icon3Color",
    label: "第三步内置图标颜色",
    type: "color"
  },
  {
    key: "panelColor",
    label: "玻璃面板底色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "玻璃面板边线",
    type: "color"
  },
  {
    key: "lineColor",
    label: "推进竖线颜色",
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
    key: "borderOpacity",
    label: "面板边线不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "lineOpacity",
    label: "推进竖线不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  }
] as Control[],capability:{"visualFamily": "guided-setup-steps", "relations": ["sequence"], "description": "开通步骤导轨，按参考视频重建，支持修改文案、颜色、布局及阶段时间。", "contentKeys": ["headerEyebrow", "headerSubtitle", "number1", "title1", "english1", "icon1", "icon1Src", "number2", "title2", "english2", "icon2", "icon2Src", "number3", "title3", "english3", "icon3", "icon3Src", "position"], "timingKeys": ["headerAt", "item1At", "item2At", "item3At", "enterDuration", "line1At", "line2At", "lineDuration"], "limits": ["图标支持auto按本期文案匹配、AI指定select目录中的图标名，以及真实上传图片优先覆盖；不要编造图标网络地址或品牌标识。", "各时间参数为卡片局部秒数，卡片起止时间由实际字幕安排。"]},
 Component:component(Frame as unknown as PureFrame,defaults,["icon1Src", "icon2Src", "icon3Src"]),
};
