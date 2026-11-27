/** 视频素材槽共用导出清单；包含卡内视频和素材起播偏移，避免换了录屏却导出空窗。 */
export function collectVideoUses(doc, duration, jobSpeed = 1) {
  const need = new Map();
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const rate = (value) => Math.max(.05, finite(value, 1) || 1);
  const add = (src, sec) => {
    if (typeof src === 'string' && /\.(mp4|mov|webm|m4v)(\?|$)/i.test(src)) need.set(src, Math.max(need.get(src) ?? 0, sec));
  };
  for (const card of doc?.cards ?? []) {
    if (card.kind === 'spatial-media-stage') {
      const span = Math.max(0, finite(card.end, duration) - finite(card.start, 0));
      const clockRate = rate(card.params?.speed) * rate(jobSpeed);
      for (const line of String(card.params?.layers ?? '').split('\n')) {
        const fields = line.split('|');
        const enter = Math.max(0, finite(fields[2], 0)), clip = Math.max(0, finite(fields[9], 0));
        const mediaRate = Math.min(8, rate(fields[10]));
        add(fields[0].trim(), clip + Math.max(0, span * clockRate - enter) * mediaRate);
      }
    }
    const miniatureRows = {
      'miniature-frame-scene': ['frames', 0, 7, 8, 1],
      'miniature-story-cards': ['cards', 9, 10, 11, 5],
      'miniature-metric-cards': ['cards', 10, 11, 12, 5],
      'miniature-detail-board': ['items', 0, 3, 4, 2],
    }[card.kind];
    if (miniatureRows) {
      const [key, srcAt, clipAt, rateAt, enterAt] = miniatureRows;
      const span = Math.max(0, finite(card.end, duration) - finite(card.start, 0));
      const clockRate = rate(card.params?.speed) * rate(jobSpeed);
      for (const line of String(card.params?.[key] ?? '').split('\n')) {
        const fields = line.split('|');
        const enter = Math.max(0, finite(fields[enterAt], 0)), clip = Math.max(0, finite(fields[clipAt], 0));
        add(fields[srcAt]?.trim(), clip + Math.max(0, span * clockRate - enter) * Math.min(8, rate(fields[rateAt])));
      }
    }
    for (const [key, value] of Object.entries(card.params ?? {})) {
      if (!key.endsWith('Src')) continue;
      const base = key.slice(0, -3);
      const clip = Math.max(0, finite(['spatial-behind-title', 'miniature-chapter-number'].includes(card.kind) && key === 'videoSrc' ? card.params.mediaIn : card.params[base + 'In'], 0));
      const end = Math.max(0, finite(card.end ?? duration, duration));
      const span = Math.max(0, end - Math.max(0, finite(card.start, 0)));
      const mediaRate = base === 'media' ? Math.min(4, Math.max(.1, finite(card.params[base + 'Rate'], 1) || 1)) : rate(card.params[base + 'Rate']);
      // Some older cards align their video to the global timeline. Preserve that
      // coverage while also covering local clips played faster than wall time.
      add(value, Math.max(end + clip, clip + span * mediaRate * rate(card.params.speed) * rate(jobSpeed)));
    }
  }
  add(doc?.cam, duration);
  return need;
}
