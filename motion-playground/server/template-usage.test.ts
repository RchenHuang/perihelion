import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { register } from 'node:module';
import { terminal3DDef } from '../src/effects/hud/Terminal3D.js';
import { stepTimelineDef } from '../src/effects/hud/StepTimeline.js';
import { checklistDef } from '../src/effects/hud/Checklist.js';
import { pinBoardDef } from '../src/effects/hud/PinBoard.js';
import type { CatalogEntry } from '../src/overlay/editing-domain.mjs';
import { normalizePlan } from '../src/overlay/editing-domain.mjs';
import { MemoryService } from './memory-service.js';
import { PlannerService } from './planner-service.js';
import { enrichCatalog, semanticReviewPayload } from './workflow-review.js';
import { TEMPLATE_CAPABILITIES } from '../src/effects/template-usage.js';

// 导入真实注册表验证全部参数；CSS 由浏览器处理，Node 测试只跳过样式加载。
register('data:text/javascript,' + encodeURIComponent('export async function load(url,context,nextLoad){if(new URL(url).pathname.endsWith(".css"))return {format:"module",source:"export default {};",shortCircuit:true};if(/\\.(?:svg|png|jpe?g|webp)$/.test(new URL(url).pathname))return {format:"module",source:"export default "+JSON.stringify(new URL(url).pathname)+";",shortCircuit:true};return nextLoad(url,context);}'));
const { EFFECTS } = await import('../src/effects/registry.js');
const fullCatalog: CatalogEntry[] = EFFECTS.map(({ id, name, description, tags, defaults, controls, capability }) => ({ id, name, description, tags: tags ?? [], defaults: { ...defaults }, controls, capability: TEMPLATE_CAPABILITIES[id] ?? capability, group: '实际注册目录' }));

const catalog: CatalogEntry[] = [terminal3DDef, stepTimelineDef, checklistDef, pinBoardDef].map(({ id, name, description, tags, defaults, controls, capability }) => ({ id, name, description, tags: tags ?? [], defaults: { ...defaults }, controls, capability, group: '测试目录' }));

test('内置25项能力完整覆盖各模板，示例和时间字段都使用真实参数', () => {
  const authored = fullCatalog.filter(entry => entry.id in TEMPLATE_CAPABILITIES);
  assert.equal(authored.length, 25);
  assert.deepEqual(Object.keys(TEMPLATE_CAPABILITIES).sort(), authored.map(e => e.id).sort());
  for (const entry of authored) {
    const capability = entry.capability!;
    assert.ok(capability.visualFamily?.trim(), `${entry.id}: 缺少视觉家族`);
    assert.ok(capability.description.trim(), `${entry.id}: 缺少说明`);
    assert.ok(capability.usageExamples && capability.usageExamples.length >= 2 && capability.usageExamples.length <= 3, `${entry.id}: 应有 2–3 个用法`);
    assert.ok(capability.limits?.length, `${entry.id}: 缺少实际限制`);
    const keys = [
      ...capability.contentKeys, ...capability.timingKeys, ...(capability.numericKeys ?? []), ...(capability.itemTextKeys ?? []),
      ...(capability.phases ?? []).flatMap(phase => [phase.enabledBy, ...phase.contentKeys, ...phase.timingKeys]),
    ];
    for (const key of keys) assert.ok(entry.controls.some(c => c.key === key), `${entry.id}: 能力字段 ${key} 不存在`);
    for (const example of capability.usageExamples!) {
      assert.ok(example.label && example.sourceExample && example.expression);
      for (const [key, value] of Object.entries(example.parameterOverrides)) {
        const control = entry.controls.find(c => c.key === key);
        assert.ok(control, `${entry.id}/${example.label}: ${key} 不存在`);
        if (control.type === 'select') assert.ok(control.options.some(o => o.value === value), `${entry.id}: ${key} 选项不支持`);
        if (control.type === 'range') assert.ok(typeof value === 'number' && Number.isFinite(value) && value >= control.min && value <= control.max, `${entry.id}: ${key} 越界`);
        if (control.type === 'toggle') assert.equal(typeof value, 'boolean', `${entry.id}: ${key} 应为开关`);
        if (control.type === 'color') assert.match(String(value), /^#[\da-f]{3,8}$/i, `${entry.id}: ${key} 应为颜色`);
      }
      const plan = normalizePlan({ segments: [{ subtitleIndices: [0], kind: entry.id, params: example.parameterOverrides }] }, { id: 'all-usage', name: '实际用法', subtitles: [{ start: 0, end: 12, text: example.sourceExample }], duration: 12, fps: 30, notes: '', excludedIndices: [], revision: 1 }, fullCatalog);
      assert.equal(plan.segments[0].kind, entry.id);
    }
  }
});

test('新增导入模板保留自身能力；未声明能力的模板显式使用有说明的保守目录', () => {
  assert.equal(new Set(fullCatalog.map(entry => entry.id)).size, EFFECTS.length);
  for (const definition of EFFECTS.filter(entry => !(entry.id in TEMPLATE_CAPABILITIES))) {
    const entry = fullCatalog.find(entry => entry.id === definition.id)!;
    assert.deepEqual(entry.capability, definition.capability);
    const enriched = enrichCatalog([entry])[0];
    assert.ok(enriched.capability.description.trim(), definition.id);
    assert.ok(Array.isArray(enriched.capability.relations), definition.id);
    for (const key of [...enriched.capability.contentKeys, ...enriched.capability.timingKeys]) assert.ok(entry.controls.some(control => control.key === key), definition.id + ': ' + key);
    if (!definition.capability) {
      assert.deepEqual(enriched.capability.relations, []);
      assert.match(enriched.capability.description, /没有专门的结构约束/);
    }
  }
});

test('不同名字但相近画面的模板归为同一视觉家族，动态与状态能力不混淆', () => {
  const cap = TEMPLATE_CAPABILITIES;
  assert.equal(cap['step-timeline'].visualFamily, cap.checklist.visualFamily);
  assert.equal(cap.checklist.visualFamily, cap['pin-board'].visualFamily);
  assert.equal(cap['stat-proof'].visualFamily, cap.odometer.visualFamily);
  assert.equal(cap['rank-bars'].visualFamily, cap['market-evidence'].visualFamily);
  assert.equal(cap['versus-card'].visualFamily, cap['cost-drop'].visualFamily);
  assert.notEqual(cap['terminal-3d'].visualFamily, cap.checklist.visualFamily);
  assert.equal(cap['terminal-3d'].timingKeys.includes('itemTimesMs'), false);
  assert.equal(cap['step-timeline'].timingKeys.includes('itemTimesMs'), true);
  assert.equal(cap['blur-text'].timingKeys.includes('itemTimesMs'), true);
  assert.match(cap.checklist.limits!.join(' '), /不控制打勾时刻/);
  assert.match(cap['full-chain'].limits!.join(' '), /不能.*隐藏数字/);
  assert.match(cap['market-evidence'].limits!.join(' '), /没有阶段关闭开关/);
});

test('用法示例可由真实组件参数实现，不引入不存在的字段或越界选项', () => {
  for (const entry of catalog) {
    for (const example of entry.capability!.usageExamples!) {
      for (const [key, value] of Object.entries(example.parameterOverrides)) {
        const control = entry.controls.find(c => c.key === key);
        assert.ok(control, `${entry.id}: ${key} 不存在`);
        if (control.type === 'select') assert.ok(control.options.some(o => o.value === value));
        if (control.type === 'range') assert.ok(typeof value === 'number' && value >= control.min && value <= control.max);
      }
      const plan = normalizePlan({ segments: [{ subtitleIndices: [0], kind: entry.id, params: example.parameterOverrides }] }, { id: 'usage', name: '示例', subtitles: [{ start: 0, end: 12, text: example.sourceExample }], duration: 12, fps: 30, notes: '', excludedIndices: [], revision: 1 }, catalog);
      assert.equal(plan.segments[0].kind, entry.id);
    }
  }
});

test('旧目录快照在选卡和审片时读取同一份新能力说明，不修改用户文案或参数', () => {
  const legacy = fullCatalog.map(({ capability: _capability, ...entry }) => ({ ...entry, description: '旧说明' }));
  const planner = new PlannerService(null as unknown as MemoryService);
  const planning = planner.catalog(legacy);
  const doc = { version: 1 as const, duration: 12, subtitles: [{ start: 0, end: 12, text: 'TSX 是画面组件，CSS 控制样式，TS 保存参数定义。' }], cards: [{ id: 'files', kind: 'step-timeline', start: 0, end: 12, params: { title: '文件包', steps: 'TSX · 画面组件|CSS · 样式|TS · 参数定义', revealed: 3 } }] };
  const before = JSON.stringify(doc);
  const review = semanticReviewPayload(doc, legacy);
  for (const entry of planning) assert.deepEqual(review.catalog.find(e => e.id === entry.id)?.capability, entry.capability);
  assert.equal(JSON.stringify(doc), before);
  assert.equal('capability' in legacy[0], false);
  assert.ok(enrichCatalog(legacy).find(e => e.id === 'step-timeline')!.capability.relations.includes('enumeration'));
});

test('模型实际收到跨场景示例和限制，Terminal3D 能作为 AI 修改要求的合法选卡', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-template-usage-test-'));
  const memory = new MemoryService(process.cwd(), dir);
  t.after(() => { memory.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  let calls = 0;
  memory.models.json = async (prompt, payload) => {
    calls++;
    assert.match(prompt, /先比较不同的可行表达/);
    const input = payload as { project_id: string; current_catalog: (CatalogEntry & { writable_parameters: string[] })[] };
    assert.equal(input.current_catalog.length, 4);
    for (const entry of input.current_catalog) {
      assert.equal(entry.capability?.usageExamples?.length, 3);
      assert.ok(entry.capability?.limits?.length);
    }
    const terminal = input.current_catalog.find(e => e.id === 'terminal-3d')!;
    assert.equal(terminal.writable_parameters.includes('itemTimesMs'), false);
    const example = terminal.capability!.usageExamples![0];
    return { project_id: input.project_id, duration: 12, clarifications: [], segments: [{ segment_key: 'requirements', start: 0, end: 12, cue_ids: ['cue:0'], content_relation: 'enumeration', action: 'effect', reason: '把修改要求表现为输入示意', rule_ids: [], suggestions: [{ template_id: terminal.id, parameter_overrides: example.parameterOverrides, items: [] }] }] };
  };
  const plan = await new PlannerService(memory).create({ name: '修改要求', duration: 12, fps: 30, subtitles: [{ start: 0, end: 12, text: '告诉 AI：换成我的文案，标红改成紫色，再往右挪一点。' }], catalog });
  assert.equal(calls, 1);
  assert.equal(plan.segments[0].kind, 'terminal-3d');
  assert.equal(plan.segments[0].params.lines, '> 更换文案|> 标红改为紫色|> 向右移动一点');
});
