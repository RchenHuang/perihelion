/** 组件与候选校验共用「标签 数值|标签 数值」格式；畸形数据保留为 NaN 供校验拒绝。 */
export function parseGrowthPoints(raw: string): { label: string; value: number }[] {
  return raw.split('|').map(part => part.trim()).filter(Boolean).map(part => {
    const match = part.match(/^(.*?)\s+(\d+(?:\.\d+)?|\.\d+)$/);
    return { label: match ? match[1].trim() : part, value: match ? Number(match[2]) : NaN };
  });
}
