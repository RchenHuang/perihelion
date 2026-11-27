import {useContext} from 'react';
import type {CSSProperties} from 'react';
import type {Control, EffectDef, EffectProps} from '../../../types';
import {FxSpeedContext} from '../../../useAnimation';
import {isVideoSrc} from '../../../hud/MediaImg';
import {FrameVideo} from '../FrameVideo';
import {colorParam as color, importedStyle, numberParam as num, resolveAsset, useImportedTime, type ImportedParams} from '../../runtime';
import {parseSpatialLayers, parseSpatialPointer, spatialLayerState, spatialPointerAt, spatialVideoTiming, type SpatialMediaOptions} from './model';

export function SpatialMediaStage({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...spatialMediaStageDef.defaults, ...params};
  const time = useImportedTime(p, playToken), speed = useContext(FxSpeedContext);
  const layers = parseSpatialLayers(p.layers);
  const options: SpatialMediaOptions = {
    enterDuration: num(p.enterDuration, .6, .01), focusDuration: num(p.focusDuration, .75, .01), exitDuration: num(p.exitDuration, .65, .01),
    enterScale: num(p.enterScale, .94, .1, 2), enterRise: num(p.enterRise, 65, -500, 500),
    focusZoom: num(p.focusZoom, 1.08, .25, 3), retreatScale: num(p.retreatScale, .92, .1, 2),
    foregroundDepth: num(p.foregroundDepth, 50, 0, 600), depthDistance: num(p.depthDistance, 180, 0, 1200),
    depthShiftX: num(p.depthShiftX, -35, -600, 600), depthShiftY: num(p.depthShiftY, -12, -400, 400),
    backgroundBlur: num(p.backgroundBlur, 7, 0, 40), backgroundOpacity: num(p.backgroundOpacity, .75, 0, 1),
    exitScale: num(p.exitScale, .82, .1, 2), exitRise: num(p.exitRise, -35, -500, 500),
  };
  const pointer = spatialPointerAt(parseSpatialPointer(p.pointer), time);
  const border = color(p.borderColor, '#d7d9dc'), panel = color(p.panelColor, '#ffffff'), ink = color(p.textColor, '#202127');
  const accent = color(p.accentColor, '#62e6f3'), shadow = color(p.shadowColor, '#242839');
  const mediaStyle: CSSProperties = {display: 'block', width: '100%', height: '100%', objectFit: p.objectFit === 'cover' ? 'cover' : 'contain'};
  return <div className="hud spatial-media-stage" style={importedStyle(p)} data-spatial-media-time={time}>
    <div style={{position: 'absolute', inset: 0, width: 1920, height: 1080, perspective: num(p.perspective, 1800, 800, 6000), perspectiveOrigin: '50% 50%', transformStyle: 'preserve-3d', pointerEvents: 'none'}}>
      {layers.map((layer, index) => {
        if (!layer.src) return null;
        const state = spatialLayerState(layers, index, time, options), src = resolveAsset(layer.src, 'spatial-pack');
        const video = isVideoSrc(src) || /^data:video\//i.test(src);
        const timing = spatialVideoTiming(layer, num(p.__start, 0), speed);
        return <div key={`${index}-${layer.src}`} data-spatial-layer={index + 1} data-spatial-focus={state.active} data-spatial-blur={state.blur} style={{position: 'absolute', left: layer.x, top: layer.y, width: layer.width, height: layer.height, opacity: state.opacity, zIndex: state.zIndex, transform: `translate3d(${state.x}px,${state.y}px,${state.z}px) scale(${state.scale})`, transformOrigin: '50% 50%', filter: state.blur ? `blur(${state.blur}px)` : 'none', willChange: 'transform, opacity, filter'}}>
          <div style={{position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: num(p.radius, 16, 0, 100), background: panel, border: `${num(p.borderWidth, 1, 0, 12)}px solid ${border}`, boxShadow: `0 ${num(p.shadowY, 24, 0, 150)}px ${num(p.shadowBlur, 50, 0, 180)}px ${shadow}${Math.round(num(p.shadowOpacity, .2, 0, 1) * 255).toString(16).padStart(2, '0')}`}}>
            {video ? <FrameVideo src={src} time={Math.max(0,time-layer.enter)*layer.rate} start={timing.start} clip={timing.clip} rate={timing.rate} loop={p.videoLoop !== false} style={mediaStyle} /> : <img data-motion-image src={src} alt="" style={mediaStyle} />}
          </div>
          {p.showLabels === true && layer.label && <div style={{position: 'absolute', left: 0, bottom: -42, maxWidth: '100%', padding: '6px 12px', borderRadius: 6, background: panel, color: ink, fontSize: num(p.labelSize, 22, 12, 60), lineHeight: 1.35, overflowWrap: 'anywhere', fontWeight: 650, borderLeft: `3px solid ${accent}`}}>{layer.label}</div>}
        </div>;
      })}
    </div>
    {p.showPointer !== false && pointer.visible && <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="100%" height="100%" data-spatial-pointer style={{position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none'}}>
      {pointer.clicks.map((click, index) => <circle key={index} cx={click.x} cy={click.y} r={12 + click.age * num(p.clickRadius, 55, 10, 150)} fill="none" stroke={color(p.clickColor, '#62e6f3')} strokeWidth={2.5 * (1 - click.age) + .5} opacity={(1 - click.age) * .9} />)}
      <g transform={`translate(${pointer.x},${pointer.y}) scale(${num(p.pointerScale, 1.1, .25, 3)})`} data-pointer-x={pointer.x} data-pointer-y={pointer.y}>
        <path d="M0 0 L0 31 L8.5 23.5 L15.5 37 L22 33.5 L15 20 L27 19.5 Z" fill={color(p.pointerColor, '#202127')} stroke={color(p.pointerOutline, '#ffffff')} strokeWidth="2" strokeLinejoin="round" />
      </g>
    </svg>}
  </div>;
}

const mediaRows = {
  key: "layers", label: "媒体图层（可增减和排序）", type: "textarea", rows: 5,
  help: "每行：素材|名称|入场秒|聚焦秒|退场开始秒|左边X|顶部Y|宽|高|视频起播秒|视频倍速\n所有时间相对本卡起点；退场留空表示保留到本卡结束。聚焦留空跟随入场。\n坐标按1920×1080画布，X/Y可为负值；数值是聚焦前的素材窗口尺寸。\n最新到达聚焦时间的图层最清晰并置顶，其余图层后退并虚化；同秒按列表后项优先。\n要虚化整个界面，请将完整截图/录屏作为底层，再添加独立资料卡素材。组件不会自动从截图内识别或抠出资料卡。\n视频静音，起播秒与倍速只作用于该层；可用总开关选择是否循环。名称仅在开启标签时显示。",
  rowEditor: {itemLabel: "图层", defaultRow: ['/motion-imports/spatial-pack/demo-profile.svg', '新素材', '3', '', '', '1060', '290', '480', '560', '0', '1'], fields: [
    {label: "图片或录屏", type: "media", accept: 'image/*,video/*,.mp4,.mov,.webm'},
    {label: "图层名称", type: "text"},
    {label: "入场秒", type: "number", min: 0, step: .1},
    {label: "聚焦秒（空=入场）", type: "number", min: 0, step: .1},
    {label: "退场开始秒（空=保留）", type: "number", min: 0, step: .1},
    {label: "左边X", type: "number", min: -3840, step: 1},
    {label: "顶部Y", type: "number", min: -2160, step: 1},
    {label: "窗口宽", type: "number", min: 32, step: 1},
    {label: "窗口高", type: "number", min: 32, step: 1},
    {label: "视频起播秒", type: "number", min: 0, step: .1},
    {label: "视频倍速", type: "number", min: .05, step: .05},
  ]},
} as unknown as Control;

export const spatialMediaStageDef: EffectDef<ImportedParams> = {
  id: "spatial-media-stage", name: "媒体景深运镜", description: "录屏提取 · 多媒体层前后换焦、退后淡出和独立清晰前景", selfPosition: true,
  tags: ['3D 浮屏', '取景重构', '玻璃虚化'],
  defaults: {
    layers: '/motion-imports/spatial-pack/demo-workspace.svg|完整窗口|0|0||230|130|1460|820|0|1\n/motion-imports/spatial-pack/demo-profile.svg|资料卡|3|3|7.2|1120|330|440|540|0|1\n/motion-imports/spatial-pack/demo-notes.svg|内容卡|7|7||1030|220|520|640|0|1',
    enterDuration: .6, focusDuration: .75, exitDuration: .65, enterScale: .94, enterRise: 65,
    focusZoom: 1.08, retreatScale: .92, foregroundDepth: 50, depthDistance: 180, depthShiftX: -35, depthShiftY: -12,
    backgroundBlur: 7, backgroundOpacity: .75, exitScale: .82, exitRise: -35, perspective: 1800,
    radius: 16, borderWidth: 1, borderColor: '#d7d9dc', panelColor: '#ffffff', textColor: '#202127', accentColor: '#62e6f3',
    shadowColor: '#242839', shadowOpacity: .2, shadowBlur: 50, shadowY: 24,
    objectFit: 'contain', videoLoop: true, showLabels: false, labelSize: 22,
    showPointer: true, pointer: '1|1580|850|0\n2.8|1480|650|1\n5|1370|530|0\n6.8|1370|530|1\n9|1230|450|0',
    pointerColor: '#202127', pointerOutline: '#ffffff', clickColor: '#62e6f3', pointerScale: 1.1, clickRadius: 55,
    duration: 12, localScale: 1, offsetX: 0, offsetY: 0,
  },
  controls: [
    mediaRows,
    {key: "showLabels", label: "显示素材名称标签", type: "toggle"},
    {key: "objectFit", label: "图片和录屏适配", type: "select", options: [{label: "完整显示", value: 'contain'}, {label: "裁切铺满", value: 'cover'}]},
    {key: "videoLoop", label: "循环短视频素材", type: "toggle"},
    {key: "enterDuration", label: "入场时长", type: "range", min: .05, max: 4, step: .05, unit: 's'},
    {key: "focusDuration", label: "前后换焦时长", type: "range", min: .05, max: 4, step: .05, unit: 's'},
    {key: "exitDuration", label: "退后淡出时长", type: "range", min: .05, max: 4, step: .05, unit: 's'},
    {key: "focusZoom", label: "焦点图层放大", type: "range", min: .5, max: 2, step: .01, unit: '×'},
    {key: "retreatScale", label: "后方图层缩小", type: "range", min: .3, max: 1.2, step: .01, unit: '×'},
    {key: "backgroundBlur", label: "后方图层模糊", type: "range", min: 0, max: 35, step: .5, unit: 'px'},
    {key: "backgroundOpacity", label: "后方图层可见度", type: "range", min: 0, max: 1, step: .05},
    {key: "depthDistance", label: "后退景深距离", type: "range", min: 0, max: 800, step: 10, unit: 'px'},
    {key: "foregroundDepth", label: "前景向镜头靠近", type: "range", min: 0, max: 400, step: 5, unit: 'px'},
    {key: "depthShiftX", label: "后退时水平移动", type: "range", min: -400, max: 400, step: 1, unit: 'px'},
    {key: "depthShiftY", label: "后退时垂直移动", type: "range", min: -300, max: 300, step: 1, unit: 'px'},
    {key: "enterScale", label: "入场起始比例", type: "range", min: .3, max: 1.4, step: .01, unit: '×'},
    {key: "enterRise", label: "入场起始下移", type: "range", min: -300, max: 300, step: 1, unit: 'px'},
    {key: "exitScale", label: "退场结束比例", type: "range", min: .2, max: 1.2, step: .01, unit: '×'},
    {key: "exitRise", label: "退场垂直移动", type: "range", min: -300, max: 300, step: 1, unit: 'px'},
    {key: "perspective", label: "镜头透视距离", type: "range", min: 800, max: 6000, step: 50, unit: 'px'},
    {key: "showPointer", label: "显示模拟指针", type: "toggle"},
    {key: "pointer", label: "指针行程与点击", type: "textarea", rows: 4, help: '每行：局部秒|X|Y|是否点击\nX/Y按整个1920×1080画布；click或1=显示点击光圈。只做演示，不会操作网页。\n按时间排序，行程自动平滑连接；清空后隐藏指针。', rowEditor: {itemLabel: "行程点", defaultRow: ['2', '960', '540', '0'], fields: [{label: "抵达秒", type: "number"}, {label: "X", type: "number"}, {label: "Y", type: "number"}, {label: "点击", type: "select", options: [{label: "不点击", value: '0'}, {label: "点击光圈", value: '1'}]}]}},
    {key: "pointerColor", label: "指针颜色", type: "color"},
    {key: "pointerOutline", label: "指针描边颜色", type: "color"},
    {key: "clickColor", label: "点击光圈颜色", type: "color"},
    {key: "pointerScale", label: "指针大小", type: "range", min: .3, max: 3, step: .05},
    {key: "clickRadius", label: "点击光圈范围", type: "range", min: 10, max: 120, step: 1, unit: 'px'},
    {key: "radius", label: "素材圆角", type: "range", min: 0, max: 80, step: 1, unit: 'px'},
    {key: "borderWidth", label: "素材边线粗细", type: "range", min: 0, max: 8, step: .5, unit: 'px'},
    {key: "borderColor", label: "素材边线颜色", type: "color"},
    {key: "panelColor", label: "素材留白底色", type: "color"},
    {key: "textColor", label: "名称标签文字色", type: "color"},
    {key: "accentColor", label: "名称标签强调色", type: "color"},
    {key: "labelSize", label: "名称标签字号", type: "range", min: 12, max: 60, step: 1, unit: 'px'},
    {key: "shadowColor", label: "景深阴影颜色", type: "color"},
    {key: "shadowOpacity", label: "景深阴影深浅", type: "range", min: 0, max: .8, step: .02},
    {key: "shadowBlur", label: "景深阴影柔和度", type: "range", min: 0, max: 160, step: 2, unit: 'px'},
    {key: "shadowY", label: "景深阴影下移", type: "range", min: 0, max: 120, step: 1, unit: 'px'},
    {key: "localScale", label: "整体大小", type: "range", min: .25, max: 1.5, step: .05},
    {key: "offsetX", label: "整体水平微调", type: "range", min: -960, max: 960, step: 1, unit: 'px'},
    {key: "offsetY", label: "整体垂直微调", type: "range", min: -540, max: 540, step: 1, unit: 'px'},
  ],
  capability: {visualFamily: 'spatial-media-depth', relations: ['process', 'enumeration'], description: '任意数量的截图或录屏逐层入场换焦，焦点素材清晰置顶，后方媒体缩小后移并虚化，可模拟鼠标轨迹和点击光圈。', contentKeys: ['layers', 'pointer'], timingKeys: ['layers', 'enterDuration', 'focusDuration', 'exitDuration', 'pointer'], itemListKey: 'layers', limits: ['素材需逐层提供；整张截图的内部文字和界面结构不被自动拆开或改写。默认SVG明确标记为通用示意。', '图层聚焦和入退时间相对本卡起点；同秒聚焦按列表后项优先。视频按各层入场时间、起播秒及倍速同步，默认静音循环。', '背景虚化只影响本卡其他媒体层。需要虚化整个界面时，应把完整界面截图/录屏加入底层。模拟指针不触发真实网页操作。']},
  Component: SpatialMediaStage,
};
