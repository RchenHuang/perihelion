import type {Control,EffectDef} from '../../types';
import type {ImportedParams} from '../runtime';
import {component,type PureFrame} from './runtime';
import {Frame as Frame} from './semantic-feature-stack/src/Frame';
import defaults from './semantic-feature-stack/params.default.json';
export const semanticFeatureStackDef:EffectDef<ImportedParams>={
 id:"semantic-feature-stack",name:"语义图标条列",description:"语义图标条列 · 可改文案、图标、颜色、位置与节奏",selfPosition:true,
 defaults: {...defaults,duration:6},controls:[
  {
    key: "title1",
    label: "第1条标题",
    type: "text"
  },
  {
    key: "english1",
    label: "第1条英文小字",
    type: "text"
  },
  {
    key: "icon1",
    label: "第1条内置图标",
    type: "select",
    options: [
      {
        label: "按文案自动判断",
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
        label: "容器",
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
    label: "第1条替换图标图片",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "title2",
    label: "第2条标题",
    type: "text"
  },
  {
    key: "english2",
    label: "第2条英文小字",
    type: "text"
  },
  {
    key: "icon2",
    label: "第2条内置图标",
    type: "select",
    options: [
      {
        label: "按文案自动判断",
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
        label: "容器",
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
    label: "第2条替换图标图片",
    type: "media",
    accept: "image/*",
    noun: "图标",
    help: "上传图片覆盖内置图标；清除后恢复图标名称或auto自动匹配。请使用实际上传后的素材路径。"
  },
  {
    key: "title3",
    label: "第3条标题",
    type: "text"
  },
  {
    key: "english3",
    label: "第3条英文小字",
    type: "text"
  },
  {
    key: "icon3",
    label: "第3条内置图标",
    type: "select",
    options: [
      {
        label: "按文案自动判断",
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
        label: "容器",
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
    label: "第3条替换图标图片",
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
    key: "cardWidth",
    label: "卡片宽度",
    type: "range",
    min: 260,
    max: 820,
    step: 10,
    unit: "px"
  },
  {
    key: "cardHeight",
    label: "卡片高度",
    type: "range",
    min: 80,
    max: 180,
    step: 2,
    unit: "px"
  },
  {
    key: "rowGap",
    label: "卡片间距",
    type: "range",
    min: 0,
    max: 100,
    step: 1,
    unit: "px"
  },
  {
    key: "titleSize",
    label: "标题字号",
    type: "range",
    min: 16,
    max: 54,
    step: 1,
    unit: "px"
  },
  {
    key: "englishSize",
    label: "英文小字字号",
    type: "range",
    min: 10,
    max: 28,
    step: 1,
    unit: "px"
  },
  {
    key: "iconSize",
    label: "线性图标大小",
    type: "range",
    min: 18,
    max: 44,
    step: 1,
    unit: "px"
  },
  {
    key: "item1At",
    label: "第1条入场秒数",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "item2At",
    label: "第2条入场秒数",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "item3At",
    label: "第3条入场秒数",
    type: "range",
    min: 0,
    max: 30,
    step: 0.01,
    unit: "s"
  },
  {
    key: "enterDuration",
    label: "单条入场时长",
    type: "range",
    min: 0.05,
    max: 2,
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
    key: "enterBlur",
    label: "入场去模糊幅度",
    type: "range",
    min: 0,
    max: 12,
    step: 0.5,
    unit: "px"
  },
  {
    key: "accent",
    label: "图标与图标框主色",
    type: "color"
  },
  {
    key: "textColor",
    label: "标题文字色",
    type: "color"
  },
  {
    key: "mutedColor",
    label: "英文小字颜色",
    type: "color"
  },
  {
    key: "panelColor",
    label: "卡片底色",
    type: "color"
  },
  {
    key: "borderColor",
    label: "卡片边线色",
    type: "color"
  },
  {
    key: "iconPanelColor",
    label: "图标底板色",
    type: "color"
  },
  {
    key: "panelOpacity",
    label: "卡片底色不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "borderOpacity",
    label: "卡片边线不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  },
  {
    key: "iconPanelOpacity",
    label: "图标底板不透明度",
    type: "range",
    min: 0,
    max: 1,
    step: 0.01
  }
] as Control[],capability:{"visualFamily": "semantic-feature-stack", "relations": ["enumeration"], "description": "语义图标条列，按参考视频重建，支持修改文案、颜色、布局及阶段时间。", "contentKeys": ["title1", "english1", "icon1", "icon1Src", "title2", "english2", "icon2", "icon2Src", "title3", "english3", "icon3", "icon3Src", "position"], "timingKeys": ["item1At", "item2At", "item3At", "enterDuration"], "limits": ["图标支持auto按本期文案匹配、AI指定select目录中的图标名，以及真实上传图片优先覆盖；不要编造图标网络地址或品牌标识。", "各时间参数为卡片局部秒数，卡片起止时间由实际字幕安排。"], "fixedItemCount": 3, "itemTextKeys": ["title1", "title2", "title3"], "usageExamples": [{"label": "按内容自动选图标", "sourceExample": "展示相册搜猫、听歌识曲和拍照搜题三种功能。", "expression": "三个条目分别匹配猫、声波、相机线图标；图标不是功能已经执行的证明。", "parameterOverrides": {"title1": "相册搜猫", "title2": "听歌识曲", "title3": "拍照搜题", "icon1": "cat", "icon2": "waveform", "icon3": "camera", "icon1Src": "", "icon2Src": "", "icon3Src": ""}}]},
 Component:component(Frame as unknown as PureFrame,defaults,["icon1Src", "icon2Src", "icon3Src"]),
};
