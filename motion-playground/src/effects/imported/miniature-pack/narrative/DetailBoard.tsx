import type {Control, EffectDef, EffectProps} from '../../../types';
import {colorParam, numberParam as n, stringParam as s, useImportedTime, type ImportedParams} from '../../runtime';
import {cardLayout, detailTransform, fontFit, parseDetailRows, phase} from './model';
import {appearanceControls, appearanceDefaults, NarrativeMedia, NarrativeRoot, Palette, panelStyle} from './shared';

export function MiniatureDetailBoard({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...miniatureDetailBoardDef.defaults, ...params}, time = useImportedTime(p, playToken), c = Palette(p), items = parseDetailRows(p.items);
  const count = Math.round(n(p.anchorCount, 4, 1, 10000));
  const anchors = cardLayout(count, {x: n(p.anchorLayoutX, 140), y: n(p.anchorLayoutY, 410), width: n(p.anchorLayoutWidth, 1640), height: n(p.anchorCardHeight, 280), gap: n(p.anchorGap, 30), columns: n(p.anchorColumns, 0), minWidth: 330});
  const anchor = p.anchorMode === 'manual' ? {x: n(p.anchorX, 760) - n(p.sourceWidth, 380) / 2, y: n(p.anchorY, 550) - n(p.sourceHeight, 110) / 2, width: n(p.sourceWidth, 380), height: n(p.sourceHeight, 110)} : anchors[Math.round(n(p.anchorIndex, 2, 1, count)) - 1];
  const target = {x: n(p.x, 130), y: n(p.y, 345), width: n(p.width, 1660, 100), height: n(p.height, 430, 100)};
  const closeAt = n(p.closeAt, 5.2), closeDuration = n(p.closeDuration, .65);
  const state = detailTransform(time, target, anchor, {openAt: n(p.openAt, 1), openDuration: n(p.openDuration, .7), closeAt, closeDuration, sourceWidth: n(p.sourceWidth, 380), sourceHeight: n(p.sourceHeight, 110)});
  const cells = cardLayout(items.length, {x: 38, y: 88, width: target.width - 76, height: target.height - 124, gap: n(p.itemGap, 30), columns: n(p.itemColumns, 0), minWidth: 350, maxHeight: target.height - 115});
  const handoff = anchors[Math.round(n(p.handoffIndex, 3, 1, count)) - 1], handoffAt = closeAt + closeDuration;
  const handoffOpacity = phase(time, handoffAt, .2) * (1 - phase(time, handoffAt + n(p.handoffHold, 1), .3));
  return <NarrativeRoot params={p}>
    {p.dimOthers !== false && <div data-detail-dim style={{position: 'absolute', inset: 0, background: colorParam(p.dimColor, '#14202e'), opacity: state.expand * n(p.dimOpacity, .35, 0, 1)}}/>}
    <div data-detail-board data-detail-expanded={state.expand} style={{...panelStyle(p), left: state.x, top: state.y, width: state.width, height: state.height, opacity: state.opacity, zIndex: 100}}>
      {s(p.boardSrc) ? <NarrativeMedia src={s(p.boardSrc)} time={time} at={n(p.openAt, 1)} clip={n(p.boardIn, 0)} rate={n(p.boardRate, 1, .05, 8)} params={p}/> : <div style={{position: 'absolute', left: 0, top: 0, width: target.width, height: target.height, transform: `scale(${state.width / target.width},${state.height / target.height})`, transformOrigin: 'top left'}}>
        <div style={{position: 'absolute', left: 28, top: 25, right: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24}}>
          <div style={{color: c.textColor, fontSize: fontFit(s(p.title), target.width * .58, 50, n(p.titleSize, 28)), fontWeight: 850, display: 'flex', alignItems: 'center', gap: 12}}>
            {s(p.badge) && <span style={{display: 'inline-grid', placeItems: 'center', minWidth: 32, height: 32, padding: '0 5px', boxSizing: 'border-box', borderRadius: 99, background: c.accent, color: c.panelColor, fontSize: 23}}>{s(p.badge)}</span>}{s(p.title)}
          </div>
          <div style={{color: c.textColor, opacity: .65, fontSize: fontFit(s(p.eyebrow), target.width * .3, 42, 14), fontFamily: 'Menlo, Monaco, monospace', letterSpacing: 2, textAlign: 'right', maxWidth: '30%', overflowWrap: 'anywhere'}}>{s(p.eyebrow)}</div>
        </div>
        {items.map((item, index) => {const cell = cells[index], reveal = phase(time, item.at, n(p.itemDuration, .4)), captionHeight = Math.max(26, Math.min(40, cell.height * .16));return <div key={index} data-detail-item={index + 1} data-detail-visible={reveal >= 1} style={{position: 'absolute', left: cell.x, top: cell.y + (1 - reveal) * 14, width: cell.width, height: cell.height, opacity: reveal}}>
          <div style={{position: 'absolute', left: 0, top: 0, right: 0, bottom: captionHeight + 8, overflow: 'hidden', borderRadius: 8, background: colorParam(p.imagePanel, '#e7e1d8')}}>{item.src ? <NarrativeMedia src={item.src} time={time} at={item.at} clip={item.clip} rate={item.rate} params={p}/> : <div style={{display: 'grid', placeItems: 'center', width: '100%', height: '100%', fontSize: 18, color: c.mutedColor}}>添加图片或录屏</div>}</div>
          <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, textAlign: 'center', color: c.textColor, fontSize: fontFit(item.title, cell.width, captionHeight, n(p.captionSize, 23)), fontWeight: 750, overflowWrap: 'anywhere', lineHeight: 1.25}}>{item.title}</div>
        </div>;})}
      </div>}
    </div>
    {p.showHandoff === true && <div data-detail-handoff style={{position: 'absolute', left: handoff.x - 7, top: handoff.y - 7, width: handoff.width + 14, height: handoff.height + 14, boxSizing: 'border-box', borderRadius: n(p.radius, 14) + 7, border: `3px solid ${c.accent}`, opacity: handoffOpacity}}/>}
  </NarrativeRoot>;
}

export const miniatureDetailBoardDef: EffectDef<ImportedParams> = {
  id: "miniature-detail-board", name: "卡片锚点图文详情板", description: "从任意卡弹出多图板 · 图文逐项显示 · 缩回并交接下一卡", selfPosition: true, tags: ['聚散飞行', '取景重构', '逐条落位'],
  defaults: {
    ...appearanceDefaults, x: 130, y: 345, width: 1660, height: 430,
    title: '三张素材，展开细节', badge: '2', eyebrow: 'DETAILS / YOUR MATERIALS', titleSize: 28, captionSize: 23,
    items: '/motion-imports/miniature-pack/narrative/sample-object.svg|素材一 · 对象|1.8|0|1\n/motion-imports/miniature-pack/narrative/sample-scene.svg|素材二 · 场景|2.5|0|1\n/motion-imports/miniature-pack/narrative/sample-board.svg|素材三 · 方案|3.2|0|1',
    boardSrc: '', boardIn: 0, boardRate: 1, itemColumns: 0, itemGap: 30, itemDuration: .4, imagePanel: '#e7e1d8',
    anchorMode: 'card', anchorCount: 4, anchorIndex: 2, anchorLayoutX: 140, anchorLayoutY: 410, anchorLayoutWidth: 1640, anchorCardHeight: 280, anchorGap: 30, anchorColumns: 0, anchorX: 760, anchorY: 550,
    sourceWidth: 380, sourceHeight: 110, openAt: 1, openDuration: .7, closeAt: 5.2, closeDuration: .65,
    dimOthers: true, dimColor: '#14202e', dimOpacity: .35, showHandoff: false, handoffIndex: 3, handoffHold: 1, duration: 7,
  },
  controls: [
    {key: "title", label: "详情板标题", type: 'text'}, {key: "badge", label: "标题前编号（可留空）", type: 'text'}, {key: "eyebrow", label: "右上英文眉题", type: 'text'},
    {key: "items", label: "图文素材（可增减排序）", type: 'textarea', rows: 5, help: "每行：图片或录屏|说明标题|出现秒|视频起播秒|视频倍速\n时间相对本卡起点。素材数量可变，自动排版；出现秒需晚于展开开始，才有阅读时间。", rowEditor: {itemLabel: "图文", defaultRow: ['', '新素材', '.7', '0', '1'], fields: [{label: "图片或录屏", type: 'media', accept: 'image/*,video/*'}, {label: "下方说明", type: 'text'}, {label: "出现秒", type: 'number'}, {label: "视频起播秒", type: 'number'}, {label: "视频倍速", type: 'number', min: .05}]}},
    {key: "boardSrc", label: "整张详情板替换（可选）", type: 'media', accept: 'image/*,video/*', noun: '整板素材', help: '上传后用整张图片或录屏代替原生标题和图文；清空即可恢复原生内容。图片内部文字无法单独改写。'}, {key: "boardIn", label: "整板视频起播秒", type: 'range', min: 0, max: 3600, step: .1}, {key: "boardRate", label: "整板视频倍速", type: 'range', min: .05, max: 8, step: .05},
    {key: "anchorMode", label: "弹出来源", type: 'select', options: [{label: "按卡列布局与序号", value: 'card'}, {label: "手动指定锚点", value: 'manual'}]}, {key: "anchorCount", label: "来源卡列总卡数", type: 'text'}, {key: "anchorIndex", label: "从第几张卡弹出", type: 'text'},
    {key: "anchorLayoutX", label: "来源卡列左边X", type: 'range', min: 0, max: 1800, step: 1}, {key: "anchorLayoutY", label: "来源卡列顶部Y", type: 'range', min: 0, max: 900, step: 1}, {key: "anchorLayoutWidth", label: "来源卡列总宽", type: 'range', min: 200, max: 1840, step: 10}, {key: "anchorCardHeight", label: "来源卡片高度", type: 'range', min: 100, max: 700, step: 5}, {key: "anchorGap", label: "来源卡片间距", type: 'range', min: 0, max: 120, step: 1}, {key: "anchorColumns", label: "来源每排卡数（0为自动）", type: 'text'},
    {key: "anchorX", label: "手动锚点中心X", type: 'range', min: -500, max: 2400, step: 1}, {key: "anchorY", label: "手动锚点中心Y", type: 'range', min: -500, max: 1500, step: 1}, {key: "sourceWidth", label: "来源缩略板宽度", type: 'range', min: 20, max: 900, step: 1}, {key: "sourceHeight", label: "来源缩略板高度", type: 'range', min: 20, max: 500, step: 1},
    {key: "openAt", label: "开始展开秒", type: 'range', min: 0, max: 120, step: .1}, {key: "openDuration", label: "放大展开时长", type: 'range', min: .05, max: 3, step: .05}, {key: "closeAt", label: "开始缩回秒", type: 'range', min: 0, max: 120, step: .1}, {key: "closeDuration", label: "缩回时长", type: 'range', min: .05, max: 3, step: .05},
    {key: "x", label: "展开后左边X", type: 'range', min: 0, max: 1800, step: 1}, {key: "y", label: "展开后顶部Y", type: 'range', min: 0, max: 900, step: 1}, {key: "width", label: "展开后宽度", type: 'range', min: 300, max: 1840, step: 10}, {key: "height", label: "展开后高度", type: 'range', min: 160, max: 900, step: 5}, {key: "itemColumns", label: "每排图片数（0为自动）", type: 'text'}, {key: "itemGap", label: "图片间距", type: 'range', min: 0, max: 120, step: 1}, {key: "itemDuration", label: "单图显现时长", type: 'range', min: .05, max: 3, step: .05},
    {key: "titleSize", label: "详情板标题字号", type: 'range', min: 14, max: 60, step: 1}, {key: "captionSize", label: "图片说明字号", type: 'range', min: 12, max: 45, step: 1}, {key: "imagePanel", label: "图片留白底色", type: 'color'},
    {key: "dimOthers", label: "展开时压暗后方画面", type: 'toggle'}, {key: "dimColor", label: "后方压暗颜色", type: 'color'}, {key: "dimOpacity", label: "后方压暗深度", type: 'range', min: 0, max: .8, step: .02}, {key: "showHandoff", label: "缩回后给下一卡描边", type: 'toggle'}, {key: "handoffIndex", label: "交接给第几张卡", type: 'text'}, {key: "handoffHold", label: "交接框停留时长", type: 'range', min: .1, max: 10, step: .1},
    ...appearanceControls,
  ] as Control[],
  capability: {visualFamily: 'miniature-detail-board', relations: ['enumeration', 'process'], description: '从指定卡片锚点展开独立图文详情板，任意数量媒体依次显示，结束缩回并可描边交接下一卡。可单用或叠在编号卡列上。', contentKeys: ['title', 'badge', 'eyebrow', 'items', 'boardSrc'], timingKeys: ['openAt', 'openDuration', 'closeAt', 'closeDuration', 'items'], itemListKey: 'items', limits: ['按卡序号锚定时，需与下层卡列使用相同总数、布局和间距；独立使用可直接指定手动锚点。', '交接框只负责视觉描边，不会修改另一张卡的参数；下层编号卡焦点时间表可安排同秒交接。整图替换后图片内文字不会单独编辑。']},
  Component: MiniatureDetailBoard,
};
