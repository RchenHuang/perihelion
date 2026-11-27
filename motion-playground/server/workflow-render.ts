/// <reference lib="dom" />
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import puppeteer, { type CDPSession } from 'puppeteer';
import { observation } from './observability.js';
import { parseMotionStates } from '../src/overlay/motion-states.js';
import { itemTimingSpeed } from '../src/effects/hud/timedItems.js';
import type { WorkflowDoc as OverlayDoc, WorkflowEvidence, WorkflowIssue } from '../src/workflow/types.js';

export interface RenderRegion { cardId:string; text:string; x:number; y:number; width:number; height:number; opacity:number; clipped:boolean; transitioning?:boolean; color?:string }
export interface RenderEvidence extends WorkflowEvidence { issues:WorkflowIssue[] }
export interface CaptureOptions {
  root:string; baseUrl:string; doc:OverlayDoc; runId:string; revision:number;
  signal?:AbortSignal;
  background?:{path:string;kind:'image'|'video'};
  maxSamples?:number;
}

/** 事件附近的限量样本；实际时刻按审片渲染步长记录，不声称覆盖全部输出帧。 */
export function evidenceTimes(doc:OverlayDoc,maxSamples=12):number[] {
  const duration = doc.duration ?? Math.max(0,...doc.cards.map(c => c.end));
  const basics:number[] = [], details:number[] = [];
  for (const card of doc.cards) {
    const safeEnd = Math.max(card.start,card.end-0.35);
    basics.push(Math.min(safeEnd,card.start+Math.min(0.65,(card.end-card.start)/2)));
    details.push(safeEnd);
    const p = card.params;
    try { for(const state of parseMotionStates(p.motionStates)) details.push(card.start+(state.atMs+(state.durationMs??0))/1000+.12); } catch { /* 参数检查报告非法动作状态。 */ }
    const speed = Number(p.speed) > 0 ? Number(p.speed) : 1;
    const itemSpeed = itemTimingSpeed(card.kind, p.speed);
    if (p.itemTimesMs) details.push(...String(p.itemTimesMs).split(/[,，\s]+/).filter(Boolean).map(v => card.start+Number(v)/1000/itemSpeed+0.3));
    if (card.kind === 'cost-drop') details.push(card.start+(Number(p.animationMs)||1600)/1000/speed+0.1);
    if (card.kind === 'vector-applications') {
      if (p.showGrid !== false && !p.itemTimesMs) details.push(...[0.7,1.8,3].map(n => card.start+n*(Number(p.stepMs)||1000)/1000/speed+0.4));
      if (p.showDocument !== false) details.push(card.start+(Number(p.docAt ?? 8.1)+0.9)/speed);
      if (p.showEnterprise !== false) details.push(card.start+(Number(p.enterpriseAt ?? 10.4)+0.9+(Number(p.countMs)||2500)/1000)/speed);
    }
  }
  const within = (times:number[]) => [...new Set(times.filter(n => Number.isFinite(n) && n >= 0 && n < duration).map(n => Math.round(n*1000)/1000))];
  const first = within(basics);
  const limit = Math.max(1,Math.min(24,Math.floor(maxSamples)));
  const selected = first.length > limit ? Array.from({length:limit},(_,i) => first[Math.round(i*(first.length-1)/Math.max(1,limit-1))]) : first;
  for (const time of within(details)) if (selected.length < limit && !selected.includes(time)) selected.push(time);
  return [...new Set(selected)].sort((a,b) => a-b);
}

function backgroundSource(root:string,background:CaptureOptions['background'],at:number):string | null {
  if (!background) return null;
  const actual = fs.realpathSync(background.path);
  const roots = [path.join(root,'public','_media'),path.join(root,'public','demo')].filter(p => fs.existsSync(p)).map(p => fs.realpathSync(p)+path.sep);
  if (!roots.some(dir => actual.startsWith(dir))) throw new Error('审片背景必须来自当前项目已上传的素材目录。');
  if (background.kind === 'image') {
    const mime = new Map([['.png','image/png'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.webp','image/webp']]).get(path.extname(actual).toLowerCase());
    if (!mime || fs.statSync(actual).size > 30_000_000) throw new Error('审片背景图片格式或大小不支持。');
    return `data:${mime};base64,${fs.readFileSync(actual).toString('base64')}`;
  }
  if (!['.mp4','.mov','.webm','.mkv'].includes(path.extname(actual).toLowerCase())) throw new Error('审片背景视频格式不支持。');
  const result = spawnSync('ffmpeg',['-v','error','-ss',String(at),'-i',actual,'-frames:v','1','-vf','scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080','-f','image2pipe','-vcodec','png','pipe:1'],{encoding:null,maxBuffer:20_000_000,timeout:15_000});
  if (result.status !== 0 || !result.stdout.length) throw new Error('背景视频在该时刻无法抽帧，不能确认背景适配。');
  return `data:image/png;base64,${result.stdout.toString('base64')}`;
}

function budgetExpired(client:CDPSession) {
  return new Promise<void>((resolve,reject) => {
    const expired = () => {clearTimeout(timer);resolve();};
    const timer = setTimeout(() => {client.off('Emulation.virtualTimeBudgetExpired',expired);reject(new Error('审片渲染器没有推进时间，请重试。'));},15_000);
    client.once('Emulation.virtualTimeBudgetExpired',expired);
  });
}

export function captureEvidence(options:CaptureOptions):Promise<RenderEvidence> {
  return observation('render.evidence', { runId: options.runId, revision: options.revision, input: { maxSamples: options.maxSamples ?? 12 } }, () => captureEvidenceObserved(options));
}
async function captureEvidenceObserved(options:CaptureOptions):Promise<RenderEvidence> {
  const {root,baseUrl,doc,runId,revision,signal,background} = options;
  const base = new URL(baseUrl);
  if (base.protocol !== 'http:' || !['localhost','127.0.0.1','[::1]'].includes(base.hostname)) throw new Error('审片只能使用本地 Overlay Studio 渲染页面。');
  if (!/^[\w:-]{1,100}$/.test(runId) || !Number.isInteger(revision) || revision < 1) throw new Error('审片任务或版本无效。');
  const duration = doc.duration ?? Math.max(0,...doc.cards.map(c => c.end));
  if (!Number.isFinite(duration) || duration <= 0 || duration > 14400) throw new Error('审片视频时长无效。');
  if (doc.fps !== undefined && (!Number.isFinite(doc.fps) || doc.fps < 1 || doc.fps > 120)) throw new Error('审片视频帧率无效。');
  const id = randomUUID();
  const dir = path.join(root,'.memory','workflow-evidence',runId,`${revision}-${id}`);
  const evidence:RenderEvidence = {id,runId,revision,snapshotHash:createHash('sha256').update(JSON.stringify(doc)).digest('hex'),frames:[],issues:[],checks:[]};
  const renderFps = Math.min(12,doc.fps ?? 30);
  const frameIndices = [...new Set(evidenceTimes(doc,options.maxSamples).map(at => Math.min(Math.ceil(at*renderFps),Math.max(0,Math.ceil(duration*renderFps)-1))))];
  const lastIndex = Math.max(0,...frameIndices);
  if (lastIndex > 12000) throw new Error('本期过长，请先分段审片；第一版不会声称已检查未采样的画面。');
  signal?.throwIfAborted();
  fs.mkdirSync(dir,{recursive:true});
  const startedAt = Date.now();
  const browser = await puppeteer.launch({headless:true,timeout:30_000,args:['--force-color-profile=srgb','--disable-background-timer-throttling','--run-all-compositor-stages-before-draw','--disable-lcd-text']}).catch(error=>{
    fs.rmSync(dir,{recursive:true,force:true});
    throw error;
  });
  const abort = () => {void browser.close().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  let backgroundError = background ? '' : '未提供背景，只能检查动效自身；棋盘格仅用于辨认透明区域。';
  let hasEmbeddedVideo = false;
  try {
    signal?.throwIfAborted();
    const page = await browser.newPage();
    await page.setViewport({width:1920,height:1080,deviceScaleFactor:1});
    const client = await page.createCDPSession();
    await page.evaluateOnNewDocument((source:string) => {
      (window as unknown as {__EXPORT_DOC:string}).__EXPORT_DOC = source;
      Object.defineProperty(window,'__fxClockRate',{get:() => 1,set:() => {},configurable:true});
    },JSON.stringify(doc));
    await page.goto(new URL('/?export=1',base).href,{waitUntil:'networkidle0',timeout:30_000});
    await page.waitForFunction('typeof window.__startExport === "function"',{timeout:15_000});
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      const mat = document.createElement('div');mat.id='workflow-review-background';
      Object.assign(mat.style,{position:'fixed',inset:'0',zIndex:'0',backgroundColor:'#20252b',backgroundImage:'linear-gradient(45deg,#343a40 25%,transparent 25%),linear-gradient(-45deg,#343a40 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#343a40 75%),linear-gradient(-45deg,transparent 75%,#343a40 75%)',backgroundSize:'40px 40px',backgroundPosition:'0 0,0 20px,20px -20px,-20px 0'});
      document.body.prepend(mat);
      const stage = document.querySelector<HTMLElement>('.stage');if(stage) stage.style.zIndex='1';
    });
    await client.send('Emulation.setVirtualTimePolicy',{policy:'pause'});
    await page.evaluate(() => (window as unknown as {__startExport:()=>void}).__startExport());
    for (let index=0;index<=lastIndex;index++) {
      signal?.throwIfAborted();
      if (Date.now()-startedAt > 180_000) throw new Error('审片采帧超过三分钟，请分段重试。');
      const at = index/renderFps;
      await page.evaluate((time:number) => {
        const runtime = window as unknown as {__setExportT?:(t:number)=>void;__seekVideos?:(t:number)=>void;__prepareExportAnimations?:()=>void};
        runtime.__setExportT?.(time);runtime.__seekVideos?.(time);
        // 先落实初始/目标样式，建立新CSS transition，随后暂停。否则虚拟
        // 时间推进后才发现新动画，会把“动画未启动”误当作稳定展示。
        if(!runtime.__prepareExportAnimations)throw new Error('导出页面未包含同步动画接口，请刷新服务后重试。');
        runtime.__prepareExportAnimations();
      },at);
      const pending = budgetExpired(client);
      await client.send('Emulation.setVirtualTimePolicy',{policy:'advance',budget:1000/renderFps});
      await pending;
      // 与正式导出相同：暂停每个CSS动画并显式推进，不能把跳转时间当动画已播放。
      await page.evaluate((ms:number) => {
        const advance=(window as unknown as {__advanceExportAnimations?:(ms:number)=>void}).__advanceExportAnimations;
        if(!advance)throw new Error('导出页面未包含同步动画接口，请刷新服务后重试。');
        advance(ms);
      },1000/renderFps);
      if (!frameIndices.includes(index)) continue;
      hasEmbeddedVideo ||= await page.evaluate(() => document.querySelectorAll('img[data-fx-vidimg],video').length > 0);
      for(let attempt=0;attempt<30;attempt++) {
        const waiting = await page.evaluate(() => {
          const runtime=window as unknown as {__pendingVidFrames?:()=>number};
          return runtime.__pendingVidFrames?.() ?? 0;
        });
        if(!waiting) break;
        if(attempt===29) throw new Error('审片画面的素材尚未就绪，未保存不完整画面。');
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      if (background && !backgroundError) {
        try {
          const source = backgroundSource(root,background,at);
          await page.evaluate(async(imageSource:string) => {
            const mat=document.getElementById('workflow-review-background')!;
            let image=mat.querySelector<HTMLImageElement>('img');
            if(!image){image=document.createElement('img');Object.assign(image.style,{width:'100%',height:'100%',objectFit:'cover'});mat.append(image);}
            image.src=imageSource;await image.decode();
          },source!);
        } catch(error) {backgroundError=error instanceof Error ? error.message:'背景适配未检查';await page.evaluate(() => document.querySelector('#workflow-review-background img')?.remove());}
      }
      const regions = await page.evaluate(() => {
        const output:RenderRegion[]=[];
        for(const wrapper of document.querySelectorAll<HTMLElement>('[data-review-card-id]')) {
          const walker=document.createTreeWalker(wrapper,NodeFilter.SHOW_TEXT);
          let text:Node|null;
          while((text=walker.nextNode())) {
            if(!text.textContent?.trim() || !text.parentElement) continue;
            let opacity=1, clipped=false, transitioning=false;
            const range=document.createRange();range.selectNodeContents(text);
            const box=range.getBoundingClientRect();
            if(!box.width || !box.height) continue;
            for(let parent:HTMLElement|null=text.parentElement;parent && parent!==document.body;parent=parent.parentElement) {
              const style=getComputedStyle(parent);opacity*=Number(style.opacity);
              // paused 表示由采帧脚本接管，不表示动画已经结束。mask揭示
              // 的 transform 尚未走完时，文字超出其遮罩属于入场过程。
              for(const animation of parent.getAnimations()) {
                const effect=animation.effect;
                if(!(effect instanceof KeyframeEffect)) continue;
                const keys=effect.getKeyframes();
                const moving=keys.some(key=>'transform' in key||'translate' in key||'clipPath' in key);
                const finish=effect.getComputedTiming().endTime;
                const elapsed=Number(animation.currentTime??0);
                if(moving&&typeof finish==='number'&&elapsed<finish-.5) transitioning=true;
              }
              if(style.display==='none' || style.visibility==='hidden') {opacity=0;break;}
              if(/hidden|clip/.test(style.overflowX+' '+style.overflowY)) {
                const bounds=parent.getBoundingClientRect();
                if(box.left < bounds.left-1 || box.top < bounds.top-1 || box.right > bounds.right+1 || box.bottom > bounds.bottom+1) clipped=true;
              }
            }
            if(opacity<0.15) continue;
            output.push({cardId:wrapper.dataset.reviewCardId!,text:text.textContent.trim().slice(0,400),x:box.x,y:box.y,width:box.width,height:box.height,opacity,clipped,transitioning,color:getComputedStyle(text.parentElement).color});
            if(output.length>=500) return output;
          }
        }
        return output;
      });
      const frameId = `${id}-${String(evidence.frames.length+1).padStart(2,'0')}`;
      const file = path.join(dir,`${frameId}.png`);
      await page.screenshot({path:file,omitBackground:true});
      const frame = {id:frameId,at,path:file,imageUrl:`/api/workflow/evidence/${encodeURIComponent(runId)}/${path.basename(file)}`,dataUrl:`data:image/png;base64,${fs.readFileSync(file).toString('base64')}`,cardIds:[...new Set(regions.map(r => r.cardId))],regions};
      evidence.frames.push(frame);
      for(const region of regions) {
        const card=doc.cards.find(c=>c.id===region.cardId);
        // 入场/退场过程局部越界可能是设计，客观裁切只检查稳定展示区间。
        if(!card || region.transitioning || at < card.start+0.6 || at > card.end-Math.min(.3,(card.end-card.start)/4)) continue;
        if(region.clipped || region.x < -2 || region.y < -2 || region.x+region.width > 1922 || region.y+region.height > 1082) {
          if(evidence.issues.some(i=>i.cardId===card.id && i.type==='text-clipping')) continue;
          evidence.issues.push({id:randomUUID(),type:'text-clipping',level:'error',cardId:card.id,segmentId:card.id,at,message:`实际画面中文字「${region.text.slice(0,40)}」被裁切或超出画布。`,subtitleIndices:card.source?.subtitleIndices,evidenceRefs:[frameId],verdict:'supported',repair:'automatic'});
        }
      }
    }
    evidence.checks = [
      {type:'actual-render-frames',status:'checked',reason:`真实ExportView连续推进CSS时间，保留${evidence.frames.length}帧；审片步长${(1/renderFps).toFixed(3)}秒，并非全帧视觉检查。`},
      {type:'text-geometry',status:'checked',reason:'只检查已采样的可见文字；仍处于transform或mask过渡的区域保留为动态过程，不作稳定裁切结论。'},
      {type:'background-composition',status:backgroundError ? 'unavailable':'checked',reason:backgroundError || '使用提供背景在相同时间合成关键帧，画幅采用cover；人物保护区域仍需视觉判定。'},
      ...(hasEmbeddedVideo ? [{type:'embedded-video',status:'unavailable' as const,reason:'本轮没有正式导出所需的内置视频逐帧清单，不能确认人物或视频窗内容；此类模板需完整素材导出后人工复核。'}] : []),
      {type:'audio-word-alignment',status:'unavailable',reason:'画面证据不包含字词音频对齐或口型检测，不能宣称精确音画同步。'},
      {type:'full-temporal-review',status:'unavailable',reason:'限量关键帧不能完全验证所有短暂遮挡、节奏或退场过程。'},
    ];
    const persisted = {...evidence,frames:evidence.frames.map(({dataUrl,...frame}) => {void dataUrl;return frame;})};
    fs.writeFileSync(path.join(dir,'evidence.json'),JSON.stringify(persisted,null,2));
    return evidence;
  } catch(error) {
    fs.rmSync(dir,{recursive:true,force:true});
    throw error;
  } finally {
    signal?.removeEventListener('abort',abort);
    await browser.close();
  }
}
