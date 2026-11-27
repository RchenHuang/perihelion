import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Load the actual native adapters, shared helper and frames; skip only CSS loading.
register('data:text/javascript,' + encodeURIComponent(`
export async function load(url, context, nextLoad) {
  if (new URL(url).pathname.endsWith('.css')) return { format: 'module', source: 'export default {};', shortCircuit: true };
  return nextLoad(url, context);
}`));
const previousReact = Reflect.get(globalThis, 'React');
Reflect.set(globalThis, 'React', React);
test.after(() => {
  if (previousReact === undefined) Reflect.deleteProperty(globalThis, 'React');
  else Reflect.set(globalThis, 'React', previousReact);
});

const { semanticFeatureStackDef, focusAgendaDef, storageContrastDef, keywordImpactDef, guidedSetupStepsDef, insightPackEffects } =
  await import('../src/effects/imported/insight-pack/index.js');
type Definition = typeof semanticFeatureStackDef;
type Attributes = Record<string, string>;

function render(def: Definition, params: Record<string, unknown> = {}, localTime = 30) {
  return renderToStaticMarkup(React.createElement(def.Component, {
    params: { ...def.defaults, ...params, __start: 10, __t: 10 + localTime }, playToken: 0,
  }));
}
function attributes(tag: string): Attributes {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
}
function tags(markup: string, tag: string): Attributes[] {
  return [...markup.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))].map(match => attributes(match[0]));
}
function group(markup: string, attribute: string, value: string | number) {
  const opening = [...markup.matchAll(/<g\b[^>]*>/g)].find(match => attributes(match[0])[attribute] === String(value));
  assert.ok(opening, `Missing ${attribute}=${value}`);
  const ancestors: Attributes[] = [];
  for (const match of markup.slice(0, opening.index).matchAll(/<\/?g\b[^>]*>/g)) {
    if (match[0].startsWith('</')) ancestors.pop();
    else ancestors.push(attributes(match[0]));
  }
  const boundaries = /<\/?g\b[^>]*>/g;
  boundaries.lastIndex = opening.index;
  let depth = 0, match: RegExpExecArray | null;
  while ((match = boundaries.exec(markup))) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (!depth) return { markup: markup.slice(opening.index, boundaries.lastIndex), attrs: attributes(opening[0]), ancestors };
  }
  throw new Error('Unclosed SVG group');
}
function icon(markup: string, row: number) {
  const svg = group(markup, 'data-sfs-icon', row).markup;
  return { name: tags(svg, 'svg')[0]['aria-label'], paths: tags(svg, 'path').map(path => path.d), images: tags(svg, 'image') };
}

for (const row of [1, 2, 3]) test(`条列第${row}条auto按当前标题切换猫、音乐、相机，实际线条也随之改变`, () => {
  const paths = new Set<string>();
  for (const [title, expected] of [['相册搜猫', 'cat'], ['听歌识曲', 'waveform'], ['拍照搜题', 'camera']]) {
    const markup = render(semanticFeatureStackDef, { [`title${row}`]: title, [`english${row}`]: '', [`icon${row}`]: 'auto' });
    const actual = icon(markup, row - 1);
    assert.equal(actual.name, expected);
    assert.equal(actual.paths.length, 1);
    assert.ok(actual.paths[0].length > 10, '应绘制实际内置图形');
    paths.add(actual.paths[0]);
    assert.equal(actual.images.length, 0);
    assert.ok(group(markup, 'data-sfs-card', row - 1).markup.includes(title), '更新标题必须进入实际卡片');
  }
  assert.equal(paths.size, 3, '只改图标标签而不改路径不能通过');
});

test('显式图标覆盖auto，真实上传图片优先；清空图片只恢复该行内置图标', () => {
  for (const row of [1, 2, 3]) {
    const params = { [`title${row}`]: '相册搜猫', [`english${row}`]: '', [`icon${row}`]: 'camera' };
    const base = render(semanticFeatureStackDef, params);
    assert.equal(icon(base, row - 1).name, 'camera');
    const automatic = render(semanticFeatureStackDef, { ...params, [`icon${row}`]: 'auto' });
    assert.equal(icon(automatic, row - 1).name, 'cat');
    assert.notDeepEqual(icon(base, row - 1).paths, icon(automatic, row - 1).paths);
    const src = `/test/semantic-${row}.png`;
    for (const explicit of ['auto', 'camera']) {
      const uploaded = render(semanticFeatureStackDef, { ...params, [`icon${row}`]: explicit, [`icon${row}Src`]: src });
      const actual = icon(uploaded, row - 1);
      assert.equal(actual.name, '自选图标');
      assert.deepEqual(actual.images.map(image => image.href), [src]);
      assert.equal(actual.paths.length, 0, '自选图片替代内置路径');
      const cleared = render(semanticFeatureStackDef, { ...params, [`icon${row}`]: explicit, [`icon${row}Src`]: '' });
      assert.equal(cleared, explicit === 'auto' ? automatic : base, '清除上传图片恢复实际auto/显式选择');
      for (const other of [0, 1, 2].filter(index => index !== row - 1)) {
        assert.equal(group(uploaded, 'data-sfs-card', other).markup, group(base, 'data-sfs-card', other).markup);
      }
    }
  }
});

const focusParams = {
  item1At: 0, item2At: 0, item3At: 0, enterDuration: .1, focusAt: .5,
  focusTransition: .2, focusSchedule: '', focusDip: false, inactiveOpacity: .35,
};
function assertFocus(markup: string, selected: number) {
  assert.equal(tags(markup, 'svg')[0]['data-focus-target'], String(selected));
  for (const row of [1, 2, 3]) {
    const current = group(markup, 'data-agenda-row', row);
    const focused = selected === row, inactive = selected !== 0 && !focused;
    assert.equal(Number(current.attrs['data-reveal']), 1);
    assert.equal(Number(current.attrs['data-focus']), Number(focused));
    assert.equal(Number(current.attrs['data-inactive']), Number(inactive));
    assert.equal(Number(current.attrs.opacity), inactive ? .35 : 1, `第${row}项实际透明度`);
    assert.equal(Number(tags(current.markup, 'rect')[1].opacity), Number(focused), '焦点边框必须实际显隐');
    assert.equal(Number(tags(current.markup, 'text')[1]['font-weight']), focused ? 800 : 700, '标题字重实际变化');
  }
  const heading = group(markup, 'class', 'ofa-heading');
  assert.equal(Number(heading.attrs.opacity), selected === 0 ? 1 : 0);
}

test('目录focusIndex=0/1/2/3实际控制选中边框、其他项变暗和眉题显隐', () => {
  for (const focusIndex of [0, 1, 2, 3]) {
    assertFocus(render(focusAgendaDef, { ...focusParams, focusIndex }, 1), focusIndex);
  }
});

test('目录按schedule依次聚焦1→3→2→不选中，跳回先前时间仍得到相同画面', () => {
  const params = { ...focusParams, focusIndex: 3, focusSchedule: '3|0\n1|1\n2|3\n2.5|2' };
  for (const [time, selected] of [[.6, 0], [1.3, 1], [2.3, 3], [2.8, 2], [3.3, 0]]) {
    const expected = render(focusAgendaDef, params, time);
    assertFocus(expected, selected);
    render(focusAgendaDef, params, 30); render(focusAgendaDef, params, 0);
    assert.equal(render(focusAgendaDef, params, time), expected);
  }
  const transition = render(focusAgendaDef, params, 1.05);
  const selected = group(transition, 'data-agenda-row', 1), other = group(transition, 'data-agenda-row', 2);
  assert.ok(Number(selected.attrs['data-focus']) > 0 && Number(selected.attrs['data-focus']) < 1);
  assert.ok(Number(other.attrs.opacity) > .35 && Number(other.attrs.opacity) < 1, '切换过程中逐渐变暗');
});

const comparisonParams = {
  leftTitle: '左列', rightTitle: '右列', leftRows: '甲|左一\n乙|左二\n丙|左三', rightRows: '甲|右一\n乙|右二\n丙|右三',
  leftAt: .2, rightAt: .4, leftTimes: '1,3,5', rightTimes: '2,4,6', enterDuration: .25,
};
function visibleRows(markup: string) {
  return tags(markup, 'g').filter(row => row['data-comparison-row'] && Number(row.opacity) > 0)
    .map(row => row['data-comparison-row']).sort();
}
function translateY(attrs: Attributes) {
  const match = /translate\(([-+\d.eE]+)[ ,]+([-+\d.eE]+)\)/.exec(attrs.transform ?? '');
  return match ? Number(match[2]) : 0;
}

test('双列按各自时间逐条出现，未到时的条目保持透明，入场期间实际上移', () => {
  for (const [time, expected] of [
    [.9, []], [1.3, ['left-0']], [2.3, ['left-0', 'right-0']],
    [3.3, ['left-0', 'left-1', 'right-0']], [4.3, ['left-0', 'left-1', 'right-0', 'right-1']],
    [5.3, ['left-0', 'left-1', 'left-2', 'right-0', 'right-1']],
    [6.3, ['left-0', 'left-1', 'left-2', 'right-0', 'right-1', 'right-2']],
  ] as [number, string[]][]) {
    assert.deepEqual(visibleRows(render(storageContrastDef, comparisonParams, time)), expected, `局部${time}秒`);
  }
  const entering = group(render(storageContrastDef, comparisonParams, 1.05), 'data-comparison-row', 'left-0');
  const settled = group(render(storageContrastDef, comparisonParams, 1.3), 'data-comparison-row', 'left-0');
  assert.ok(Number(entering.attrs.opacity) > 0 && Number(entering.attrs.opacity) < 1);
  assert.ok(translateY(entering.attrs) > translateY(settled.attrs), '入场不是只切换透明度');
});

test('双列完成后对应条目与文字基线对齐，倒退定位确定且第30秒继续hold', () => {
  const markup = render(storageContrastDef, comparisonParams, 7);
  for (const row of [0, 1, 2]) {
    const left = group(markup, 'data-comparison-row', `left-${row}`);
    const right = group(markup, 'data-comparison-row', `right-${row}`);
    const baseline = (current: ReturnType<typeof group>) => current.ancestors.reduce((sum, parent) => sum + translateY(parent), 0) +
      translateY(current.attrs) + Number(tags(current.markup, 'svg')[1].y) + Number(tags(current.markup, 'text')[1].y);
    assert.equal(baseline(left), baseline(right), `第${row + 1}行实际全局文字基线`);
    assert.equal(Number(left.attrs.opacity), 1); assert.equal(Number(right.attrs.opacity), 1);
  }
  const before = render(storageContrastDef, comparisonParams, 2.1);
  render(storageContrastDef, comparisonParams, 30); render(storageContrastDef, comparisonParams, 0);
  assert.equal(render(storageContrastDef, comparisonParams, 2.1), before);
  assert.equal(render(storageContrastDef, comparisonParams, 30), markup);
});

test('五卡native声明的全部媒体控件分别进入真实预加载img与帧内SVG image，清除后同步移除', () => {
  assert.deepEqual(insightPackEffects.map(def => def.id), [semanticFeatureStackDef.id, keywordImpactDef.id, focusAgendaDef.id, storageContrastDef.id, guidedSetupStepsDef.id]);
  let testedMedia = 0;
  for (const def of insightPackEffects) {
    const media = def.controls.filter(control => control.type === 'media');
    const sources = Object.fromEntries(media.map(control => [control.key, `/test/${def.id}-${control.key}.png`]));
    const expected = Object.values(sources).sort();
    function assertSources(markup: string, remaining: string[]) {
      assert.deepEqual(tags(markup, 'img').filter(image => image['data-motion-image'] !== undefined).map(image => image.src).sort(), remaining);
      assert.deepEqual(tags(markup, 'image').map(image => image.href).sort(), remaining, '预加载不能代替传入实际Frame');
    }
    assertSources(render(def, sources), expected);
    for (const control of media) {
      assertSources(render(def, { ...sources, [control.key]: '' }), expected.filter(src => src !== sources[control.key]));
      testedMedia++;
    }
  }
  assert.equal(testedMedia, 11, '条列、目录、步骤各三个图标和两个对照图标均覆盖');
});

test('五个native效果在各自默认时序完成后均保持到30秒，不被建议duration卸载', () => {
  for (const def of insightPackEffects) {
    assert.equal(render(def, {}, 30), render(def, {}, Number(def.defaults.duration) + 1), def.id);
  }
});

const setupParams = {
  headerAt: .5, item1At: 1, item2At: 2, item3At: 3, enterDuration: .3,
  line1At: 1.5, line2At: 3.5, lineDuration: 1, lineLength: 100,
  title1: '第一步', title2: '第二步', title3: '第三步',
};
function setupSteps(markup: string) {
  return tags(markup, 'g').filter(tag => tag['data-gss-step']).map(tag => tag['data-gss-step']);
}

test('步骤卡眉题与三步按独立时刻出现，修改某一步时刻不会强制改变其他步骤', () => {
  for (const [time, expected] of [[.9, []], [1.1, ['1']], [2.1, ['1', '2']], [3.1, ['1', '2', '3']]] as [number, string[]][]) {
    const markup = render(guidedSetupStepsDef, setupParams, time);
    assert.deepEqual(setupSteps(markup), expected);
    for (const index of expected) assert.ok(group(markup, 'data-gss-step', index).markup.includes(`第${['一', '二', '三'][Number(index) - 1]}步`));
  }
  const early = group(render(guidedSetupStepsDef, setupParams, 1.1), 'data-gss-step', 1);
  const settled = group(render(guidedSetupStepsDef, setupParams, 1.4), 'data-gss-step', 1);
  assert.ok(Number(early.attrs.opacity) > 0 && Number(early.attrs.opacity) < 1);
  assert.ok(translateY(early.attrs) > translateY(settled.attrs), '步骤入场实际向上移动');
  const reordered = { ...setupParams, item1At: 4, item2At: 1, item3At: 2 };
  assert.deepEqual(setupSteps(render(guidedSetupStepsDef, reordered, 1.4)), ['2']);
  assert.deepEqual(setupSteps(render(guidedSetupStepsDef, reordered, 2.4)), ['2', '3']);
  const heading = (time: number) => group(render(guidedSetupStepsDef, setupParams, time), 'data-gss-header', 'true');
  assert.equal(Number(heading(.4).attrs.opacity), 0);
  assert.ok(Number(heading(.6).attrs.opacity) > 0 && Number(heading(.6).attrs.opacity) < 1);
  assert.equal(Number(heading(.9).attrs.opacity), 1);
});

test('两条步骤竖线未到时不绘制，之后各自沿竖直方向伸长，关闭后全部隐藏', () => {
  const lines = (time: number) => tags(render(guidedSetupStepsDef, setupParams, time), 'line');
  assert.equal(lines(1.49).length, 0);
  const firstEarly = lines(1.7), firstLater = lines(1.9), firstDone = lines(2.6);
  for (const current of [firstEarly, firstLater, firstDone]) {
    assert.deepEqual(current.map(line => line['data-gss-progress']), ['1']);
    assert.equal(current[0].x1, current[0].x2, '画出真实竖线');
    assert.ok(Number(current[0].y2) > Number(current[0].y1));
  }
  assert.equal(firstEarly[0].y1, firstLater[0].y1, '起点保持固定');
  assert.ok(Number(firstEarly[0].y2) < Number(firstLater[0].y2));
  assert.ok(Number(firstLater[0].y2) < Number(firstDone[0].y2));
  assert.deepEqual(lines(3.49).map(line => line['data-gss-progress']), ['1']);
  const secondEarly = lines(3.7), secondLater = lines(3.9);
  assert.deepEqual(secondEarly.map(line => line['data-gss-progress']), ['1', '2']);
  assert.ok(Number(secondEarly[1].y2) < Number(secondLater[1].y2));
  assert.equal(tags(render(guidedSetupStepsDef, { ...setupParams, showLines: false }, 6), 'line').length, 0);
});

test('步骤卡三个真实图标槽遵守auto/显式/上传优先，清除与倒退重放恢复相同结果', () => {
  for (const row of [1, 2, 3]) {
    const params = { ...setupParams, [`title${row}`]: '搜索小猫', [`english${row}`]: '', [`icon${row}`]: 'auto' };
    const currentIcon = (markup: string) => {
      const step = group(markup, 'data-gss-step', row).markup;
      return { svg: tags(step, 'svg')[0], paths: tags(step, 'path'), images: tags(step, 'image') };
    };
    assert.equal(currentIcon(render(guidedSetupStepsDef, params, 6)).svg['aria-label'], 'cat');
    const explicit = { ...params, [`icon${row}`]: 'code' };
    const baseline = render(guidedSetupStepsDef, explicit, 6);
    assert.equal(currentIcon(baseline).svg['aria-label'], 'code');
    const src = `/test/setup-step-${row}.png`;
    const uploaded = render(guidedSetupStepsDef, { ...explicit, [`icon${row}Src`]: src }, 6);
    assert.equal(currentIcon(uploaded).svg['aria-label'], '自选图标');
    assert.deepEqual(currentIcon(uploaded).images.map(image => image.href), [src]);
    assert.equal(currentIcon(uploaded).paths.length, 0);
    assert.equal(render(guidedSetupStepsDef, { ...explicit, [`icon${row}Src`]: '' }, 6), baseline);
    const atEntry = render(guidedSetupStepsDef, explicit, 2.2);
    render(guidedSetupStepsDef, explicit, 30); render(guidedSetupStepsDef, explicit, 0);
    assert.equal(render(guidedSetupStepsDef, explicit, 2.2), atEntry);
    assert.equal(render(guidedSetupStepsDef, explicit, 30), baseline);
  }
});
