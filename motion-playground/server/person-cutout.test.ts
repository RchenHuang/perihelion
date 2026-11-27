import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
import {PersonCutoutService, personCutoutPlugin, resolveCutoutSource, validateCutoutInput} from './person-cutout.js';
import type {PersonCutoutRun, PersonCutoutJob} from './person-cutout.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOQW3DnPwAFFAKaoinWwgAAAABJRU5ErkJggg==', 'base64');
const pause = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'person-cutout-test-'));
  await fs.mkdir(path.join(root, 'public', 'demo'), {recursive: true});
  await fs.writeFile(path.join(root, 'public', 'demo', 'person.png'), png);
  return root;
}
async function writeFrames(options: PersonCutoutRun) {
  await fs.writeFile(path.join(options.output, 'frame_000000.png'), png);
  await fs.writeFile(path.join(options.output, 'manifest.json'), JSON.stringify({version: 1, fps: options.fps, count: 1, duration: options.duration, width: 1, height: 1, frames: ['frame_000000.png'], sourceSrc: '', sourceStart: 0, requestedDuration: options.duration, mediaType: 'image', detectedFrames: 1, coverageMin: .5, coverageMax: .5}));
}
async function settled(service: PersonCutoutService, id: string): Promise<PersonCutoutJob> {
  for (let i = 0; i < 200; i++) {const job = service.get(id)!; if (job.status !== 'processing') return job; await pause();}
  throw new Error('Test job did not settle');
}

test('参数范围明确，不接受远端素材、任意绝对文件或过量帧请求', () => {
  assert.deepEqual(validateCutoutInput({src: '/demo/a.mp4'}), {src: '/demo/a.mp4', start: 0, duration: 5, fps: 12, maxWidth: 960});
  assert.equal(validateCutoutInput({src: '/demo/a.mp4', fps: 60}).fps, 60);
  for (const raw of [{src: 'https://example.com/a.mp4'}, {src: '/etc/passwd'}, {src: '/demo/a.mp4', fps: 61}, {src: '/demo/a.mp4', duration: 121}, {src: '/demo/a.mp4', start: -1}, {src: '/demo/a.mp4', maxWidth: 0}, {src: '/demo/a.mp4', fps: '12'}]) assert.throws(() => validateCutoutInput(raw));
});

test('真实路径检查拒绝遍历、双重路径技巧、符号链接逃逸及非媒体文件', async t => {
  const root = await fixture(); t.after(() => fs.rm(root, {recursive: true, force: true}));
  const outside = path.join(root, 'private.png'); await fs.writeFile(outside, png);
  await fs.symlink(outside, path.join(root, 'public', 'demo', 'escape.png'));
  for (const src of ['/demo/../private.png', '/demo/%2e%2e/private.png', '/demo/sub%2f..%2f..%2fprivate.png', '/demo/escape.png', '/demo/person.png%00', '/demo/person%5c.png', '/demo/file.swift']) await assert.rejects(resolveCutoutSource(root, src));
  assert.equal(await resolveCutoutSource(root, '/demo/person.png?v=123'), await fs.realpath(path.join(root, 'public', 'demo', 'person.png')));
  await fs.writeFile(path.join(root, 'public', 'demo', 'literal%20.png'), png);
  assert.equal(await resolveCutoutSource(root, '/demo/literal%2520.png'), await fs.realpath(path.join(root, 'public', 'demo', 'literal%20.png')));
});

test('完成前不提供manifest；只在真实透明帧齐全后成功，结果带素材一致性信息并缓存', async t => {
  const root = await fixture(); t.after(() => fs.rm(root, {recursive: true, force: true}));
  let calls = 0;
  const service = new PersonCutoutService(root, {runner: async options => {calls++; options.onProgress(1, 2); await pause(20); await writeFrames(options);}});
  const input = {src: '/demo/person.png?v=1', start: 1.2, duration: 3.4, fps: 12, maxWidth: 960};
  const [a, b] = await Promise.all([service.start(input), service.start(input)]);
  assert.equal(a.jobId, b.jobId); assert.equal(a.status, 'processing'); assert.equal(a.manifestSrc, undefined);
  const complete = await settled(service, a.jobId);
  assert.equal(complete.status, 'complete'); assert.equal(complete.progress, 1); assert.ok(complete.manifestSrc); assert.equal(calls, 1);
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'public', complete.manifestSrc!), 'utf8'));
  assert.equal(manifest.sourceSrc, input.src); assert.equal(manifest.sourceStart, 1.2); assert.equal(manifest.requestedDuration, 3.4); assert.equal(manifest.requestedMaxWidth, 960);
  assert.match(manifest.frames[0], new RegExp(`^/person-cutouts/${a.jobId}/frame_000000.png$`));
  assert.equal((await service.start(input)).status, 'complete'); assert.equal(calls, 1);
  const reopened = new PersonCutoutService(root, {runner: async () => {throw new Error('must not reprocess cache');}});
  assert.equal((await reopened.start(input)).status, 'complete');
  await fs.rm(path.join(root, 'public', manifest.frames[0]));
  const regenerated = await service.start(input);
  assert.equal(regenerated.status, 'processing');
  assert.equal((await settled(service, regenerated.jobId)).status, 'complete');
  assert.equal(calls, 2, 'a cached success must not survive missing transparent frames');
});

test('取消传到原生任务，失败和缺帧都不会假报成功', async t => {
  const root = await fixture(); t.after(() => fs.rm(root, {recursive: true, force: true}));
  let aborted = false;
  const service = new PersonCutoutService(root, {runner: options => new Promise((_, reject) => options.signal.addEventListener('abort', () => {aborted = true; reject(new Error('cancelled'));}, {once: true}))});
  const active = await service.start({src: '/demo/person.png'});
  assert.equal(service.cancel(active.jobId)?.status, 'cancelled'); assert.equal(aborted, true);
  await pause(20); assert.equal(service.get(active.jobId)?.manifestSrc, undefined);
  const failed = new PersonCutoutService(root, {runner: async () => {throw new Error('未检测到可分离的人物');}});
  const bad = await failed.start({src: '/demo/person.png', start: 2});
  assert.equal((await settled(failed, bad.jobId)).status, 'failed'); assert.match(failed.get(bad.jobId)?.error ?? '', /未检测到/);
  const missing = new PersonCutoutService(root, {runner: async () => {}});
  const incomplete = await missing.start({src: '/demo/person.png', start: 3});
  const result = await settled(missing, incomplete.jobId); assert.equal(result.status, 'failed'); assert.equal(result.manifestSrc, undefined);
});

test('API支持进度查询和取消，拒绝跨站发起及任意路径', async t => {
  const root = await fixture();
  const server = await createServer({configFile: false, root, plugins: [personCutoutPlugin({runner: async options => {await pause(20); await writeFrames(options);}})], logLevel: 'silent', optimizeDeps: {noDiscovery: true, include: []}, server: {host: '127.0.0.1', port: 0, hmr: false, watch: {ignored: ['**/public/person-cutouts/**']}}});
  t.after(async () => {await server.close(); await fs.rm(root, {recursive: true, force: true});}); await server.listen();
  const address = server.httpServer!.address(); assert.ok(address && typeof address !== 'string'); const base = `http://127.0.0.1:${address.port}`;
  const blocked = await fetch(`${base}/api/person-cutout`, {method: 'POST', headers: {'Content-Type': 'application/json', Origin: 'https://example.com'}, body: JSON.stringify({src: '/demo/person.png'})}); assert.equal(blocked.status, 403);
  const traversal = await fetch(`${base}/api/person-cutout`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({src: '/demo/%2e%2e/private.png'})}); assert.equal(traversal.status, 400);
  const response = await fetch(`${base}/api/person-cutout`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({src: '/demo/person.png'})}); assert.equal(response.status, 202);
  const started = await response.json() as PersonCutoutJob;
  let result = started;
  for (let i = 0; i < 100 && result.status === 'processing'; i++) {await pause(); result = await (await fetch(`${base}/api/person-cutout/${started.jobId}`)).json() as PersonCutoutJob;}
  assert.equal(result.status, 'complete');
  const manifestResponse = await fetch(`${base}${result.manifestSrc}`);
  assert.equal(manifestResponse.status, 200);
  assert.match(manifestResponse.headers.get('content-type') ?? '', /application\/json/);
  const manifest = await manifestResponse.json() as {count: number; frames: string[]};
  assert.equal(manifest.count, 1);
  const frameResponse = await fetch(`${base}${manifest.frames[0]}`);
  assert.equal(frameResponse.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await frameResponse.arrayBuffer()), png);
  assert.equal((await fetch(`${base}${manifest.frames[0]}`, {method: 'HEAD'})).status, 200);
  const secret = path.join(root, 'private.png'); await fs.writeFile(secret, png);
  await fs.symlink(secret, path.join(root, 'public', 'person-cutouts', started.jobId, 'frame_000001.png'));
  assert.equal((await fetch(`${base}/person-cutouts/${started.jobId}/frame_000001.png`)).status, 404);
  assert.equal((await fetch(`${base}/person-cutouts/${started.jobId}/other.json`)).status, 404);
  const cached = await fetch(`${base}/api/person-cutout`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({src: '/demo/person.png'})}); assert.equal(cached.status, 200);
  assert.equal((await fetch(`${base}/api/person-cutout/${started.jobId}`, {method: 'DELETE'})).status, 200);
});
