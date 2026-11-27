import { EFFECTS } from "../effects/registry";
import { parseOverlay, type OverlayCard, type OverlayDoc } from "./types";
import { parseItemTimes } from "./editing-domain.mjs";
import { readItemTimesMs } from '../effects/hud/timedItems';
import { parseMotionStates } from './motion-states';
import {sceneParamErrors} from '../effects/imported/scene-pack/validate';
import {sceneEventTimes} from '../effects/imported/scene-pack/model';

/**
 * overlay JSON 检查器(纯函数,只报告、永不改写)。
 * error = 绝不可能是故意的硬伤;warn = 违反编排规律,人判优先。
 * 卡片带 lintOff(true = 整卡免检;字符串数组 = 忽略指定规则)即用户主动决定,静默跳过。
 */
export interface LintIssue {
  level: "error" | "warn";
  /** 问题锚定的卡(解析类问题没有卡) */
  cardId?: string;
  /** 问题锚定的时间点(秒):没有卡但有位置的问题(如空白段)用它定位 */
  at?: number;
  /** 规则名,lintOff 数组里写它可单独忽略 */
  rule: string;
  message: string;
}

/** 阈值配置:lint-rules.default.json 公共温和默认,lint-rules.local.json 个人覆盖 */
export interface LintConfig {
  /** 内容卡最短驻留秒数(快闪警告) */
  minDwell: number;
  /** 不受驻留规则约束的卡型(常驻类) */
  dwellExemptKinds: string[];
  /** 同段同屏卡 offsetY 至少要错开的像素 */
  minOffsetGap: number;
  /** 相邻两个动作(卡进场或板内行点亮)之间允许的最长空白秒数 */
  maxQuietGap: number;
  /** 允许的 scale 档位;空数组 = 不检查 */
  scaleTiers: number[];
  /** 档位容差 */
  scaleTolerance: number;
  /** 出现 caption-track 卡时提醒(原片可能已有烧录字幕) */
  warnCaptionTrack: boolean;
  /** 文案里出现精确小数百分比时提醒口语化取整 */
  warnDecimalPercent: boolean;
}

export const LINT_DEFAULTS: LintConfig = {
  minDwell: 2,
  dwellExemptKinds: ["chapter-bar", "caption-track"],
  minOffsetGap: 90,
  maxQuietGap: 10,
  scaleTiers: [],
  scaleTolerance: 0.06,
  warnCaptionTrack: true,
  warnDecimalPercent: true,
};

export function mergeLintConfig(...parts: (Partial<LintConfig> | null | undefined)[]): LintConfig {
  const out = { ...LINT_DEFAULTS };
  for (const p of parts) if (p) Object.assign(out, p);
  return out;
}

/** 组件默认值里"示例文案"的判定:中文演示句,或带明显占位标记 */
function isDemoCopy(s: string): boolean {
  if (!s) return false;
  const cjk = (s.match(/[一-鿿]/g) ?? []).length;
  if (/示例|占位|可空|这一行|写在这|HERE/.test(s)) return true;
  return cjk >= 4;
}

const normalizedCopy = (text: string) => text.normalize("NFKC").replace(/[\p{P}\p{S}\s]/gu, "").toLowerCase();

/** 只依据这张卡关联的定稿原文；生成者 reason 和别的段落不能为示例文案免责。 */
function sourceCopy(card: OverlayCard, doc: OverlayDoc): string {
  return normalizedCopy((card.source?.subtitleIndices ?? [])
    .filter((index) => Number.isInteger(index) && index >= 0)
    .map((index) => doc.subtitles?.[index]?.text ?? "")
    .join(" "));
}

/** 复合模板中关闭的内容不会渲染，不作为占位文案或百分比警告的依据。 */
function visibleCopy(card: OverlayCard): Record<string, unknown> {
  const p = card.params ?? {};
  if (card.kind !== "vector-applications") return p;
  const visible = { ...p };
  const phases = [
    { hidden: p.showGrid === false, keys: ["ragTitle", "ragEnglish", "agentTitle", "agentEnglish", "searchTitle", "searchEnglish", "recommenderTitle", "recommenderEnglish"] },
    { hidden: p.showGrid === false || p.showBanner === false, keys: ["banner"] },
    { hidden: p.showDocument === false, keys: ["docLabel", "docValue", "docUnit"] },
    { hidden: p.showEnterprise === false, keys: ["enterpriseLabel", "enterpriseCount", "enterpriseUnit"] },
  ];
  for (const phase of phases) if (phase.hidden) for (const key of phase.keys) delete visible[key];
  return visible;
}

function ruleOff(card: OverlayCard, rule: string): boolean {
  const off = (card as OverlayCard & { lintOff?: boolean | string[] }).lintOff;
  if (off === true) return true;
  return Array.isArray(off) && off.includes(rule);
}

/** 逐条点亮/铺开/收队型卡片的"卡内节奏"规格:起始时刻 + 间隔 × 条数 */
interface SeqSpec {
  /** 起始时刻参数(秒,距卡片 start);缺省 = 从卡片 start 起 */
  at?: string;
  /** 间隔参数(ms);"__span" = 均分整张卡的时长(逐字打字这类连续动作) */
  step: string;
  fixedStepMs?: number;
  /** 条目列表参数 */
  list: string;
  /** 列表分隔符,默认换行 */
  sep?: string;
  /** 固定入场延迟(秒)，有 itemTimesMs 时以实际逐项时刻替代。 */
  delay?: number;
}

const SEQ_SPECS: Record<string, SeqSpec[]> = {
  "step-timeline": [{ step: "__fixed", fixedStepMs: 240, list: "steps", sep: "|" }],
  "blur-text": [{ step: "staggerMs", list: "text", sep: "|", delay: 0.2 }],
  "terminal-3d": [{ step: "__span", list: "lines", sep: "|" }],
  "checklist": [{ step: "stepMs", list: "items", sep: "|" }],
  "pin-board": [{ step: "stepMs", list: "items", sep: "|", delay: 0.4 }],
  "entity-chips": [{ step: "stepMs", list: "chips" }],
  "focus-card": [{ step: "stepMs", list: "items", sep: "|" }],
};

/** 从 times 类参数 + 卡内逐条节奏里抽出动作时间点(板内行点亮、逐块铺开都算) */
function actionTimes(card: OverlayCard): number[] {
  const out: number[] = [];
  const p = (card.params ?? {}) as Record<string, unknown>;
  if (card.kind === 'adaptive-scene') {
    const configuredSpeed = Number(p.speed), speed = Number.isFinite(configuredSpeed) && configuredSpeed > 0 ? configuredSpeed : 1;
    const defaults = EFFECTS.find(effect => effect.id === card.kind)?.defaults ?? {};
    out.push(...sceneEventTimes({...defaults, ...p, duration: (card.end - card.start) * speed}).map(at => card.start + at / speed));
  }

  // 通用颜色、位置和大小动作使用实际卡内时间，起点与过渡结束都算真实动作。
  try {
    for (const state of parseMotionStates(p.motionStates)) {
      out.push(card.start + state.atMs / 1000);
      if (state.durationMs) out.push(card.start + (state.atMs + state.durationMs) / 1000);
    }
  } catch { /* 非法状态不能被当作已经发生的动作。 */ }

  // 复合模板的阶段都在同一张卡里，体检也要计入这些实际动作。
  if (card.kind === "vector-applications") {
    const configuredSpeed = Number(p.speed);
    const speed = Number.isFinite(configuredSpeed) && configuredSpeed > 0 ? configuredSpeed : 1;
    const numberOr = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const step = Math.max(0.1, numberOr(p.stepMs, 1000) / 1000);
    const stages: number[] = [];
    if (p.showGrid !== false) {
      const configured = String(p.itemTimesMs ?? "").split(/[,，\s]+/).filter(Boolean).map(Number);
      const valid = configured.length === 4 && configured.every((n, i) => Number.isFinite(n) && n >= 0 && (i === 0 || n >= configured[i - 1]));
      stages.push(...(valid ? configured.map(ms => ms / 1000) : [0, 0.7 * step, 1.8 * step, 3 * step]));
      if (p.showBanner !== false) stages.push(Math.max(0, numberOr(p.bannerAt, 4.1)));
      stages.push(Math.max(0, numberOr(p.gridDimAt, 8.55)));
    }
    if (p.showDocument !== false) {
      const at = Math.max(0, numberOr(p.docAt, 8.1));
      stages.push(at, at + 0.6);
    }
    if (p.showEnterprise !== false) {
      const at = Math.max(0, numberOr(p.enterpriseAt, 10.4));
      stages.push(at, at + 0.9, at + 0.9 + Math.max(100, numberOr(p.countMs, 2500)) / 1000);
    }
    out.push(...stages.map(at => card.start + at / speed));
  }

  const t = p.times;
  if (typeof t === "string") {
    out.push(
      ...t
        .split(/[|,\s]+/)
        .map((x) => Number(x))
        .filter((n) => Number.isFinite(n) && n >= 0)
        .map((n) => card.start + n),
    );
  }

  for (const spec of SEQ_SPECS[card.kind] ?? []) {
    const raw = typeof p[spec.list] === 'string' ? (p[spec.list] as string).split(spec.sep ?? '\n').map(x => x.trim()) : [];
    let n = raw.filter(Boolean).length;
    if (n < 1) continue;
    const at = (spec.at ? Number(p[spec.at]) || 0 : 0) + (spec.delay ?? 0);
    let itemTimes: number[] | undefined;
    const preciseKind = card.kind === 'step-timeline' || card.kind === 'blur-text';
    if (preciseKind) {
      itemTimes = readItemTimesMs(p.itemTimesMs, n) ?? undefined;
      if (card.kind === 'step-timeline' && !itemTimes) n = raw.length;
    } else if (card.kind === "checklist" || card.kind === "pin-board") {
      try { itemTimes = parseItemTimes(p.itemTimesMs); } catch { /* 组件对无效逐项时刻也使用默认间隔。 */ }
    }
    const stepSec =
      spec.step === "__span"
        ? (card.end - card.start) / Math.max(n, 1)
        : spec.step === '__fixed' ? (spec.fixedStepMs ?? 0) / 1000 : (Number(p[spec.step]) || 0) / 1000;
    const fallbackStep = Number.isFinite(stepSec) && stepSec > 0 ? stepSec : 0;
    const configuredSpeed = Number(p.speed);
    const speed = preciseKind && Number.isFinite(configuredSpeed) && configuredSpeed > 0 ? configuredSpeed : 1;
    for (let i = 0; i < n; i++) out.push(card.start + (itemTimes?.[i] !== undefined ? itemTimes[i] / 1000 : (at + i * fallbackStep) / speed));
  }

  return out.filter((v) => v >= card.start - 0.01 && v <= card.end + 0.01);
}

/** 检查一份已解析的 overlay 文档 */
export function lintOverlay(
  doc: OverlayDoc,
  config?: Partial<LintConfig> | null,
  opts?: { duration?: number },
): LintIssue[] {
  const cfg = mergeLintConfig(config);
  const issues: LintIssue[] = [];
  const push = (i: LintIssue) => issues.push(i);
  const cards = doc.cards;

  for (const c of cards) {
    const def = EFFECTS.find((e) => e.id === c.kind);
    if (!def) continue; // parseOverlay 已拦,防御而已
    const copy = visibleCopy(c);
    const original = sourceCopy(c, doc);

    // error: 占位/示例文案残留(参数值 === 组件默认演示文案,导出会真的渲染出来)
    if (!ruleOff(c, "placeholder-text")) {
      for (const [k, v] of Object.entries(copy)) {
        const d = (def.defaults as Record<string, unknown>)[k];
        if (typeof v === "string" && v !== "" && v === d && isDemoCopy(v) && !original.includes(normalizedCopy(v))) {
          push({
            level: "error",
            cardId: c.id,
            rule: "placeholder-text",
            message: `「${c.id}」(${c.kind}) 的 ${k} 还是组件示例文案「${String(v).slice(0, 18)}…」,不用就清成空字符串`,
          });
        }
      }
    }

    if (c.kind === 'adaptive-scene' && !ruleOff(c, 'scene-parameters')) {
      const duration = (c.end - c.start) * Math.max(.05, Number(c.params.speed) || 1);
      for (const message of sceneParamErrors({...def.defaults, ...c.params}, duration)) {
        push({level: 'error', cardId: c.id, rule: 'scene-parameters', message: `「${c.id}」${message}`});
      }
    }

    // error: 时间越界(提供视频时长时)
    if (opts?.duration && !ruleOff(c, "over-duration") && c.end > opts.duration + 0.5) {
      push({
        level: "error",
        cardId: c.id,
        rule: "over-duration",
        message: `「${c.id}」end=${c.end}s 超过视频时长 ${opts.duration}s`,
      });
    }

    // warn: 吃口播视频的卡没给素材 —— 预览走 PIP 直接搬你导入的那条,看得到人;
    // 导出只在填了 camSrc(或全局 doc.cam)时才把人烤进透明层,不填就导出一个空框。
    // 预览和成片不一致且没有任何提示,是最容易白导一次的坑,所以在导出前拦一下。
    if (!ruleOff(c, "missing-cam")) {
      const takesCam = def.controls?.some((x) => (x as { key?: string }).key === "camSrc");
      if (takesCam && !c.params?.camSrc && !doc.cam) {
        push({
          level: "warn",
          cardId: c.id,
          rule: "missing-cam",
          message: `「${c.id}」(${c.kind}) 没填「口播视频」、全局也没设 —— 预览里看得到人,导出会是个空框`,
        });
      }
    }

    // warn: 内容卡驻留过短(快闪)
    if (
      !ruleOff(c, "short-dwell") &&
      !cfg.dwellExemptKinds.includes(c.kind) &&
      c.end - c.start < cfg.minDwell
    ) {
      push({
        level: "warn",
        cardId: c.id,
        rule: "short-dwell",
        message: `「${c.id}」(${c.kind}) 只驻留 ${(c.end - c.start).toFixed(1)}s(< ${cfg.minDwell}s)。建议减少文字或层数、简化入场；保留口播原时间，仅在不越过下一段时调整视觉退出。`,
      });
    }

    // 显式逐项时序要看最后一项实际入场后的阅读时间，而不只看整张卡长度。
    const listKey = c.kind === 'step-timeline' ? 'steps' : c.kind === 'blur-text' ? 'text' : null;
    if (listKey && !ruleOff(c, 'item-short-dwell')) {
      const count = String(c.params?.[listKey] ?? '').split('|').filter(item => item.trim()).length;
      const itemTimes = readItemTimesMs(c.params?.itemTimesMs, count);
      const lastAt = itemTimes?.[itemTimes.length - 1];
      if (lastAt !== undefined) {
        const remaining = c.end - c.start - lastAt / 1000;
        if (remaining >= 0 && remaining < cfg.minDwell) push({
          level: 'warn', cardId: c.id, at: c.start + lastAt / 1000, rule: 'item-short-dwell',
          message: `「${c.id}」最后一项从入场到退出只有 ${remaining.toFixed(1)}s。建议简化该项文字或入场动画，保持口播时点；仅在本段合法范围内调整视觉退出。`,
        });
      }
    }

    // warn: scale 不在三档制
    const scale = c.params?.scale;
    if (
      !ruleOff(c, "scale-tier") &&
      cfg.scaleTiers.length &&
      typeof scale === "number" &&
      !cfg.scaleTiers.some((t) => Math.abs(t - scale) <= cfg.scaleTolerance)
    ) {
      push({
        level: "warn",
        cardId: c.id,
        rule: "scale-tier",
        message: `「${c.id}」scale=${scale} 不在约定档位 [${cfg.scaleTiers.join("/")}],尺寸跳来跳去是"乱"的主要来源`,
      });
    }

    // warn: 精确小数百分比(口语化取整更好听)
    if (cfg.warnDecimalPercent && !ruleOff(c, "decimal-percent")) {
      for (const [k, v] of Object.entries(copy)) {
        if (typeof v === "string" && /\d+\.\d+\s*%/.test(v)) {
          push({
            level: "warn",
            cardId: c.id,
            rule: "decimal-percent",
            message: `「${c.id}」的 ${k} 含精确小数「${(v.match(/\d+\.\d+\s*%/) ?? [""])[0]}」,口播里取整更顺("16.2%"→"不到 17%")`,
          });
          break; // 一张卡报一次就够
        }
      }
    }
  }

  // warn: caption-track 提醒(原片可能已有烧录字幕,动效层再加就重复)
  if (cfg.warnCaptionTrack) {
    const cap = cards.find((c) => c.kind === "caption-track" && !ruleOff(c, "caption-track"));
    if (cap) {
      push({
        level: "warn",
        cardId: cap.id,
        rule: "caption-track",
        message: `编排里有字幕卡「${cap.id}」——先确认原片没有烧录字幕,有就删除这张`,
      });
    }
  }

  // warn: 同屏散卡叠在一起。同 seg 的卡有自动顺排容器不会叠,只查没进段的散卡:
  // 时间重叠 + 同落位 + offsetX/offsetY 都没错开 = 真的压在一起
  const loose = cards.filter((c) => !c.seg);
  for (let i = 0; i < loose.length; i++) {
    for (let j = i + 1; j < loose.length; j++) {
      const a = loose[i];
      const b = loose[j];
      const later = a.start <= b.start ? b : a;
      if (ruleOff(later, "stack-overlap")) continue;
      const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      if (overlap <= 0.5) continue;
      // 没有落位参数的卡是全屏/常驻层(chapter-bar 等),不参与叠卡检查
      const posA = String(a.params?.position ?? a.params?.side ?? "");
      const posB = String(b.params?.position ?? b.params?.side ?? "");
      if (!posA || !posB || posA !== posB) continue;
      const gapY = Math.abs(Number(a.params?.offsetY ?? 0) - Number(b.params?.offsetY ?? 0));
      const gapX = Math.abs(Number(a.params?.offsetX ?? 0) - Number(b.params?.offsetX ?? 0));
      if (gapY < cfg.minOffsetGap && gapX < cfg.minOffsetGap) {
        push({
          level: "warn",
          cardId: later.id,
          rule: "stack-overlap",
          message: `「${a.id}」和「${b.id}」同屏同落位(${posA || "默认"}),offset 几乎没错开(Y差${gapY}px/X差${gapX}px),会叠在一起——错开或并进同一段`,
        });
      }
    }
  }

  // warn: 长时间无新动作(卡进场和板内行点亮都算动作)
  if (cards.length && cfg.maxQuietGap > 0) {
    const times = cards
      .flatMap((c) => [c.start, ...actionTimes(c)])
      .sort((x, y) => x - y);
    const lastEnd = Math.max(...cards.map((c) => c.end));
    times.push(lastEnd);
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1];
      if (gap > cfg.maxQuietGap) {
        push({
          level: "warn",
          at: times[i - 1],
          rule: "quiet-gap",
          message: `${times[i - 1].toFixed(1)}s → ${times[i].toFixed(1)}s 之间 ${gap.toFixed(1)}s 没有新动作(> ${cfg.maxQuietGap}s)。可核对是否需要逐项呈现，也可保留静态阅读；不要为此修改口播时长。`,
        });
      }
    }
  }

  return issues;
}

/** 从原始 JSON 文本一步到位:解析失败算 error,成功则继续 lint */
export function lintOverlayText(
  text: string,
  config?: Partial<LintConfig> | null,
  opts?: { duration?: number },
): { doc?: OverlayDoc; issues: LintIssue[] } {
  const { doc, error } = parseOverlay(text);
  if (error || !doc) {
    return { issues: [{ level: "error", rule: "parse", message: error ?? "解析失败" }] };
  }
  return { doc, issues: lintOverlay(doc, config, opts) };
}
