import type {EffectDef, EffectProps} from '../../types';
import {numberParam as num, stringParam as str, useImportedTime, type ImportedParams} from '../runtime';
import {caseLayoutControls, CaseRoot} from './shared';
import {CaseIcon} from './CaseIcon';
import {ease, parseSteps, stepState} from './model';

export function CaseProgress({params, playToken}: EffectProps<ImportedParams>) {
  const p = {...caseProgressDef.defaults, ...params};
  const time = useImportedTime(p, playToken);
  const steps = parseSteps(p.steps), manual = num(p.currentStep, 0, 0), active = stepState(steps, time, manual);
  const enter = ease(time / num(p.enterDuration, .45, .01));
  const size = num(p.circleSize, 55, 20, 160);
  return <CaseRoot params={p}>
    <div className="case-heading" style={{position: 'absolute', left: 60, top: 56, gap: num(p.headerGap, 70), opacity: enter, transform: `translateY(${(1 - enter) * 12}px)`}}>
      {Boolean(p.showHeading) && <div className="case-brand">
        {p.logoSrc ? <img className="case-brand-image" data-motion-image src={str(p.logoSrc)} alt="" /> : <div className="case-brand-mark"><CaseIcon name="brand" size={32} /><span>{str(p.logoText)}</span></div>}
        <div className="case-brand-copy"><div className="case-brand-en">{str(p.eyebrow)}</div><div className="case-brand-title">{str(p.title)}</div></div>
      </div>}
      <div className="case-progress" style={{gap: num(p.circleGap, 24)}}>
        {steps.map((step, index) => {
          const done = index < active, current = index === active;
          const check = manual ? 1 : ease((time - (steps[index + 1]?.at ?? Infinity)) / .32);
          const accent = str(p.accent), ink = str(p.textColor), muted = str(p.mutedColor);
          return <div className="case-progress-circle" data-case-step={index + 1} data-state={done ? 'done' : current ? 'active' : 'future'} key={index} style={{width: size, height: size, fontSize: size * .43, color: done ? accent : current ? ink : muted, borderColor: done || current ? accent : muted, background: current ? accent : 'transparent', opacity: done || current ? 1 : .4, boxShadow: current ? `0 0 ${num(p.glow, 26)}px ${accent}80` : undefined}}>
            <span style={{opacity: done ? 1 - check : 1, transform: `scale(${done ? 1 - check * .4 : 1})`}}>{p.padNumbers === false ? step.label.replace(/^0+(?=\d)/, '') : step.label}</span>
            {done && <svg viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{opacity: check}}><path d="M4 12l5 5L20 6" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - check} /></svg>}
          </div>;
        })}
      </div>
    </div>
  </CaseRoot>;
}

export const caseProgressDef: EffectDef<ImportedParams> = {
  id: "case-progress", name: "案例编号导航", description: "录屏提取 · 小标题与可增减编号 · 推进后自动打勾", selfPosition: true,
  defaults: {
    title: '案例展示', eyebrow: 'OFFICIAL CASES', logoText: '案例', logoSrc: '', showHeading: true,
    steps: '|0\n|7\n|14', currentStep: 0, padNumbers: true,
    accent: '#ff7a00', textColor: '#ffffff', mutedColor: '#777c85',
    circleSize: 55, circleGap: 24, headerGap: 70, glow: 16, enterDuration: .45,
    duration: 21, offsetX: 0, offsetY: 0,
  },
  controls: [
    {key: "title", label: "小标题", type: "text"},
    {key: "eyebrow", label: "英文眉题", type: "text"},
    {key: "logoText", label: "徽标文字", type: "text"},
    {key: "logoSrc", label: "替换徽标图片", type: "media", accept: "image/*", noun: "徽标"},
    {key: "showHeading", label: "显示左侧标题徽标", type: "toggle"},
    {key: "steps", label: "案例编号（可增减）", type: "textarea", rows: 4,
      help: "每行：编号|切入秒\n时间相对这张卡的起点；下一项切入后，前面的项自动变✓。\n编号留空会自动编号。时间按列表顺序推进，早于前项的时间按前项处理。\n删光会隐藏整条编号。",
      rowEditor: {itemLabel: '编号', defaultRow: ['', '7'], fields: [{label: '编号文字（留空自动）', type: 'text'}, {label: '切入秒', type: 'number'}]}},
    {key: "currentStep", label: "手动预览第几项（0＝按时间）", type: "range", min: 0, max: 30, step: 1},
    {key: "padNumbers", label: "保留 01 / 02 格式", type: "toggle"},
    {key: "accent", label: "编号与眉题颜色", type: "color"},
    {key: "textColor", label: "标题文字颜色", type: "color"},
    {key: "mutedColor", label: "未讲编号颜色", type: "color"},
    {key: "circleSize", label: "编号圆圈大小", type: "range", min: 25, max: 120, step: 1, unit: "px"},
    {key: "circleGap", label: "编号间距", type: "range", min: 4, max: 80, step: 1, unit: "px"},
    {key: "headerGap", label: "编号与标题间距", type: "range", min: 0, max: 400, step: 1, unit: "px"},
    {key: "glow", label: "当前编号光晕", type: "range", min: 0, max: 70, step: 1, unit: "px"},
    {key: "enterDuration", label: "标题入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
    ...caseLayoutControls,
  ],
  capability: {description: '可增减的案例编号，按每项切入时间点亮当前编号并将前项变为勾选。可独立搭配内容条和画中画。', relations: ['enumeration', 'process'], contentKeys: ['title', 'eyebrow', 'logoText', 'steps'], timingKeys: ['steps', 'enterDuration'], limits: ['时间相对卡片起点。currentStep=0 时自动推进；其他值为手动状态。未附真实徽标时用通用可编辑徽标。']},
  Component: CaseProgress,
};
