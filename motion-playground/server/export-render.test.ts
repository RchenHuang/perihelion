import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { iconSource } from '../src/effects/icon-assets.js';

const execute = promisify(execFile);
const integration = { skip: !process.env.WORKFLOW_RENDER_TEST_URL, timeout: 60_000 };
function job(t: { after(fn: () => void): void }, icon: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-export-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'job.json');
  fs.writeFileSync(file, JSON.stringify({ duration: 0.2, fps: 25, base: process.env.WORKFLOW_RENDER_TEST_URL, doc: {
    version: 1, duration: 0.2, fps: 25, cards: [{ id: 'asset', kind: 'full-chain', start: 0, end: 0.2, params: { agentIconSrc: icon, platformIcons: '' } }],
  } }));
  return file;
}

test('真实逐帧导出：缺失图片返回失败，不交付含错误文字的视频', integration, async t => {
  const file = job(t, `assets/missing-export-test-${process.pid}.png`);
  const output = path.resolve('exports/output');
  const before = fs.existsSync(output) ? fs.readdirSync(output) : [];
  await assert.rejects(execute(process.execPath, ['scripts/export-frames.mjs', file], { timeout: 45_000 }), error => {
    const result = error as Error & { code: number; stderr: string; stdout: string };
    assert.equal(result.code, 1);
    assert.match(result.stderr, /图片加载失败|素材加载超时/);
    assert.doesNotMatch(result.stdout, /"ok":true/);
    return true;
  });
  assert.deepEqual(fs.readdirSync(output), before);
});

test('真实逐帧导出：有效图片完成加载并生成五帧透明视频', integration, async t => {
  const file = job(t, 'assets/sample-custom-icon.svg');
  const { stdout } = await execute(process.execPath, ['scripts/export-frames.mjs', file], { timeout: 45_000 });
  const result = JSON.parse(stdout.trim().split('\n').at(-1)!);
  t.after(() => {
    for (const file of [result.mov, result.webm]) if (file) fs.rmSync(file, { force: true });
    if (result.dir) fs.rmSync(result.dir, { recursive: true, force: true });
  });
  assert.equal(result.ok, true); assert.equal(result.frames, 5);
  assert.ok(result.mov); assert.ok(result.webm);
  const { stdout: video } = await execute('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', result.mov]);
  const stream = JSON.parse(video).streams[0];
  assert.equal(stream.nb_frames, '5');
  assert.equal(stream.width, 1920); assert.equal(stream.height, 1080);
  assert.match(stream.pix_fmt, /^yuva/);
});

test('自动生成的SVG随方案导出，无需外部图片文件，透明视频保留alpha通道', integration, async t => {
  const file = job(t, iconSource(['M4 20C4 8 12 3 20 4C20 12 16 19 4 20M4 20L15 9']));
  const { stdout } = await execute(process.execPath, ['scripts/export-frames.mjs', file], { timeout: 45_000 });
  const result = JSON.parse(stdout.trim().split('\n').at(-1)!);
  t.after(() => {
    for (const file of [result.mov, result.webm]) if (file) fs.rmSync(file, { force: true });
    if (result.dir) fs.rmSync(result.dir, { recursive: true, force: true });
  });
  assert.equal(result.ok, true); assert.equal(result.frames, 5);
  const { stdout: video } = await execute('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', result.mov]);
  assert.match(JSON.parse(video).streams[0].pix_fmt, /^yuva/);
});
