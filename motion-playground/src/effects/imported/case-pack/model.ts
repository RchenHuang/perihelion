export interface CaseStep { label: string; at: number }
export interface CaseBlock { kind: 'box' | 'metric'; value: string; unit: string; caption: string; icon: string; at: number; tone: string; size: number }
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const ease = (value: number) => 1 - Math.pow(1 - clamp01(value), 3);
const lines = (value: unknown) => String(value ?? '').split('\n').filter(line => line.trim());
const second = (value: unknown, fallback = 0) => value !== '' && Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : fallback;

export function parseSteps(value: unknown): CaseStep[] {
  let previous = 0;
  return lines(value).map((line, index) => {
    const [label = '', rawTime = ''] = line.split('|');
    const at = Math.max(previous, second(rawTime, index ? previous + 7 : 0));
    previous = at;
    return {label: label.trim() || String(index + 1).padStart(2, '0'), at};
  });
}

export function stepState(steps: CaseStep[], time: number, manual = 0) {
  if (!steps.length) return -1;
  if (manual > 0) return Math.min(steps.length - 1, Math.max(0, Math.round(manual) - 1));
  return steps.reduce((active, step, index) => time >= step.at ? index : active, -1);
}

export function parseBlocks(value: unknown): CaseBlock[] {
  return lines(value).map(line => {
    const [kind, text = '', unit = '', caption = '', icon = 'none', at = '0', tone = 'white', size = '0'] = line.split('|');
    return {kind: kind === 'metric' ? 'metric' : 'box', value: text, unit, caption, icon, at: second(at), tone, size: Math.min(120, second(size))};
  });
}
