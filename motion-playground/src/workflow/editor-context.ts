import type {WorkflowRun,WorkflowDoc,WorkflowDecisionEvent} from './types.js';

export interface WorkflowEditorContext {
  runId:string;
  runRevision:number;
  projectRevision:number;
  appliedAt:string;
  sourceDoc:WorkflowDoc;
  decisionEvents:WorkflowDecisionEvent[];
}
export function editorContext(run:WorkflowRun):WorkflowEditorContext {
  if(!run.doc)throw new Error('当前制作还没有可预览的方案');
  return {runId:run.id,runRevision:run.revision,projectRevision:run.planRevision,appliedAt:new Date().toISOString(),sourceDoc:structuredClone(run.doc),decisionEvents:structuredClone(run.decisionEvents)};
}
/** 预览字幕和来源解释不属于可保存的人工动效修改。 */
export function hasWorkflowEdits(context:WorkflowEditorContext|null,doc:WorkflowDoc|null):boolean {
  if(!context||!doc)return false;
  const editable=(value:WorkflowDoc)=>JSON.stringify({
    theme:value.theme,glow:value.glow,font:value.font,inkColor:value.inkColor,accentColor:value.accentColor,
    cards:value.cards.filter(card=>card.kind!=='caption-track').map(card=>({
      id:card.id,kind:card.kind,start:card.start,end:card.end,seg:card.seg,
      params:Object.fromEntries(Object.keys(card.params).sort().map(key=>[key,card.params[key]])),
    })),
  });
  return editable(context.sourceDoc)!==editable(doc);
}
function fingerprint(value:unknown) {
  const text=JSON.stringify(value);let n=2166136261;
  for(let i=0;i<text.length;i++)n=Math.imul(n^text.charCodeAt(i),16777619);
  return (n>>>0).toString(16);
}
/** 同一人工结果使用稳定事件，不因再次导出变成另一份学习证据。 */
export function editorProvenance(context:WorkflowEditorContext|null,doc:WorkflowDoc|null) {
  if(!context||!doc)return {};
  const events:WorkflowDecisionEvent[]=doc.cards.filter(c=>c.kind!=='caption-track').flatMap(card=>{
    const before=context.sourceDoc.cards.find(c=>c.id===card.id);
    const fields=['kind','start','end',...new Set([...Object.keys(before?.params??{}),...Object.keys(card.params??{})].map(k=>'params.'+k))].filter(field=>{
      const value=(c:typeof card|undefined)=>field.startsWith('params.')?c?.params[field.slice(7)]:c?.[field as 'kind'|'start'|'end'];
      return JSON.stringify(value(before))!==JSON.stringify(value(card));
    });
    if(!fields.length)return [];
    return [{id:`editor:${context.runId}:${context.projectRevision}:${card.id}:${fingerprint({before,after:card})}`,cardId:card.id,actor:'user',origin:'user_manual',scope:'project',changedFields:fields,baseRevision:context.projectRevision,resultRevision:context.projectRevision+1,createdAt:context.appliedAt,before:before as unknown as Record<string,unknown>,after:card as unknown as Record<string,unknown>}];
  });
  return {runId:context.runId,projectRevision:context.projectRevision,decisionEvents:[...context.decisionEvents,...events]};
}
