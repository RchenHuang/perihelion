import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installMotionEffect } from './motion-import.js';

function fixture(t: { after(fn: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-motion-install-'));
  const root = path.join(dir, 'host'), warehouseRoot = path.join(dir, 'warehouse'), effectDir = path.join(warehouseRoot, 'demo');
  fs.mkdirSync(root); fs.mkdirSync(path.join(effectDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(effectDir, 'preview'));
  fs.writeFileSync(path.join(effectDir, 'preview/frame.png'), 'actual fixture artifact');
  const manifest = { schema_version: 1, id: 'demo', name: '示例动效', status: 'complete', entry: 'src/Demo.tsx', export_name: 'DemoFrame', params: 'params.default.json', controls: 'controls.json', canvas: { width: 1920, height: 1080, transparent: true }, duration_seconds: 3, dependencies: { react: '19' }, assets: [] as string[], verification: 'verification.json' };
  const defaults = { title: '示例', offsetX: 0, offsetY: 0, scale: 1, accent: '#ff0000' };
  const controls = [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'offsetX', label: 'X', type: 'range', min: -960, max: 960, step: 1 },
    { key: 'offsetY', label: 'Y', type: 'range', min: -540, max: 540, step: 1 },
    { key: 'scale', label: '大小', type: 'range', min: .1, max: 3, step: .1 },
    { key: 'accent', label: '颜色', type: 'color' },
  ];
  const report = { status: 'passed', checks: [{ name: 'frame-preview', status: 'passed', evidence: 'preview/frame.png' }] };
  const write = (name: string, value: unknown) => fs.writeFileSync(path.join(effectDir, name), typeof value === 'string' ? value : JSON.stringify(value));
  write('manifest.json', manifest); write('params.default.json', defaults); write('controls.json', controls); write('verification.json', report);
  write('src/Demo.tsx', `import type {CSSProperties} from 'react';
export function DemoFrame({params,time}:{params:Record<string,unknown>;time:number}) {
 return <div style={{color:String(params.accent),transform:'scale('+Number(params.scale)+')'} as CSSProperties} data-time={time}>{String(params.title)}</div>;
}`);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { root, warehouseRoot, effectDir, manifest, defaults, controls, report, write, install: (extra = {}) => installMotionEffect({ root, warehouseRoot, effectDir, ...extra }) };
}

test('受控编译纯 Frame，生成时钟与单次缩放适配器，保留验证范围说明', async t => {
  const f = fixture(t);
  const result = await f.install();
  assert.match(result.id, /^studio-demo-[a-f0-9]{10}$/); assert.equal(result.name, '示例动效');
  assert.ok(fs.existsSync(path.join(result.directory, 'src/Demo.tsx')));
  const adapter = fs.readFileSync(path.join(result.directory, 'adapter.tsx'), 'utf8');
  assert.match(adapter, /useImportedTime\(params, playToken\)/);
  assert.match(adapter, /--hud-scale, 1\) \/ \$\{cardScale\}/);
  assert.match(adapter, /offsetX:0,offsetY:0/);
  assert.match(adapter, /selfPosition: true/);
  assert.ok(!adapter.includes(f.root));
  const report = JSON.parse(fs.readFileSync(path.join(result.directory, 'import-verification.json'), 'utf8'));
  assert.equal(report.host.visual_review, 'required'); assert.equal(report.host.alpha_video_export, 'not_run');
  await assert.rejects(f.install(), /已存在，禁止覆盖/);
});

test('素材导入与参数、静态 JSX 路径均可移植，不依赖开发机绝对路径', async t => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.effectDir, 'assets'));
  fs.writeFileSync(path.join(f.effectDir, 'assets/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  f.manifest.assets = ['assets/icon.svg']; f.write('manifest.json', f.manifest);
  f.write('params.default.json', { ...f.defaults, icon: 'assets/icon.svg' });
  f.write('src/Demo.tsx', `import icon from '../assets/icon.svg';
export function DemoFrame({time}:{params:Record<string,unknown>;time:number}) {return <div data-time={time}><img src={icon}/><img src="../assets/icon.svg"/></div>;}`);
  const result = await f.install();
  assert.ok(fs.existsSync(path.join(f.root, 'public/motion-imports', result.id, 'assets/icon.svg')));
  const source = fs.readFileSync(path.join(result.directory, 'src/Demo.tsx'), 'utf8');
  assert.ok(source.includes("import icon from '../assets/icon.svg'"));
  assert.ok(source.includes(`/motion-imports/${result.id}/assets/icon.svg`));
  const params = JSON.parse(fs.readFileSync(path.join(result.directory, 'params.default.json'), 'utf8'));
  assert.equal(params.icon, `/motion-imports/${result.id}/assets/icon.svg`);
});

test('仓库范围及 manifest 路径均拒绝越界', async t => {
  const f = fixture(t);
  await assert.rejects(installMotionEffect({ root: f.root, warehouseRoot: f.effectDir, effectDir: f.warehouseRoot }), /warehouseRoot 内/);
  f.manifest.entry = '../outside.tsx'; f.write('manifest.json', f.manifest);
  await assert.rejects(f.install(), /相对路径/);
});

test('目录及未使用文件的符号链接都会拒绝', async t => {
  const f = fixture(t);
  fs.symlinkSync(path.join(f.effectDir, 'preview/frame.png'), path.join(f.effectDir, 'linked.png'));
  await assert.rejects(f.install(), /符号链接/);
});

for (const [description, source, pattern] of [
  ['Node 内建模块', "import fs from 'node:fs'; export const DemoFrame=()=>null;", /禁止外部依赖/],
  ['未声明的第三方库', "import {motion} from 'framer-motion'; export const DemoFrame=()=>null;", /禁止外部依赖/],
  ['相对路径逃逸', "import x from '../../outside'; export const DemoFrame=()=>null;", /路径越界/],
  ['动态 import', "const lazy=()=>import('./other'); export const DemoFrame=()=>null;", /动态模块加载/],
  ['网络与系统能力', "export const DemoFrame=()=>{fetch('https://example.test');return null;};", /不允许的浏览器或系统能力/],
  ['开发机路径', "export const DemoFrame=()=> <img src='/Users/someone/icon.png'/>;", /开发机路径/],
  ['缺少导出', "export const OtherFrame=()=>null;", /类型检查失败/],
] as const) {
  test(`拒绝${description}，原 warehouse 产物仍保留`, async t => {
    const f = fixture(t); f.write('src/Demo.tsx', source);
    await assert.rejects(f.install(), pattern);
    assert.ok(fs.existsSync(path.join(f.effectDir, 'src/Demo.tsx')));
    const target = path.join(f.root, 'src/effects/studio');
    assert.ok(!fs.existsSync(target) || fs.readdirSync(target).length === 0);
  });
}

test('关键验证失败、证据缺失及未完成交付均不入库', async t => {
  const f = fixture(t);
  f.write('verification.json', { checks: [{ status: 'failed', critical: true }] });
  await assert.rejects(f.install(), /关键验证/);
  f.write('verification.json', { checks: [{ status: 'passed', evidence: 'preview/missing.png' }] });
  await assert.rejects(f.install(), /证据不存在/);
  f.manifest.status = 'needs_verification'; f.write('manifest.json', f.manifest);
  await assert.rejects(f.install(), /交付状态无效/);
});

test('取消与提交 guard 拒绝后不发布适配器、素材或锁文件', async t => {
  const f = fixture(t), controller = new AbortController(); controller.abort();
  await assert.rejects(f.install({ signal: controller.signal }), /已取消/);
  await assert.rejects(f.install({ commitGuard: () => { throw new Error('任务版本已变化'); } }), /版本已变化/);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'src/effects/studio')), []);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'public/motion-imports')), []);
});

test('不接受其他尺寸、外部依赖或与默认参数不一致的控件', async t => {
  const f = fixture(t);
  f.manifest.canvas.width = 1280; f.write('manifest.json', f.manifest);
  await assert.rejects(f.install(), /1920×1080/);
  f.manifest.canvas.width = 1920; f.write('manifest.json', { ...f.manifest, dependencies: { react: '19', gsap: '3' } });
  await assert.rejects(f.install(), /仅允许 React/);
  f.write('manifest.json', f.manifest); f.write('controls.json', [...f.controls, { key: 'missing', label: '缺少', type: 'text' }]);
  await assert.rejects(f.install(), /对应默认参数/);
});
