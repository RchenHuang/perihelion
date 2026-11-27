import { useContext, useId } from 'react';
import type { CSSProperties, SyntheticEvent } from 'react';
import type { Control, EffectDef, EffectProps } from '../types';
import { TEMPLATE_CAPABILITIES } from '../template-usage';
import { FxSpeedContext } from '../useAnimation';
import { FxVideo, isVideoSrc } from './MediaImg';
import { useTimelineTime } from './useTimelineTime';
import { OFFSET_CONTROLS, OFFSET_DEFAULTS, offsetVars } from './accent';
import { clamp, mix, progress, showcasePhaseStart, showcaseTime } from './mediaShowcaseTiming';
import type { ShowcaseMode } from './mediaShowcaseTiming';

export interface MediaShowcaseParams {
  mode: ShowcaseMode;
  duration: number;
  mediaASrc: string; mediaBSrc: string; presenterSrc: string; outroSrc: string;
  mediaAIn: number; mediaBIn: number; presenterIn: number; outroIn: number;
  icon1Src: string; icon2Src: string; icon3Src: string;
  platform1: string; platform2: string; platform3: string;
  callout: string; detailCallout: string; statusText: string;
  background: 'dark' | 'transparent'; mediaFit: 'contain' | 'cover';
  accent: string; dimOpacity: number; showPresenter: boolean;
  tabsX: number; tabsY: number; tabsW: number; tabsH: number;
  titleX: number; titleY: number; titleW: number; titleH: number;
  detailX: number; detailY: number; detailW: number; detailH: number;
  presenterScale: number; presenterShiftX: number; presenterShiftY: number;
  offsetX?: number; offsetY?: number;
  __t?: number; __start?: number; __end?: number;
}

/** 不依赖播放器自行计时；视频槽同时接入 Studio 预览与逐帧导出协议。 */
function MediaSlot({ src, start, clip = 0, rate = 1, fit = 'contain', label }: {
  src: string; start: number; clip?: number; rate?: number; fit?: 'contain' | 'cover'; label: string;
}) {
  if (!src) return null;
  // 导出按图片的 complete/naturalWidth 判断就绪，不依赖虚拟时钟冻结后的 load 事件。
  const loaded = (event: SyntheticEvent<HTMLDivElement>) => {
    delete event.currentTarget.dataset.motionError;
    event.currentTarget.querySelector<HTMLElement>('.ms-error')?.setAttribute('hidden', '');
  };
  const failed = (event: SyntheticEvent<HTMLDivElement>) => {
    event.currentTarget.dataset.motionError = `${label}无法读取，请重新选择素材`;
    event.currentTarget.querySelector<HTMLElement>('.ms-error')?.removeAttribute('hidden');
  };
  return <div className="ms-media"
    onLoadCapture={loaded} onLoadedDataCapture={loaded} onErrorCapture={failed}
    style={{ '--ms-fit': fit } as CSSProperties}>
    {isVideoSrc(src)
      ? <FxVideo src={src} tStart={start} clipStart={clip} rate={rate} loop style={{ width: '100%', height: '100%', objectFit: fit }} />
      : <img src={src} alt="" data-motion-image />}
    <div className="ms-error" hidden>{label}无法读取，请重新选择素材</div>
  </div>;
}

type Rect = { x: number; y: number; w: number; h: number; p: number };
function FocusOverlay({ rects, dim, accent, maskId }: { rects: Rect[]; dim: number; accent: string; maskId: string }) {
  return <svg className="ms-focus" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
    <defs><mask id={maskId}><rect width="1000" height="1000" fill="white" />
      {rects.map((r, i) => <rect key={i} x={r.x * 10} y={r.y * 10} width={r.w * 10} height={r.h * 10} rx="8" fill="black" opacity={r.p} />)}
    </mask></defs>
    <rect width="1000" height="1000" fill="black" opacity={dim} mask={`url(#${maskId})`} />
    {rects.map((r, i) => <rect key={i} x={r.x * 10} y={r.y * 10} width={r.w * 10} height={r.h * 10} rx="8"
      fill="none" stroke={accent} strokeWidth="4" vectorEffect="non-scaling-stroke"
      pathLength="1" strokeDasharray={r.p >= .999 ? undefined : "1"} strokeDashoffset={r.p >= .999 ? undefined : 1 - r.p} opacity={r.p > 0 ? 1 : 0} />)}
  </svg>;
}

function BuiltinIcon({ index }: { index: number }) {
  return <svg viewBox="0 0 64 64" aria-hidden="true">
    <rect x="1" y="1" width="62" height="62" rx="14" fill={index === 0 ? '#f30020' : '#0d0e11'} stroke="#62636b" />
    {index === 0 && <><rect x="13" y="20" width="38" height="26" rx="7" fill="white" /><path d="m28 25 13 8-13 8Z" fill="#f30020" /></>}
    {index === 1 && <><path d="M35 14v29c0 13-21 13-21 1 0-8 9-12 15-9v8c-5-3-9 0-7 3 4 3 6-1 6-5V14h7c0 8 5 12 13 12v7c-6 0-10-2-13-5" fill="#4ee7ec" transform="translate(-1 1)" /><path d="M35 14v29c0 13-21 13-21 1 0-8 9-12 15-9v8c-5-3-9 0-7 3 4 3 6-1 6-5V14h7c0 8 5 12 13 12v7c-6 0-10-2-13-5" fill="white" /></>}
    {index === 2 && <path d="m17 15 30 35M18 50l29-35" fill="none" stroke="white" strokeWidth="4" />}
  </svg>;
}

function MediaShowcase({ params: p, playToken }: EffectProps<MediaShowcaseParams>) {
  const absolute = useTimelineTime(p, playToken);
  const speed = Math.max(.05, useContext(FxSpeedContext));
  const start = typeof p.__t === 'number' ? p.__start ?? 0 : 0;
  const duration = p.__end !== undefined ? Math.max(.1, p.__end - start) : Math.max(.1, p.duration);
  const t = showcaseTime(Math.max(0, absolute - start) * speed, duration, p.mode);
  const bStart = start + showcasePhaseStart(3.88, duration, p.mode) / speed;
  const outroStart = start + showcasePhaseStart(7.56, duration, p.mode) / speed;
  const id = useId().replace(/:/g, '');
  const zoom = progress(t, 2.30, 2.87), back = progress(t, 5.82, 6.28);
  const swap = progress(t, 3.88, 4.31), formZoom = progress(t, 4.02, 4.42);
  let scale = mix(1.02, 1.36, zoom), x = mix(115, -235, zoom), y = mix(95, 290, zoom);
  scale = mix(scale, .96, back); x = mix(x, 125, back); y = mix(y, 110, back);
  if (t >= 3.88) { scale = mix(scale, 1.29, formZoom); x = mix(x, -150, formZoom); y = mix(y, 30, formZoom); }
  if (t >= 5.82) { scale = mix(1.29, .96, back); x = mix(-150, 125, back); y = mix(30, 110, back); }
  const appearIcons = t >= 2.78 && t < 4.22;
  const status = t >= 5.96;
  const focus = t >= 2.78 && t < 5.85;
  const takeover = progress(t, 6.96, 7.50), fade = p.outroSrc ? progress(t, 7.56, 7.78) : 0;
  const shrink = progress(t, 2.05, 2.65);
  const presenterH = mix(mix(820, 610, shrink), 960, takeover) * p.presenterScale;
  const presenterW = presenterH * .82;
  const presenterX = mix(mix(1310, 1400, shrink), 540, takeover) + p.presenterShiftX;
  const presenterY = mix(1080 - presenterH, 120, takeover) + p.presenterShiftY;
  const tabRects = [0, 1, 2].map(i => ({ x: p.tabsX + i * (p.tabsW / 3), y: p.tabsY, w: p.tabsW / 3 - .8, h: p.tabsH, p: progress(t, 2.82 + i * .14, 3.03 + i * .14) }));
  const formRects = [
    { x: p.titleX, y: p.titleY, w: p.titleW, h: p.titleH, p: progress(t, 4.47, 4.74) },
    { x: p.detailX, y: p.detailY, w: p.detailW, h: p.detailH, p: progress(t, 5.04, 5.35) },
  ];
  const media = (src: string, label: string, at = start, clip = 0, fit = p.mediaFit) =>
    <MediaSlot key={`${label}-${src}`} src={src} label={label} start={at} clip={clip} rate={speed} fit={fit} />;

  return <div className="hud hud-anchor media-showcase" data-background={p.background} data-showcase-time={t.toFixed(3)}
    style={{ ...offsetVars(p), '--ms-accent': p.accent } as CSSProperties}>
    <div className="ms-backdrop"><div>CREATE　/　SHARE　/　CREATE<br />WORKSPACE　/　WORKSPACE<br />CREATE　/　SHARE　/　CREATE<br />WORKSPACE　/　WORKSPACE</div></div>
    <div className="ms-scene" style={{ opacity: 1 - fade }}>
      <div className="ms-window" style={{ transform: `translate(${x}px, ${y}px) scale(${scale}) rotate(${mix(-.55, 0, zoom)}deg)` }}>
        <div className="ms-chrome"><i /><i /><i /><span>WORKSPACE</span></div>
        <div className="ms-screen">
          {swap < 1 && <div className="ms-screen-layer" style={{ opacity: 1 - swap, transform: `translateY(${-swap * 65}px)` }}>
            {media(p.mediaASrc, '界面一', start, p.mediaAIn)}
            {focus && <FocusOverlay rects={tabRects} dim={p.dimOpacity * progress(t, 2.79, 3.05)} accent={p.accent} maskId={`${id}-tabs`} />}
            {focus && <div className="ms-callout" style={{ opacity: progress(t, 3.09, 3.27), left: '44%', top: '24%' }}>{p.callout}</div>}
            {t >= 3.52 && t < 3.98 && <div className="ms-ripple" style={{ left: `${p.tabsX + p.tabsW / 6}%`, top: `${p.tabsY + p.tabsH / 2}%`, opacity: 1 - (t - 3.52) / .46, transform: `translate(-50%,-50%) scale(${mix(.3, 2, clamp((t - 3.52) / .46))})` }} />}
          </div>}
          {swap > 0 && <div className="ms-screen-layer" style={{ opacity: swap, transform: `translateY(${(1 - swap) * 150}px)` }}>
            {media(p.mediaBSrc || p.mediaASrc, '界面二', bStart, p.mediaBIn)}
            {focus && <FocusOverlay rects={formRects} dim={p.dimOpacity * progress(t, 4.5, 4.78)} accent={p.accent} maskId={`${id}-form`} />}
            {focus && t > 4.69 && <div className="ms-callout ms-callout--detail" style={{ opacity: progress(t, 4.69, 4.95) }}>{p.detailCallout}</div>}
          </div>}
        </div>
        <div className="ms-base" />
      </div>
      {(appearIcons || status) && <div className={`ms-platforms ${status ? 'ms-platforms--status' : ''}`}>
        {[p.platform1, p.platform2, p.platform3].map((name, i) => {
          const pop = progress(t, (status ? 5.96 : 2.87) + i * .14, (status ? 6.20 : 3.11) + i * .14);
          const expand = status ? progress(t, 6.09 + i * .16, 6.36 + i * .16) : 0;
          const icon = [p.icon1Src, p.icon2Src, p.icon3Src][i];
          return <div className="ms-platform" key={i} style={{ opacity: pop * (status ? 1 : 1 - progress(t, 3.97, 4.20)), transform: `translateY(${(1 - pop) * 35}px) scale(${mix(.7, 1, pop)})`, width: status ? 64 + expand * 152 : 104 }}>
            <div className="ms-platform-icon">{icon ? media(icon, `图标${i + 1}`, start, 0, 'contain') : <BuiltinIcon index={i} />}</div>
            {status && <div className="ms-platform-text" style={{ opacity: expand }}><b>{name}</b><small>{p.statusText}</small><em style={{ opacity: progress(t, 6.30 + i * .16, 6.48 + i * .16) }}>✓</em></div>}
          </div>;
        })}
      </div>}
      {p.showPresenter && p.presenterSrc && <div className="ms-presenter" style={{ width: presenterW, height: presenterH, transform: `translate(${presenterX}px, ${presenterY}px)` }}>
        {media(p.presenterSrc, '人物素材', start, p.presenterIn, 'contain')}
      </div>}
    </div>
    {p.outroSrc && t >= 7.50 && <div className="ms-outro" style={{ opacity: fade }}>{media(p.outroSrc, '结尾画面', outroStart, p.outroIn, 'cover')}</div>}
  </div>;
}

const pct = (key: string, label: string): Control => ({ key, label, type: 'range', min: 0, max: 100, step: 1, unit: '%' });
export const mediaShowcaseDef: EffectDef<MediaShowcaseParams> = {
  id: "media-showcase",
  name: "界面讲解与转场",
  description: "可换图片和录屏 · 界面推拉、图标弹出、黄框强调、换页、状态展开与人物叠化",
  tags: ['3D 浮屏', '扫过点亮', '取景重构'],
  selfPosition: true,
  capability: TEMPLATE_CAPABILITIES['media-showcase'],
  defaults: {
    mode: 'sequence', duration: 8.8,
    mediaASrc: '/motion-imports/media-showcase/screen-a.svg',
    mediaBSrc: '/motion-imports/media-showcase/screen-b.svg',
    presenterSrc: '/motion-imports/media-showcase/presenter.svg',
    outroSrc: '/motion-imports/media-showcase/outro.svg',
    mediaAIn: 0, mediaBIn: 0, presenterIn: 0, outroIn: 0,
    icon1Src: '', icon2Src: '', icon3Src: '',
    platform1: 'YouTube', platform2: 'TikTok', platform3: 'X',
    callout: '三个账号 · 同一工作区', detailCallout: '关键区域 · 逐项突出', statusText: '已完成',
    background: 'dark', mediaFit: 'contain', accent: '#f5df55', dimOpacity: .66, showPresenter: true,
    tabsX: 43, tabsY: 9, tabsW: 52, tabsH: 6,
    titleX: 43, titleY: 20, titleW: 51, titleH: 7,
    detailX: 43, detailY: 60, detailW: 51, detailH: 10,
    presenterScale: 1, presenterShiftX: 0, presenterShiftY: 0,
    ...OFFSET_DEFAULTS,
  },
  controls: [
    { key: 'mode', label: '使用哪组动作', type: 'select', options: [
      { label: '整套连续播放', value: 'sequence' }, { label: '① 界面悬浮与推近', value: 'floating' },
      { label: '② 聚焦与图标弹出', value: 'platforms' }, { label: '③ 点击与界面换页', value: 'swap' },
      { label: '④ 标题与标签强调', value: 'highlight' }, { label: '⑤ 退镜与状态展开', value: 'status' },
      { label: '⑥ 人物接管与叠化', value: 'takeover' },
    ] },
    { key: 'duration', label: '效果库演示／插入时长', type: 'range', min: 1, max: 30, step: .1, unit: 's' },
    { key: 'mediaASrc', label: '界面一 · 图片或录屏', type: 'media', accept: 'image/*,video/*', noun: '界面素材', help: '上传你的截图或录屏，动画沿用当前设置。视频建议 H.264 MP4。' },
    { key: 'mediaBSrc', label: '界面二 · 换页后的图片或录屏', type: 'media', accept: 'image/*,video/*', noun: '界面素材' },
    { key: 'presenterSrc', label: '前景人物 · 图片或视频', type: 'media', accept: 'image/*,video/*', noun: '人物素材', help: '独立于背景放大的人物建议使用透明 PNG。普通视频会保留背景；此模板不自动抠像。' },
    { key: 'outroSrc', label: '结尾叠化到的图片或视频', type: 'media', accept: 'image/*,video/*', noun: '结尾素材' },
    { key: 'mediaAIn', label: '界面一从素材第几秒播放', type: 'range', min: 0, max: 600, step: .1, unit: 's' },
    { key: 'mediaBIn', label: '界面二从素材第几秒播放', type: 'range', min: 0, max: 600, step: .1, unit: 's' },
    { key: 'presenterIn', label: '人物视频从第几秒播放', type: 'range', min: 0, max: 600, step: .1, unit: 's' },
    { key: 'outroIn', label: '结尾视频从第几秒播放', type: 'range', min: 0, max: 600, step: .1, unit: 's' },
    { key: 'icon1Src', label: '图标一 · 留空用内置', type: 'media', accept: 'image/*', noun: '图标' },
    { key: 'icon2Src', label: '图标二 · 留空用内置', type: 'media', accept: 'image/*', noun: '图标' },
    { key: 'icon3Src', label: '图标三 · 留空用内置', type: 'media', accept: 'image/*', noun: '图标' },
    { key: 'platform1', label: '平台一名称', type: 'text' }, { key: 'platform2', label: '平台二名称', type: 'text' },
    { key: 'platform3', label: '平台三名称', type: 'text' }, { key: 'statusText', label: '状态文字', type: 'text' },
    { key: 'callout', label: '账号区说明', type: 'text' }, { key: 'detailCallout', label: '标题与标签说明', type: 'text' },
    { key: 'mediaFit', label: '界面素材适配', type: 'select', options: [{ label: '完整显示', value: 'contain' }, { label: '填满裁切', value: 'cover' }] },
    { key: 'background', label: '背景', type: 'select', options: [{ label: '深灰场景', value: 'dark' }, { label: '透明叠加', value: 'transparent' }] },
    { key: 'accent', label: '描边强调色', type: 'color' },
    { key: 'dimOpacity', label: '聚焦时压暗程度', type: 'range', min: 0, max: .9, step: .05 },
    { key: 'showPresenter', label: '显示前景人物', type: 'toggle' },
    pct('tabsX', '账号三框 · 水平位置'), pct('tabsY', '账号三框 · 垂直位置'), pct('tabsW', '账号三框 · 总宽'), pct('tabsH', '账号三框 · 高度'),
    pct('titleX', '标题框 · 水平位置'), pct('titleY', '标题框 · 垂直位置'), pct('titleW', '标题框 · 宽度'), pct('titleH', '标题框 · 高度'),
    pct('detailX', '详情框 · 水平位置'), pct('detailY', '详情框 · 垂直位置'), pct('detailW', '详情框 · 宽度'), pct('detailH', '详情框 · 高度'),
    { key: 'presenterScale', label: '人物大小', type: 'range', min: .4, max: 1.6, step: .05 },
    { key: 'presenterShiftX', label: '人物水平微调', type: 'range', min: -700, max: 700, step: 10, unit: 'px' },
    { key: 'presenterShiftY', label: '人物垂直微调', type: 'range', min: -400, max: 400, step: 10, unit: 'px' },
    ...OFFSET_CONTROLS,
  ],
  Component: MediaShowcase,
};
