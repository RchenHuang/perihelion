export type KeywordImpactParams = Record<string, unknown>;

export const keywordImpactDefaults: KeywordImpactParams = {
  keyword: "关键",
  subtitle: "THE KEY IDEA",
  showSubtitle: true,
  showHeader: true,
  headerEyebrow: "KEY IDEAS",
  headerSubtitle: "内容要点 · 拆解",
  accent: "#ff3d35",
  textColor: "#929292",
  headerAccent: "#1687ff",
  headerTextColor: "#ffffff",
  shadowColor: "#000000",
  shadowBlur: 4,
  shadowY: 3,
  fontSize: 128,
  subtitleSize: 28,
  subtitleSpacing: 4,
  subtitleGap: 8,
  delay: 0.067,
  enterDuration: 0.4,
  fadeDuration: 0.18,
  startScale: 1.48,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
};

const number = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const text = (value: unknown, fallback: string, limit = 120) =>
  typeof value === "string" ? Array.from(value).slice(0, limit).join("") : fallback;
const flag = (value: unknown, fallback: boolean) => typeof value === "boolean" ? value : fallback;
const color = (value: unknown, fallback: string) =>
  typeof value === "string" && /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value) ? value : fallback;
const unit = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => { const p = unit(value); return p * p * (3 - 2 * p); };

/** Pure local seconds: seekable entrance followed by an indefinite hold. */
export function KeywordImpactFrame({ params, time }: { params?: KeywordImpactParams; time: number }) {
  const p = { ...keywordImpactDefaults, ...(params && typeof params === "object" ? params : {}) };
  const keyword = text(p.keyword, "关键", 64);
  const subtitle = text(p.subtitle, "THE KEY IDEA");
  const headerEyebrow = text(p.headerEyebrow, "KEY IDEAS", 100);
  const headerSubtitle = text(p.headerSubtitle, "内容要点 · 拆解", 100);
  const accent = color(p.accent, "#ff3d35");
  const textColor = color(p.textColor, "#929292");
  const headerAccent = color(p.headerAccent, "#1687ff");
  const headerTextColor = color(p.headerTextColor, "#ffffff");
  const shadowColor = color(p.shadowColor, "#000000");
  const shadowBlur = number(p.shadowBlur, 4, 0, 24);
  const shadowY = number(p.shadowY, 3, -20, 20);
  const scale = number(p.scale, 1, 0.15, 3);
  const offsetX = number(p.offsetX, 0, -1920, 1920);
  const offsetY = number(p.offsetY, 0, -1080, 1080);
  const local = Math.max(0, Number.isFinite(time) ? time : 0);
  const elapsed = local - number(p.delay, 0.067, 0, 20);
  const progress = unit(elapsed / number(p.enterDuration, 0.4, 0.05, 5));
  const opacity = smooth(elapsed / number(p.fadeDuration, 0.18, 0.03, 5));
  const introScale = 1 + (number(p.startScale, 1.48, 1, 2) - 1) * (1 - progress) ** 2;
  const count = Array.from(keyword).length;
  const fontSize = Math.min(number(p.fontSize, 128, 40, 220), 480 / Math.max(1, count));
  const keywordWidth = count * fontSize;
  const subtitleSize = number(p.subtitleSize, 28, 12, 56);
  const spacing = number(p.subtitleSpacing, 4, 0, 12);
  const subtitleEstimate = Array.from(subtitle).length * (subtitleSize + spacing);
  const subtitleWidth = subtitleEstimate > 500 ? 500 : undefined;
  const shadow = shadowBlur || shadowY ? `drop-shadow(0px ${shadowY}px ${shadowBlur}px ${shadowColor})` : undefined;
  const latin = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
  const chinese = '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
  const headerWidth = Array.from(headerEyebrow).length * 30 > 650 ? 650 : undefined;
  const headerSubWidth = Array.from(headerSubtitle).length * 22 > 650 ? 650 : undefined;

  return <svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080"
    className="keyword-impact-frame" role="img" aria-label={`${keyword} ${subtitle}`}
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "hidden", pointerEvents: "none" }}>
    <g transform={`translate(${offsetX} ${offsetY}) translate(74 264) scale(${scale}) translate(-74 -264)`}>
      {flag(p.showHeader, true) && <g data-part="header" style={{ filter: shadow }}>
        <path d="M62 72 V104" stroke={headerAccent} strokeWidth="4" />
        <text x="77" y="86" fill={headerAccent} fontFamily={latin} fontSize="28" fontWeight="800"
          letterSpacing="2" textLength={headerWidth} lengthAdjust="spacingAndGlyphs">{headerEyebrow}</text>
        <text x="77" y="113" fill={headerTextColor} fontFamily={chinese} fontSize="22" fontWeight="700"
          textLength={headerSubWidth} lengthAdjust="spacingAndGlyphs">{headerSubtitle}</text>
      </g>}
      <g data-part="impact" opacity={opacity} transform={`translate(74 264) scale(${introScale})`} style={{ filter: shadow }}>
        {keyword && <text data-part="keyword" x="0" y="0" dominantBaseline="central" fill={accent}
          fontFamily={chinese} fontSize={fontSize} fontWeight="900" stroke={accent} strokeWidth="0.6"
          paintOrder="stroke fill">{keyword}</text>}
        {flag(p.showSubtitle, true) && subtitle && <text data-part="subtitle"
          x={keywordWidth + number(p.subtitleGap, 8, 0, 100)} y="43" fill={textColor}
          fontFamily={latin} fontSize={subtitleSize} fontWeight="900" letterSpacing={spacing}
          textLength={subtitleWidth} lengthAdjust="spacingAndGlyphs">{subtitle}</text>}
      </g>
    </g>
  </svg>;
}
