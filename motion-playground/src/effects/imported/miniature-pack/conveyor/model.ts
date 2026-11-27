export const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const ease = (value: number) => {const x = clamp(value); return x * x * (3 - 2 * x);};
const number = (value: unknown, fallback: number) => value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
export interface ConveyorStep {title: string; subtitle: string; icon: string; image: string; imageMode: string; command: string; highlight: string; at: number; commandAt: number}
export function conveyorSteps(value: unknown): ConveyorStep[] {
  let previous = 0;
  return String(value ?? '').split('\n').filter(line => line.trim()).map((line, index) => {
    const [title = '', subtitle = '', icon = 'settings', image = '', imageMode = 'icon', command = '', highlight = '', rawAt = '', rawCommandAt = ''] = line.split('|');
    const at = Math.max(previous, number(rawAt, index * 2.5)); previous = at;
    return {title, subtitle, icon, image, imageMode: imageMode === 'card' ? 'card' : 'icon', command: command.replace(/\\n/g, '\n'), highlight, at, commandAt: Math.max(0, number(rawCommandAt, 8.4 + index * .35))};
  });
}
export function conveyorLayout(count: number, gap = 570, cardWidth = 310) {
  const spacing = Math.max(cardWidth + 30, gap);
  const beltWidth = Math.max(1100, (Math.max(1, count) - 1) * spacing + cardWidth + 250);
  const left = 960 - beltWidth / 2;
  return {beltWidth, left, wideScale: Math.min(1, 1720 / beltWidth), point: (index: number) => 960 + (index - (count - 1) / 2) * spacing};
}
export function conveyorActive(steps: ConveyorStep[], time: number) {
  return steps.reduce((active, step, index) => time >= step.at ? index : active, -1);
}
export function conveyorMotion(time: number, speed: number, pitch: number, missing: boolean, haltOnMissing: boolean) {
  const elapsed = Math.max(0, time) * (missing && haltOnMissing ? 0 : 1);
  return {angle: elapsed * speed, beltOffset: ((elapsed * speed * .9) % pitch + pitch) % pitch};
}
interface Camera {x: number; zoom: number}
export function conveyorCamera(steps: ConveyorStep[], time: number, options: {mode: string; gap: number; cardWidth: number; focusAt: number; restoreAt: number; duration: number; focusZoom: number; manualX: number; manualZoom: number}): Camera {
  const layout = conveyorLayout(steps.length, options.gap, options.cardWidth), wide = {x: 960, zoom: layout.wideScale};
  if (options.mode === 'wide' || !steps.length) return wide;
  if (options.mode === 'manual') return {x: 960 + options.manualX, zoom: options.manualZoom};
  const events: {at: number; target: Camera}[] = [];
  const restore = options.mode === 'follow' ? Infinity : Math.max(options.focusAt, options.restoreAt);
  const activeAtStart = Math.max(0, conveyorActive(steps, options.focusAt));
  events.push({at: options.focusAt, target: {x: layout.point(activeAtStart), zoom: options.focusZoom}});
  steps.forEach((step, i) => {if (step.at > options.focusAt && step.at < restore) events.push({at: step.at, target: {x: layout.point(i), zoom: options.focusZoom}});});
  if (Number.isFinite(restore)) events.push({at: restore, target: wide});
  let from = wide, to = wide, at = 0;
  const mix = (a: Camera, b: Camera, amount: number) => ({x: a.x + (b.x - a.x) * amount, zoom: a.zoom + (b.zoom - a.zoom) * amount});
  for (const event of events) {
    if (event.at > time) break;
    from = mix(from, to, ease((event.at - at) / Math.max(.01, options.duration)));
    to = event.target; at = event.at;
  }
  return mix(from, to, ease((time - at) / Math.max(.01, options.duration)));
}
export function gearPath(radius: number, teeth = 16) {
  const vertices = Array.from({length: teeth * 4}, (_, index) => {
    const angle = index / (teeth * 4) * Math.PI * 2, r = index % 4 < 2 ? radius : radius * .84;
    return `${Math.cos(angle) * r},${Math.sin(angle) * r}`;
  });
  return `M${vertices.join('L')}Z`;
}
export interface CommandRun {text: string; x: number; width: number; highlight: boolean}
export function commandLines(text: string, emphasis: string, width: number, preferredSize: number, height: number) {
  const glyphs = Array.from(text), marked = new Set<number>();
  for (const keyword of emphasis.split(/[,，]/).map(word => Array.from(word.trim())).filter(word => word.length)) {
    for (let i = 0; i <= glyphs.length - keyword.length; i++) if (keyword.every((letter, j) => glyphs[i + j] === letter)) for (let j = 0; j < keyword.length; j++) marked.add(i + j);
  }
  const build = (fontSize: number) => {
    const lines: CommandRun[][] = [[]]; let x = 0;
    glyphs.forEach((letter, i) => {
      if (letter === '\n') {lines.push([]); x = 0; return;}
      const advance = fontSize * (/\s/.test(letter) ? .34 : /[\u0000-\u007f]/.test(letter) ? .58 : 1);
      if (x + advance > width && lines.at(-1)!.length) {lines.push([]); x = 0;}
      const row = lines.at(-1)!, highlight = marked.has(i), last = row.at(-1);
      if (last && last.highlight === highlight) {last.text += letter; last.width += advance;}
      else row.push({text: letter, x, width: advance, highlight});
      x += advance;
    });
    return lines;
  };
  let fontSize = preferredSize, lines = build(fontSize);
  while (fontSize > 8 && lines.length * fontSize * 1.55 > height) {fontSize--; lines = build(fontSize);}
  return {fontSize, lineHeight: fontSize * 1.55, lines};
}
