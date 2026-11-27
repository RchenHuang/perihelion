import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryService } from './memory-service.js';
import { IconService } from './icon-service.js';
import { iconSlots, iconSource, isGeneratedIconSource, validateIconPaths } from '../src/effects/icon-assets.js';
import type { CatalogEntry } from '../src/overlay/editing-domain.mjs';
import type { WorkflowDoc } from '../src/workflow/types.js';

const catalog: CatalogEntry[] = [{ id: 'features', name: '功能卡', description: '三项图标', group: '功能', tags: [], defaults: { title1: '', icon1Src: '', title2: '', icon2Src: '', accent: '#248bff', mediaSrc: '' }, controls: ['title1','title2','icon1Src','icon2Src','mediaSrc','accent'].map(key => ({ key, label: key, type: 'text' })) }];
const doc = (): WorkflowDoc => ({ version: 1, duration: 4, subtitles: [{ start: 0, end: 4, text: '识别植物，整理票据。' }], cards: [{ id: 'features-1', kind: 'features', start: 0, end: 4, params: { title1: '识别植物', title2: '整理票据', mediaSrc: '/my-photo.png', accent: '#248bff' } }] });
type Request = { id: string; label: string; source: string };
const reply = (input: unknown) => ({ icons: (input as { requests: Request[] }).requests.map((request, index) => ({ id: request.id, concept: request.label, paths: index % 2 ? ['M5 3H19V21H5ZM8 7H16M8 11H16M8 15H12'] : ['M4 20C4 8 12 3 20 4C20 12 16 19 4 20M4 20L15 9'] })) });
function fixture(t: { after(fn: () => void): void }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-icons-')), memory = new MemoryService(root);
  t.after(() => { memory.close(); fs.rmSync(root, { recursive: true, force: true }); });
  let calls = 0;
  memory.models.json = async (_system, input) => { calls++; return reply(input); };
  return { root, memory, service: new IconService(memory), calls: () => calls };
}

test('图标槽按真实字段识别，不把截图、人物、视频当成图标', () => {
  assert.deepEqual(iconSlots(catalog[0]).map(slot => slot.key), ['icon1Src', 'icon2Src']);
  assert.equal(iconSlots({ ...catalog[0], capability: { relations: [], description: '', contentKeys: [], timingKeys: [], iconSlots: [{ key: 'mediaSrc', label: '自定义图标', contentKeys: ['title1'] }] } })[0].key, 'mediaSrc');
});

test('根据各项语义绘制并回填，原稿、时间、媒体与布局保持不变，SVG随JSON携带', async t => {
  const f = fixture(t), before = doc(), result = await f.service.fill(before, catalog);
  assert.equal(f.calls(), 1);
  assert.equal(result.cards[0].params.mediaSrc, '/my-photo.png');
  assert.equal(result.cards[0].params.title1, '识别植物');
  assert.deepEqual(result.subtitles, before.subtitles);
  assert.equal(result.cards[0].start, before.cards[0].start);
  assert.equal(result.cards[0].end, before.cards[0].end);
  const first = result.cards[0].params.icon1Src, second = result.cards[0].params.icon2Src;
  assert.ok(isGeneratedIconSource(first)); assert.ok(isGeneratedIconSource(second)); assert.notEqual(first, second);
  assert.equal(result.iconGeneration?.generated, 2);
  assert.equal(result.cards[0].source?.iconBindings?.icon1Src.concept, '识别植物');
  assert.equal(before.cards[0].params.icon1Src, undefined);
  assert.ok(isGeneratedIconSource(JSON.parse(JSON.stringify(result)).cards[0].params.icon1Src));
});

test('同一概念跨卡去重，跨重启复用缓存；换颜色复用几何，换口播重新绘制', async t => {
  const f = fixture(t), input = doc();
  input.cards.push({ ...structuredClone(input.cards[0]), id: 'features-2' });
  const first = await f.service.fill(input, catalog);
  assert.equal(f.calls(), 1); assert.equal(first.iconGeneration?.generated, 2); assert.equal(first.iconGeneration?.reused, 2);
  const service = new IconService(f.memory), repeated = await service.fill(first, catalog);
  assert.equal(f.calls(), 1); assert.equal(repeated.iconGeneration?.reused, 4);
  repeated.cards[0].params.accent = '#ff0000';
  const recolored = await service.fill(repeated, catalog);
  assert.equal(f.calls(), 1); assert.match(decodeURIComponent(String(recolored.cards[0].params.icon1Src)), /stroke="#ff0000"/);
  recolored.subtitles![0].text = '分析天气，整理票据。'; recolored.cards[0].params.title1 = '分析天气';
  await service.fill(recolored, catalog);
  assert.equal(f.calls(), 2);
});

test('手工指定的图标保持原样，重新提案也保留上一版的手工替换', async t => {
  const f = fixture(t), input = doc();
  input.cards[0].params.icon1Src = '/my-leaf.svg';
  const first = await f.service.fill(input, catalog);
  assert.equal(first.cards[0].params.icon1Src, '/my-leaf.svg');
  assert.equal(first.iconGeneration?.preserved, 1);
  first.cards[0].params.icon2Src = '/manual-receipt.png';
  const next = await f.service.fill(doc(), catalog, {}, first);
  assert.equal(next.cards[0].params.icon1Src, '/my-leaf.svg'); assert.equal(next.cards[0].params.icon2Src, '/manual-receipt.png');
  assert.equal(f.calls(), 1); assert.equal(next.iconGeneration?.preserved, 2);
});

test('重新提案省略生成来源时仍识别旧自动图标，口播变化后可以自动替换', async t => {
  const f = fixture(t), previous = await f.service.fill(doc(), catalog), next = structuredClone(previous);
  delete next.cards[0].source;
  next.subtitles![0].text = '识别花朵，整理票据。'; next.cards[0].params.title1 = '识别花朵';
  const result = await f.service.fill(next, catalog, {}, previous);
  assert.equal(f.calls(), 2); assert.equal(result.iconGeneration?.preserved, 0);
  assert.equal(result.cards[0].source?.iconBindings?.icon1Src.concept, '识别花朵');
});

test('无效图标只修复一次，成功项保留，失败项保留默认图标并提示', async t => {
  const f = fixture(t); let calls = 0;
  f.memory.models.json = async (_system, input) => {
    calls++;
    return { icons: (input as { requests: Request[] }).requests.map(request => ({ id: request.id, concept: request.label, paths: request.label === '识别植物' ? ['M2 2L22 22'] : ['<script>alert(1)</script>'] })) };
  };
  const input = doc(); input.cards[0].params.icon2Src = '';
  const result = await f.service.fill(input, catalog);
  assert.equal(calls, 2); assert.ok(isGeneratedIconSource(result.cards[0].params.icon1Src));
  assert.equal(result.cards[0].params.icon2Src, ''); assert.equal(result.iconGeneration?.warnings.length, 1);
  assert.match(result.iconGeneration!.warnings[0], /保留原图标/);
});

test('模型服务不可用时保留原图标，其他选型内容可继续交付', async t => {
  const f = fixture(t); f.memory.models.json = async () => { throw new Error('没有模型配置'); };
  const result = await f.service.fill(doc(), catalog);
  assert.equal(result.iconGeneration?.warnings.length, 2);
  assert.equal(result.cards[0].params.title1, '识别植物');
});

test('取消后拒收迟到结果，也不将其写进图标缓存', async t => {
  const f = fixture(t), controller = new AbortController();
  let resolve!: (value: Record<string, unknown>) => void, input!: unknown;
  f.memory.models.json = async (_system, value) => { input = value; return new Promise(done => { resolve = done; }); };
  const pending = f.service.fill(doc(), catalog, { signal: controller.signal });
  await new Promise(done => setTimeout(done, 0));
  controller.abort(); resolve(reply(input));
  await assert.rejects(pending, /abort/i);
  assert.equal(fs.existsSync(path.join(f.memory.store.dir, 'generated-icons')), false);
});

test('留空、无图标模板与缺少口播不会调用模型，媒体模式只在实际显示图标时生成', async t => {
  const f = fixture(t), blank = doc(); blank.excludedRanges = [{ start: 0, end: 4, text: '' }];
  await f.service.fill(blank, catalog); assert.equal(f.calls(), 0);
  const noSource = doc(); noSource.subtitles = [];
  assert.equal((await f.service.fill(noSource, catalog)).iconGeneration?.warnings.length, 2); assert.equal(f.calls(), 0);
  const media = { ...catalog[0], id: 'media-showcase', defaults: { ...catalog[0].defaults, mode: 'platforms' } }, input = doc(); input.cards[0].kind = media.id;
  input.cards[0].params.mode = 'highlight'; await f.service.fill(input, [media]); assert.equal(f.calls(), 0);
  input.cards[0].params.mode = 'platforms'; await f.service.fill(input, [media]); assert.equal(f.calls(), 1);
});

test('结构化条目只替换图标列，保留名称、数值与其他列', async t => {
  const f = fixture(t), input = doc(); input.cards[0].kind = 'market-evidence'; input.cards[0].params = { rows: '成本|10|0|元|#ff0000||十元\n延迟|20|0|秒|#00ff00||二十秒' };
  const effect: CatalogEntry = { id: 'market-evidence', name: '数据', description: '', group: '', tags: [], defaults: { rows: '' }, controls: [{ key: 'rows', label: '条目', type: 'textarea' }] };
  const result = await f.service.fill(input, [effect]);
  const rows = String(result.cards[0].params.rows).split('\n').map(row => row.split('|'));
  assert.deepEqual(rows[0].slice(0, 5), ['成本','10','0','元','#ff0000']); assert.equal(rows[0][6], '十元');
  assert.ok(isGeneratedIconSource(rows[0][5])); assert.ok(isGeneratedIconSource(rows[1][5]));
});

test('SVG只接受自有外壳与有效路径，拒绝脚本、外链、畸形路径及无限坐标', () => {
  assert.ok(isGeneratedIconSource(iconSource(['M2 2L22 22'])));
  for (const input of [['M2 2L'], ['M2 2'], ['M2 2L1e99 5'], ['M2 2<script/>'], ['M2 2A2 2 0 9 0 5 5']]) assert.throws(() => validateIconPaths(input));
  assert.equal(isGeneratedIconSource('data:image/svg+xml,' + encodeURIComponent('<svg onload="alert(1)"/>')), false);
  assert.equal(isGeneratedIconSource('https://example.com/icon.svg'), false);
});
