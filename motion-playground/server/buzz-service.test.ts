import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type SpawnOptions } from 'node:child_process';
import { BuzzService } from './buzz-service.js';

const SRT = '1\n00:00:00,000 --> 00:00:01,250\n你好，世界。\n\n2\n00:00:01,250 --> 00:00:02,500\n这是本地转写。\n';

function fixture(t: TestContext, body: string) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-buzz-test-')));
  const executable = path.join(root, 'fake-buzz.mjs');
  fs.writeFileSync(executable, `#!${process.execPath}\nimport fs from 'node:fs';\nimport path from 'node:path';\nimport { spawn } from 'node:child_process';\nconst args = process.argv.slice(2);\nconst output = args[args.indexOf('--output-directory') + 1];\n${body}\n`, { mode: 0o700 });
  const audioPath = path.join(root, '中文录音 $(echo unsafe).wav');
  fs.writeFileSync(audioPath, 'test recording');
  const outputDir = path.join(root, '字幕');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, executable, audioPath, outputDir };
}

const success = `fs.writeFileSync(path.join(output, 'recording.srt'), ${JSON.stringify(SRT)});`;

test('本地 CLI 使用固定模型、原生分段时间和独占输出目录，返回有效中文 SRT', async t => {
  const f = fixture(t, `${success}\nfs.writeFileSync(path.join(output, 'argv.json'), JSON.stringify({ args, cwd: process.cwd() }));\nconsole.log('正在本地转写');`);
  let spawnOptions: SpawnOptions | undefined;
  const run = ((command: string, args: readonly string[], options: SpawnOptions) => {
    spawnOptions = options;
    return spawn(command, args, options);
  }) as typeof spawn;
  const service = new BuzzService(f.root, { executable: f.executable, spawn: run });
  assert.deepEqual(service.status(), { available: true, executable: f.executable });
  const progress: string[] = [];
  const prompt = '专有名词：Overlay；$(touch not-a-command)';
  const first = await service.transcribe({ ...f, prompt, onProgress: text => progress.push(text) });
  const second = await service.transcribe(f);
  assert.equal(first.srt, SRT);
  assert.equal(first.model, 'whispercpp/small');
  assert.equal(first.language, 'zh');
  assert.notEqual(path.dirname(first.srtPath), path.dirname(second.srtPath));
  assert.ok(first.srtPath.startsWith(f.outputDir + path.sep));
  const recorded = JSON.parse(fs.readFileSync(path.join(path.dirname(first.srtPath), 'argv.json'), 'utf8'));
  assert.equal(recorded.cwd, f.root);
  assert.equal(recorded.args[recorded.args.indexOf('--model-type') + 1], 'whispercpp');
  assert.equal(recorded.args[recorded.args.indexOf('--model-size') + 1], 'small');
  assert.equal(recorded.args[recorded.args.indexOf('--language') + 1], 'zh');
  assert.equal(recorded.args[recorded.args.indexOf('--prompt') + 1], prompt);
  assert.equal(recorded.args.at(-1), f.audioPath);
  assert.ok(!recorded.args.includes('--word-timestamps'), '第一版使用原生段落时间，不承诺逐字对齐');
  assert.ok(recorded.args.includes('--hide-gui'));
  assert.ok(!recorded.args.includes('openaiapi'));
  assert.equal(spawnOptions?.shell, false);
  assert.equal(spawnOptions?.detached, process.platform !== 'win32');
  assert.ok(progress.join('').includes('正在本地转写'));
});

test('明确报告缺失依赖，不悄悄使用其他后端', async t => {
  const f = fixture(t, success);
  const service = new BuzzService(f.root, { executable: path.join(f.root, 'missing-buzz') });
  assert.equal(service.status().available, false);
  assert.match(service.status().message!, /OVERLAY_BUZZ_BIN/);
  await assert.rejects(service.transcribe(f), /未找到本地 Buzz/);
});

test('支持 OVERLAY_BUZZ_BIN 环境变量', t => {
  const f = fixture(t, success);
  const original = process.env.OVERLAY_BUZZ_BIN;
  process.env.OVERLAY_BUZZ_BIN = f.executable;
  try { assert.equal(new BuzzService(f.root).status().executable, f.executable); }
  finally {
    if (original === undefined) delete process.env.OVERLAY_BUZZ_BIN;
    else process.env.OVERLAY_BUZZ_BIN = original;
  }
});

test('拒绝远端音频、越界音频与输出目录', async t => {
  const f = fixture(t, success);
  const service = new BuzzService(f.root, { executable: f.executable });
  await assert.rejects(service.transcribe({ ...f, audioPath: 'https://example.com/audio.wav' }), /本地路径/);
  await assert.rejects(service.transcribe({ ...f, audioPath: path.join(f.root, '..', 'outside.wav') }), /越界/);
  await assert.rejects(service.transcribe({ ...f, outputDir: path.join(f.root, '..', 'outside-output') }), /越界/);
});

test('拒绝音频与输出路径中的符号链接', async t => {
  const f = fixture(t, success);
  const service = new BuzzService(f.root, { executable: f.executable });
  const audioLink = path.join(f.root, 'linked.wav');
  fs.symlinkSync(f.audioPath, audioLink);
  await assert.rejects(service.transcribe({ ...f, audioPath: audioLink }), /符号链接/);
  fs.mkdirSync(f.outputDir);
  const directoryLink = path.join(f.root, 'linked-dir');
  fs.symlinkSync(f.outputDir, directoryLink, 'dir');
  await assert.rejects(service.transcribe({ ...f, outputDir: path.join(directoryLink, 'nested') }), /符号链接/);
});

test('CLI 返回非零状态，即使写出 SRT 也不视作完成', async t => {
  const f = fixture(t, `${success}\nconsole.error('model unavailable');\nprocess.exitCode = 2;`);
  await assert.rejects(new BuzzService(f.root, { executable: f.executable }).transcribe(f), /转写失败.*model unavailable/s);
});

test('不会把输出父目录里的旧字幕误判为本次产物', async t => {
  const f = fixture(t, '');
  fs.mkdirSync(f.outputDir);
  fs.writeFileSync(path.join(f.outputDir, 'old.srt'), SRT);
  await assert.rejects(new BuzzService(f.root, { executable: f.executable }).transcribe(f), /没有生成 SRT/);
});

test('真实 Buzz 的零时长标点并入前段，保留原始字幕和变更记录', async t => {
  const raw = '1\n00:00:00,000 --> 00:00:01,000\n你好\n\n2\n00:00:01,000 --> 00:00:01,000\n，\n\n3\n00:00:01,100 --> 00:00:02,000\n世界。\n';
  const f = fixture(t, `fs.writeFileSync(path.join(output, 'raw.srt'), ${JSON.stringify(raw)});`);
  const result = await new BuzzService(f.root, { executable: f.executable }).transcribe(f);
  assert.equal(result.srt, '1\n00:00:00,000 --> 00:00:01,000\n你好，\n\n2\n00:00:01,100 --> 00:00:02,000\n世界。\n');
  assert.equal(fs.readFileSync(path.join(path.dirname(result.srtPath), 'raw.srt'), 'utf8'), raw);
  assert.equal(fs.readFileSync(result.srtPath, 'utf8'), result.srt);
  const change = JSON.parse(fs.readFileSync(path.join(path.dirname(result.srtPath), 'normalization.json'), 'utf8'));
  assert.equal(change.mergedCueCount, 1);
  assert.equal(change.original, 'raw.srt');
  assert.equal(change.accepted, path.basename(result.srtPath));
});

for (const [name, srt] of [
  ['空字幕', '  \n'],
  ['缺少时间结构', '1\n不是时间戳\n字幕\n'],
  ['反向时间', '1\n00:00:02,000 --> 00:00:01,000\n字幕\n'],
  ['非法分钟', '1\n00:60:00,000 --> 01:00:01,000\n字幕\n'],
  ['缺少正文', '1\n00:00:00,000 --> 00:00:01,000\n'],
  ['零时长正文', '1\n00:00:00,000 --> 00:00:01,000\n你好\n\n2\n00:00:01,000 --> 00:00:01,000\n世界\n'],
  ['没有前段的零时长标点', '1\n00:00:00,000 --> 00:00:00,000\n，\n\n2\n00:00:00,100 --> 00:00:01,000\n你好\n'],
  ['负时长标点', '1\n00:00:00,000 --> 00:00:01,000\n你好\n\n2\n00:00:02,000 --> 00:00:01,500\n，\n'],
]) {
  test(`拒绝${name}`, async t => {
    const f = fixture(t, `fs.writeFileSync(path.join(output, 'bad.srt'), ${JSON.stringify(srt)});`);
    await assert.rejects(new BuzzService(f.root, { executable: f.executable }).transcribe(f), /SRT/);
  });
}

test('返回字幕不能通过符号链接读取越界文件', async t => {
  const f = fixture(t, `fs.symlinkSync(path.join(process.cwd(), 'secret.srt'), path.join(output, 'escape.srt'));`);
  fs.writeFileSync(path.join(f.root, 'secret.srt'), SRT);
  await assert.rejects(new BuzzService(f.root, { executable: f.executable }).transcribe(f), /符号链接/);
});

test('拒绝 CLI 将任务输出目录替换为符号链接', async t => {
  const f = fixture(t, `fs.rmdirSync(output);\nfs.symlinkSync(path.join(process.cwd(), 'other'), output, 'dir');`);
  fs.mkdirSync(path.join(f.root, 'other'));
  fs.writeFileSync(path.join(f.root, 'other', 'stale.srt'), SRT);
  await assert.rejects(new BuzzService(f.root, { executable: f.executable }).transcribe(f), /符号链接/);
});

test('超时终止本次进程及其子进程', { skip: process.platform === 'win32', timeout: 10_000 }, async t => {
  const f = fixture(t, `const marker = path.join(process.cwd(), 'descendant-survived');\nspawn(process.execPath, ['-e', 'setTimeout(() => { require("node:fs").writeFileSync(' + JSON.stringify(marker) + ', "still running"); }, 1500); setInterval(() => {}, 1000);'], { stdio: 'ignore' });\nconsole.log('ready');\nsetInterval(() => {}, 1000);`);
  const service = new BuzzService(f.root, { executable: f.executable, timeoutMs: 1500 });
  let ready = false;
  await assert.rejects(service.transcribe({ ...f, onProgress: text => { ready ||= text.includes('ready'); } }), /超时/);
  assert.ok(ready, 'fake Buzz must start a descendant before timing out');
  await new Promise(resolve => setTimeout(resolve, 1650));
  assert.equal(fs.existsSync(path.join(f.root, 'descendant-survived')), false);
});

test('取消一个任务不影响另一独立转写', { timeout: 5000 }, async t => {
  const stopped = fixture(t, `console.log('ready');\nsetInterval(() => {}, 1000);`);
  const ongoing = fixture(t, `setTimeout(() => { ${success} }, 350);`);
  const controller = new AbortController();
  const abortWork = new BuzzService(stopped.root, { executable: stopped.executable }).transcribe({ ...stopped, signal: controller.signal, onProgress: text => { if (text.includes('ready')) controller.abort(); } });
  const otherWork = new BuzzService(ongoing.root, { executable: ongoing.executable }).transcribe(ongoing);
  const [cancelled, completed] = await Promise.allSettled([abortWork, otherWork]);
  assert.equal(cancelled.status, 'rejected');
  if (cancelled.status === 'rejected') assert.equal(cancelled.reason.name, 'AbortError');
  assert.equal(completed.status, 'fulfilled');
  if (completed.status === 'fulfilled') assert.equal(completed.value.srt, SRT);
});

test('已取消的请求不会启动进程', async t => {
  const f = fixture(t, success);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(new BuzzService(f.root, { executable: f.executable }).transcribe({ ...f, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(fs.existsSync(f.outputDir), false);
});
