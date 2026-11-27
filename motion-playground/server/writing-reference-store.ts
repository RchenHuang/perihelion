import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { parseSrt } from '../src/overlay/srt.js';
import { writingDimensions } from './writing-feedback.js';
import type { ReferenceAnalysis, ReferencePacket, WritingReference, ReferenceStatus, WritingComparison } from '../src/studio/writing-reference-types.js';
import type { WritingSettings } from '../src/studio/writing-types.js';

const str = (raw: unknown, max = 3000) => {
  if (typeof raw !== 'string' || raw.length > max || raw.includes('\0')) throw new Error('参考内容为空、过长或格式无效');
  return raw.trim();
};
const record = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('参考口播格式无效');
  return raw as Record<string, unknown>;
};
const stamp = () => new Date().toISOString();
export function douyinReferenceUrl(raw: unknown) {
  const value = str(raw, 3000), urls = value.match(/https:\/\/[^\s<>"“”]+/g) ?? [];
  if (urls.length !== 1) throw new Error('请粘贴一条抖音作品链接或分享文字');
  const url = new URL(urls[0].replace(/[，。；！）)]+$/, ''));
  if (!['www.douyin.com', 'douyin.com', 'v.douyin.com', 'www.iesdouyin.com'].includes(url.hostname) || url.username || url.password || url.port) throw new Error('请使用抖音作品的 HTTPS 链接');
  if (url.pathname.includes('/user/') || url.pathname.includes('/collection/')) throw new Error('请先提供单条作品链接；此入口不批量抓取账号或合集');
  url.hash = ''; return url.toString();
}
export function douyinAuthorUrl(raw: unknown) {
  const value = str(raw, 3000), urls = value.match(/https:\/\/[^\s<>"“”]+/g) ?? [];
  if (urls.length !== 1) throw new Error('请粘贴一条作者主页链接或分享文字');
  const url = new URL(urls[0].replace(/[，。；！）)]+$/, ''));
  const authorPath = url.hostname === 'www.douyin.com' && /^\/user\/[A-Za-z0-9_-]{10,200}\/?$/.test(url.pathname);
  const sharePath = url.hostname === 'www.iesdouyin.com' && /^\/share\/user\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
  if ((!authorPath && !sharePath && url.hostname !== 'v.douyin.com') || url.username || url.password || url.port) throw new Error('请使用抖音作者主页的HTTPS链接');
  url.hash = ''; return url.toString();
}
export function referenceTranscript(raw: unknown) {
  const value = str(raw, 100_000);
  if (!value) throw new Error('请提供参考口播文字');
  if (/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(value)) {
    const cues = parseSrt(value); if (!cues.length || cues.some(c => !c.text.trim() || c.end <= c.start)) throw new Error('参考字幕无效，请核对SRT');
    return { transcript: cues.map(c => c.text).join('\n'), srt: value };
  }
  return { transcript: value };
}
export function validateReferenceAnalysis(raw: unknown, reference: WritingReference, version: string): ReferenceAnalysis {
  const body = record(raw), transcript = reference.transcript;
  if (!Array.isArray(body.segments) || body.segments.length > 12 || !Array.isArray(body.techniques) || body.techniques.length > 6) throw new Error('参考分析须包含最多12个片段和6条写法');
  // Match whitespace formatting only, then persist the exact original span and offsets.
  let normalized = ''; const starts: number[] = [], ends: number[] = [];
  for (let i = 0; i < transcript.length;) {
    const start = i;
    if (/\s/u.test(transcript[i])) { while (i < transcript.length && /\s/u.test(transcript[i])) i++; normalized += ' '; }
    else normalized += transcript[i++];
    starts.push(start); ends.push(i);
  }
  const quote = (raw: unknown) => {
    const q = str(raw, 600); if (q && transcript.includes(q)) return q;
    const plain = q.replace(/\s+/gu, ' ').trim(), at = plain ? normalized.indexOf(plain) : -1;
    if (at < 0) throw new Error('参考分析引用了不存在的原文');
    const original = transcript.slice(starts[at], ends[at + plain.length - 1]);
    if (original.length > 600) throw new Error('参考引用原文过长，请缩短引用'); return original;
  };
  const segments = body.segments.map(raw => {
    const s = record(raw), rawRole = str(s.role, 30), role = rawRole === 'reasoning' ? 'argument' : rawRole;
    if (!['opening', 'explanation', 'example', 'argument', 'transition', 'ending'].includes(role)) throw new Error('参考片段功能无效');
    const q = quote(s.quote), result: ReferenceAnalysis['segments'][number] = { role, quote: q, explanation: str(s.explanation) };
    if (reference.srt) {
      const cues = parseSrt(reference.srt); let offset = 0; const at = transcript.indexOf(q), end = at + q.length;
      for (const cue of cues) { const next = offset + cue.text.length; if (at <= next && end > offset) { result.start ??= cue.start; result.end = cue.end; } offset = next + 1; }
    }
    return result;
  });
  const techniques = body.techniques.map(raw => {
    const t = record(raw), dimension = writingDimensions([t.dimension])[0], q = quote(t.quote), instruction = str(t.instruction);
    if (!instruction) throw new Error('参考写法不能为空');
    return { id: createHash('sha256').update(JSON.stringify([dimension, instruction, q])).digest('hex').slice(0, 16), dimension, instruction, quote: q, when: str(t.when), exceptions: str(t.exceptions), ...(t.contrast === undefined ? {} : { contrast: str(t.contrast) }) };
  });
  if (new Set(techniques.map(x => x.id)).size !== techniques.length) throw new Error('参考写法重复');
  return { summary: str(body.summary, 6000), segments, techniques, promptVersion: version };
}
export class WritingReferenceStore {
  private db: DatabaseSync;
  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true }); this.db = new DatabaseSync(path.join(dir, 'memory.sqlite'));
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS writing_references(id TEXT PRIMARY KEY, source_key TEXT UNIQUE NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS writing_reference_versions(id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(id,revision));
      CREATE TABLE IF NOT EXISTS writing_comparisons(id TEXT PRIMARY KEY, project_id TEXT NOT NULL, body TEXT NOT NULL);`);
  }
  close() { this.db.close(); }
  list(): WritingReference[] { return (this.db.prepare('SELECT body FROM writing_references ORDER BY rowid DESC').all() as { body: string }[]).map(x => JSON.parse(x.body)); }
  get(id: string) { const r = this.db.prepare('SELECT body FROM writing_references WHERE id=?').get(id) as { body: string } | undefined; if (!r) throw new Error('参考口播不存在'); return JSON.parse(r.body) as WritingReference; }
  create(input: Record<string, unknown>) {
    const sourceUrl = input.url ? douyinReferenceUrl(input.url) : '', content = input.transcript ? referenceTranscript(input.transcript) : { transcript: '' };
    if (!sourceUrl && !content.transcript) throw new Error('请提供抖音作品链接或口播文字');
    const key = createHash('sha256').update(sourceUrl || content.transcript).digest('hex');
    const found = this.db.prepare('SELECT id FROM writing_references WHERE source_key=?').get(key) as { id: string } | undefined;
    if (found) return { reference: this.get(found.id), duplicate: true };
    const scenario = input.scenario ?? 'all', audience = input.audience ?? 'all';
    if (!['all', 'project_intro', 'tutorial', 'opinion'].includes(String(scenario)) || !['all', 'technical', 'beginner'].includes(String(audience))) throw new Error('参考场景或受众无效');
    const now = stamp(), r: WritingReference = { id: 'writing-ref:' + randomUUID(), revision: 1, title: str(input.title ?? '参考口播', 200) || '参考口播', author: str(input.author ?? '', 200), sourceUrl, scenario: scenario as WritingReference['scenario'], audience: audience as WritingReference['audience'], focus: writingDimensions(input.focus ?? ['structure', 'wording', 'reasoning']), notes: str(input.notes ?? ''), ...content, status: 'queued', active: false, selectedTechniqueIds: [], createdAt: now, updatedAt: now };
    this.db.prepare('INSERT INTO writing_references VALUES(?,?,?)').run(r.id, key, JSON.stringify(r)); return { reference: r, duplicate: false };
  }
  update(id: string, revision: number, patch: Partial<WritingReference>) {
    const current = this.get(id); if (current.revision !== revision) throw new Error('参考口播已更新，请刷新后重试');
    const next = { ...current, ...patch, id: current.id, revision: current.revision + 1, updatedAt: stamp() };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = this.db.prepare("UPDATE writing_references SET body=? WHERE id=? AND json_extract(body,'$.revision')=?").run(JSON.stringify(next), id, revision);
      if (!result.changes) throw new Error('参考口播已更新，请刷新后重试');
      this.db.prepare('INSERT INTO writing_reference_versions VALUES(?,?,?)').run(id, revision, JSON.stringify(current));
      this.db.exec('COMMIT'); return next;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  edit(id: string, revision: number, input: Record<string, unknown>) {
    const r = this.get(id); if (!['ready', 'failed'].includes(r.status)) throw new Error('参考口播正在处理，请等待或停止任务');
    if (input.transcript !== undefined) {
      const content = referenceTranscript(input.transcript);
      return this.update(id, revision, { ...content, srt: content.srt, analysis: undefined, selectedTechniqueIds: [], active: false, status: 'failed', error: '口播文字已修改，请重新分析写法' });
    }
    if (typeof input.active !== 'boolean' || !Array.isArray(input.selectedTechniqueIds) || input.selectedTechniqueIds.some(x => typeof x !== 'string' || !r.analysis?.techniques.some(t => t.id === x))) throw new Error('请选择本篇实际存在的参考写法');
    if (input.active && (!r.analysis || r.status !== 'ready' || !input.selectedTechniqueIds.length)) throw new Error('请先完成分析并选择至少一条写法');
    return this.update(id, revision, { active: input.active, selectedTechniqueIds: [...new Set(input.selectedTechniqueIds)] as string[] });
  }
  recover() {
    for (const r of this.list()) if (!['ready', 'failed'].includes(r.status)) this.update(r.id, r.revision, { status: 'failed', error: '服务中断，已下载素材和文字保留，可重试', taskId: undefined });
    for (const r of this.allComparisons()) if (['queued', 'running'].includes(r.status)) this.saveComparison({ ...r, status: 'failed', error: '服务中断，可重新创建对比' });
  }
  recall(settings: WritingSettings, query: string): ReferencePacket[] {
    const terms = [...new Set(query.toLowerCase().match(/[a-z0-9_]{2,}|[\p{Script=Han}]{2}/gu) ?? [])];
    const ranked = this.list().filter(r => r.active && r.status === 'ready' && r.analysis && (r.scenario === 'all' || r.scenario === settings.scenario) && (r.audience === 'all' || r.audience === settings.audience))
      .map(r => ({ r, score: terms.reduce((n, t) => n + Number(`${r.title} ${r.notes} ${r.analysis!.techniques.map(t => t.instruction + t.when).join(' ')}`.toLowerCase().includes(t)), 0) + Number(r.scenario === settings.scenario) }))
      .sort((a, b) => b.score - a.score || b.r.updatedAt.localeCompare(a.r.updatedAt)).slice(0, 3)
      .map(({ r }) => ({ id: r.id, revision: r.revision, title: r.title, author: r.author, sourceUrl: r.sourceUrl, notes: r.notes, techniques: r.analysis!.techniques.filter(t => r.selectedTechniqueIds.includes(t.id)).sort((a, b) => terms.reduce((n, t) => n + Number((b.instruction + b.when).includes(t)) - Number((a.instruction + a.when).includes(t)), 0)).slice(0, 3) }));
    const result: ReferencePacket[] = []; let remaining = 12_000;
    for (const packet of ranked) {
      const next = { ...packet, techniques: [] as ReferencePacket['techniques'] };
      let size = JSON.stringify(next).length;
      for (const technique of packet.techniques) { const cost = JSON.stringify(technique).length + 1; if (size + cost <= remaining) { next.techniques.push(technique); size += cost; } }
      if (next.techniques.length) { result.push(next); remaining -= size + 1; }
    }
    return result;
  }
  saveComparison(c: WritingComparison) { this.db.prepare('INSERT INTO writing_comparisons VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(c.id, c.projectId, JSON.stringify(c)); return c; }
  private allComparisons(): WritingComparison[] { return (this.db.prepare('SELECT body FROM writing_comparisons ORDER BY rowid DESC').all() as { body: string }[]).map(x => JSON.parse(x.body)); }
  rawComparison(id: string) { return this.allComparisons().find(x => x.id === id); }
  history(id: string) {
    this.get(id);
    return (this.db.prepare('SELECT body FROM writing_reference_versions WHERE id=? ORDER BY revision DESC').all(id) as { body: string }[])
      .map(x => JSON.parse(x.body) as WritingReference).filter(r => ['ready', 'failed'].includes(r.status)).map(r => ({ revision: r.revision, title: r.title, active: r.active, updatedAt: r.updatedAt, techniqueCount: r.analysis?.techniques.length ?? 0 }));
  }
  restore(id: string, revision: number, targetRevision: number) {
    const current = this.get(id); if (!['ready', 'failed'].includes(current.status)) throw new Error('参考正在处理，不能恢复历史版本');
    const row = this.db.prepare('SELECT body FROM writing_reference_versions WHERE id=? AND revision=?').get(id, targetRevision) as { body: string } | undefined;
    if (!row) throw new Error('参考历史版本不存在');
    const old = JSON.parse(row.body) as WritingReference;
    if (!['ready', 'failed'].includes(old.status)) throw new Error('请选择已完成的参考版本');
    return this.update(id, revision, { title: old.title, notes: old.notes, transcript: old.transcript, srt: old.srt, analysis: old.analysis, selectedTechniqueIds: old.selectedTechniqueIds, active: old.active, status: old.status, error: old.error });
  }
  comparisons(projectId: string) { return this.allComparisons().filter(x => x.projectId === projectId).map(c => {
    const { snapshot: _snapshot, ...publicRow } = c;
    if (!c.vote) { const { personalizedSide: _p, ruleIds: _r, referenceIds: _refs, memoryVersion: _m, promptVersion: _v, armA: _a, armB: _b, ...visible } = publicRow; return visible; }
    return publicRow;
  }); }
  vote(projectId: string, id: string, vote: unknown, reason: unknown) {
    const c = this.allComparisons().find(c => c.id === id && c.projectId === projectId);
    if (!c || c.status !== 'done' || c.vote) throw new Error('对比未完成或已记录选择，请刷新查看');
    if (!['a', 'b', 'tie'].includes(String(vote))) throw new Error('请选择A、B或差不多');
    const next = { ...c, vote: vote as WritingComparison['vote'], reason: str(reason ?? '', 2000), votedAt: stamp() };
    const result = this.db.prepare("UPDATE writing_comparisons SET body=? WHERE id=? AND project_id=? AND json_extract(body,'$.vote') IS NULL AND json_extract(body,'$.status')='done'").run(JSON.stringify(next), id, projectId);
    if (!result.changes) throw new Error('对比结果已由另一页面记录，请刷新查看'); return next;
  }
  reportEditing(projectId: string, id: string, input: Record<string, unknown>) {
    const row = this.db.prepare('SELECT body FROM writing_comparisons WHERE id=? AND project_id=?').get(id, projectId) as { body: string } | undefined;
    if (!row) throw new Error('对比记录不存在');
    const c = JSON.parse(row.body) as WritingComparison;
    if (c.status !== 'done' || !c.vote) throw new Error('请先完成盲选');
    const side = input.side;
    if (side !== 'a' && side !== 'b') throw new Error('请选择实际修改的版本');
    const count = input.editingCount, minutes = input.editingMinutes;
    if (count !== undefined && (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > 10000)) throw new Error('修改次数须为 0 到 10000 的整数');
    if (minutes !== undefined && (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0 || minutes > 10000)) throw new Error('修改时间须为 0 到 10000 分钟');
    if (count === undefined && minutes === undefined) throw new Error('请填写修改次数或修改时间');
    const next: WritingComparison = { ...c, editingReport: { side, ...(count === undefined ? {} : { editingCount: count as number }), ...(minutes === undefined ? {} : { editingMinutes: minutes as number }), updatedAt: stamp() } };
    const changed = this.db.prepare('UPDATE writing_comparisons SET body=? WHERE id=? AND project_id=? AND body=?').run(JSON.stringify(next), id, projectId, row.body);
    if (!changed.changes) throw new Error('对比记录已更新，请刷新后重试');
    return next;
  }
  mark(id: string, status: ReferenceStatus, patch: Partial<WritingReference> = {}) { const r = this.get(id); return this.update(id, r.revision, { ...patch, status }); }
}
