import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// npm archives can lose the macOS spawn helper's executable bit.
if (process.platform !== 'win32') {
  const require = createRequire(import.meta.url);
  const root = path.dirname(require.resolve('node-pty/package.json'));
  for (const relative of [`prebuilds/${process.platform}-${process.arch}/spawn-helper`, 'build/Release/spawn-helper']) {
    const file = path.join(root, relative);
    if (fs.existsSync(file)) {
      const stat = fs.statSync(file);
      if (stat.isFile() && !(stat.mode & 0o100)) fs.chmodSync(file, stat.mode | 0o100);
    }
  }
}
