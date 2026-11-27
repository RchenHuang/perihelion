import type {CSSProperties} from "react";
import type {ImportedParams} from "../../runtime";
import {numberParam as num, resolveAsset, stringParam as str} from "../../runtime";
import {boardColor, ease, isBoardImage, parseMapNodes} from "./model";
import type {PaperView} from "./model";

export const BOARD_NAMESPACE = "miniature-pack/boards";
const iconPaths: Record<string, string> = {
  pin: "M12 22S4 15 4 9a8 8 0 0 1 16 0c0 6-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  book: "M3 4v16M7 3v17M10 5l3 14M15 3l5 16M2 21h20",
  lamp: "M10 3l8 5-5 8-8-5ZM9 13l-4 6M3 21h10M15 9l4-5M18 3l3 3",
  coffee: "M4 9h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM17 10h2a3 3 0 0 1 0 6h-2M7 3v3M11 2v4M15 3v3",
  building: "M3 21h18M5 21V5h8v16M13 8h6v13M8 8h2M8 12h2M8 16h2M16 11v2M16 16v2",
  keyboard: "M2 5h20v14H2ZM5 9h1M9 9h1M13 9h1M17 9h1M5 13h1M9 13h1M13 13h1M17 13h1M7 16h10",
  mountain: "M2 21 9 4l5 10 3-5 5 12ZM7 9l2 2 2-2",
  leaf: "M20 3C8 2 2 8 4 15c2 7 13 7 16-12ZM4 21l12-13",
  home: "M2 11 12 2l10 9M5 9v12h14V9M10 21v-7h4v7",
  star: "m12 2 3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  compass: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16 8l-3 7-5 1 3-7Z",
};
export function BoardIcon({name, size = 55, color = "#29333f"}: {name: string; size?: number; color?: string}) {
  if (name === "none") return null;
  return <svg x={-size / 2} y={-size / 2} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={iconPaths[name] ?? iconPaths.pin}/></svg>;
}
export function PaperSurface({params: p}: {params: ImportedParams}) {
  const width = num(p.boardWidth, 900), height = num(p.boardHeight, 560), left = 960 - width / 2, top = 570 - height / 2;
  const stroke = boardColor(p.borderColor, "#c9bfa0"), corner = boardColor(p.cornerColor, "#b1a17b");
  return <g data-paper-surface="true" style={{filter: "drop-shadow(0 12px 17px #09142526)"}}>
    <rect x={left} y={top} width={width} height={height} rx="9" fill={boardColor(p.paperColor, "#eee8d3")} stroke={stroke} strokeWidth="3"/>
    <rect x={left + 8} y={top + 8} width={width - 16} height={height - 16} rx="5" fill="none" stroke={boardColor(p.paperHighlight, "#fffdf2")} strokeWidth="2" opacity=".8"/>
    {[[left + 30, top + 30, 1, 1], [left + width - 30, top + 30, -1, 1], [left + 30, top + height - 30, 1, -1], [left + width - 30, top + height - 30, -1, -1]].map(([x, y, sx, sy], i) => <path key={i} d={`M${x} ${y + 26 * sy}V${y}h${26 * sx}`} fill="none" stroke={corner} strokeOpacity=".55" strokeWidth="2"/>)}
  </g>;
}

/** Shared by the independent map and the map slot in the rail. Positions stay in stage units. */
export function MapNodes({params: p, time, dragFactor = 1, interactive = true}: {params: ImportedParams; time: number; dragFactor?: number; interactive?: boolean}) {
  const nodes = parseMapNodes(p.nodes), size = num(p.iconSize, 58, 20, 160), fontSize = num(p.labelSize, 27, 12, 65);
  const ink = boardColor(p.iconColor, "#29333f"), labelColor = boardColor(p.labelColor, "#29333f");
  return <g data-map-nodes="true">{nodes.map((node, index) => {
    const enter = ease((time - node.enter) / num(p.nodeDuration, .38, .01));
    if (enter <= 0) return null;
    return <g key={index} data-map-node={index + 1} data-drag-row-key="nodes" data-drag-row-index={index} data-drag-row-x="3" data-drag-row-y="4" data-drag-factor={dragFactor} transform={`translate(${node.x} ${node.y + (1 - enter) * 14})`} opacity={enter} style={{pointerEvents: interactive ? "auto" : "none", cursor: interactive ? "grab" : undefined} as CSSProperties}>
      <title>{`${node.label || `地图节点 ${index + 1}`} · 可拖动位置`}</title>
      <rect x={-Math.max(size, 80)} y={-size * .7} width={Math.max(size, 80) * 2} height={size * 1.2 + fontSize * 1.6} fill="transparent"/>
      <g transform={`scale(${.78 + enter * .22})`}>
        {isBoardImage(node.icon) ? <image href={resolveAsset(node.icon, BOARD_NAMESPACE)} x={-size / 2} y={-size / 2} width={size} height={size} preserveAspectRatio="xMidYMid meet"/> : <BoardIcon name={node.icon} size={size} color={ink}/>}
        {node.label && <text y={size / 2 + fontSize + 6} textAnchor="middle" fill={labelColor} fontSize={Math.min(fontSize, 190 / Math.max(1, [...node.label].length * .9))} fontWeight="700">{node.label}</text>}
      </g>
    </g>;
  })}</g>;
}
export function BoardMapContent({params: p, time, dragFactor = 1, interactive = true}: {params: ImportedParams; time: number; dragFactor?: number; interactive?: boolean}) {
  const src = str(p.mapImageSrc), width = num(p.boardWidth, 900), height = num(p.boardHeight, 560);
  return <g>
    {src && <image data-map-whole-image="true" href={resolveAsset(src, BOARD_NAMESPACE)} x={960 - width / 2 + 26} y={570 - height / 2 + 26} width={width - 52} height={height - 52} preserveAspectRatio={p.imageFit === "cover" ? "xMidYMid slice" : "xMidYMid meet"}/>}
    {(!src || p.nodesOnImage === true) && <MapNodes params={p} time={time} dragFactor={dragFactor} interactive={interactive}/>}
  </g>;
}

/** Generic authored vector stand-ins; user uploads replace each view independently. */
export function BoardFigure({pose, color: tone, scarf}: {pose: PaperView["pose"]; color: string; scarf: string}) {
  const person = (x: number, opacity = 1) => <g transform={`translate(${x} 0)`} opacity={opacity}><ellipse cx="0" cy="-108" rx="24" ry="30" fill={tone}/><path d="M-19-73Q0-81 19-73L29 31H-29ZM-22 26h17v91h-17ZM5 26h17v91H5Z" fill={tone}/><path d="M-28-60-41 18M28-60 40 18" stroke={tone} strokeWidth="16" strokeLinecap="round"/></g>;
  if (pose === "group") return <g>{person(-49, .3)}{person(49, .45)}{person(0, .65)}</g>;
  return <g>
    {person(0)}
    {pose === "side" && <><path d="M17-116l12 8-12 6" fill={tone}/><path d="M6-76v85" stroke={scarf} strokeWidth="12"/><circle cx="14" cy="-115" r="2.6" fill="#eee8d3"/></>}
    {pose === "front" && <><path d="M-15-74v64M15-74v64" stroke={scarf} strokeWidth="11"/><circle cx="-8" cy="-115" r="2.4" fill="#eee8d3"/><circle cx="8" cy="-115" r="2.4" fill="#eee8d3"/></>}
    {pose === "back" && <path d="M-16-74h32v61H-16Z" fill={scarf}/>}
  </g>;
}
