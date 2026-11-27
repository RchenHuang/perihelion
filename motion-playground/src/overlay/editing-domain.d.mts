import type { SrtLine } from './srt.js';
import type { Control } from '../effects/types.js';
import type { TemplateCapability } from '../effects/template-usage.js';
import type { IconBinding, IconReport } from '../effects/icon-assets.js';
export interface CatalogEntry { id: string; name: string; description: string; group: string; tags: string[]; defaults: Record<string, unknown>; controls: Control[]; capability?: TemplateCapability; }
export interface PlanSegment { id: string; subtitleIndices: number[]; start: number; end: number; text: string; kind: string | null; params: Record<string, unknown>; contentType: string; reason: string; memoryIds: string[]; choiceSource: 'ai' | 'user'; feedback: string; timingNote?: string; itemCueIndices?: number[]; iconBindings?: Record<string, IconBinding>; }
export interface EditingPlan { id: string; name: string; subtitles: SrtLine[]; duration: number; fps: number; notes: string; excludedIndices: number[]; segments: PlanSegment[]; originalSegments?: PlanSegment[]; revision: number; createdAt?: string; updatedAt?: string; iconGeneration?: IconReport; }
export const CONTENT_TYPES: string[];
export function validateSubtitles(lines: SrtLine[], duration: number): void;
export function validateExcludedIndices(indices: number[], lines: SrtLine[]): number[];
export function isExcluded(t: number, ranges?: {start:number;end:number}[]): boolean;
export function rangesForIndices(lines: SrtLine[], indices: number[]): {start:number;end:number;text:string}[];
export function locateSentence(lines: SrtLine[], sentence: string): number[];
export function normalizePlan(raw: unknown, input: Omit<EditingPlan, 'segments'>, catalog: CatalogEntry[]): EditingPlan;
export function planToOverlay(plan: EditingPlan, catalog: CatalogEntry[]): {version:1;theme:'dark';duration:number;fps:number;projectId:string;projectName:string;subtitles:SrtLine[];excludedRanges:{start:number;end:number;text:string}[];iconGeneration?:IconReport;cards:{id:string;kind:string;start:number;end:number;params:Record<string,unknown>;source:{subtitleIndices:number[];contentType:string;reason:string;choiceSource:'ai'|'user';feedback:string;iconBindings?:Record<string,IconBinding>}}[]};
export function parseItemTimes(value: unknown): number[];
