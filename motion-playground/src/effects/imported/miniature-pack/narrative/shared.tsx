import {useContext} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import type {Control} from '../../../types';
import {FxSpeedContext} from '../../../useAnimation';
import {isVideoSrc} from '../../../hud/MediaImg';
import {FrameVideo} from '../../spatial-pack/FrameVideo';
import {colorParam as color, importedStyle, numberParam as n, resolveAsset, type ImportedParams} from '../../runtime';

export const colors = {panelColor: '#f3f0e7', textColor: '#17212c', accent: '#b59a58', mutedColor: '#b7b5a9', borderColor: '#ded8c7', shadowColor: '#14202e'};
export function Palette(p: ImportedParams) {return Object.fromEntries(Object.entries(colors).map(([key, fallback]) => [key, color(p[key], fallback)])) as typeof colors;}
export function NarrativeRoot({params, children}: {params: ImportedParams; children: ReactNode}) {return <div className="hud miniature-narrative" style={{...importedStyle(params), fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif'}}>{children}</div>;}
export function NarrativeMedia({src, time, at, clip, rate, params, style}: {src: string; time: number; at: number; clip: number; rate: number; params: ImportedParams; style?: CSSProperties}) {
  const speed = useContext(FxSpeedContext), media = resolveAsset(src, 'miniature-pack/narrative');
  const mediaStyle: CSSProperties = {display: 'block', width: '100%', height: '100%', objectFit: params.objectFit === 'cover' ? 'cover' : 'contain', ...style};
  if (!src) return null;
  return isVideoSrc(media) || /^data:video\//.test(media) ? <FrameVideo src={media} time={Math.max(0, time - at) * rate} start={n(params.__start, 0) + at / (speed > 0 ? speed : 1)} clip={clip} rate={rate * (speed > 0 ? speed : 1)} loop={params.videoLoop !== false} style={mediaStyle}/> : <img src={media} alt="" data-motion-image style={mediaStyle}/>;
}
export function panelStyle(p: ImportedParams): CSSProperties {
  const c = Palette(p);
  return {position: 'absolute', background: c.panelColor, border: `${n(p.borderWidth, 1, 0, 8)}px solid ${c.borderColor}`, borderRadius: n(p.radius, 14, 0, 100), boxShadow: `0 ${n(p.shadowY, 12, 0, 80)}px ${n(p.shadowBlur, 22, 0, 100)}px color-mix(in srgb, ${c.shadowColor} ${n(p.shadowOpacity, .23, 0, 1) * 100}%, transparent)`, overflow: 'hidden', boxSizing: 'border-box'};
}
export function MiniIcon({name, color, progress = 1, cells = 9, size = 80}: {name: string; color: string; progress?: number; cells?: number; size?: number}) {
  const icon = <>
    {name === 'gear' && <g transform={`rotate(${progress * 70} 50 50)`}><path d="M44 8h12l3 10 9 4 10-5 9 9-5 10 4 9 10 3v12l-10 3-4 9 5 10-9 9-10-5-9 4-3 10H44l-3-10-9-4-10 5-9-9 5-10-4-9-10-3V48l10-3 4-9-5-10 9-9 10 5 9-4z"/><circle cx="50" cy="54" r="19"/><circle cx="50" cy="54" r="5"/></g>}
    {name === 'grid' && Array.from({length: Math.max(1, Math.round(cells))}, (_, i) => {const cols = Math.ceil(Math.sqrt(cells)), unit = 80 / cols;return <rect key={i} x={10 + i % cols * unit} y={10 + Math.floor(i / cols) * unit} width={unit - 5} height={unit - 5} rx="2" fill={color} stroke="none" opacity={i < Math.round(progress * cells) ? 1 : .14}/>;})}
    {name === 'table' && <><rect x="13" y="13" width="74" height="74" rx="6"/><path d="M13 38h74M13 63h74M39 13v74"/></>}
    {name === 'box' && <><path d="M15 29L50 11l35 18v43L50 92 15 72zM15 29l35 20 35-20M50 49v43M31 20l36 20"/></>}
    {name === 'image' && <><rect x="12" y="13" width="76" height="74" rx="5"/><circle cx="35" cy="35" r="7"/><path d="M12 77l25-24 17 13 20-25 14 16"/></>}
    {name === 'file' && <><path d="M22 10h40l18 18v62H22zM62 10v22h18M34 48h30M34 61h30M34 74h20"/></>}
    {name === 'check' && <path d="M15 51l23 24 48-51"/>}
  </>;
  return <svg viewBox="0 0 100 100" width={size} height={size} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>;
}
export const iconOptions = [{label: "无图标", value: 'none'}, {label: "齿轮", value: 'gear'}, {label: "点亮网格", value: 'grid'}, {label: "表格", value: 'table'}, {label: "方盒", value: 'box'}, {label: "图片", value: 'image'}, {label: "文件", value: 'file'}, {label: "勾选", value: 'check'}];
export const appearanceDefaults = {...colors, radius: 14, borderWidth: 1, shadowY: 12, shadowBlur: 22, shadowOpacity: .23, localScale: 1, offsetX: 0, offsetY: 0, objectFit: 'contain', videoLoop: true};
export const appearanceControls: Control[] = [
  {key: "panelColor", label: "米白卡片底色", type: "color"}, {key: "textColor", label: "主要文字和图标色", type: "color"}, {key: "accent", label: "金色强调与聚焦色", type: "color"}, {key: "mutedColor", label: "未点亮文字色", type: "color"}, {key: "borderColor", label: "卡片边线色", type: "color"}, {key: "shadowColor", label: "卡片阴影色", type: "color"},
  {key: "radius", label: "卡片圆角", type: "range", min: 0, max: 60, step: 1}, {key: "shadowOpacity", label: "阴影深浅", type: "range", min: 0, max: .7, step: .02},
  {key: "objectFit", label: "整图与录屏适配", type: "select", options: [{label: "完整显示", value: 'contain'}, {label: "裁切铺满", value: 'cover'}]}, {key: "videoLoop", label: "循环短录屏", type: "toggle"},
  {key: "localScale", label: "整体大小", type: "range", min: .25, max: 1.5, step: .05}, {key: "offsetX", label: "整体水平微调", type: "range", min: -960, max: 960, step: 1}, {key: "offsetY", label: "整体垂直微调", type: "range", min: -540, max: 540, step: 1},
];
export const layoutDefaults = {x: 140, y: 410, width: 1640, cardHeight: 240, gap: 30, columns: 0};
export const layoutControls: Control[] = [
  {key: "x", label: "卡列左边位置", type: "range", min: 0, max: 1800, step: 1}, {key: "y", label: "卡列顶部位置", type: "range", min: 0, max: 900, step: 1}, {key: "width", label: "卡列总宽度", type: "range", min: 200, max: 1840, step: 10}, {key: "cardHeight", label: "单卡高度", type: "range", min: 100, max: 700, step: 5}, {key: "gap", label: "卡片间距", type: "range", min: 0, max: 120, step: 1}, {key: "columns", label: "每排卡数（0为自动）", type: "text"},
];
