import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { referenceTranscript, WritingReferenceStore } from './writing-reference-store.js';
import { analyzeReference } from './writing-reference-analysis.js';
import type { AgentManager } from './agent-manager.js';
import type { BuzzService } from './buzz-service.js';
import type { DouKService } from './douk-service.js';
import type { WritingReference } from '../src/studio/writing-reference-types.js';

export class WritingReferenceService {
  readonly root: string;
  readonly store: WritingReferenceStore;
  private agents: AgentManager;
  private buzz: Pick<BuzzService, 'transcribe'>;
  private douk: Pick<DouKService, 'download' | 'status'> & Partial<Pick<DouKService, 'listAuthor'>>;
  constructor(root: string, store: WritingReferenceStore, agents: AgentManager, buzz: Pick<BuzzService, 'transcribe'>, douk: Pick<DouKService, 'download' | 'status'> & Partial<Pick<DouKService, 'listAuthor'>>) {
    this.root = root; this.store = store; this.agents = agents; this.buzz = buzz; this.douk = douk;
  }
  downloaderStatus() { return this.douk.status(); }
  listAuthor(input: {url: string; cursor?: string; signal?: AbortSignal}) {
    if (!this.douk.listAuthor) throw new Error('当前下载器未提供作者列表能力');
    return this.douk.listAuthor(input);
  }
  async process(id: string, groupId: string, signal: AbortSignal, current: () => void, forceAnalysis = false) {
    let r = this.store.get(id);
    const mark = (status: WritingReference['status'], patch: Partial<WritingReference> = {}) => { current(); r = this.store.mark(id, status, patch); };
    const folder = path.join(this.root, 'public', '_media', 'writing-references', id.replace(':', '-'));
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    if (!r.transcript) {
      if (!r.mediaPath) {
        mark('downloading'); const media = await this.douk.download({ url: r.sourceUrl, outputDir: folder, signal }); current();
        mark('transcribing', { mediaPath: media.path, mediaUrl: '/api/studio/writing/reference-media?id=' + encodeURIComponent(id), title: r.title === '参考口播' ? media.title : r.title, author: r.author || media.author, sourceUrl: media.sourceUrl });
      } else mark('transcribing');
      const { stdout } = await promisify(execFile)('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', r.mediaPath!], { signal, timeout: 30_000 });
      const duration = Number(stdout); if (!Number.isFinite(duration) || duration <= 0 || duration > 30 * 60) throw new Error('参考视频须为30分钟以内的有效音视频，请先分段');
      const output = await this.buzz.transcribe({ audioPath: r.mediaPath!, outputDir: folder, signal }); current();
      mark('analyzing', referenceTranscript(output.srt));
    } else mark('analyzing');
    const analysis = await analyzeReference({ reference: r, store: this.store, agents: this.agents, folder, groupId, signal, current, forceAnalysis });
    mark('ready', { analysis, error: undefined, active: false, selectedTechniqueIds: [] });
    return '参考口播已整理，请选择想采用的写法并启用。';
  }
  media(id: string) {
    const r = this.store.get(id); if (!r.mediaPath) throw new Error('没有可播放的参考视频');
    const base = fs.realpathSync(path.join(this.root, 'public', '_media', 'writing-references')), file = fs.realpathSync(r.mediaPath);
    if (!file.startsWith(base + path.sep) || !fs.statSync(file).isFile()) throw new Error('参考素材路径无效'); return file;
  }
}
