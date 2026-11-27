import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { COMMON_CARD_CONTROLS } from '../src/overlay/common-controls.js';
import { enrichCatalog } from './workflow-review.js';
import { TEMPORAL_CONTROLS_BY_KIND } from '../src/overlay/temporal-controls.js';
import type { MemoryService } from './memory-service.js';
import type { SrtLine } from '../src/overlay/srt.js';
import { normalizePlan, planToOverlay, validateSubtitles, validateExcludedIndices, rangesForIndices, type CatalogEntry, type EditingPlan, type PlanSegment } from '../src/overlay/editing-domain.mjs';
import { iconSlots } from '../src/effects/icon-assets.js';
import { IconService } from './icon-service.js';

const obj = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('方案数据格式不完整'); return v as Record<string, unknown>; };
const fpsList = [23.976,24,25,29.97,30,50,59.94,60];

export class PlannerService {
  private memory: MemoryService;
  constructor(memory: MemoryService) { this.memory = memory; }
  catalog(value: unknown): CatalogEntry[] {
    if (!Array.isArray(value) || !value.length || value.length > 300) throw new Error('动效目录无效');
    const entries = value as CatalogEntry[];
    if (entries.some(e => !e || typeof e.id !== 'string' || typeof e.name !== 'string' || typeof e.description !== 'string' || !e.defaults || typeof e.defaults !== 'object' || !Array.isArray(e.controls)) || new Set(entries.map(e => e.id)).size !== entries.length) throw new Error('动效目录不完整');
    return enrichCatalog(entries).map(entry => {
      const capability = entry.capability;
      const slots = iconSlots({...entry, capability});
      return {...entry, capability: slots.length ? {...capability, relations: capability?.relations ?? [], description: capability?.description ?? entry.description, contentKeys: capability?.contentKeys ?? [], timingKeys: capability?.timingKeys ?? [], iconSlots: slots} : capability, controls:[...entry.controls,...[...COMMON_CARD_CONTROLS,...(TEMPORAL_CONTROLS_BY_KIND[entry.id] ?? [])].filter(c=>!entry.controls.some(own=>own.key===c.key))]};
    });
  }
  meta(input: Record<string, unknown>): Omit<EditingPlan,'segments'> {
    const subtitles = input.subtitles as SrtLine[];
    const duration = Number(input.duration);
    validateSubtitles(subtitles,duration);
    const fps = Number(input.fps ?? 29.97);
    if (!fpsList.includes(fps)) throw new Error('帧率不支持');
    return { id: 'plan:' + randomUUID(), name: String(input.name || '未命名口播').slice(0,120), subtitles, duration, fps, notes: String(input.notes ?? '').slice(0,10000), excludedIndices: validateExcludedIndices(input.excludedIndices as number[] ?? [],subtitles), revision: 1, createdAt: new Date().toISOString() };
  }
  async create(input: Record<string, unknown>, agent?: import('./model.js').ModelCallOptions['agent']) {
    const meta = this.meta(input);
    const catalog = this.catalog(input.catalog);
    if (input.manual === true) {
      const plan = normalizePlan({ segments: meta.subtitles.map((_,i) => ({ subtitleIndices:[i], kind:null, params:{}, choiceSource:'user', reason:'手动选择动效，或保留透明空段。' })) },meta,catalog);
      return this.persist(plan,catalog);
    }
    const memory = this.memory.store.recallForPlan(meta.subtitles.map(s => s.text).join(' '));
    const prompt = fs.readFileSync(path.join(this.memory.root,'server/prompts/05-memory-to-plan.system.txt'),'utf8');
    const payload = { project_id:meta.id, duration:meta.duration, duration_source:'user_provided', current_project_requirements:meta.notes, script_analysis:input.scriptAnalysis ?? null, cues:meta.subtitles.map((s,i) => ({...s,cue_id:'cue:'+i})), resolved_blank_intervals:rangesForIndices(meta.subtitles,meta.excludedIndices), unresolved_blank_requests:[], current_catalog:catalog.map(e => ({...e, writable_parameters:e.controls.map(c => c.key), timing_capability:e.id === 'adaptive-scene' ? 'individual_relative_seconds_in_scene_rows' : e.controls.some(c => c.key === 'itemTimesMs') ? 'individual_relative_milliseconds' : 'template_default'})), ...memory, timing_policy:'estimate_for_review', locked_selections:[] };
    const modelOptions = { profileId: typeof input.profileId === 'string' ? input.profileId : undefined, signal: input.signal instanceof AbortSignal ? input.signal : undefined, agent };
    let raw = await this.memory.models.json(prompt,payload,modelOptions);
    let plan: EditingPlan;
    try { plan = this.adapt(raw,meta,catalog,memory.confirmed_rules.map(r => r.id)); }
    catch (error) {
      if (modelOptions.signal?.aborted) throw modelOptions.signal.reason;
      raw = await this.memory.models.json(prompt,{...payload, repair:{previous_output:raw,error:error instanceof Error ? error.message : '方案不完整'}},modelOptions);
      plan = this.adapt(raw,meta,catalog,memory.confirmed_rules.map(r => r.id));
    }
    if (modelOptions.signal?.aborted) throw modelOptions.signal.reason;
    const currentRules = this.memory.store.entries().filter(e => e.layer === 'L1' && e.status === 'confirmed');
    if (JSON.stringify(currentRules) !== JSON.stringify(memory.confirmed_rules)) throw new Error('生成过程中已确认习惯发生变化，请重新生成方案');
    const icons = new IconService(this.memory), doc = planToOverlay(plan, catalog);
    if (icons.hasSlots(doc, catalog)) {
      const filled = await icons.fill(doc, catalog, modelOptions);
      for (const segment of plan.segments) {
        const card = filled.cards.find(c => c.id === segment.id);
        if (card) {
          segment.params = card.params; segment.iconBindings = card.source?.iconBindings;
          const warnings = filled.iconGeneration?.warnings.filter(message => message.startsWith(segment.id + ' · ')) ?? [];
          if (warnings.length) segment.timingNote = [segment.timingNote, ...warnings].filter(Boolean).join('；');
        }
      }
      plan.iconGeneration = filled.iconGeneration;
    }
    if (modelOptions.signal?.aborted) throw modelOptions.signal.reason;
    return this.persist(plan,catalog);
  }
  adapt(raw: Record<string,unknown>,meta: Omit<EditingPlan,'segments'>,catalog: CatalogEntry[],ruleIds: string[]) {
    if (raw.project_id !== meta.id || raw.duration !== meta.duration) throw new Error('模型改变了项目或视频总时长');
    if (!Array.isArray(raw.segments) || !raw.segments.length) throw new Error('模型没有返回完整方案');
    const blocking = Array.isArray(raw.clarifications) ? raw.clarifications.filter(x => typeof x === 'string' || obj(x).blocking !== false) : [];
    if (blocking.length) throw new Error('方案有待明确的问题：' + blocking.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join('；').slice(0,1200));
    let cursor = 0;
    const segments: Partial<PlanSegment>[] = [];
    for (const value of raw.segments) {
      const s = obj(value);
      const start = Number(s.start), end = Number(s.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || Math.abs(start-cursor)>0.001 || end<=start || end>meta.duration+0.001) throw new Error('方案应从零点开始，连续解释整条时间轴，包括透明空段');
      cursor = end;
      if (!Array.isArray(s.cue_ids)) throw new Error('方案缺少字幕来源');
      const indices = s.cue_ids.map(id => { const m = typeof id === 'string' ? id.match(/^cue:(\d+)$/) : null; if (!m) throw new Error('方案使用了不存在的字幕 ID'); return Number(m[1]); });
      if (!indices.length) { if (s.action !== 'gap' && s.action !== 'blank') throw new Error('有动效的段落必须引用口播'); continue; }
      if (indices.some(i => !meta.subtitles[i] || meta.subtitles[i].start < start-0.001 || meta.subtitles[i].end > end+0.001)) throw new Error('字幕来源与段落时间不一致');
      const suggestion = s.action === 'effect' ? obj((s.suggestions as unknown[])?.[0]) : null;
      if (!['effect','gap','blank','unmatched'].includes(String(s.action))) throw new Error('方案段落动作无效');
      const kind = suggestion ? String(suggestion.template_id) : null;
      const effect = catalog.find(e => e.id === kind);
      const params = suggestion ? {...obj(suggestion.parameter_overrides ?? {})} : {};
      let timingNote = typeof suggestion?.timing_note === 'string' ? suggestion.timing_note.slice(0,1000) : '';
      if (suggestion && Array.isArray(suggestion.items) && suggestion.items.length) {
        const items = suggestion.items.map(obj);
        if (!effect?.controls.some(c => c.key === 'itemTimesMs')) throw new Error('此模板不支持逐项出现时间，请选择支持的模板或删除逐项内容');
        const cueStarts = items.filter(item => item.basis === 'cue_start').map(item => item.cue_id);
        if (new Set(cueStarts).size !== cueStarts.length) throw new Error('一条字幕包含多个条目时，需要在字幕范围内估算逐项时间并标记 estimated，不能将它们全部标记为精确字幕起点');
        const actualStart = meta.subtitles[indices[0]].start;
        const actualEnd = Math.max(...indices.map(i => meta.subtitles[i].end));
        const times = items.map(item => {
          if (typeof item.text !== 'string' || typeof item.time !== 'number' || item.time < actualStart || item.time >= actualEnd || !['cue_start','estimated'].includes(String(item.basis))) throw new Error('条目文字或出现时间不完整；本次没有提供已确认逐项时间或对齐工具来源');
          if (item.basis === 'cue_start') { const cue = indices.find(i => 'cue:'+i === item.cue_id); if (cue === undefined || Math.abs(meta.subtitles[cue].start-item.time)>0.001) throw new Error('条目时间与引用字幕起点不一致'); }
          return Math.round((item.time-actualStart)*1000);
        });
        const listKey=effect?.capability?.itemListKey ?? 'items';
        params[listKey] = items.map(item => String(item.text).replace(/\|/g,'／')).join('|');
        params.itemTimesMs = times.join(',');
        if (items.some(item => item.basis === 'estimated')) timingNote = [timingNote, '逐项时间为估算；应用方案代表接受该估算，请先预览核对。'].filter(Boolean).join('；');
      }
      if (['pin-board','checklist'].includes(kind??'') && (typeof params.items !== 'string' || !params.items.trim())) throw new Error('逐项模板必须填写本期口播的条目内容，不能使用默认例文');
      const ids = Array.isArray(s.rule_ids) ? s.rule_ids : [];
      if (ids.some(id => typeof id !== 'string' || !ruleIds.includes(id))) throw new Error('方案引用了未确认或不存在的规则');
      segments.push({id:String(s.segment_key ?? 'segment-'+(segments.length+1)), subtitleIndices:indices, kind, params, contentType:String(s.content_relation ?? 'other'), memoryIds:ids as string[], reason:String(s.reason ?? suggestion?.reason ?? ''), timingNote, choiceSource:'ai'});
    }
    if (Math.abs(cursor-meta.duration)>0.001) throw new Error('方案没有保留视频结尾空段');
    return normalizePlan({segments},meta,catalog);
  }
  persist(plan: EditingPlan,catalog: CatalogEntry[],originalSegments = plan.segments) {
    const stored = {...plan, catalog, originalSegments, updatedAt:new Date().toISOString()};
    this.memory.store.savePlan(stored);
    return stored;
  }
  save(input: Record<string,unknown>) {
    const raw = obj(input.plan);
    const previous = this.memory.store.plan(String(raw.id));
    if (raw.revision !== previous.revision) throw new Error('方案已有新版本，请重新打开后再编辑');
    if (JSON.stringify(raw.subtitles) !== JSON.stringify(previous.subtitles)) throw new Error('字幕改变后需要创建新方案');
    const catalog = this.catalog(input.catalog);
    const meta = this.meta(raw);
    const plan = normalizePlan(raw,{...meta,id:String(previous.id),createdAt:String(previous.createdAt),revision:Number(previous.revision)+1},catalog);
    for (const segment of plan.segments) segment.iconBindings = (previous.segments as PlanSegment[]).find(old => old.id === segment.id && old.kind === segment.kind)?.iconBindings;
    const allowed = new Set(this.memory.store.entries().filter(e => e.layer === 'L1' && e.status === 'confirmed').map(e => e.id));
    plan.segments.forEach(s => { s.memoryIds = s.memoryIds.filter(id => allowed.has(id)); });
    return this.persist(plan,catalog,previous.originalSegments as PlanSegment[]);
  }
}
