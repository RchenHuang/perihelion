import type {CSSProperties} from 'react';
import {useContext} from 'react';
import type {EffectDef, EffectProps} from '../../types';
import {FxSpeedContext} from '../../useAnimation';
import {FxVideo, isVideoSrc} from '../../hud/MediaImg';
import {numberParam as num, stringParam as str, useImportedTime, type ImportedParams} from '../runtime';
import {CaseRoot, caseLayoutControls} from './shared';
import {ease} from './model';

export function CaseMedia({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...caseMediaDef.defaults, ...params}, time = useImportedTime(p, playToken);
  const speed = useContext(FxSpeedContext), src = str(p.mediaSrc);
  if (!src) return null;
  const enter = ease((time - num(p.enterAt, 0)) / num(p.enterDuration, .6, .01));
  const width = num(p.width, 1320), height = num(p.height, 668);
  const zoom = 1 + (num(p.startScale, .97) - 1) * (1 - enter);
  const style: CSSProperties = {objectFit: p.objectFit === 'cover' ? 'cover' : 'contain', objectPosition: `${num(p.focalX, 50)}% ${num(p.focalY, 50)}%`};
  return <CaseRoot params={p}>
    <div className="case-media-window" style={{position: 'absolute', left: (1920 - width) / 2, top: num(p.mediaY, 232), width, height, borderRadius: num(p.radius, 24), background: str(p.panelColor), border: `${num(p.borderWidth, 1.5)}px solid ${str(p.borderColor)}`, opacity: enter, transform: `translateY(${(1 - enter) * num(p.rise, 18)}px) scale(${zoom})`}}>
      {isVideoSrc(src) ? <FxVideo src={src} tStart={num(p.__start, 0)} clipStart={num(p.mediaIn, 0)} loop rate={speed * num(p.mediaRate, 1, .1, 4)} style={style} /> : <img data-motion-image src={src} alt="" style={style} />}
    </div>
  </CaseRoot>;
}

export const caseMediaDef: EffectDef<ImportedParams> = {
  id: "case-media", name: "案例画中画展示", description: "录屏提取 · 圆角画中画 · 可更换图片或录屏", selfPosition: true,
  defaults: {
    mediaSrc: '/motion-imports/case-pack/demo-case.svg', mediaIn: 0, mediaRate: 1, objectFit: 'contain', focalX: 50, focalY: 50,
    width: 1320, height: 668, mediaY: 232, radius: 24, borderWidth: 1.5,
    borderColor: '#d4d7dc', panelColor: '#ffffff', enterAt: 0, enterDuration: .6, startScale: .97, rise: 18,
    duration: 8, offsetX: 0, offsetY: 0,
  },
  controls: [
    {key: "mediaSrc", label: "图片或视频素材", type: "media", accept: "image/*,video/*,.mp4,.mov,.webm", noun: "图片或视频", help: "示例界面仅示意；选本期真实素材替换。视频静音循环，素材起播秒与倍速都可调。"},
    {key: "objectFit", label: "素材适配", type: "select", options: [{label: '完整显示', value: 'contain'}, {label: '裁切铺满', value: 'cover'}]},
    {key: "mediaIn", label: "视频起播秒", type: "range", min: 0, max: 3600, step: .1, unit: "s"},
    {key: "mediaRate", label: "视频倍速", type: "range", min: .1, max: 4, step: .05, unit: "×"},
    {key: "focalX", label: "素材水平焦点", type: "range", min: 0, max: 100, step: 1, unit: "%"},
    {key: "focalY", label: "素材垂直焦点", type: "range", min: 0, max: 100, step: 1, unit: "%"},
    {key: "width", label: "展示窗宽度", type: "range", min: 240, max: 1800, step: 10, unit: "px"},
    {key: "height", label: "展示窗高度", type: "range", min: 160, max: 900, step: 1, unit: "px"},
    {key: "mediaY", label: "展示窗顶部", type: "range", min: 0, max: 900, step: 1, unit: "px"},
    {key: "radius", label: "圆角", type: "range", min: 0, max: 100, step: 1, unit: "px"},
    {key: "borderWidth", label: "边线粗细", type: "range", min: 0, max: 10, step: .5, unit: "px"},
    {key: "borderColor", label: "边线颜色", type: "color"},
    {key: "panelColor", label: "展示窗底色", type: "color"},
    {key: "enterAt", label: "入场秒", type: "range", min: 0, max: 30, step: .1, unit: "s"},
    {key: "enterDuration", label: "入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
    {key: "startScale", label: "入场起始比例", type: "range", min: .5, max: 1.2, step: .01, unit: "×"},
    {key: "rise", label: "入场上移距离", type: "range", min: 0, max: 150, step: 1, unit: "px"},
    ...caseLayoutControls,
  ],
  capability: {description: '圆角居中展示真实图片或录屏，轻微缩放淡入，与编号导航和内容条独立组合。', relations: ['enumeration'], contentKeys: ['mediaSrc'], timingKeys: ['mediaIn', 'mediaRate', 'enterAt', 'enterDuration'], limits: ['默认是通用示意界面，需替换本期素材。视频静音循环；窗口内部的白底属于本卡，窗口外透明。']},
  Component: CaseMedia,
};
