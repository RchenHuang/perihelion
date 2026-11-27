/** Portable outline icons. Only geometry is accepted from the model. */
export interface IconBinding { src: string; inputHash: string; concept: string }
export interface IconSlot { key: string; label: string; contentKeys: string[]; column?: number; colorKey?: string; color?: string }
export interface IconReport { generated: number; reused: number; preserved: number; warnings: string[] }

export function validateIconPaths(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 12) throw new Error('图标需要1–12条有效路径');
  return value.map(raw => {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 2000) throw new Error('图标路径为空或过长');
    const path = raw.trim();
    const token = /[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g;
    const tokens = path.match(token) ?? [];
    if (!/^[Mm]/.test(path) || path.replace(token, '').replace(/[\s,]/g, '') || tokens.length > 500) throw new Error('图标包含无效路径指令');
    const sizes: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
    let i = 0;
    while (i < tokens.length) {
      const command = tokens[i++].toUpperCase(), count = sizes[command];
      if (count === undefined) throw new Error('图标路径缺少绘制指令');
      let n = 0;
      while (i < tokens.length && !/^[a-z]$/i.test(tokens[i])) {
        const number = Number(tokens[i++]);
        if (!Number.isFinite(number) || Math.abs(number) > 96) throw new Error('图标坐标超出允许范围');
        if (command === 'A' && [3, 4].includes(n % 7) && number !== 0 && number !== 1) throw new Error('图标圆弧标记无效');
        n++;
      }
      if (count === 0 ? n !== 0 : !n || n % count !== 0) throw new Error('图标路径参数不完整');
    }
    if (!tokens.some(t => /[LlHhVvCcSsQqTtAa]/.test(t))) throw new Error('图标没有可见线条');
    return path;
  });
}

export function iconSource(paths: unknown, color = '#248bff'): string {
  if (!/^#[\da-f]{6}$/i.test(color)) throw new Error('图标颜色无效');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="${color.toLowerCase()}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${validateIconPaths(paths).map(d => `<path d="${d}"/>`).join('')}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function isGeneratedIconSource(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('data:image/svg+xml,') || value.length > 80_000) return false;
  try {
    const svg = decodeURIComponent(value.slice('data:image/svg+xml,'.length));
    const color = svg.match(/ stroke="(#[\da-f]{6})"/i)?.[1];
    const paths = [...svg.matchAll(/<path d="([^"]+)"\/>/g)].map(match => match[1]);
    return !!color && iconSource(paths, color) === value;
  } catch { return false; }
}

/** Explicit metadata also supports future imported templates with unusual names. */
export function iconSlots(effect: { id: string; controls: { key: string; label: string }[]; capability?: { iconSlots?: IconSlot[] } }): IconSlot[] {
  if (effect.capability?.iconSlots) return effect.capability.iconSlots.filter(slot => effect.controls.some(c => c.key === slot.key));
  const slots: IconSlot[] = effect.controls.filter(c => /src$/i.test(c.key) && (/icon/i.test(c.key) || /图标/.test(c.label))).map(c => {
    const row = c.key.match(/^row(\d+)IconSrc$/i), item = c.key.match(/^icon(\d+)Src$/i);
    const prefix = row ? 'row' + row[1] : c.key.replace(/IconSrc$/i, '');
    const keys = item ? ['title' + item[1], 'label' + item[1], 'platform' + item[1], 'english' + item[1]] : [prefix + 'Title', prefix + 'Subtitle', prefix + 'Label'];
    return { key: c.key, label: c.label, contentKeys: [...keys, 'title', 'chartTitle', 'label', 'text'], color: effect.id === 'full-chain' ? c.key === 'agentIconSrc' ? '#10313c' : '#111122' : undefined };
  });
  if (effect.id === 'full-chain' && effect.controls.some(c => c.key === 'platformIcons')) slots.push({ key: 'platformIcons', label: '平台图标', contentKeys: [], column: 1 });
  if (effect.id === 'market-evidence' && effect.controls.some(c => c.key === 'rows')) slots.push({ key: 'rows', label: '数据条目图标', contentKeys: [], column: 5 });
  return slots;
}
