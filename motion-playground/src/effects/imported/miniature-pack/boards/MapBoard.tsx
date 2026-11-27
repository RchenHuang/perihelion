import type {EffectDef, EffectProps} from "../../../types";
import {importedStyle, numberParam as num, resolveAsset, stringParam as str, useImportedTime} from "../../runtime";
import type {ImportedParams} from "../../runtime";
import {boardColor, ease, isBoardImage, mix, parseMapNodes} from "./model";
import {BoardMapContent, BOARD_NAMESPACE, PaperSurface} from "./shared";
import {mapControls, paperControls, paperDefaults} from "./controls";

export function MiniatureMapBoardFrame({params, time}: {params: ImportedParams; time: number}) {
  const p = {...miniatureMapBoardDef.defaults, ...params}, t = Math.max(0, Number.isFinite(time) ? time : 0);
  const enter = ease(t / num(p.enterDuration, .45, .01)), zoom = mix(num(p.startScale, .98), 1, enter);
  const image = str(p.mapImageSrc), nodesVisible = !image || p.nodesOnImage === true;
  const sources = [...(image ? [image] : []), ...(nodesVisible ? parseMapNodes(p.nodes).filter(node => isBoardImage(node.icon)).map(node => node.icon) : [])];
  const top = 570 - num(p.boardHeight, 560) / 2;
  return <div className="hud miniature-map-board" style={{...importedStyle(p), fontFamily: 'var(--hud-font, "PingFang SC", sans-serif)'}}>
    {[...new Set(sources)].map(src => <img data-motion-image key={src} src={resolveAsset(src, BOARD_NAMESPACE)} alt="" style={{position: "absolute", width: 1, height: 1, opacity: 0}}/>)}
    <svg width="1920" height="1080" viewBox="0 0 1920 1080" aria-label="可编辑地点地图">
      {p.showBackdrop === true && <rect width="1920" height="1080" fill={boardColor(p.backdropColor, "#18232e")}/>}
      <g opacity={enter} transform={`translate(960 ${570 + (1 - enter) * 20}) scale(${zoom}) translate(-960 -570)`}>
        <PaperSurface params={p}/>
        <BoardMapContent params={p} time={t} dragFactor={zoom}/>
        {p.showTitle === true && Boolean(p.title) && <text x="960" y={top - 34} fill={boardColor(p.titleColor, "#eee8d3")} fontSize={num(p.titleSize, 34)} fontWeight="700" textAnchor="middle">{str(p.title)}</text>}
      </g>
    </svg>
  </div>;
}
export function MiniatureMapBoard({params, playToken}: EffectProps<ImportedParams>) {
  return <MiniatureMapBoardFrame params={params} time={useImportedTime(params, playToken)}/>;
}
export const miniatureMapBoardDef: EffectDef<ImportedParams> = {
  id: "miniature-map-board", name: "纸上地点地图", description: "可拖动地图节点 · 地点增减、图标文字替换与整图切换", selfPosition: true,
  tags: ["逐条落位", "堆叠累积"],
  defaults: { ...paperDefaults, title: "", showTitle: false, titleColor: "#eee8d3", titleSize: 34, duration: 6 },
  controls: [
    ...mapControls,
    {key: "title", label: "地图标题（可空）", type: "text"}, {key: "showTitle", label: "显示纸卡上方标题", type: "toggle"},
    {key: "titleColor", label: "标题颜色", type: "color"}, {key: "titleSize", label: "标题字号", type: "range", min: 16, max: 70, step: 1, unit: "px"},
    ...paperControls,
  ],
  capability: {visualFamily: "editable-paper-map", relations: ["enumeration", "entity"], description: "暖纸卡上的图标与地点名称按局部时间出现；节点列表可增删，原生节点可直接拖动位置，也可替换成自己的整张地图并叠加节点。", contentKeys: ["nodes", "mapImageSrc", "title"], timingKeys: ["nodes", "nodeDuration", "enterDuration"], limits: ["节点行格式为 enter|label|iconOrSrc|x|y，坐标为1920×1080舞台单位。图标和名称一起移动，拖动需编辑台的节点拖拽适配。", "整张地图图片内部不会自动拆解或改字；清空整图恢复原生地图。未提供真实图片时使用通用线条图标。", "没有路线计算或真实地图地理信息，地点方位由用户安排；所有时点相对卡片起点，可回拖恢复。"]},
  Component: MiniatureMapBoard,
};
