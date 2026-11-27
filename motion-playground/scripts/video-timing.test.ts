import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

function execute(source: string, globals: Record<string, unknown> = {}) {
  const exports: Record<string, any> = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, ...globals });
  return exports;
}

function videoElement(exporting: boolean, props: Record<string, unknown>) {
  const { FxVideo } = execute(fs.readFileSync('src/effects/hud/MediaImg.tsx', 'utf8'), {
    window: { location: { search: exporting ? '?export=1' : '' } }, URLSearchParams,
    require: (id: string) => id === './imgRetry' ? { imgRetry() {} } : require(id),
  });
  return FxVideo({ src: '/fixture.mp4', ...props });
}

// Execute the actual seek callbacks without mounting the app or decoding media.
function callback(file: string, find: (node: ts.Node, source: ts.SourceFile) => ts.Expression | undefined) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  let expression: ts.Expression | undefined;
  function visit(node: ts.Node) {
    expression ??= find(node, source);
    if (!expression) ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(expression, `Missing timing callback in ${file}`);
  return `exports.run = ${expression.getText(source)};`;
}

const exportCallback = callback('src/ExportView.tsx', (node, source) =>
  ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
  node.left.getText(source).endsWith('.__seekVideos') ? node.right : undefined);
const previewCallback = callback('src/App.tsx', node =>
  ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
  node.name.text === 'alignCardVideos' ? node.initializer : undefined);

function exportAt(time: number, props: Record<string, unknown>, duration = 4, quantize = 0) {
  const element = videoElement(true, props);
  const attributes = new Map(Object.entries(element.props)
    .filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key, String(value)]));
  const image = {
    closest: () => quantize ? {getAttribute: () => String(quantize)} : null,
    dataset: { fxLoop: attributes.get('data-fx-loop') },
    getAttribute: (key: string) => attributes.get(key) ?? null,
    setAttribute: (key: string, value: string) => attributes.set(key, value),
  };
  const { run } = execute(exportCallback, {
    window: { __VID_FRAMES: { '/fixture.mp4': { dir: '/frames', fps: 10, count: duration * 10, dur: duration } } },
    document: { querySelectorAll: () => [image] },
  });
  run(time);
  return attributes.get('src');
}

test('人物底片按透明前景帧率取同一采样点，高帧率导出不抢跑',()=>{
 assert.equal(exportAt(.9,{tStart:0},4,24),'/frames/f_00009.jpg');
 assert.equal(exportAt(.9,{tStart:0},4),'/frames/f_00010.jpg');
});

test('非零片头偏移保留独立元数据，预览和导出共享原始时间轴起点', () => {
  for (const exporting of [false, true]) {
    const { type, props } = videoElement(exporting, { tStart: 10, clipStart: 2, rate: 2, loop: true });
    assert.equal(type, exporting ? 'img' : 'video');
    assert.equal(props['data-t-start'], 10);
    assert.equal(props['data-fx-clip'], 2);
    assert.equal(Number(props['data-fx-rate']), 2);
    assert.equal(props['data-fx-loop'], '1');
  }
});

test('偏移2秒的4秒素材仅循环剩余2秒，跨多个循环仍与预览一致', () => {
  const props = { tStart: 10, clipStart: 2, loop: true };
  for (const [time, expected] of [[9, 21], [10, 21], [11, 31], [13, 31], [14, 21], [15, 31]]) {
    assert.equal(exportAt(time, props), `/frames/f_${String(expected).padStart(5, '0')}.jpg`, `t=${time}`);
    const video = {
      duration: 4, currentTime: -100,
      dataset: { tStart: '10', fxClip: '2', fxRate: '1' },
      hasAttribute: (name: string) => name === 'data-fx-loop',
    };
    execute(previewCallback, { document: { querySelectorAll: () => [video] } }).run(time);
    assert.equal(Math.floor(video.currentTime * 10) + 1, expected);
  }
});

test('循环精确到末尾时取末帧，下一时刻才回到片头偏移', () => {
  assert.equal(exportAt(12, { tStart: 10, clipStart: 2, loop: true }), '/frames/f_00040.jpg');
  assert.equal(exportAt(12.5, { tStart: 10, clipStart: 2, loop: true }), '/frames/f_00026.jpg');
});

test('倍速只影响起点后的经过时间，保留片头偏移', () => {
  assert.equal(exportAt(11.5, { tStart: 10, clipStart: 2, rate: 2, loop: true }), '/frames/f_00031.jpg');
  assert.equal(exportAt(16, { tStart: 10, clipStart: 2, rate: 0.5, loop: true }), '/frames/f_00031.jpg');
});

test('非循环预览不设置HTML loop，导出超过素材长度停在末帧', () => {
  for (const loop of [undefined, false]) {
    const props = { tStart: 10, clipStart: 2, loop };
    const video = videoElement(false, props);
    assert.ok(!video.props.loop);
    assert.equal(video.props['data-fx-loop'], undefined);
    assert.equal(exportAt(13, props), '/frames/f_00040.jpg');
  }
});

test('旧卡片tStart=0继续按整条口播定位，普通零偏移循环保持有效', () => {
  assert.equal(exportAt(12, { tStart: 0 }, 30), '/frames/f_00121.jpg');
  assert.equal(exportAt(5.5, { tStart: 0, loop: true }), '/frames/f_00016.jpg');
  assert.equal(exportAt(1, { tStart: -1 }), '/frames/f_00021.jpg');
});

test('无效或负偏移/倍速不会产生NaN帧，超长偏移停在最后一帧', () => {
  for (const invalid of [NaN, Infinity, -1, 0]) {
    for (const exporting of [false, true]) {
      const video = videoElement(exporting, { tStart: NaN, clipStart: invalid, rate: invalid });
      assert.equal(video.props['data-t-start'], 0);
      assert.equal(video.props['data-fx-clip'], 0);
      assert.equal(Number(video.props['data-fx-rate'] ?? 1), 1);
    }
  }
  for (const clipStart of [4, 8]) {
    assert.equal(exportAt(13, { tStart: 10, clipStart, loop: true }), '/frames/f_00040.jpg');
  }
});
