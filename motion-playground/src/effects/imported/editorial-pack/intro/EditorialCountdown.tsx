import {useId} from 'react';
import type {EffectDef, EffectProps} from '../../../types';
import {colorParam as color, importedStyle, numberParam as num, stringParam as str, useImportedTime, type ImportedParams} from '../../runtime';
import {countdownState, titleFrame} from './model';

export function EditorialCountdown({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...editorialCountdownDef.defaults, ...params};
  const time = useImportedTime(p, playToken);
  const state = countdownState(time, num(p.seconds, 60, 0, 3600), num(p.countdownRate, 1, .05, 120), num(p.startAt, 0, 0));
  const entrance = titleFrame(time, num(p.enterAt, 0, 0), num(p.enterDuration, .25, 0), 0);
  const gradient = `editorial-countdown-${useId().replace(/:/g, '')}`;
  const size = num(p.size, 180, 60, 600), stroke = num(p.strokeWidth, 5, 1, 25), radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const warning = state.value <= num(p.warningSeconds, 3, 0, 3600);
  const ink = color(p.textColor, '#f5f5f6'), alert = color(p.warningColor, '#f5658d');
  const angle = (state.progress * 360 - 90) * Math.PI / 180;
  const show = !state.finished || p.holdAtZero !== false;
  return <div className="hud editorial-countdown" style={{...importedStyle(p), opacity: show ? entrance.opacity : 0}} data-countdown-value={state.value} data-countdown-finished={state.finished}>
    <div style={{position: 'absolute', left: num(p.centerX, 1640) - size / 2, top: num(p.centerY, 160) - size / 2, width: size, height: size, fontFamily: str(p.fontFamily, 'Inter, Arial, sans-serif'), textAlign: 'center'}}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{position: 'absolute', inset: 0, overflow: 'visible'}} aria-hidden="true">
        <defs><linearGradient id={gradient} x1="85%" y1="0%" x2="15%" y2="100%"><stop offset="0%" stopColor={color(p.purpleColor, '#9d79f2')} /><stop offset="100%" stopColor={color(p.cyanColor, '#62e6f3')} /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color(p.trackColor, '#666675')} strokeOpacity={num(p.trackOpacity, .23, 0, 1)} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={warning ? alert : `url(#${gradient})`} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - state.progress)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        {p.showDot !== false && <circle cx={size / 2 + radius * Math.cos(angle)} cy={size / 2 + radius * Math.sin(angle)} r={stroke * 1.45} fill={warning ? alert : ink} opacity={state.progress > 0 ? 1 : 0} />}
      </svg>
      <div style={{position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: num(p.labelGap, 4, 0), paddingTop: num(p.contentOffsetY, 0), boxSizing: 'border-box'}}>
        <div style={{color: warning ? alert : ink, fontSize: num(p.numberSize, 76, 20, 260), fontWeight: num(p.fontWeight, 800, 100, 900), lineHeight: 1, letterSpacing: num(p.numberTracking, -3, -12, 20), fontVariantNumeric: 'tabular-nums'}}>{p.padNumbers === false ? state.value : String(state.value).padStart(2, '0')}</div>
        {str(p.label) && <div style={{color: color(p.labelColor, '#b5bbca'), fontSize: num(p.labelSize, 17, 8, 70), fontWeight: 700, lineHeight: 1.5, letterSpacing: num(p.labelTracking, 4, 0, 20), marginLeft: num(p.labelTracking, 4)}}>{str(p.label)}</div>}
      </div>
    </div>
  </div>;
}

export const editorialCountdownDef: EffectDef<ImportedParams> = {
  id: "editorial-countdown", name: "青紫圆环倒计时", description: "录屏提取 · 自定秒数和速度 · 青紫圆环与末秒提醒", selfPosition: true,
  defaults: {seconds: 60, countdownRate: 1, startAt: 0, holdAtZero: true, padNumbers: true, warningSeconds: 3, label: "SECONDS", showDot: true,
    centerX: 1640, centerY: 160, size: 180, strokeWidth: 5, numberSize: 76, numberTracking: -3, labelSize: 17, labelTracking: 4, labelGap: 4, contentOffsetY: 0,
    textColor: '#f5f5f6', cyanColor: '#62e6f3', purpleColor: '#9d79f2', warningColor: '#f5658d', labelColor: '#b5bbca', trackColor: '#666675', trackOpacity: .23,
    fontFamily: 'Inter, Arial, sans-serif', fontWeight: 800, enterAt: 0, enterDuration: .25, localScale: 1, offsetX: 0, offsetY: 0, duration: 61},
  controls: [
    {key: "seconds", label: "起始秒数（0–3600，直接输入）", type: 'text'},
    {key: "countdownRate", label: "计时速度（1＝真实秒速）", type: 'range', min: .1, max: 120, step: .1, unit: '×'},
    {key: "startAt", label: "开始倒数的局部秒数", type: 'range', min: 0, max: 60, step: .05, unit: 's'},
    {key: "holdAtZero", label: "倒数结束后停留 00", type: 'toggle'},
    {key: "padNumbers", label: "数字补零（01 / 02）", type: 'toggle'},
    {key: "warningSeconds", label: "剩余几秒使用提醒色", type: 'range', min: 0, max: 60, step: 1, unit: '秒'},
    {key: "label", label: "数字下方小字", type: 'text'},
    {key: "showDot", label: "显示圆环端点", type: 'toggle'},
    {key: "textColor", label: "数字颜色", type: 'color'}, {key: "cyanColor", label: "圆环青色端", type: 'color'},
    {key: "purpleColor", label: "圆环紫色端", type: 'color'}, {key: "warningColor", label: "末秒提醒颜色", type: 'color'},
    {key: "labelColor", label: "小字颜色", type: 'color'}, {key: "trackColor", label: "圆环底轨颜色", type: 'color'},
    {key: "trackOpacity", label: "底轨透明度", type: 'range', min: 0, max: 1, step: .01},
    {key: "centerX", label: "圆环中心横坐标", type: 'range', min: 0, max: 1920, step: 1, unit: 'px'},
    {key: "centerY", label: "圆环中心纵坐标", type: 'range', min: 0, max: 1080, step: 1, unit: 'px'},
    {key: "size", label: "圆环直径", type: 'range', min: 60, max: 600, step: 1, unit: 'px'},
    {key: "strokeWidth", label: "圆环线宽", type: 'range', min: 1, max: 25, step: 1, unit: 'px'},
    {key: "fontFamily", label: "字体（输入本机已安装字体）", type: 'text'},
    {key: "fontWeight", label: "数字字重", type: 'range', min: 100, max: 900, step: 100},
    {key: "numberSize", label: "数字字号", type: 'range', min: 20, max: 260, step: 1, unit: 'px'},
    {key: "numberTracking", label: "数字字距", type: 'range', min: -12, max: 20, step: .5, unit: 'px'},
    {key: "labelSize", label: "小字字号", type: 'range', min: 8, max: 70, step: 1, unit: 'px'},
    {key: "labelTracking", label: "小字字距", type: 'range', min: 0, max: 20, step: .5, unit: 'px'},
    {key: "labelGap", label: "数字与小字间距", type: 'range', min: 0, max: 40, step: 1, unit: 'px'},
    {key: "contentOffsetY", label: "圆环内文字垂直微调", type: 'range', min: -60, max: 60, step: 1, unit: 'px'},
    {key: "enterAt", label: "入场局部秒数", type: 'range', min: 0, max: 60, step: .05, unit: 's'},
    {key: "enterDuration", label: "淡入时长（0＝静态）", type: 'range', min: 0, max: 3, step: .05, unit: 's'},
    {key: "localScale", label: "整体大小", type: 'range', min: .25, max: 1.5, step: .05, unit: '×'},
    {key: "offsetX", label: "整体水平微调", type: 'range', min: -960, max: 960, step: 1, unit: 'px'},
    {key: "offsetY", label: "整体垂直微调", type: 'range', min: -540, max: 540, step: 1, unit: 'px'},
  ],
  capability: {description: "透明青紫圆环倒计时；起始秒数与计时速度可改，结束后可以持有零。", relations: ['metric'], contentKeys: ['seconds', 'label'], timingKeys: ['seconds', 'countdownRate', 'startAt', 'enterAt', 'enterDuration'], limits: ['seconds 为非负整数，countdownRate=1 为真实秒速。卡片时长需覆盖 startAt + seconds / countdownRate。颜色与字体均可编辑。']},
  Component: EditorialCountdown,
};
