import { PlannerService } from './planner-service.js';
import type { MemoryService } from './memory-service.js';
import type { WorkflowRun } from '../src/workflow/types.js';
import { roleModelOptions } from './agent-bridge.js';
import { IconService } from './icon-service.js';
import type { WorkflowDoc } from '../src/workflow/types.js';
import { normalizeCandidatePlan, normalizeStyleOptions, STYLE_FONTS, type CandidatePlan, type CandidateOption, type VisualStyle } from '../src/workflow/candidate-domain.js';

export const STYLE_PROMPT = `你为口播动效提出整条视频的统一视觉风格。只使用当前组件真实具备的配色、字体、布局和运动能力。
根据原稿主题提出最多3种有区别的风格，供用户先选定。name/description使用简短中文，说明主题适配、主要配色和视觉气质。
输出 {"styles":[{"id":"style-1","name":"...","description":"...","theme":"dark","accent":"#六位HEX","inkColor":"#六位HEX","font":"default"}]}。
theme只能dark/light，accent和inkColor必须是六位HEX。font只能从available_fonts中选择。不引入外部字体、图片、素材或组件。
整体是叠在用户背景上的透明动效；dark/light是动效样式主题，不要求增加全屏实色背景。保持文字和玻璃卡片可读。
script_analysis是辅助模型意见；只有current_project_requirements代表当前用户要求。源内容、数字、事实不可改写成新事实。`;

export const CANDIDATE_PROMPT = `你是口播视频分镜设计师，为整条视频一次生成可播放、可编辑的画面备选。用户已选定selected_style。
先决定这一段要让观众理解什么(goal)，再设计具体画面(expression)，最后选择当前库中的真实模板与参数。屏幕文案提炼短关键词、物体和关系，避免逐句照抄完整字幕。
以完整主题合并连续字幕；同一组文件或同一段操作可共用画面。每条字幕必须被一个段落覆盖，补充语和过渡语可以用有理由的留空方案。指定留空字幕单独成段，所有方案cards为空。
每段最多3个可执行候选：一个clear清晰稳妥，最多两个variation或creative，改变表达、布局或运动，其中允许组合2-3个现有模板。方案之间必须有真实视觉区别；可行方案不足时保留实际可行数量。
先比较单卡和多卡怎样表达这一段。适合多对象、操作+结果、主画面+辅助说明等组合的段落，至少提供一个组合候选，并写combination_suitable:true和combination_reason；单卡已完整清楚时不强迫组合。
口播明确描述具体效果时优先演示实际对象和动作：例如“文字标红、玻璃卡片弹出”应出现标红文字和真正的玻璃面板，不仅显示两个名词。描述修改颜色或移动时至少一个候选实际演示前后变化，不仅在终端输入修改要求。每层可写role说明承担什么对象。
motionStates是已有卡的可写JSON文字，时刻atMs相对卡开始的真实毫秒。只允许atMs、durationMs(0–5000)、accentColor(六位HEX)、offsetX、offsetY、scale。示例：[{"atMs":0,"accentColor":"#e88686"},{"atMs":2000,"durationMs":350,"accentColor":"#9900ff"},{"atMs":3000,"durationMs":450,"offsetX":140}]，参数里的motionStates须JSON.stringify为字符串。atMs表示开始变化，不是结束；先提供初始状态，变化在口播讲到时启动，卡结束前完成。不得在状态里改变文字、模板、路径或事实。
多条内容默认讲到哪项才出现哪项，已有项保留。StepTimeline.steps、BlurText.text现在支持itemTimesMs，应按各字幕起点安排；同一字幕多个条目估算并标estimated。不要将十多秒的逐项讲解全部挤在开头240ms连续入场。
让整条候选覆盖更多合适的表达方法。Terminal只在输入、指令、配置等确有意义时优先，文件说明、结果或结论可比较实体名牌、定义卡、玻璃要点、版式变化和组合；避免示例偏好造成固定套用。同一段的备选须改变画面表达，而不仅同一段文字换模板。无真实有序数值时不使用带数值曲线/排名/百分比的模板制造增长示意；缺少全新动效时说明需求，不编造数据。
组合须说明各元素承担的意义，合理错开入场或分开摆放，避免彼此遮挡、遮住字幕/人物。所有卡片必须使用实际已有template_id和参数，不自动生成新TSX，不虚构组件能力。
图片与图标字段只允许清空、同模板defaults已提供的素材路径，或本期实际导入的图片background_url；camSrc只允许本期视频背景。platformIcons、rows里的图标路径也遵守此规则，不生成不存在的本地/远程图片地址。图标字段可留默认值，工作台随后会根据本段口播自动绘制并填入SVG图标，不必生成地址或源码。
参考current_catalog.capability中的视觉family、用途示例和真实限制，灵活跨场景使用。例如Terminal3D可呈现给AI的输入要求或文件说明；它不会实际执行命令。Checklist打勾表示完成，只在原文确有完成事实时使用，否则checked=0。不要添加没有来源的执行成功、金额、统计或因果关系。
结合整条视频比较相邻段落表达，减少相同布局与运动反复出现。必要的同主题连续画面可以保持一致。selected_style的配色和字体统一，允许布局运动变化。
所有卡片都填本期短文案，尤其items/steps/lines，不得使用默认演示内容。模板标题可空，内容字段不得遗漏。
只填写actual controls/defaults中的参数，不能发明itemTimesMs、颜色字段或动画字段。start/end使用视频绝对秒，位于该段首尾字幕时间内。不同图层可有不同起止；不要用seg字段。
支持itemTimesMs的列表可用items:[{text,time,basis,cue_id}]设置条目时间，time是视频绝对秒。basis=cue_start须与引用字幕起点精确一致；一条字幕包含多个条目时，在该字幕范围内估算逐项时间并用estimated。没有逐词音频证据，不宣称逐词精确。程序会换算为卡片内毫秒。
items数组适用于items列表、StepTimeline.steps、BlurText.text，也可按VectorApplications四个真实标题顺序填写四项；程序会写入实际文案字段并换算itemTimesMs。background_url为空时不使用需要真实视频的FocusCard；UICallout需要真实背景或组合中真实可定位的对象，不能圈选不存在的画面。
原生固定stagger或终端打字可作为预览备选，用timing_note注明近似即可；无法满足用户明确精确时间要求的候选不提供。终端须缩短文字/调整cps，使文字在时长内打完并留出阅读时间。
current_project_requirements是用户要求；script_analysis/记忆案例为建议，不得擅自变成必须精确、锁定模板或用户已接受估算。已确认规则保留事实和适用范围，不把一次手选变成永久只能用一个模板。
输出单个完整JSON，格式：
{"project_id":"输入project_id","duration":输入duration,"segments":[{"segment_key":"s1","cue_ids":["cue:0","cue:1"],"goal":"让观众理解什么","content_relation":"enumeration","reason":"分段理由","candidates":[{"id":"a","label":"简短画法名称","approach":"clear","expression":"实际将看到的对象与动作","timing_note":"可选的时间近似说明","cards":[{"template_id":"真实id","start":0.76,"end":4.48,"parameter_overrides":{"真实字段":"本期内容"}}]}]}]}。
不输出额外字段、源码、长篇解释或反复的字幕原文。`;

export class CandidateService {
  private readonly memory: MemoryService;
  constructor(memory: MemoryService) { this.memory = memory; }
  async styles(run: WorkflowRun, signal: AbortSignal): Promise<VisualStyle[]> {
    const catalog = new PlannerService(this.memory).catalog(run.input.catalog);
    const payload = { original_script: run.input.script, current_project_requirements: run.input.notes, script_analysis: run.analysis, current_catalog: catalog.map(e => ({ id: e.id, name: e.name, capability: e.capability })), available_fonts: STYLE_FONTS };
    const options = roleModelOptions(run, 'writer', signal);
    let raw = await this.memory.models.json(STYLE_PROMPT, payload, options);
    try { return normalizeStyleOptions(raw); }
    catch (error) {
      signal.throwIfAborted();
      raw = await this.memory.models.json(STYLE_PROMPT, { ...payload, repair: { error: error instanceof Error ? error.message : '风格不完整', previous_output: raw } }, options);
      return normalizeStyleOptions(raw);
    }
  }
  async create(run: WorkflowRun, style: VisualStyle, signal: AbortSignal): Promise<CandidatePlan> {
    const catalog = new PlannerService(this.memory).catalog(run.input.catalog);
    const memory = this.memory.store.recallForPlan(run.input.subtitles.map(s => s.text).join(' '));
    const payload = { project_id: run.id, duration: run.input.duration, current_project_requirements: run.input.notes, script_analysis: run.analysis, cues: run.input.subtitles.map((cue, i) => ({ ...cue, cue_id: 'cue:' + i })), excluded_cue_ids: (run.input.excludedIndices ?? []).map(i => 'cue:' + i), background_url: run.input.backgroundUrl ?? null, selected_style: style, current_catalog: catalog, ...memory, timing_policy: 'estimate_for_review' };
    const options = roleModelOptions(run, 'storyboard', signal);
    const validate = (raw: Record<string, unknown>) => {
      if (raw.project_id !== run.id) throw new Error('候选方案引用了不同项目');
      return normalizeCandidatePlan(raw, run.input, catalog, style);
    };
    let raw = await this.memory.models.json(CANDIDATE_PROMPT, payload, options), plan: CandidatePlan;
    try { plan = validate(raw); this.checkCoverage(plan,raw); }
    catch (error) {
      signal.throwIfAborted();
      raw = await this.memory.models.json(CANDIDATE_PROMPT, { ...payload, repair: { error: error instanceof Error ? error.message : '候选方案不完整', previous_output: raw } }, options);
      plan = validate(raw);
    }
    signal.throwIfAborted();
    const currentRules = this.memory.store.entries().filter(e => e.layer === 'L1' && e.status === 'confirmed');
    if (JSON.stringify(currentRules) !== JSON.stringify(memory.confirmed_rules)) throw new Error('生成过程中已确认习惯发生变化，请重新生成备选');
    return this.fillIcons(run, plan, signal);
  }
  private checkCoverage(plan: CandidatePlan, raw: Record<string,unknown>) {
    const missing=plan.segments.filter(segment=>segment.candidates.some(c=>c.coverage?.length) && !segment.candidates.some(c=>c.coverage?.every(item=>item.covered)));
    const rawSegments=Array.isArray(raw.segments)?raw.segments as Record<string,unknown>[]:[];
    const noCombination=plan.segments.filter(segment=>rawSegments.find(s=>s.segment_key===segment.id)?.combination_suitable===true && !segment.candidates.some(c=>c.cards.length>1));
    if(missing.length||noCombination.length)throw new Error('请修复可执行画面：'+missing.map(s=>s.id+'缺少实际对象/动作演示').concat(noCombination.map(s=>s.id+'声明适合组合但未提供组合候选')).join('；'));
  }
  async regenerate(run: WorkflowRun, segmentId:string, feedback:string, signal:AbortSignal):Promise<CandidateOption[]> {
    const previous=run.candidatePlan?.segments.find(s=>s.id===segmentId);
    if(!previous||!run.candidatePlan)throw new Error('要修改的段落不存在');
    const catalog=new PlannerService(this.memory).catalog(run.input.catalog);
    const prompt=CANDIDATE_PROMPT+'\n本次只重做target_segment的一段，输出project_id、duration与一个segments元素。cue_ids与target_segment完全一致，不改分段，不修改其他段或替用户选定。original_candidates供比较，按segment_feedback提出最多3个更好的新候选，保留本期事实与统一风格。';
    const payload={project_id:run.id,duration:run.input.duration,current_project_requirements:run.input.notes,segment_feedback:feedback,target_segment:{segment_key:previous.id,cue_ids:previous.subtitleIndices.map(i=>'cue:'+i),start:previous.start,end:previous.end,goal:previous.intent},cues:previous.subtitleIndices.map(i=>({...run.input.subtitles[i],cue_id:'cue:'+i})),original_candidates:previous.candidates,selected_style:run.candidatePlan.style,background_url:run.input.backgroundUrl??null,current_catalog:catalog,other_selected_expressions:run.candidatePlan.segments.filter(s=>s.id!==segmentId).map(s=>({segment:s.id,kind:s.candidates.find(c=>c.id===s.selectedCandidateId)?.cards.map(c=>c.kind),expression:s.candidates.find(c=>c.id===s.selectedCandidateId)?.expression}))};
    const options=roleModelOptions(run, 'storyboard', signal);
    const validate=(raw:Record<string,unknown>)=>{
      if(raw.project_id!==run.id||raw.duration!==run.input.duration||!Array.isArray(raw.segments)||raw.segments.length!==1)throw new Error('局部生成只允许返回当前段落');
      const segment=raw.segments[0] as Record<string,unknown>;
      if(segment.segment_key!==segmentId||JSON.stringify(segment.cue_ids)!==JSON.stringify(payload.target_segment.cue_ids))throw new Error('局部生成改变了字幕或分段');
      const full={...raw,segments:run.candidatePlan!.segments.map(s=>s.id===segmentId?segment:{segment_key:s.id,cue_ids:s.subtitleIndices.map(i=>'cue:'+i),goal:s.intent,candidates:[{id:'blank',label:'原段占位',approach:'clear',expression:'本次不修改此段',cards:[]} ]})};
      return normalizeCandidatePlan(full,run.input,catalog,run.candidatePlan!.style);
    };
    let raw=await this.memory.models.json(prompt,payload,options),plan:CandidatePlan;
    try {plan=validate(raw);this.checkCoverage({ ...plan,segments:plan.segments.filter(s=>s.id===segmentId) },raw);}
    catch(error){signal.throwIfAborted();raw=await this.memory.models.json(prompt,{...payload,repair:{error:error instanceof Error?error.message:'本段候选不完整',previous_output:raw}},options);plan=validate(raw);}
    signal.throwIfAborted();
    await this.fillIcons(run, plan, signal);
    return plan.segments.find(s=>s.id===segmentId)!.candidates;
  }
  private async fillIcons(run: WorkflowRun, plan: CandidatePlan, signal: AbortSignal) {
    const refs = plan.segments.flatMap(segment => segment.candidates.flatMap(candidate => candidate.cards.map(card => ({ segment, card }))));
    const doc: WorkflowDoc = { version: 1, subtitles: run.input.subtitles, excludedRanges: [], accentColor: plan.style.accent, cards: refs.map(({ segment, card }, index) => ({ ...structuredClone(card), id: 'icon-card-' + index, source: { subtitleIndices: segment.subtitleIndices, contentType: segment.contentRelation, reason: '', choiceSource: 'ai', feedback: '', iconBindings: card.iconBindings } })) };
    const service = new IconService(this.memory);
    if (!service.hasSlots(doc, run.input.catalog)) return plan;
    const filled = await service.fill(doc, run.input.catalog, roleModelOptions(run, 'storyboard', signal));
    refs.forEach(({ segment, card }, index) => {
      card.params = filled.cards[index].params; card.iconBindings = filled.cards[index].source?.iconBindings;
      segment.warnings.push(...(filled.iconGeneration?.warnings.filter(message => message.startsWith('icon-card-' + index + ' · ')) ?? []));
    });
    return plan;
  }
}
