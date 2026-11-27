import {useId} from 'react';
import type {CSSProperties} from 'react';
import type {Control, EffectDef, EffectProps} from '../../../types';
import {importedStyle, numberParam as num, stringParam as str, useImportedTime} from '../../runtime';
import type {ImportedParams} from '../../runtime';
import {ICON_NAMES, IconGlyph} from '../../insight-pack/semantic-feature-stack/src/icons';
import {ease, NETWORK_CENTER, networkColor, networkFocusAt, networkLayoutAt, networkLine, parseNetworkFocus, parseNetworkNodes} from './model';

const ICON_LABELS: Record<string, string> = {auto: '按名称自动', brain: '思考', search: '检索', chart: '图表', shield: '安全', document: '文档', coins: '金额', target: '目标', settings: '配置', link: '连接', layers: '分层', box: '方块', sparkles: '灵感', code: '代码', database: '数据库', camera: '相机', image: '图片', waveform: '声波', cat: '猫', question: '疑问', scale: '平衡', check: '勾选', zap: '闪电', globe: '网络'};
const iconOptions = [...ICON_NAMES.map(value => ({label: ICON_LABELS[value] ?? value, value})), {label: "不显示图标", value: 'none'}];

function NetworkIcon({name, label = '', size, color}: {name: string; label?: string; size: number; color: string}) {
  if (name === 'none') return null;
  if (name === 'lock' || name === 'key') return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={name === 'lock' ? 'M6 10h12v11H6z M8 10V6a4 4 0 0 1 8 0v4 M12 15v2' : 'M10 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M9 13l12 9 M16 18l3-4 M19 20l3-4'} /></svg>;
  return <IconGlyph name={name} label={label} size={size} color={color}/>;
}

/** A deterministic radial relationship scene; no free graph topology or real permission inference. */
export function EditorialNetworkFrame({params, time}: {params: ImportedParams; time: number}) {
  const p = {...editorialNetworkDef.defaults, ...params};
  const t = Math.max(0, Number.isFinite(time) ? time : 0), accent = networkColor(p.accent, '#6be1ec');
  const nodes = parseNetworkNodes(p.nodes, accent), count = nodes.length;
  const layout = networkLayoutAt(p, t, count), focus = networkFocusAt(parseNetworkFocus(p.focusSchedule), t, count, num(p.focusDuration, .3, .01));
  const radius = num(p.nodeSize, 80, 30, 150) / 2 * Math.min(1, Math.sqrt(12 / Math.max(1, count)));
  const centerRadius = num(p.centerSize, 130, 60, 240) / 2;
  const textColor = networkColor(p.textColor, '#f4f5fb'), mutedColor = networkColor(p.mutedColor, '#9799ad');
  const centerColor = networkColor(p.centerColor, '#f4f5fb'), centerIconColor = networkColor(p.centerIconColor, '#14151c');
  const memberIconColor = networkColor(p.memberIconColor, '#ffffff'), lockColor = networkColor(p.lockColor, '#a4a7b7');
  const keyColor = networkColor(p.keyColor, '#e8cf79'), media = str(p.centerImageSrc);
  const clipId = `editorial-network-${useId().replaceAll(':', '')}`;
  const nameSize = num(p.nameSize, 27, 12, 50) * Math.min(1, Math.sqrt(12 / Math.max(1, count)));
  const subtitleSize = num(p.subtitleSize, 17, 10, 30) * Math.min(1, Math.sqrt(12 / Math.max(1, count)));
  const centerEnter = layout.centerOpacity * ease((t - num(p.centerAt, 0, 0)) / num(p.enterDuration, .45, .01));
  const style = {...importedStyle(p), fontFamily: 'var(--hud-font, "PingFang SC", "Microsoft YaHei", sans-serif)'} as CSSProperties;
  return <div className="hud editorial-network" style={style}>
    {media && <img src={media} alt="" data-motion-image style={{position: 'absolute', width: 1, height: 1, opacity: 0}}/>}
    <svg width="100%" height="100%" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg" aria-label="中心与成员的关系示意" data-network-layout={layout.layout} data-network-focus={focus.target} data-network-permissions={layout.lock > 0 ? 'locked' : 'open'}>
      <defs><clipPath id={clipId}><circle cx={NETWORK_CENTER.x} cy={NETWORK_CENTER.y} r={centerRadius - 3}/></clipPath></defs>
      {p.showConnections !== false && nodes.map((node, index) => {
        const at = Math.max(node.at, num(p.connectAt, 3.3, 0));
        const draw = ease((t - at) / num(p.lineDuration, .7, .01));
        return <path key={index} data-network-link={index + 1} d={networkLine(NETWORK_CENTER, layout.point(index), centerRadius, radius)} fill="none" stroke={node.color} strokeWidth={num(p.lineWidth, 2, .5, 8)} strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - draw} opacity={centerEnter * draw * focus.weight(index) * num(p.lineOpacity, .6, 0, 1)}/>;
      })}
      {nodes.map((node, index) => {
        const point = layout.point(index), enter = ease((t - node.at) / num(p.enterDuration, .45, .01));
        const labelSize = Math.min(nameSize, 175 / Math.max(1, [...node.name].length * .85));
        const subSize = Math.min(subtitleSize, 190 / Math.max(1, [...node.subtitle].length * .72));
        const weight = focus.weight(index), selected = focus.target === index + 1;
        return <g key={index} data-network-node={index + 1} data-network-entered={enter > 0 ? 'true' : 'false'} data-network-selected={selected ? 'true' : 'false'} transform={`translate(${point.x} ${point.y + (1 - enter) * 20}) scale(${.86 + enter * .14 + (selected ? .05 : 0)})`} opacity={enter * weight}>
          <circle r={radius * 1.35} fill={node.color} opacity={selected ? .16 : .07}/>
          <circle r={radius} fill={node.color} fillOpacity={.94} stroke={node.color} strokeWidth="1.5"/>
          <g transform={`translate(${-radius * .52} ${-radius * .52})`}><NetworkIcon name={node.icon} label={node.name} size={radius * 1.04} color={memberIconColor}/></g>
          <text y={radius + nameSize + 9} fill={textColor} fontSize={labelSize} fontWeight="800" textAnchor="middle">{node.name}</text>
          {node.subtitle && <text y={radius + nameSize + subtitleSize + 19} fill={mutedColor} fontSize={subSize} fontWeight="550" textAnchor="middle">{node.subtitle}</text>}
          <g data-network-lock={index + 1} opacity={layout.lock} transform={`translate(-12 ${-radius - 37 - (1 - layout.lock) * 10})`}><NetworkIcon name="lock" size={24} color={lockColor}/></g>
        </g>;
      })}
      <g opacity={centerEnter} data-network-center="true" transform={`translate(${NETWORK_CENTER.x} ${NETWORK_CENTER.y}) scale(${.9 + centerEnter * .1})`}>
        <circle r={centerRadius * 1.3} fill={centerColor} opacity=".035"/>
        <circle r={centerRadius * 1.12} fill={centerColor} opacity=".09"/>
        <circle r={centerRadius} fill={centerColor}/>
        {!media && <g transform={`translate(${-centerRadius * .49} ${-centerRadius * .49})`}><NetworkIcon name={str(p.centerIcon, 'brain')} label={str(p.centerTitle)} size={centerRadius * .98} color={centerIconColor}/></g>}
        <text y={centerRadius + 36} fill={textColor} fontSize={Math.min(num(p.centerNameSize, 30, 14, 54), 230 / Math.max(1, [...str(p.centerTitle)].length * .85))} fontWeight="850" textAnchor="middle">{str(p.centerTitle)}</text>
        {Boolean(p.centerSubtitle) && <text y={centerRadius + 63} fill={mutedColor} fontSize={Math.min(subtitleSize, 260 / Math.max(1, [...str(p.centerSubtitle)].length * .72))} textAnchor="middle">{str(p.centerSubtitle)}</text>}
        <g data-network-key="true" opacity={layout.lock} transform={`translate(${-centerRadius - 28} ${-centerRadius - 38 - (1 - layout.lock) * 12})`}><NetworkIcon name="key" size={35} color={keyColor}/></g>
      </g>
      {media && <image href={media} x={NETWORK_CENTER.x - centerRadius + 3} y={NETWORK_CENTER.y - centerRadius + 3} width={(centerRadius - 3) * 2} height={(centerRadius - 3) * 2} clipPath={`url(#${clipId})`} preserveAspectRatio="xMidYMid slice" opacity={centerEnter}/>}
      {Boolean(p.permissionNote) && <text x="960" y="1000" fill={networkColor(p.permissionTextColor, '#b7a0ff')} fontSize={num(p.permissionTextSize, 26, 12, 48)} fontWeight="750" textAnchor="middle" opacity={layout.lock * centerEnter} data-network-permission-note="true">{str(p.permissionNote)}</text>}
    </svg>
  </div>;
}

export function EditorialNetwork({params, playToken}: EffectProps<ImportedParams>) {
  return <EditorialNetworkFrame params={params} time={useImportedTime(params, playToken)}/>;
}

const layoutControls: Control[] = [
  {key: "offsetX", label: "水平微调", type: 'range', min: -960, max: 960, step: 1, unit: 'px'},
  {key: "offsetY", label: "垂直微调", type: 'range', min: -540, max: 540, step: 1, unit: 'px'},
  {key: "localScale", label: "关系图整体大小", type: 'range', min: .25, max: 1.5, step: .01, unit: '×'},
];

export const editorialNetworkDef: EffectDef<ImportedParams> = {
  id: "editorial-network", name: "角色关系与权限", description: "录屏提取 · 成员列出、环绕聚拢、职责连线与中心权限示意", selfPosition: true,
  tags: ['聚散飞行', '逐条落位', '生长描画'],
  defaults: {
    nodes: '资料整理|汇总输入|document|#d78d57|0\n信息检索|查找依据|search|#64dbb2|.25\n数据分析|比较与分析|chart|#b4a1f0|.5\n方案设计|整理方案|sparkles|#ec7aa5|.75\n内容校对|核对细节|check|#6ebde9|1\n风险检查|检查边界|shield|#d7bf78|1.25',
    centerTitle: '统筹中心', centerSubtitle: '协调与执行', centerIcon: 'brain', centerImageSrc: '', centerAt: 0,
    layout: 'sequence', orbitAt: 2.4, sidesAt: 5, layoutDuration: .85,
    focusSchedule: '5.4|1\n7|2\n8.6|3\n10.2|4\n11.8|5\n13.4|6\n15|0', focusDuration: .3,
    showConnections: true, connectAt: 3.3, lineDuration: .7, lineWidth: 2, lineOpacity: .6,
    showPermissions: true, lockAt: 16.5, permissionDuration: .5, permissionNote: '统一执行入口 · 成员提供建议',
    accent: '#6be1ec', textColor: '#f4f5fb', mutedColor: '#9799ad', memberIconColor: '#ffffff',
    centerColor: '#f4f5fb', centerIconColor: '#14151c', lockColor: '#a4a7b7', keyColor: '#e8cf79', permissionTextColor: '#b7a0ff',
    nodeSize: 80, centerSize: 130, nameSize: 27, subtitleSize: 17, centerNameSize: 30, permissionTextSize: 26,
    enterDuration: .45, duration: 21, offsetX: 0, offsetY: 0, localScale: 1,
  },
  controls: [
    {key: "nodes", label: "成员（可增删与重排）", type: 'textarea', rows: 6,
      help: '每行：名称|副题|图标|颜色|入场秒\n时间为相对本卡起点的秒数；颜色填写 #十六进制值，留空跟随默认成员色。\n成员没有固定六项上限；数量增多会自动缩小图标，建议长文字或密集成员先预览。\n成员编号按当前列表顺序，用于下方焦点时间表；重排后请核对焦点。删除全部成员会保留中心。',
      rowEditor: {itemLabel: '成员', defaultRow: ['新成员', '职责说明', 'auto', '', '.6'], fields: [
        {label: "成员名称", type: 'text'}, {label: "副题／职责", type: 'text'}, {label: "图标", type: 'select', options: iconOptions},
        {label: "成员颜色（#开头，留空跟随默认）", type: 'text'}, {label: "入场秒", type: 'number'},
      ]}},
    {key: "centerTitle", label: "中心名称", type: 'text'},
    {key: "centerSubtitle", label: "中心副题", type: 'text'},
    {key: "centerIcon", label: "中心图标", type: 'select', options: iconOptions},
    {key: "centerImageSrc", label: "中心替换图片", type: 'media', accept: 'image/*', noun: '中心图片', help: '可选真实图标或图片；上传后圆形裁切，清空恢复中心图标。'},
    {key: "layout", label: "关系布局", type: 'select', options: [{label: "自动演示：列出 → 环绕 → 两侧 → 权限", value: 'sequence'}, {label: "成员列阵", value: 'grid'}, {label: "围绕中心", value: 'orbit'}, {label: "左右职责", value: 'sides'}]},
    {key: "orbitAt", label: "自动演示：聚拢环绕秒", type: 'range', min: 0, max: 120, step: .1, unit: 's'},
    {key: "sidesAt", label: "自动演示：左右职责秒", type: 'range', min: 0, max: 120, step: .1, unit: 's'},
    {key: "layoutDuration", label: "布局转位时长", type: 'range', min: .05, max: 4, step: .05, unit: 's'},
    {key: "focusSchedule", label: "职责强调时间表（可增删）", type: 'textarea', rows: 5,
      help: '每行：强调秒|成员编号\n时间相对卡片起点；编号 1 对应成员列表第一行。0 恢复所有成员同亮。\n按时间自动排序；不存在的成员编号按 0 处理。这里只控制视觉强调，不改变成员与中心的连线关系。',
      rowEditor: {itemLabel: '强调时点', defaultRow: ['1.5', '1'], fields: [{label: "强调秒", type: 'number'}, {label: "成员编号（0＝全亮）", type: 'number'}]}},
    {key: "focusDuration", label: "强调渐变时长", type: 'range', min: .05, max: 2, step: .05, unit: 's'},
    {key: "showConnections", label: "显示中心到成员的连线", type: 'toggle'},
    {key: "connectAt", label: "连线开始秒", type: 'range', min: 0, max: 120, step: .1, unit: 's'},
    {key: "lineDuration", label: "连线描画时长", type: 'range', min: .05, max: 3, step: .05, unit: 's'},
    {key: "lineWidth", label: "连线粗细", type: 'range', min: .5, max: 8, step: .5, unit: 'px'},
    {key: "lineOpacity", label: "连线不透明度", type: 'range', min: 0, max: 1, step: .05},
    {key: "showPermissions", label: "启用权限示意阶段", type: 'toggle'},
    {key: "lockAt", label: "中心钥匙／成员锁出现秒", type: 'range', min: 0, max: 120, step: .1, unit: 's'},
    {key: "permissionDuration", label: "钥匙与锁入场时长", type: 'range', min: .05, max: 3, step: .05, unit: 's'},
    {key: "permissionNote", label: "权限阶段说明（留空隐藏）", type: 'text'},
    {key: "accent", label: "未指定颜色的成员色", type: 'color'},
    {key: "textColor", label: "名称文字颜色", type: 'color'},
    {key: "mutedColor", label: "副题文字颜色", type: 'color'},
    {key: "memberIconColor", label: "成员图标颜色", type: 'color'},
    {key: "centerColor", label: "中心圆底色", type: 'color'},
    {key: "centerIconColor", label: "中心图标颜色", type: 'color'},
    {key: "lockColor", label: "成员锁颜色", type: 'color'},
    {key: "keyColor", label: "中心钥匙颜色", type: 'color'},
    {key: "permissionTextColor", label: "权限说明颜色", type: 'color'},
    {key: "nodeSize", label: "成员圆直径", type: 'range', min: 30, max: 150, step: 1, unit: 'px'},
    {key: "centerSize", label: "中心圆直径", type: 'range', min: 60, max: 240, step: 1, unit: 'px'},
    {key: "nameSize", label: "成员名字号", type: 'range', min: 12, max: 50, step: 1, unit: 'px'},
    {key: "subtitleSize", label: "副题字号", type: 'range', min: 10, max: 30, step: 1, unit: 'px'},
    {key: "centerNameSize", label: "中心名字号", type: 'range', min: 14, max: 54, step: 1, unit: 'px'},
    {key: "permissionTextSize", label: "权限说明字号", type: 'range', min: 12, max: 48, step: 1, unit: 'px'},
    {key: "centerAt", label: "中心额外入场秒", type: 'range', min: 0, max: 120, step: .1, unit: 's'},
    {key: "enterDuration", label: "成员与中心入场时长", type: 'range', min: .05, max: 3, step: .05, unit: 's'},
    ...layoutControls,
  ],
  capability: {
    visualFamily: 'radial-network', relations: ['entity', 'enumeration', 'process'],
    description: "可增删成员的中心辐射关系图，支持列阵、环绕、左右职责与按局部时间切换的自动演示；按表强调成员，最后可显示中心钥匙和外围锁。可与独立标题、流程、画中画叠加。",
    contentKeys: ['nodes', 'centerTitle', 'centerSubtitle', 'centerIcon', 'centerImageSrc', 'permissionNote'],
    timingKeys: ['nodes', 'focusSchedule', 'centerAt', 'orbitAt', 'sidesAt', 'connectAt', 'lockAt', 'layoutDuration', 'enterDuration', 'permissionDuration'],
    limits: ['仅支持一个中心与成员的辐射关系，不提供自由图拓扑或任意成员之间连线。权限只作用户填写的视觉示意，不推断或执行真实业务权限。', '时间相对卡片起点，回拖会恢复对应画面。自动演示按列阵、环绕、左右职责推进，启用权限阶段时回到环绕；固定布局不会随权限阶段改变。列阵不显示中心及连线。', '成员编号跟随列表顺序，重排后须核对强调时间表。成员无固定数量上限，密集或长文案需预览并调整字号。', '背景透明，未附真实中心图片时用通用语义图标；上传图片只作圆形裁切，不生成真实人物或账号。'],
  },
  Component: EditorialNetwork,
};
