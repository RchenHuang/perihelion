import { useContext } from "react";
import type { CSSProperties } from "react";
import type { EffectDef, EffectProps } from "../types";
import { FxSpeedContext } from "../useAnimation";
import { useTimelineTime } from "./useTimelineTime";
import { OFFSET_CONTROLS, OFFSET_DEFAULTS, offsetVars } from "./accent";

export interface VectorApplicationsParams {
  position: "top-left" | "center";
  ragTitle: string;
  ragEnglish: string;
  agentTitle: string;
  agentEnglish: string;
  searchTitle: string;
  searchEnglish: string;
  recommenderTitle: string;
  recommenderEnglish: string;
  banner: string;
  docLabel: string;
  docValue: string;
  docUnit: string;
  enterpriseLabel: string;
  enterpriseCount: number;
  enterpriseUnit: string;
  accent: string;
  backgroundAlpha: number;
  dimOpacity: number;
  stepMs: number;
  bannerAt: number;
  gridDimAt: number;
  docAt: number;
  enterpriseAt: number;
  countMs: number;
  /** 分别启用真正被本期口播使用的阶段，旧工程默认全部启用。 */
  showGrid?: boolean;
  showBanner?: boolean;
  showDocument?: boolean;
  showEnterprise?: boolean;
  /** 四框相对卡片起点的出现时间（毫秒），空值保留原有入场节奏。 */
  itemTimesMs?: string;
  offsetX?: number;
  offsetY?: number;
  __t?: number;
  __start?: number;
}

type IconKind = "books" | "brain" | "search" | "sparkles" | "document" | "warehouse";
const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const easeOut = (n: number) => 1 - Math.pow(1 - clamp(n), 3);
const numberOr = (value: number, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const COUNT_SAMPLES = [
  [0, 0], [.04, .06216033], [.08, .1571841], [.12, .2663244],
  [.16, .37579289], [.20, .47799101], [.24, .56930089], [.28, .64845656],
  [.48, .88570156], [.68, .96663206], [.88, .99082989], [1, 1],
] as const;

function sampledCount(progress: number): number {
  const p = clamp(progress);
  for (let i = 1; i < COUNT_SAMPLES.length; i++) {
    const [at, value] = COUNT_SAMPLES[i];
    if (p <= at) {
      const [beforeAt, beforeValue] = COUNT_SAMPLES[i - 1];
      return beforeValue + (value - beforeValue) * (p - beforeAt) / (at - beforeAt);
    }
  }
  return 1;
}

/** 独立绘制的简洁线条图标，避免引入字体或外部图像依赖。 */
function VectorIcon({ kind }: { kind: IconKind }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "books" && <><path d="M5 5v14M9 4v15M13 6v13M17 5l3 14" /><path d="M5 8h4M9 7h4" /></>}
      {kind === "brain" && <><path d="M12 5c-1-3-5-2-5 1-3-1-5 3-3 5-2 2-1 6 2 6 0 4 6 4 6 0V5Z" /><path d="M12 5c1-3 5-2 5 1 3-1 5 3 3 5 2 2 1 6-2 6 0 4-6 4-6 0" /><path d="M7 6v3m-3 2h3m-1 6 2-2m9-9v3m3 2h-3m1 6-2-2" /></>}
      {kind === "search" && <><circle cx="10.4" cy="10.4" r="6.7" /><path d="m15.3 15.3 5 5" /></>}
      {kind === "sparkles" && <><path d="m10 4 1.8 6.2L18 12l-6.2 1.8L10 20l-1.8-6.2L2 12l6.2-1.8L10 4Z" /><path d="M19 2v6m-3-3h6M20 17v4m-2-2h4" /></>}
      {kind === "document" && <><path d="M6 2h8l4 4v16H6V2Z" /><path d="M14 2v5h4M9 11h6M9 15h6M9 18h4" /></>}
      {kind === "warehouse" && <><path d="m3 8 9-6 9 6v14H3V8Z" /><path d="M7 22V10h10v12M7 14h10M7 18h10" /></>}
    </svg>
  );
}

/** 每个可见状态只由时间轴相对时间计算；回拖和逐帧导出可以复现。 */
function VectorApplications({ params, playToken }: EffectProps<VectorApplicationsParams>) {
  const timelineT = useTimelineTime(params, playToken);
  const speed = useContext(FxSpeedContext);
  const elapsed = Math.max(0, timelineT - (typeof params.__t === "number" ? params.__start ?? 0 : 0)) * (speed > 0 ? speed : 1);
  const step = Math.max(0.1, numberOr(params.stepMs, 1000) / 1000);
  const bannerAt = Math.max(0, numberOr(params.bannerAt, 4.1));
  const gridDimAt = Math.max(0, numberOr(params.gridDimAt, 8.55));
  const docAt = Math.max(0, numberOr(params.docAt, 8.1));
  const enterpriseAt = Math.max(0, numberOr(params.enterpriseAt, 10.4));
  const countMs = Math.max(100, numberOr(params.countMs, 2500));
  const countProgress = sampledCount((elapsed - enterpriseAt - 0.9) / (countMs / 1000));
  const target = clamp(numberOr(params.enterpriseCount, 100000000), 0, 1000000000000);
  const count = Math.round(target * countProgress).toLocaleString("en-US");
  const dim = 1 - (1 - clamp(numberOr(params.dimOpacity, 0.4))) * clamp((elapsed - gridDimAt) / 0.6);
  const appear = (at: number, distance = 12, duration = 0.4): CSSProperties => {
    const p = easeOut((elapsed - at) / duration);
    return { opacity: p, transform: `translateY(${(1 - p) * distance}px)` };
  };
  const cards: { icon: IconKind; title: string; english: string; at: number }[] = [
    { icon: "books", title: params.ragTitle, english: params.ragEnglish, at: 0 },
    { icon: "brain", title: params.agentTitle, english: params.agentEnglish, at: 0.7 * step },
    { icon: "search", title: params.searchTitle, english: params.searchEnglish, at: 1.8 * step },
    { icon: "sparkles", title: params.recommenderTitle, english: params.recommenderEnglish, at: 3 * step },
  ];
  const configuredTimes = String(params.itemTimesMs ?? "").split(/[,，\s]+/).filter(Boolean).map(Number);
  if (configuredTimes.length === 4 && configuredTimes.every((n, i) => Number.isFinite(n) && n >= 0 && (i === 0 || n >= configuredTimes[i - 1]))) {
    cards.forEach((card, i) => { card.at = configuredTimes[i] / 1000; });
  }

  return (
    <div
      className="hud vector-applications hud-anchor"
      data-position={params.position}
      style={{
        "--va-accent": params.accent || "#0080FF",
        "--va-background-alpha": clamp(numberOr(params.backgroundAlpha, 0.78)),
        ...offsetVars(params),
      } as CSSProperties}
    >
      {params.showGrid !== false && <div className="va-top" style={{ opacity: dim }}>
        <div className="va-grid">
          {cards.map((card) => (
            <div className="va-card" key={card.icon} style={appear(card.at)}>
              <div className="va-icon"><VectorIcon kind={card.icon} /></div>
              <div className="va-card-copy">
                <div className="va-title">{card.title}</div>
                <div className="va-english">{card.english}</div>
              </div>
            </div>
          ))}
        </div>
        {params.showBanner !== false && <div className="va-banner" style={appear(bannerAt, 8, 0.3)}>{params.banner}</div>}
      </div>}

      {params.showDocument !== false && <div className="va-mapping va-mapping--document">
        <div className="va-label" style={appear(docAt, 16)}><VectorIcon kind="document" /><span>{params.docLabel}</span></div>
        <div className="va-arrow" style={appear(docAt, 8)} aria-hidden="true">→</div>
        <div className="va-output" style={appear(docAt + 0.6, 8)}>
          <div className="va-value">{params.docValue}</div>
          <div className="va-unit">{params.docUnit}</div>
        </div>
      </div>}

      {params.showEnterprise !== false && <div className="va-mapping va-mapping--enterprise">
        <div className="va-label" style={appear(enterpriseAt, 16)}><VectorIcon kind="warehouse" /><span>{params.enterpriseLabel}</span></div>
        <div className="va-arrow" style={appear(enterpriseAt, 8)} aria-hidden="true">→</div>
        <div className="va-output" style={appear(enterpriseAt + 0.9, 8)}>
          <div className="va-count">{count}</div>
          <div className="va-unit">{params.enterpriseUnit}</div>
        </div>
      </div>}
    </div>
  );
}

export const vectorApplicationsDef: EffectDef<VectorApplicationsParams> = {
  id: "vector-applications",
  name: "VectorApplications",
  description: "向量应用与规模 · 四宫格逐项入场、文档映射和大数累计",
  tags: ["逐条落位", "滚动计数"],
  selfPosition: true,
  defaults: {
    position: "top-left",
    ragTitle: "RAG 知识库",
    ragEnglish: "KNOWLEDGE BASE",
    agentTitle: "Agent 记忆",
    agentEnglish: "AGENT MEMORY",
    searchTitle: "搜索应用",
    searchEnglish: "MULTIMODAL",
    recommenderTitle: "推荐应用",
    recommenderEnglish: "RECOMMENDER",
    banner: "ALL RUNNING ON VECTORS",
    docLabel: "1 份文档",
    docValue: "几百条",
    docUnit: "向量",
    enterpriseLabel: "知识库",
    enterpriseCount: 100000000,
    enterpriseUnit: "条 +",
    accent: "#0080FF",
    backgroundAlpha: 0.78,
    dimOpacity: 0.4,
    stepMs: 1000,
    bannerAt: 4.1,
    gridDimAt: 8.55,
    docAt: 8.1,
    enterpriseAt: 10.4,
    countMs: 2500,
    showGrid: true,
    showBanner: true,
    showDocument: true,
    showEnterprise: true,
    itemTimesMs: "",
    ...OFFSET_DEFAULTS,
  },
  controls: [
    { key: "showGrid", label: "显示四项并列", type: "toggle" },
    { key: "showBanner", label: "显示四框标语", type: "toggle" },
    { key: "showDocument", label: "显示文档映射", type: "toggle" },
    { key: "showEnterprise", label: "显示累计数字", type: "toggle" },
    { key: "itemTimesMs", label: "四框出现时间 / 相对本段起点毫秒，逗号分隔", type: "text" },
    { key: "ragTitle", label: "知识库 · 中文", type: "text" },
    { key: "ragEnglish", label: "知识库 · 英文", type: "text" },
    { key: "agentTitle", label: "记忆 · 中文", type: "text" },
    { key: "agentEnglish", label: "记忆 · 英文", type: "text" },
    { key: "searchTitle", label: "搜索 · 中文", type: "text" },
    { key: "searchEnglish", label: "搜索 · 英文", type: "text" },
    { key: "recommenderTitle", label: "推荐 · 中文", type: "text" },
    { key: "recommenderEnglish", label: "推荐 · 英文", type: "text" },
    { key: "banner", label: "底部英文标语", type: "text" },
    { key: "docLabel", label: "文档标签", type: "text" },
    { key: "docValue", label: "文档对应数值", type: "text" },
    { key: "docUnit", label: "文档数值单位", type: "text" },
    { key: "enterpriseLabel", label: "企业标签", type: "text" },
    { key: "enterpriseCount", label: "企业目标数量（非负整数）", type: "text" },
    { key: "enterpriseUnit", label: "企业数量单位", type: "text" },
    { key: "accent", label: "图标和数字颜色", type: "color" },
    { key: "backgroundAlpha", label: "标签背景透明度", type: "range", min: 0, max: 1, step: 0.05 },
    { key: "dimOpacity", label: "上方内容变暗后透明度", type: "range", min: 0, max: 1, step: 0.05 },
    { key: "stepMs", label: "卡片入场间隔基准", type: "range", min: 100, max: 3000, step: 100, unit: "ms" },
    { key: "bannerAt", label: "标语入场时间", type: "range", min: 0, max: 30, step: 0.1, unit: "s" },
    { key: "gridDimAt", label: "上方内容变暗时间", type: "range", min: 0, max: 30, step: 0.1, unit: "s" },
    { key: "docAt", label: "文档映射入场时间", type: "range", min: 0, max: 30, step: 0.1, unit: "s" },
    { key: "enterpriseAt", label: "企业规模入场时间", type: "range", min: 0, max: 30, step: 0.1, unit: "s" },
    { key: "countMs", label: "企业数字累计时长", type: "range", min: 100, max: 10000, step: 100, unit: "ms" },
    { key: "position", label: "落位", type: "select", options: [{ label: "左上（参考位置）", value: "top-left" }, { label: "居中", value: "center" }] },
    ...OFFSET_CONTROLS,
  ],
  Component: VectorApplications,
};
