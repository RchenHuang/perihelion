import fs from 'node:fs';
import path from 'node:path';
import { spawn as spawnProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export interface BuzzOptions {
  executable?: string;
  spawn?: typeof spawnProcess;
  timeoutMs?: number;
}

export interface BuzzInput {
  audioPath: string;
  outputDir: string;
  prompt?: string;
  signal?: AbortSignal;
  onProgress?: (text: string) => void;
}

const MODEL = 'whispercpp/small';
const LANGUAGE = 'zh';
const AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.opus', '.flac', '.aiff', '.aif', '.wma', '.webm', '.mp4', '.mov']);
const MISSING = '未找到本地 Buzz。请安装 Buzz 并通过 OVERLAY_BUZZ_BIN 指定可执行文件；也可将 buzz 加入 PATH。本服务仅使用本地 whispercpp 模型。';

function within(root: string, target: string) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function findExecutable(command: string): string | undefined {
  const candidates = command.includes('/') || command.includes('\\')
    ? [path.resolve(command)]
    : (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map(dir => path.resolve(dir, command));
  return candidates.find(candidate => {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return fs.statSync(candidate).isFile();
    } catch { return false; }
  });
}

/** Buzz emits regular numbered SRT cues. Validate them before accepting a completed task. */
function validateSrt(source: string): { srt: string; mergedPunctuationCues: number } {
  const srt = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!srt) throw new Error('Buzz 未生成有效字幕：SRT 内容为空。');
  let previousStart = -1;
  let mergedPunctuationCues = 0;
  const accepted: { timing: string; text: string }[] = [];
  const cues = srt.split(/\n[ \t]*\n/);
  for (const [index, cue] of cues.entries()) {
    const lines = cue.split('\n');
    const timing = /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})[ \t]+-->[ \t]+(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})[ \t]*$/.exec(lines[1] ?? '');
    if (Number(lines[0]) !== index + 1 || !/^\d+$/.test(lines[0] ?? '') || !timing || !lines.slice(2).join('\n').trim()) {
      throw new Error(`Buzz 生成的 SRT 第 ${index + 1} 段格式无效。`);
    }
    const milliseconds = (offset: number) => Number(timing[offset]) * 3_600_000 + Number(timing[offset + 1]) * 60_000 + Number(timing[offset + 2]) * 1000 + Number(timing[offset + 3]);
    const start = milliseconds(1), end = milliseconds(5);
    if (!Number.isSafeInteger(end) || end < start || start < previousStart) throw new Error(`Buzz 生成的 SRT 第 ${index + 1} 段时间无效。`);
    const text = lines.slice(2).join('\n');
    if (end === start) {
      // Whisper word timestamps can emit a zero-duration comma. Keep its text
      // with the preceding cue without inventing timing or accepting empty words.
      if (!accepted.length || !/^[\p{P}\s]+$/u.test(text)) throw new Error(`Buzz 生成的 SRT 第 ${index + 1} 段时间无效。`);
      accepted[accepted.length - 1].text += text.trim();
      mergedPunctuationCues++;
    } else accepted.push({ timing: lines[1], text });
    previousStart = start;
  }
  return {
    srt: mergedPunctuationCues ? accepted.map((cue, index) => `${index + 1}\n${cue.timing}\n${cue.text}`).join('\n\n') + '\n' : srt + '\n',
    mergedPunctuationCues,
  };
}

export class BuzzService {
  readonly root: string;
  private readonly originalRoot: string;
  private readonly options: BuzzOptions;
  private readonly spawn: typeof spawnProcess;
  private readonly timeoutMs: number;

  constructor(root: string, options: BuzzOptions = {}) {
    this.originalRoot = path.resolve(root);
    this.root = fs.realpathSync(this.originalRoot);
    if (!fs.statSync(this.root).isDirectory()) throw new Error('Buzz 工作目录必须是本地目录。');
    this.options = options;
    this.spawn = options.spawn ?? spawnProcess;
    this.timeoutMs = options.timeoutMs ?? 20 * 60_000;
    if (!Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0 || this.timeoutMs > 2_147_483_647) throw new Error('Buzz 超时时间无效。');
  }

  status(): { available: boolean; executable?: string; message?: string } {
    const override = this.options.executable ?? process.env.OVERLAY_BUZZ_BIN;
    const commands = override ? [override] : [
      '/Users/aphelion/overlay-coordinator-build/.buzz-env/bin/overlay-buzz',
      '/Applications/Buzz.app/Contents/MacOS/Buzz',
      '/Applications/Buzz.app/Contents/MacOS/buzz',
      ...(process.env.HOME ? [path.join(process.env.HOME, 'Applications/Buzz.app/Contents/MacOS/Buzz')] : []),
      'buzz',
    ];
    for (const command of commands) {
      const executable = findExecutable(command);
      if (executable) return { available: true, executable };
    }
    return { available: false, message: MISSING };
  }

  /** Reject symbolic links in every component below the trusted project root. */
  private localPath(value: string, createDirectory = false): string {
    if (!value || value.includes('\0') || /^[a-z][a-z\d+.-]*:\/\//i.test(value)) throw new Error('Buzz 只能访问工作目录内的本地路径。');
    const requested = path.resolve(this.originalRoot, value);
    const base = within(this.originalRoot, requested) ? this.originalRoot : this.root;
    if (!within(base, requested)) throw new Error('Buzz 路径越界：文件必须位于当前工作目录内。');
    const relative = path.relative(base, requested);
    let current = this.root;
    for (const segment of relative.split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      if (createDirectory && !fs.existsSync(current)) fs.mkdirSync(current, { mode: 0o700 });
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink()) throw new Error('Buzz 路径不能包含符号链接。');
    }
    return current;
  }

  async transcribe(input: BuzzInput): Promise<{ srt: string; srtPath: string; model: string; language: string }> {
    input.signal?.throwIfAborted();
    const audioPath = this.localPath(input.audioPath);
    const audio = fs.lstatSync(audioPath);
    if (!audio.isFile() || !audio.size || !AUDIO_EXTENSIONS.has(path.extname(audioPath).toLowerCase())) throw new Error('请选择工作目录内非空的录音文件，支持 WAV、MP3、M4A 等本地音视频。');
    if (audio.size > 512 * 1024 * 1024) throw new Error('录音超过 512 MB，请分段后转写。');
    if (input.prompt !== undefined && (typeof input.prompt !== 'string' || input.prompt.length > 6000 || input.prompt.includes('\0'))) throw new Error('转写提示词无效或超过 6000 字符。');
    const outputDir = this.localPath(input.outputDir, true);
    if (!fs.statSync(outputDir).isDirectory()) throw new Error('Buzz 字幕输出位置必须是目录。');
    const status = this.status();
    if (!status.available || !status.executable) throw new Error(status.message ?? MISSING);
    const runDir = fs.mkdtempSync(path.join(outputDir, 'buzz-'));
    fs.chmodSync(runDir, 0o700);
    // Native segment timestamps avoid zero-duration Chinese word tokens. This
    // service promises timed segments, not word-level forced alignment.
    const args = ['add', '--task', 'transcribe', '--model-type', 'whispercpp', '--model-size', 'small', '--language', LANGUAGE, '--srt', '--hide-gui', '--output-directory', runDir];
    if (input.prompt?.trim()) args.push('--prompt', input.prompt.trim());
    args.push(audioPath);
    await new Promise<void>((resolve, reject) => {
      let child: ReturnType<typeof spawnProcess>;
      try {
        child = this.spawn(status.executable!, args, { cwd: this.root, shell: false, detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (error) { reject(error); return; }
      let settled = false;
      let stopped: Error | undefined;
      let log = '';
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        input.signal?.removeEventListener('abort', abort);
        if (error) reject(error); else resolve();
      };
      const stop = (error: Error) => {
        if (settled || stopped) return;
        stopped = error;
        if (child.pid && child.pid > 0) {
          try {
            if (process.platform === 'win32') {
              spawnProcess('taskkill', ['/pid', String(child.pid), '/T', '/F'], { shell: false, windowsHide: true, stdio: 'ignore' }).on('error', () => { child.kill('SIGKILL'); });
            } else {
              // A dedicated process group contains only this invocation and its descendants.
              process.kill(-child.pid, 'SIGKILL');
            }
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ESRCH') { child.kill('SIGKILL'); }
          }
        }
      };
      const abort = () => { const error = new Error('本地转写已取消。'); error.name = 'AbortError'; stop(error); };
      const timer = setTimeout(() => stop(new Error(`Buzz 本地转写超时（${Math.ceil(this.timeoutMs / 1000)} 秒），已终止本次任务。`)), this.timeoutMs);
      const progress = (chunk: Buffer | string) => {
        const text = chunk.toString();
        log = (log + text).slice(-6000);
        try { input.onProgress?.(text.slice(-2000)); } catch { /* A progress subscriber cannot strand the worker. */ }
      };
      child.stdout?.on('data', progress);
      child.stderr?.on('data', progress);
      child.once('error', error => finish(stopped ?? new Error(`无法启动 Buzz：${error.message}`)));
      child.once('close', (code, signal) => {
        if (stopped) finish(stopped);
        else if (code !== 0) finish(new Error(`Buzz 转写失败（${signal ?? code ?? '未知状态'}）${log.trim() ? '：' + log.trim().slice(-2000) : '。'}`));
        else finish();
      });
      input.signal?.addEventListener('abort', abort, { once: true });
      if (input.signal?.aborted) abort();
    });
    input.signal?.throwIfAborted();
    // Recheck after the external process exits; never follow a returned SRT symlink.
    this.localPath(runDir);
    const entries = fs.readdirSync(runDir, { withFileTypes: true });
    if (entries.some(entry => entry.isSymbolicLink())) throw new Error('Buzz 输出不能包含符号链接。');
    const candidates = entries.filter(entry => entry.isFile() && /\.srt$/i.test(entry.name));
    if (candidates.length !== 1) throw new Error(candidates.length ? 'Buzz 返回多个 SRT，无法确定本次字幕。' : 'Buzz 没有生成 SRT 字幕文件。');
    const srtPath = this.localPath(path.join(runDir, candidates[0].name));
    const descriptor = fs.openSync(srtPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    let source: string;
    try {
      const result = fs.fstatSync(descriptor);
      if (!result.isFile() || result.size > 10 * 1024 * 1024) throw new Error('Buzz 字幕文件无效或超过 10 MB。');
      source = fs.readFileSync(descriptor, 'utf8');
    } finally { fs.closeSync(descriptor); }
    const validated = validateSrt(source);
    let acceptedPath = srtPath;
    if (validated.mergedPunctuationCues) {
      acceptedPath = path.join(runDir, `accepted-${randomUUID()}.srt`);
      fs.writeFileSync(acceptedPath, validated.srt, { flag: 'wx', mode: 0o600 });
      fs.writeFileSync(path.join(runDir, 'normalization.json'), JSON.stringify({
        type: 'merge_zero_duration_punctuation',
        mergedCueCount: validated.mergedPunctuationCues,
        original: path.basename(srtPath),
        accepted: path.basename(acceptedPath),
      }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      try { input.onProgress?.(`已将 ${validated.mergedPunctuationCues} 个零时长标点并入前一字幕段，原始 SRT 已保留。`); } catch { /* Progress reporting cannot invalidate an accepted artifact. */ }
    }
    return { srt: validated.srt, srtPath: acceptedPath, model: MODEL, language: LANGUAGE };
  }
}
