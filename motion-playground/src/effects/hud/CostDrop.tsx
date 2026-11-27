import { useContext } from "react";
import type { CSSProperties } from "react";
import type { EffectDef, EffectProps } from "../types";
import { FxSpeedContext } from "../useAnimation";
import { useTimelineTime } from "./useTimelineTime";
import {
  ACCENT_OPTIONS,
  ACCENT_VAR,
  OFFSET_CONTROLS,
  OFFSET_DEFAULTS,
  THEME_OPTIONS,
  offsetVars,
} from "./accent";

export interface CostDropParams {
  theme: "dark" | "light";
  position: "left" | "right" | "center" | "top-left" | "top-right";
  title: string;
  originalCost: number;
  newCost: number;
  unit: string;
  decimals: number;
  description: string;
  accent: string;
  animationMs: number;
  kicker?: string;
  originalLabel?: string;
  newLabel?: string;
  metricLabel?: string;
  offsetX?: number;
  offsetY?: number;
  __t?: number;
  __start?: number;
}

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const easeOut = (n: number) => 1 - Math.pow(1 - clamp(n), 3);

function costValue(value: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/** 所有运动直接由卡片时间计算，预览拖动与逐帧导出使用同一画面。 */
function CostDrop({ params, playToken }: EffectProps<CostDropParams>) {
  const t = useTimelineTime(params, playToken);
  const speed = useContext(FxSpeedContext);
  const elapsed = Math.max(0, t - (typeof params.__t === "number" ? params.__start ?? 0 : 0)) *
    (speed > 0 ? speed : 1);
  const duration = Math.max(0.6, (Number(params.animationMs) || 1600) / 1000);
  const progress = easeOut((elapsed - 0.35) / Math.max(0.25, duration - 0.35));
  const original = costValue(params.originalCost);
  const next = costValue(params.newCost);
  const current = original + (next - original) * progress;
  const maxCost = Math.max(original, next, 1);
  const decimals = clamp(Math.round(Number(params.decimals) || 0), 0, 3);
  const format = (n: number) => n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const oldShown = format(original);
  const newShown = format(current);
  const numberSize = Math.max(40, Math.min(106, 430 / Math.max(oldShown.length, newShown.length, 4)));
  const change = next - original;
  const percent = original > 0 ? Math.abs(change / original) * 100 : null;
  const direction = change < 0 ? "下降" : change > 0 ? "上升" : "不变";
  const shownPercent = percent === null ? "—" : formatPercent(percent * progress);
  const badgeIn = easeOut((elapsed - duration * 0.55) / 0.4);
  const entrance = (delay: number) => {
    const p = easeOut((elapsed - delay) / 0.45);
    return { opacity: p, transform: `translateY(${(1 - p) * 22}px)` };
  };

  return (
    <div
      className={`hud cost-drop hud-anchor hud-anchor--${params.position}`}
      style={{
        "--hud-acc": ACCENT_VAR[params.accent] ?? ACCENT_VAR.orange,
        "--cd-number-size": `${numberSize}px`,
        ...offsetVars(params),
      } as CSSProperties}
    >
      <div className="cd-content">
        <div className="cd-heading" style={entrance(0)}>
          <div className="cd-kicker"><i />{params.kicker ?? "COST COMPARE"}</div>
          <div className="cd-title">{params.title}</div>
        </div>
        <div className="cd-comparison">
          <div className="cd-side cd-side--original" style={entrance(0.1)}>
            <div className="cd-label">{params.originalLabel ?? "原成本"}</div>
            <div className="cd-number">{oldShown}<span>{params.unit}</span></div>
            <div className="cd-track"><i style={{ width: `${(original / maxCost) * 100}%` }} /></div>
          </div>
          <div className="cd-separator" style={entrance(0.2)} aria-hidden="true">→</div>
          <div className="cd-side cd-side--new" style={entrance(0.22)}>
            <div className="cd-label">{params.newLabel ?? "新成本"}</div>
            <div className="cd-number">{newShown}<span>{params.unit}</span></div>
            <div className="cd-track"><i style={{ width: `${(current / maxCost) * 100}%` }} /></div>
          </div>
        </div>
        <div className="cd-result" style={{ opacity: badgeIn, transform: `translateY(${(1 - badgeIn) * 12}px)` }}>
          <span className="cd-result-label">{percent === null ? "变化幅度" : `${params.metricLabel ?? "成本"}${direction}`}</span>
          <strong>{shownPercent}{percent !== null && <span>%</span>}</strong>
          {percent === null && <span className="cd-result-hint">{params.originalLabel ?? "原成本"}为 0，无法计算比例</span>}
        </div>
        {params.description && <div className="cd-description" style={entrance(0.3)}>{params.description}</div>}
      </div>
    </div>
  );
}

function formatPercent(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

export const costDropDef: EffectDef<CostDropParams> = {
  id: "cost-drop",
  name: "CostDrop",
  description: "成本下降对比 · 数值变化、柱条缩短与自动计算降幅",
  tags: ["滚动计数", "对撞并置"],
  selfPosition: true,
  defaults: {
    theme: "dark",
    position: "left",
    title: "成本下降对比",
    originalCost: 100,
    newCost: 10,
    unit: "元",
    decimals: 0,
    description: "示例数据 · 请替换为你的实际成本",
    accent: "orange",
    animationMs: 1600,
    kicker: "COST COMPARE",
    originalLabel: "原成本",
    newLabel: "新成本",
    metricLabel: "成本",
    ...OFFSET_DEFAULTS,
  },
  controls: [
    { key: "theme", label: "画面主题", type: "select", options: THEME_OPTIONS },
    { key: "title", label: "标题", type: "text" },
    { key: "kicker", label: "顶部小标题", type: "text" },
    { key: "originalLabel", label: "变化前标签", type: "text" },
    { key: "newLabel", label: "变化后标签", type: "text" },
    { key: "metricLabel", label: "变化幅度指标", type: "text" },
    { key: "originalCost", label: "原成本（非负数字）", type: "text" },
    { key: "newCost", label: "新成本（非负数字）", type: "text" },
    { key: "unit", label: "单位", type: "text" },
    { key: "decimals", label: "小数位", type: "range", min: 0, max: 3, step: 1 },
    { key: "description", label: "说明 / 数据来源", type: "text" },
    { key: "accent", label: "强调色", type: "select", options: ACCENT_OPTIONS },
    {
      key: "position", label: "落位", type: "select", options: [
        { label: "左侧", value: "left" },
        { label: "右侧", value: "right" },
        { label: "居中", value: "center" },
        { label: "左上", value: "top-left" },
        { label: "右上", value: "top-right" },
      ],
    },
    { key: "animationMs", label: "动画时长", type: "range", min: 600, max: 5000, step: 100, unit: "ms" },
    ...OFFSET_CONTROLS,
  ],
  Component: CostDrop,
};
