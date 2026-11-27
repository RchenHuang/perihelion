import { createHash } from 'node:crypto';
import type { SrtLine } from '../src/overlay/srt.js';
import type { WorkflowCard, WorkflowDoc, WorkflowRun } from '../src/workflow/types.js';
import type { StudioCandidateId, StudioCandidateSegment, StudioCandidateSnapshot } from '../src/studio/candidate-types.js';

export const studioCardsHash = (cards: WorkflowCard[]) => createHash('sha256').update(JSON.stringify(cards)).digest('hex');
const shared = (card: WorkflowCard) => card.kind === 'chapter-bar' || card.kind === 'caption-track';

function groups(cards: WorkflowCard[], subtitles: SrtLine[]) {
  if (!subtitles.length) throw new Error('当前方案没有可分段的字幕');
  const parents = subtitles.map((_, index) => index);
  const find = (index: number): number => parents[index] === index ? index : (parents[index] = find(parents[index]));
  const ranges = cards.filter(card => !shared(card)).map(card => {
    const indices = [...new Set([
      ...(card.source?.subtitleIndices ?? []).filter(index => Number.isInteger(index) && index >= 0 && index < subtitles.length),
      ...subtitles.flatMap((cue, index) => cue.start < card.end && cue.end > card.start ? [index] : []),
    ])];
    if (!indices.length) {
      const nearest = subtitles.reduce((best, cue, index) => Math.abs(cue.start - card.start) < Math.abs(subtitles[best].start - card.start) ? index : best, 0);
      indices.push(nearest);
    }
    const first = Math.min(...indices), last = Math.max(...indices);
    for (let index = first + 1; index <= last; index++) parents[find(index)] = find(first);
    return { card, first };
  });
  const segments = new Map<number, { indices: number[]; cards: WorkflowCard[] }>();
  subtitles.forEach((_, index) => {
    const root = find(index), segment = segments.get(root) ?? { indices: [], cards: [] };
    segment.indices.push(index); segments.set(root, segment);
  });
  for (const { card, first } of ranges) segments.get(find(first))!.cards.push(card);
  return [...segments.values()].sort((a, b) => a.indices[0] - b.indices[0]);
}

function selection(cards: WorkflowCard[], currentIds: Set<string>): StudioCandidateId | undefined {
  const visible = cards.filter(card => currentIds.has(card.id));
  if (visible.length === cards.length) return 'current';
  if (!visible.length) return 'none';
  if (visible.length === 1 && visible[0].id === cards[0].id) return 'primary';
  return undefined;
}

/** No model, default parameters, slicing, or state mutation. Each local card belongs to one connected cue range. */
export function studioCandidatePlan(run: WorkflowRun) {
  if (!run.doc) throw new Error('请先生成动效方案');
  const currentCards = run.doc.cards, currentIds = new Set(currentCards.map(card => card.id));
  const snapshot = run.studioCandidates;
  let baseline = structuredClone(currentCards);
  if (snapshot) {
    if (snapshot.appliedCardsHash === studioCardsHash(currentCards)) baseline = structuredClone(snapshot.baselineCards);
    else {
      // Preserve cards hidden by a preset, but honor real manual deletions and current card order/content.
      const applied = new Set(snapshot.appliedCardIds);
      const hidden = snapshot.baselineCards.filter(card => !applied.has(card.id) && !currentIds.has(card.id));
      for (const card of hidden) {
        const oldIndex = snapshot.baselineCards.findIndex(value => value.id === card.id);
        const following = snapshot.baselineCards.slice(oldIndex + 1).find(value => baseline.some(current => current.id === value.id));
        const index = following ? baseline.findIndex(value => value.id === following.id) : baseline.length;
        baseline.splice(index, 0, structuredClone(card));
      }
      // A manual combination outside these presets becomes its own current baseline.
      const discard = new Set(groups(baseline, run.input.subtitles).flatMap(group => selection(group.cards, currentIds) === undefined ? group.cards.filter(card => !currentIds.has(card.id)).map(card => card.id) : []));
      baseline = baseline.filter(card => !discard.has(card.id));
    }
  }
  const segments: StudioCandidateSegment[] = groups(baseline, run.input.subtitles).map(group => {
    const cards = structuredClone(group.cards), first = group.indices[0], last = group.indices.at(-1)!;
    const segment: StudioCandidateSegment = {
      id: `cues-${first}-${last}`, subtitleIndices: group.indices,
      start: Math.min(run.input.subtitles[first].start, ...cards.map(card => card.start)),
      end: Math.max(run.input.subtitles[last].end, ...cards.map(card => card.end)),
      text: group.indices.map(index => run.input.subtitles[index].text).join(' '),
      primaryCardId: cards[0]?.id,
      candidates: [{ id: 'current', label: '当前组合', cards }],
      selectedCandidateId: selection(group.cards, currentIds) ?? 'current',
    };
    if (cards.length > 1) segment.candidates.push({ id: 'primary', label: '只保留主卡', cards: [structuredClone(cards[0])] });
    segment.candidates.push({ id: 'none', label: '不加本段动效', cards: [] });
    return segment;
  });
  return { baselineCards: baseline, sharedCards: baseline.filter(shared).map(card => structuredClone(card)), segments };
}

export function chooseStudioCandidate(run: WorkflowRun, segmentId: string, candidateId: string) {
  const plan = studioCandidatePlan(run), segment = plan.segments.find(value => value.id === segmentId);
  const candidate = segment?.candidates.find(value => value.id === candidateId);
  if (!segment || !candidate) throw new Error('分段或预置已变化，请刷新后重试');
  const ids = new Set(plan.sharedCards.map(card => card.id));
  for (const group of plan.segments) {
    const chosen = group.id === segmentId ? candidate : group.candidates.find(value => value.id === group.selectedCandidateId)!;
    for (const card of chosen.cards) ids.add(card.id);
  }
  const doc: WorkflowDoc = { ...structuredClone(run.doc!), cards: plan.baselineCards.filter(card => ids.has(card.id)) };
  const snapshot: StudioCandidateSnapshot = { baselineCards: plan.baselineCards, appliedCardsHash: studioCardsHash(doc.cards), appliedCardIds: doc.cards.map(card => card.id) };
  return { doc, snapshot, changed: studioCardsHash(doc.cards) !== studioCardsHash(run.doc!.cards) };
}
