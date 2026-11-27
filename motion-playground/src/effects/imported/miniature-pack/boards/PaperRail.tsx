import type {EffectDef, EffectProps} from "../../../types";
import {importedStyle, numberParam as num, resolveAsset, stringParam as str, useImportedTime} from "../../runtime";
import type {ImportedParams} from "../../runtime";
import {boardColor, ease, isBoardImage, mix, paperCardState, paperRailState, paperViewGrid, parseMapNodes, parsePaperCards, parsePaperViews} from "./model";
import {BoardFigure, BoardIcon, BoardMapContent, BOARD_NAMESPACE, PaperSurface} from "./shared";
import {mapControls, paperControls, paperDefaults} from "./controls";

export function MiniaturePaperRailFrame({params, time}: {params: ImportedParams; time: number}) {
  const p = {...miniaturePaperRailDef.defaults, ...params}, t = Math.max(0, Number.isFinite(time) ? time : 0);
  const cards = parsePaperCards(p.cards), views = parsePaperViews(p.viewItems), width = num(p.boardWidth, 900), height = num(p.boardHeight, 560);
  const state = paperRailState(cards, t, num(p.moveDuration, .65, .01));
  const enter = ease(t / num(p.enterDuration, .45, .01)), sceneZoom = mix(num(p.startScale, .98), 1, enter);
  const hasMap = cards.some(card => card.kind === "map"), image = str(p.mapImageSrc), nodesVisible = hasMap && (!image || p.nodesOnImage === true);
  const assets = [...cards.filter(card => card.kind === "image").map(card => card.imageSrc), ...views.map(view => view.src), ...(hasMap ? [image] : []), ...(nodesVisible ? parseMapNodes(p.nodes).filter(node => isBoardImage(node.icon)).map(node => node.icon) : [])].filter(Boolean);
  const ordered = cards.map((card, index) => ({card, index, frame: paperCardState(index, state.position, width, num(p.cardGap, 90, 0), num(p.sideScale, .94, .3, 1.2), num(p.sideOpacity, .32, 0, 1))})).sort((a, b) => Math.abs(b.index - state.position) - Math.abs(a.index - state.position));
  const tone = boardColor(p.figureColor, "#707878"), scarf = boardColor(p.figureAccent, "#b85d54"), ink = boardColor(p.labelColor, "#29333f");
  return <div className="hud miniature-paper-rail" style={{...importedStyle(p), fontFamily: 'var(--hud-font, "PingFang SC", sans-serif)'}}>
    {[...new Set(assets)].map(src => <img data-motion-image key={src} src={resolveAsset(src, BOARD_NAMESPACE)} alt="" style={{position: "absolute", width: 1, height: 1, opacity: 0}}/>)}
    <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-label="可编辑纸卡轮播" data-paper-active={state.active + 1} data-paper-position={state.position}>
      {p.showBackdrop === true && <rect width="1920" height="1080" fill={boardColor(p.backdropColor, "#18232e")}/>}
      <g opacity={enter} transform={`translate(960 ${570 + (1 - enter) * 20}) scale(${sceneZoom}) translate(-960 -570)`}>
        {ordered.map(({card, index, frame}) => {
          const items = views.filter(view => view.card === index + 1), grid = paperViewGrid(items.length, width, height, num(p.viewColumns, 0, 0));
          return <g key={index} data-paper-card={index + 1} data-paper-kind={card.kind} data-paper-focus={frame.focus} opacity={frame.opacity} transform={`translate(${frame.x} 570) scale(${frame.scale}) translate(-960 -570)`}>
            <PaperSurface params={p}/>
            {card.kind === "map" && <BoardMapContent params={p} time={t} dragFactor={sceneZoom * frame.scale} interactive={frame.focus > .8}/>}
            {card.kind === "image" && card.imageSrc && <image data-paper-image={index + 1} href={resolveAsset(card.imageSrc, BOARD_NAMESPACE)} x={960 - width / 2 + 26} y={570 - height / 2 + 26} width={width - 52} height={height - 52} preserveAspectRatio={p.imageFit === "cover" ? "xMidYMid slice" : "xMidYMid meet"}/>}
            {card.kind === "grid" && <g data-paper-grid="true" opacity=".45" stroke={boardColor(p.cornerColor, "#b1a17b")} strokeWidth="2" fill="none">{Array.from({length: 6}, (_, i) => <rect key={i} x={960 - width / 2 + 60 + i % 3 * (width - 120) / 3} y={570 - height / 2 + 60 + Math.floor(i / 3) * (height - 120) / 2} width={(width - 150) / 3} height={(height - 150) / 2} rx="6"/>)}{["star", "mountain", "leaf"].map((icon, i) => <g key={icon} transform={`translate(${960 - width / 2 + 90 + i * 90} ${570 + height / 2 - 90})`}><BoardIcon name={icon} size={30} color={ink}/></g>)}</g>}
            {card.kind === "views" && items.map((view, itemIndex) => {
              const arrive = ease((t - view.enter) / num(p.viewDuration, .4, .01));
              const row = Math.floor(itemIndex / grid.cols), inRow = Math.min(grid.cols, items.length - row * grid.cols);
              const cx = 960 + (itemIndex % grid.cols - (inRow - 1) / 2) * grid.cellWidth, cy = 570 - height / 2 + 50 + (row + .5) * grid.cellHeight;
              const pictureHeight = Math.max(50, grid.cellHeight - 60), pictureWidth = Math.max(40, grid.cellWidth - 30);
              return <g key={itemIndex} data-paper-view={itemIndex + 1} data-paper-view-card={index + 1} opacity={arrive} transform={`translate(${cx} ${cy + (1 - arrive) * 18}) scale(${.9 + arrive * .1})`}>
                {view.src ? <image href={resolveAsset(view.src, BOARD_NAMESPACE)} x={-pictureWidth / 2} y={-pictureHeight / 2} width={pictureWidth} height={pictureHeight} preserveAspectRatio="xMidYMid meet"/> : <g transform={`translate(0 -10) scale(${Math.min(pictureWidth / (view.pose === "group" ? 165 : 95), pictureHeight / 280)})`}><BoardFigure pose={view.pose} color={tone} scarf={scarf}/></g>}
                {view.label && <text y={pictureHeight / 2 + 24} fontSize={Math.min(num(p.viewLabelSize, 24), pictureWidth / Math.max(1, [...view.label].length * .9))} fill={ink} textAnchor="middle" fontWeight="650">{view.label}</text>}
              </g>;
            })}
            {p.showTitles === true && card.title && <text x="960" y={570 + height / 2 + 52} fill={boardColor(p.titleColor, "#d9cfb1")} textAnchor="middle" fontSize={num(p.titleSize, 30)} fontWeight="650">{card.title}</text>}
          </g>;
        })}
      </g>
    </svg>
  </div>;
}
export function MiniaturePaperRail({params, playToken}: EffectProps<ImportedParams>) {
  return <MiniaturePaperRailFrame params={params} time={useImportedTime(params, playToken)}/>;
}
export const miniaturePaperRailDef: EffectDef<ImportedParams> = {
  id: "miniature-paper-rail", name: "纸卡轮播与角色视图", description: "卡片任意增减 · 中央提亮与横移 · 地图、图片及多视图分项出现", selfPosition: true,
  tags: ["翻转轮换", "逐条落位", "堆叠累积"],
  defaults: { ...paperDefaults,
    cards: "0|结构概览|grid|\n0|地点卡|map|\n5.4|视图卡|views|", cardGap: 90, moveDuration: .65, sideScale: .94, sideOpacity: .32, showTitles: false, titleColor: "#d9cfb1", titleSize: 30,
    viewItems: "6.2|3|视角 A||side\n6.7|3|视角 B||front\n7.2|3|视角 C||back", viewColumns: 0, viewDuration: .4, viewLabelSize: 24, figureColor: "#707878", figureAccent: "#b85d54", duration: 8,
  },
  controls: [
    {key: "cards", label: "轮播纸卡（任意增减）", type: "textarea", rows: 5,
      help: "每行：成为中心秒|卡片名称|内容形式|整卡图片\n形式 blank 空纸卡 / grid 结构示意 / map 原生地图 / image 图片 / views 多视图。\n顺序决定纸卡在轨道里的位置，成为中心时间相对本卡起点。同秒取列表后项；前两张都填0，可让第2张开场居中，第1张停在左侧。\n多张地图卡共用下方nodes列表；需要不同地图内容时可用各自的整卡图片。整卡图片只在image形式显示。",
      rowEditor: {itemLabel: "纸卡", defaultRow: ["4", "新纸卡", "blank", ""], fields: [{label: "成为中心秒", type: "number", min: 0, step: .1}, {label: "卡片名称", type: "text"}, {label: "内容形式", type: "select", options: [{label: "空纸卡", value: "blank"}, {label: "结构示意", value: "grid"}, {label: "可拖动地图", value: "map"}, {label: "整卡图片", value: "image"}, {label: "角色多视图", value: "views"}]}, {label: "整卡替换图片", type: "media", accept: "image/*"}]}},
    {key: "viewItems", label: "角色多视图（每项可独立换素材）", type: "textarea", rows: 5,
      help: "每行：出现秒|所属纸卡编号|说明|图片|通用示意视角\n出现秒相对整个效果起点，不是相对纸卡成为中心的时点。纸卡编号对应上方列表顺序；增删重排纸卡后请核对。\n可以添加任意数量的图片，自动排列。图片留空使用通用矢量人物；上传一张图不会自动生成其他视角，正、侧、背面素材须分别提供。",
      rowEditor: {itemLabel: "视图", defaultRow: [".6", "3", "新视图", "", "front"], fields: [{label: "出现秒", type: "number", min: 0, step: .1}, {label: "纸卡编号", type: "number", min: 1, step: 1}, {label: "视图说明", type: "text"}, {label: "独立视图图片", type: "media", accept: "image/*"}, {label: "无图片时示意", type: "select", options: [{label: "正面", value: "front"}, {label: "侧面", value: "side"}, {label: "背面", value: "back"}, {label: "人物组", value: "group"}]}]}},
    {key: "showTitles", label: "显示纸卡下方名称", type: "toggle"},
    {key: "moveDuration", label: "横移切换时长", type: "range", min: .05, max: 4, step: .05, unit: "s"},
    {key: "cardGap", label: "纸卡间距", type: "range", min: 0, max: 400, step: 5, unit: "px"},
    {key: "sideScale", label: "侧卡大小比例", type: "range", min: .3, max: 1.2, step: .01, unit: "×"},
    {key: "sideOpacity", label: "侧卡可见度", type: "range", min: 0, max: 1, step: .05},
    {key: "viewColumns", label: "视图每行数量（0自动）", type: "text"},
    {key: "viewDuration", label: "单项视图显现时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
    {key: "viewLabelSize", label: "视图说明字号", type: "range", min: 12, max: 55, step: 1, unit: "px"},
    {key: "figureColor", label: "通用人物颜色", type: "color"}, {key: "figureAccent", label: "通用人物围巾颜色", type: "color"},
    {key: "titleColor", label: "纸卡名称颜色", type: "color"}, {key: "titleSize", label: "纸卡名字号", type: "range", min: 16, max: 60, step: 1, unit: "px"},
    ...mapControls, ...paperControls,
  ],
  capability: {visualFamily: "paper-carousel", relations: ["enumeration", "process", "entity"], description: "任意数量纸卡横向轮播，中央提亮、侧卡压暗，可混排空纸卡、结构示意、原生可拖动地图、整张图片及多角色视图。", contentKeys: ["cards", "viewItems", "nodes", "mapImageSrc"], timingKeys: ["cards", "viewItems", "nodes", "moveDuration", "viewDuration"], limits: ["所有时点相对整个效果起点。纸卡按列表位置排列，成为中心的时间可独立设置，同秒取后项。", "原生地图复用独立地图组件的拖动协议，轨道中的多个地图卡共用nodes内容。真实画布拖动需编辑台适配；侧卡不接受节点拖动。", "三视图是分别提供的素材，不会从单张人物图自动生成正侧背。内置人物为通用矢量示意，没有使用原片人物或软件截图。", "整卡图片与视图图片内部不能逐字编辑；原生地点名称、坐标、图标和各项时点均可改。外部背景默认透明。"]},
  Component: MiniaturePaperRail,
};
