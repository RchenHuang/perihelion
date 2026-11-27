import {useContext} from 'react';
import type {EffectDef, EffectProps} from '../../types';
import {FxSpeedContext} from '../../useAnimation';
import {importedStyle, stringParam, useImportedAssets, useImportedTime, type ImportedParams} from '../runtime';
import {ICON_NAMES} from '../insight-pack/semantic-feature-stack/src/icons';
import {parseNodes} from './model';
import {SceneFrame} from './SceneFrame';

function AdaptiveScene({params, playToken}: EffectProps<ImportedParams>) {
  const speed = useContext(FxSpeedContext);
  const start = params.__start, end = params.__end;
  const duration = typeof start === 'number' && typeof end === 'number' && Number.isFinite(start) && Number.isFinite(end) && end > start
    ? (end - start) * (speed > 0 ? speed : 1) : undefined;
  const p: ImportedParams = {...adaptiveSceneDef.defaults, ...params, ...(duration === undefined ? {} : {duration})};
  const time = useImportedTime(p, playToken);
  const assets = useImportedAssets(parseNodes(p.nodes).map(node => node.src), 'scene-pack', stringParam(p.fontFamily, 'PingFang SC'));
  return <div className="hud adaptive-scene" style={importedStyle(p)} data-motion-ready={assets.ready} data-motion-error={assets.error || undefined}>
    {assets.error ? <div role="alert" style={{color: '#ff5360', padding: 40}}>{assets.error}</div> : <SceneFrame params={p} time={time}/>}
  </div>;
}

export const adaptiveSceneDef: EffectDef<ImportedParams> = {
  id: "adaptive-scene",
  name: "场景 · 自适应运镜",
  description: "可增减元素的连续场景 · 横向流程、纵向步骤与自由分组 · 镜头聚焦、跟随、拉远和展开",
  selfPosition: true,
  tags: ['逐条落位', '生长描画', '取景重构'],
  defaults: {
    layout: 'horizontal', cameraMode: 'script',
    nodes: 'source|paper|资料与需求|整理目标、素材与要求。|document||0|输入\nai|icon|AI|整理与处理|sparkles||0|处理\nresult|code|生成结果|输入资料\\n生成结果\\n检查并交付|code||0|输出',
    edges: '',
    shots: '0|overview|all|0.8\n0.8|focus|result|0.8\n5.2|unfold|all|0.8',
    duration: 12, nodeGap: 100, enterDuration: .5, shotDuration: .8, minReadableZoom: .65,
    fontFamily: 'PingFang SC', fontSize: 28,
    panelColor: '#242428', textColor: '#f4f5f7', mutedColor: '#b1b4bc', paperColor: '#f4f3ed', paperTextColor: '#25272d', accentColor: '#50d3ee', highlightColor: '#f5d85b',
    localScale: 1, offsetX: 0, offsetY: 0,
  },
  controls: [
    {key: "nodes", label: "场景元素（可增减、重排和替换素材）", type: 'textarea', rows: 6,
      help: '每行：元素ID|类型|标题|正文|图标|图片路径|出现秒|分组\n元素ID用于连线和镜头定位，修改标题后仍应保留ID；ID请使用不同的简短英文或数字。正文输入\\n可换行，不要把一段正文拆成多行元素。类型可选纸卡、纯文字、代码卡、图片、图标、数字和横条。\n数字正文第1行填写原样数值，\\n后填写说明；横条正文每项填写“名称:非负数值”，用分号或\\n分隔，最多4条。图片正文显示为图片说明。不支持曲线类型。\n代码只是可编辑演示文字，不会运行；数字和横条必须使用本期真实数据。图片与图标可上传素材，图片内部文字仍属于图片。\n出现秒是相对本卡起点的秒数；分组名相同的元素在分组布局中归为一组。横向、纵向布局按列表顺序排列，分组布局不自动添加因果关系。\n建议每场2–12个元素；更多元素应增加时长、使用跟随或拆成多个场景。安全上限64个，不是固定数量模板。清空列表可清空整个场景。',
      rowEditor: {itemLabel: '元素', uniqueIdColumn: 0, defaultRow: ['item', 'paper', '新元素', '填写本期内容', 'auto', '', '0', ''], fields: [
        {label: "元素ID（镜头与连线使用）", type: 'text'},
        {label: "元素类型", type: 'select', options: [{label: "纸卡", value: 'paper'}, {label: "纯文字", value: 'text'}, {label: "代码卡", value: 'code'}, {label: "图片或截图", value: 'image'}, {label: "图标", value: 'icon'}, {label: "数字", value: 'metric'}, {label: "横条", value: 'bars'}]},
        {label: "标题", type: 'text'}, {label: "正文（\\n换行）", type: 'text'},
        {label: "图标", type: 'select', options: [...ICON_NAMES.map(value => ({label: value, value})), {label: "无图标", value: 'none'}]},
        {label: "替换图片或图标", type: 'media', accept: 'image/*'}, {label: "出现秒", type: 'number', min: 0, step: .1}, {label: "分组名", type: 'text'},
      ]}},
    {key: "layout", label: "布局结构", type: 'select', options: [{label: "自动：少量横排，多项或有组名时分组", value: 'auto'}, {label: "横向流程", value: 'horizontal'}, {label: "纵向步骤", value: 'vertical'}, {label: "按名称分组", value: 'grouped'}]},
    {key: "cameraMode", label: "镜头方式", type: 'select', options: [{label: "自动：能读清就全景，内容多则跟随", value: 'auto'}, {label: "始终全景", value: 'overview'}, {label: "按镜头清单编排", value: 'script'}]},
    {key: "edges", label: "元素连线（留空可自动串联流程）", type: 'textarea', rows: 4,
      help: '每行：起点ID|终点ID|连线说明|出现秒\n起点与终点使用元素ID，出现秒相对本卡起点。空列表仅在实际横向、纵向布局中串联相邻元素；分组布局留空没有连线，避免凭空添加因果关系。只有口播明确支持时才连接元素。',
      rowEditor: {itemLabel: '连线', defaultRow: ['source', 'result', '', '0'], fields: [{label: "起点元素ID", type: 'text'}, {label: "终点元素ID", type: 'text'}, {label: "连线说明", type: 'text'}, {label: "出现秒", type: 'number', min: 0, step: .1}]}},
    {key: "shots", label: "镜头清单（绑定元素，换内容后仍可复用）", type: 'textarea', rows: 5,
      help: '每行：开始秒|动作|目标|转位时长\n仅在“按镜头清单编排”时使用。目标填写元素ID、已有分组名或all；时间均相对本卡起点。聚焦和跟随使用稳定元素ID，分组镜头使用分组名。全景和展开通常使用all。\n全景：看完整场景。聚焦：靠近一个元素。跟随：取景到指定元素，可按时间依次写多个跟随镜头。分组：看某一组。展开：从当前焦点拉开并呈现整体关系。转位时长留空时使用下方默认时长。\n镜头安排应给文字留阅读时间；元素多时增加片段长度或拆镜头，不要仅靠缩小字体。',
      rowEditor: {itemLabel: '镜头', defaultRow: ['0', 'focus', 'result', '0.8'], fields: [
        {label: "开始秒", type: 'number', min: 0, step: .1}, {label: "镜头动作", type: 'select', options: [{label: "全景", value: 'overview'}, {label: "聚焦", value: 'focus'}, {label: "跟随", value: 'follow'}, {label: "看分组", value: 'group'}, {label: "展开关系", value: 'unfold'}]},
        {label: "目标元素ID／分组名／all", type: 'text'}, {label: "转位时长（秒）", type: 'number', min: .05, step: .05},
      ]}},
    {key: "duration", label: "库内演示时长（时间轴按卡片实际长度）", type: 'range', min: 1, max: 300, step: .1, unit: '秒'},
    {key: "nodeGap", label: "元素之间的留白", type: 'range', min: 32, max: 320, step: 8},
    {key: "enterDuration", label: "元素入场时长", type: 'range', min: .05, max: 3, step: .05, unit: '秒'},
    {key: "shotDuration", label: "默认镜头转位时长", type: 'range', min: .05, max: 4, step: .05, unit: '秒'},
    {key: "minReadableZoom", label: "自动镜头最低阅读比例", type: 'range', min: .3, max: 1.2, step: .05},
    {key: "fontFamily", label: "字体", type: 'text'},
    {key: "fontSize", label: "正文字号", type: 'range', min: 16, max: 60, step: 1},
    {key: "panelColor", label: "深色卡片底色", type: 'color'}, {key: "textColor", label: "深色卡片文字", type: 'color'}, {key: "mutedColor", label: "次要文字颜色", type: 'color'},
    {key: "paperColor", label: "纸卡底色", type: 'color'}, {key: "paperTextColor", label: "纸卡文字", type: 'color'}, {key: "accentColor", label: "图标与连线强调色", type: 'color'}, {key: "highlightColor", label: "重点标记色", type: 'color'},
    {key: "localScale", label: "整体大小", type: 'range', min: .25, max: 1.5, step: .05},
    {key: "offsetX", label: "整体水平微调", type: 'range', min: -960, max: 960, step: 1}, {key: "offsetY", label: "整体垂直微调", type: 'range', min: -540, max: 540, step: 1},
  ],
  capability: {
    visualFamily: 'adaptive-scene', relations: ['process', 'enumeration', 'comparison', 'entity'],
    description: '同一批可编辑元素在连续场景中延续：支持纸卡、文字、代码、真实图片、图标、数字与横条；按内容增减数量并选择横向、纵向或分组布局；镜头通过稳定元素ID聚焦、跟随、拉远和展开。自动镜头在全景文字可读时保留全景，内容过多时跟随当前元素。',
    contentKeys: ['nodes', 'edges'], timingKeys: ['nodes', 'edges', 'shots', 'duration', 'enterDuration', 'shotDuration'], itemListKey: 'nodes',
    usageExamples: [
      {label: "资料经AI整理成报告", sourceExample: '把资料交给AI整理，再生成报告。', expression: '横向呈现已知流程，先聚焦报告再展开资料、AI和报告；保留同一报告元素的连续性。', parameterOverrides: {
        layout: 'horizontal', cameraMode: 'script', duration: 12,
        nodes: 'source|paper|资料|本期提供的资料。|document||0|输入\nai|icon|AI|整理资料|sparkles||0|处理\nresult|paper|报告|整理后的报告。|document||0|输出',
        edges: 'source|ai|整理|5.2\nai|result|生成|5.2', shots: '0|overview|all|0.8\n0.8|focus|result|0.8\n5.2|unfold|all|0.8',
      }},
      {label: "六个操作步骤按讲述跟随", sourceExample: '先导入素材，再核对字幕，选择动效，修改内容，预览，最后导出。', expression: '六项纵向排列，元素按口播进入，自动镜头在无法保持可读全景时逐项跟随。示例时点需要按本期字幕替换。', parameterOverrides: {
        layout: 'vertical', cameraMode: 'auto', duration: 18, edges: '', shots: '',
        nodes: 'step1|paper|导入素材|添加本期素材。|image||0|\nstep2|paper|核对字幕|核对本期字幕。|document||2.5|\nstep3|paper|选择动效|按内容选择。|layers||5|\nstep4|paper|修改内容|填写本期文案。|settings||7.5|\nstep5|paper|预览|检查画面与节奏。|search||10|\nstep6|paper|导出|输出本期成片。|check||12.5|',
      }},
      {label: "工具按用途分组", sourceExample: '资料工具包括搜索和文档，制作工具包括图像和剪辑。', expression: '按原文用途分成两组；分组内外都不编造先后或因果连线，可先后看两组再拉回全景。', parameterOverrides: {
        layout: 'grouped', cameraMode: 'script', duration: 12, edges: '',
        nodes: 'search|icon|搜索|查找资料|search||0|资料工具\ndoc|paper|文档|整理资料|document||0|资料工具\nimage|icon|图像|处理图片|image||0|制作工具\nedit|paper|剪辑|组织片段|layers||0|制作工具',
        shots: '0|overview|all|0.8\n1.2|group|资料工具|0.8\n4.5|group|制作工具|0.8\n8|overview|all|0.8',
      }},
    ],
    limits: [
      '元素数量可增减，建议每场2–12个，安全上限64；不是固定三张卡。更多内容优先分组、跟随或拆场，不能只缩小到不可读。',
      'nodes每行：ID|类型|标题|正文|图标|图片路径|出现秒|分组；类型仅支持paper/text/code/image/icon/metric/bars，正文用\\n换行。edges每行：起点ID|终点ID|说明|出现秒。shots每行：开始秒|动作|目标|转位时长。所有时间相对本卡起点。',
      'metric正文第1行是原样数值，\\n后为说明；bars正文每项“名称:非负数值”，分号或\\n分隔，最多4条；image正文作为图片说明。不支持curve曲线类型，不以横条冒充历史趋势。',
      '镜头目标应使用已有元素ID、已有分组名或all；换标题无需改ID。镜头密集或元素较多时需要足够片段时长，并核对本期实际口播时点。',
      'duration必须填写本卡实际结束秒减开始秒；nodes、edges、shots中的时间使用本卡局部秒数，不直接填写全片绝对秒。',
      '原生矢量和文字可编辑；图片必须提供真实可访问素材，图片内部内容不会自动拆分。代码和指令仅为展示文字，不会执行；数字与横条不生成真实测量数据。',
      '分组布局不自动添加连线；流程空连线会顺序串联，仅在原文支持步骤或因果关系时使用。无法由原文确认的关系、数值、结果和素材不能补造。',
    ],
  },
  Component: AdaptiveScene,
};
