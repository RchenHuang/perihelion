import type {Control} from "../../../types";

export const paperDefaults = {
  boardWidth: 900, boardHeight: 560, paperColor: "#eee8d3", paperHighlight: "#fffdf2", borderColor: "#c9bfa0", cornerColor: "#b1a17b",
  iconColor: "#29333f", labelColor: "#29333f", iconSize: 58, labelSize: 27, nodeDuration: .38,
  nodes: "1.2|起点|home|700|610\n1.2|资料区|book|900|465\n2.5|观察站|lamp|1120|530\n2.5|休息点|coffee|1300|525\n3.3|工作区|keyboard|1030|725",
  mapImageSrc: "", nodesOnImage: false, imageFit: "contain", enterDuration: .45, startScale: .98,
  showBackdrop: false, backdropColor: "#18232e", offsetX: 0, offsetY: 0, localScale: 1,
};
export const mapControls: Control[] = [
  {key: "nodes", label: "地图节点（可增减、可在画布拖动）", type: "textarea", rows: 6,
    help: "每行：出现秒|地点名称|图标名或图片|X|Y\n坐标是1920×1080舞台坐标；暂停并选中这张卡后，可直接拖动图标修改X/Y。\n图标名：pin / book / lamp / coffee / building / keyboard / mountain / leaf / home / star / compass / none。也可为每个节点上传自己的图片。\n图标与名称共同移动；单条出现时间相对本卡起点。删除全部行会保留空纸卡。",
    rowEditor: {itemLabel: "地点", defaultRow: [".7", "新地点", "pin", "960", "570"], fields: [
      {label: "出现秒", type: "number", min: 0, step: .1}, {label: "地点名称", type: "text"}, {label: "图标名／替换图片", type: "media", accept: "image/*"},
      {label: "X（可直接拖动）", type: "number", min: -3840, step: 1}, {label: "Y（可直接拖动）", type: "number", min: -2160, step: 1},
    ]}},
  {key: "mapImageSrc", label: "替换整张地图图片", type: "media", accept: "image/*", noun: "地图", help: "填入后默认替代原生节点；图片内部不可逐项改字。需要可编辑节点时清空图片，或开启下方叠加节点。"},
  {key: "nodesOnImage", label: "整图上继续叠加可拖动节点", type: "toggle"},
  {key: "imageFit", label: "整图适配", type: "select", options: [{label: "完整显示", value: "contain"}, {label: "裁切铺满", value: "cover"}]},
  {key: "iconSize", label: "地图图标大小", type: "range", min: 20, max: 160, step: 1, unit: "px"},
  {key: "labelSize", label: "地点名字号", type: "range", min: 12, max: 65, step: 1, unit: "px"},
  {key: "nodeDuration", label: "节点显现时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
  {key: "iconColor", label: "原生地图图标颜色", type: "color"}, {key: "labelColor", label: "地点名称颜色", type: "color"},
];
export const paperControls: Control[] = [
  {key: "boardWidth", label: "纸卡宽度", type: "range", min: 360, max: 1600, step: 10, unit: "px"},
  {key: "boardHeight", label: "纸卡高度", type: "range", min: 260, max: 840, step: 10, unit: "px"},
  {key: "paperColor", label: "暖纸底色", type: "color"}, {key: "paperHighlight", label: "内框高光色", type: "color"},
  {key: "borderColor", label: "纸边颜色", type: "color"}, {key: "cornerColor", label: "四角装饰颜色", type: "color"},
  {key: "showBackdrop", label: "显示深色背景（关闭即透明）", type: "toggle"}, {key: "backdropColor", label: "背景颜色", type: "color"},
  {key: "enterDuration", label: "整体入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
  {key: "startScale", label: "整体入场起始比例", type: "range", min: .7, max: 1.2, step: .01, unit: "×"},
  {key: "offsetX", label: "水平微调", type: "range", min: -960, max: 960, step: 1, unit: "px"},
  {key: "offsetY", label: "垂直微调", type: "range", min: -540, max: 540, step: 1, unit: "px"},
  {key: "localScale", label: "整体大小", type: "range", min: .25, max: 1.5, step: .01, unit: "×"},
];
