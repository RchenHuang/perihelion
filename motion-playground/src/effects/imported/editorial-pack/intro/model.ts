export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const ease = (value: number) => 1 - Math.pow(1 - clamp01(value), 3);

/** A pure local-time clock: seeking recomputes the number; zero never wraps. */
export function countdownState(time: number, seconds: number, rate = 1, startAt = 0) {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 60));
  const speed = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const elapsed = Math.max(0, (Number.isFinite(time) ? time : 0) - Math.max(0, startAt)) * speed;
  const remaining = Math.max(0, total - elapsed);
  return {value: Math.ceil(remaining), remaining, progress: total ? clamp01(remaining / total) : 0, finished: remaining <= 0};
}

/** Required local timeline duration, including one second of readable 00. */
export function countdownDuration(params: Record<string, unknown>): number {
  const numeric = (value: unknown, fallback: number) => value !== '' && value !== undefined && value !== null && Number.isFinite(Number(value)) ? Number(value) : fallback;
  const seconds = Math.round(Math.min(3600, Math.max(0, numeric(params.seconds, 60))));
  const rate = Math.min(120, Math.max(.05, numeric(params.countdownRate, 1)));
  const start = Math.max(0, numeric(params.startAt, 0));
  return Math.max(.1, start + seconds / rate + (params.holdAtZero === false ? 0 : 1));
}

export function titleFrame(time: number, enterAt: number, enterDuration: number, rise: number) {
  const progress = enterDuration <= 0 ? (time >= enterAt ? 1 : 0) : ease((time - enterAt) / enterDuration);
  return {opacity: progress, translateY: (1 - progress) * rise};
}
