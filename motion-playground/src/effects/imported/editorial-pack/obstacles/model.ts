export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const ease = (value: number) => 1 - Math.pow(1 - clamp(value), 3);
export interface ObstacleItem { title: string; at: number }
export function obstacleItems(value: unknown): ObstacleItem[] {
  return String(value ?? '').split('\n').filter(line => line.trim()).map((line, index) => {
    const [title = '', raw = ''] = line.split('|');
    const at = raw.trim() && Number.isFinite(Number(raw)) ? Math.max(0, Number(raw)) : index * .4;
    return {title, at};
  });
}
export function obstacleLayout(count: number, width: number, requestedWidth: number, requestedGap: number) {
  if (!count) return {cardWidth: 0, gap: 0, total: 0};
  const gap = count > 1 ? Math.min(requestedGap, width / (count * 2)) : 0;
  const cardWidth = Math.max(1, Math.min(requestedWidth, (width - gap * (count - 1)) / count));
  return {cardWidth, gap, total: cardWidth * count + gap * (count - 1)};
}
export function obstacleState(time: number, revealAt: number, releaseAt: number, drawDuration: number, releaseDuration: number) {
  return {subject: ease((time - revealAt) / Math.max(.01, drawDuration)), release: ease((time - releaseAt) / Math.max(.01, releaseDuration))};
}
