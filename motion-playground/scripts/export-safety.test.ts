import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import ts from 'typescript';

// 执行真实源码，仅替换注册表、文件写入和子进程，避免测试启动实际编码任务。
test('工程解析和JSON往返保留不同开始时间的图层顺序', () => {
  const source = fs.readFileSync('src/overlay/types.ts', 'utf8').replace(/^import .*$/mg, '');
  const exports: { parseOverlay?: (raw: unknown) => { doc?: { cards: { id: string }[] }; error?: string } } = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, EFFECTS: [{ id: 'pin-board', defaults: {} }],
  });
  const doc = { version: 1, cards: [
    { id: 'later-bottom', kind: 'pin-board', start: 5, end: 10 },
    { id: 'earlier-top', kind: 'pin-board', start: 0, end: 10 },
  ] };
  assert.ok(exports.parseOverlay);
  for (const input of [doc, JSON.stringify(doc)]) {
    const parsed = exports.parseOverlay(input);
    assert.equal(parsed.error, undefined);
    assert.ok(parsed.doc);
    assert.deepEqual(Array.from(parsed.doc.cards, card => card.id), ['later-bottom', 'earlier-top']);
  }
});

function exportFixture() {
  const source = ts.createSourceFile('vite.config.ts', fs.readFileSync('vite.config.ts', 'utf8'), ts.ScriptTarget.Latest, true);
  const fn = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'overlayExport')!;
  const routes: Record<string, (req: EventEmitter, res: EventEmitter) => void> = {};
  const children: EventEmitter[] = [];
  const exports: { plugin?: { configureServer(server: unknown): void } } = {};
  vm.runInNewContext(ts.transpileModule(fn.getText(source) + ';exports.plugin=overlayExport();', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, path, os, process, setTimeout, clearTimeout,
    fs: { writeFileSync() {}, rmSync() {} },
    spawn: () => {
      const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
      children.push(child); return child;
    },
  });
  assert.ok(exports.plugin);
  exports.plugin.configureServer({ config: { root: process.cwd(), server: { port: 5177 } }, middlewares: {
    use: (route: string, handler: typeof routes[string]) => { routes[route] = handler; },
  } });
  const begin = () => {
    const req = Object.assign(new EventEmitter(), { method: 'POST' });
    const res = Object.assign(new EventEmitter(), { statusCode: 200, writableEnded: false, body: '', setHeader() {}, end(body: string) { this.body = body; this.writableEnded = true; } });
    routes['/api/export'](req, res);
    return { req, res, finish(body = JSON.stringify({ duration: 1, fps: 25, doc: { version: 1, duration: 1, cards: [] } })) {
      req.emit('data', body); req.emit('end');
    } };
  };
  return { begin, children, close: () => { for (const child of children) child.emit('close', 1); } };
}

test('两个请求体交错到达时只启动一个导出，完成后可开始下一项', t => {
  const f = exportFixture(); t.after(f.close);
  const first = f.begin(), second = f.begin();
  first.finish(); second.finish();
  assert.equal(f.children.length, 1);
  assert.equal(second.res.statusCode, 429);
  assert.equal(JSON.parse(second.res.body).ok, false);
  f.children[0].emit('close', 1);
  const next = f.begin(); next.finish();
  assert.equal(f.children.length, 2);
});

test('请求体校验失败不会锁住后续导出', t => {
  const f = exportFixture(); t.after(f.close);
  const bad = f.begin(); bad.finish('{invalid');
  assert.equal(bad.res.statusCode, 400);
  const valid = f.begin(); valid.finish();
  assert.equal(f.children.length, 1);
});
