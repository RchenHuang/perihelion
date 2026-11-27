import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Plugin } from 'vite';
import config from '../vite.config.js';

// A real one-pixel PNG, uploaded through the same raw-body route as MediaRow.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOQW3DnPwAFFAKaoinWwgAAAABJRU5ErkJggg==', 'base64');

test('图片上传只解码一次文件名，百分号、中文与空格文件可读取且字节完整', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'overlay-upload-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'public', 'demo'), { recursive: true });
  const upload = config.plugins?.find(value => value && typeof value === 'object' && 'name' in value && value.name === 'demo-upload') as Plugin | undefined;
  assert.ok(upload, 'Use the actual demo-upload plugin from vite.config.ts');
  const server = await createServer({
    configFile: false,
    root,
    plugins: [upload],
    cacheDir: path.join(root, '.vite'),
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: 0, open: false, hmr: false },
  });
  t.after(() => server.close());
  await server.listen();
  // Let a freshly created fixture finish its initial public-directory scan.
  await new Promise<void>(resolve => {
    const done = () => { clearTimeout(timer); server.watcher.off('ready', done); resolve(); };
    const timer = setTimeout(done, 2_000);
    server.watcher.once('ready', done);
  });
  const address = server.httpServer?.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;

  for (const [filename, storedName] of [
    ['100%.png', '100_.png'],
    ['中文 空格.png', '中文_空格.png'],
    ['literal%20name.png', 'literal_20name.png'],
  ]) {
    await t.test(filename, async () => {
      const response = await fetch(`${base}/api/upload-demo?name=${encodeURIComponent(filename)}`, {
        method: 'POST', headers: { 'Content-Type': 'image/png' }, body: png,
      });
      const result = await response.json() as { ok?: boolean; src?: string; url?: string; error?: string };
      assert.equal(response.status, 200, result.error);
      assert.equal(result.ok, true);
      assert.ok(result.src);
      assert.equal(result.src, result.url);
      const url = new URL(result.src, base);
      assert.equal(decodeURIComponent(url.pathname), `/demo/${storedName}`);
      assert.match(url.searchParams.get('v') ?? '', /^\d+$/);
      assert.deepEqual(await fs.readFile(path.join(root, 'public', 'demo', storedName)), png);
      // Vite updates its public-file index asynchronously after the upload rename.
      let image = await fetch(url);
      for (let attempt = 0; image.status === 404 && attempt < 40; attempt++) {
        await image.arrayBuffer();
        await new Promise(resolve => setTimeout(resolve, 25));
        image = await fetch(url);
      }
      assert.equal(image.status, 200);
      assert.match(image.headers.get('content-type') ?? '', /image\/png/);
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    });
  }
  assert.deepEqual((await fs.readdir(path.join(root, 'public', 'demo'))).sort(), ['100_.png', 'literal_20name.png', '中文_空格.png'].sort());
});
