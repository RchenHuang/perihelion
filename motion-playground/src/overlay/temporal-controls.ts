import type { Control } from '../effects/types.js';

/** 只含实际组件的控件定义，后端可用于补充旧目录快照。 */
export const ITEM_TIMES_CONTROL: Control = {
  key: 'itemTimesMs', label: '逐项出现时间 / 相对本段起点的毫秒，逗号分隔', type: 'text',
};

export const GLASS_CONTROLS: Control[] = [
  { key: 'glass', label: '玻璃底板', type: 'select', options: [
    { label: '无底板', value: 'none' }, { label: '深色玻璃', value: 'dark' }, { label: '浅色玻璃', value: 'light' },
  ] },
  { key: 'glassAlpha', label: '玻璃底透明度', type: 'range', min: 0, max: 1, step: 0.05 },
];

export const STEP_GLASS_CONTROLS: Control[] = [
  { key: 'glass', label: '条目玻璃底', type: 'select', options: [
    { label: '跟随主题（原样式）', value: 'theme' }, { label: '无底板', value: 'none' },
    { label: '深色玻璃', value: 'dark' }, { label: '浅色玻璃', value: 'light' },
  ] },
  { key: 'glassAlpha', label: '深／浅玻璃底透明度', type: 'range', min: 0, max: 1, step: 0.05 },
];

export const TEMPORAL_CONTROLS_BY_KIND: Record<string, Control[]> = {
  'step-timeline': [ITEM_TIMES_CONTROL, ...STEP_GLASS_CONTROLS],
  'blur-text': [ITEM_TIMES_CONTROL, ...GLASS_CONTROLS],
};
