import {useEffect, useRef, useState} from 'react';

export interface PersonCutoutControlProps {
  value: unknown; onChange: (value: string) => void; sourceSrc: string;
  start?: number; duration?: number; fps?: number; maxWidth?: number; label?: string;
}
interface CutoutMetadata {sourceSrc: string; sourceStart: number; requestedDuration: number; fps: number; requestedMaxWidth?: number; frames?: string[]}
interface CutoutJob {jobId: string; status: 'processing' | 'complete' | 'failed' | 'cancelled'; progress: number; frame: number; total: number; manifestSrc?: string; error?: string}
export function personCutoutMatches(metadata: CutoutMetadata, request: {src: string; start: number; duration: number; fps: number; maxWidth?: number}) {
  return metadata.sourceSrc === request.src && Math.abs(metadata.sourceStart - request.start) < .001 && Math.abs(metadata.requestedDuration - request.duration) < .001 && metadata.fps === request.fps && (metadata.requestedMaxWidth === undefined || metadata.requestedMaxWidth === request.maxWidth);
}
async function jsonResponse(response: Response) {
  const result = await response.json() as CutoutJob & {error?: string};
  if (!response.ok) throw new Error(result.error || '人物分离服务未响应，请重试');
  return result;
}
function waitForPoll(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {clearTimeout(timer); reject(new DOMException('已取消', 'AbortError'));};
    const timer = setTimeout(() => {signal.removeEventListener('abort', onAbort); resolve();}, 500);
    signal.addEventListener('abort', onAbort, {once: true});
    if (signal.aborted) onAbort();
  });
}

/** Keeps an old matte until a new job succeeds; source metadata makes stale foreground visible. */
export function PersonCutoutControl({value, onChange, sourceSrc, start = 0, duration = 5, fps = 12, maxWidth = 1920, label = '人物前景'}: PersonCutoutControlProps) {
  const [job, setJob] = useState<CutoutJob | null>(null), [error, setError] = useState('');
  const [metadata, setMetadata] = useState<CutoutMetadata | null>(null), [metadataError, setMetadataError] = useState('');
  const manifestSrc = typeof value === 'string' ? value : '';
  const controller = useRef<AbortController | null>(null), jobId = useRef(''), generation = useRef(0), busy = useRef(false);
  const request = {src: sourceSrc, start, duration, fps, maxWidth};
  const signature = JSON.stringify(request);
  const currentSignature = useRef(signature); currentSignature.current = signature;
  const cancel = () => {
    generation.current++; busy.current = false; controller.current?.abort();
    const id = jobId.current; jobId.current = '';
    if (id) void fetch(`/api/person-cutout/${id}`, {method: 'DELETE'}).catch(() => {});
    setJob(previous => previous ? {...previous, status: 'cancelled', error: '人物前景分离已取消'} : null);
  };
  useEffect(() => {
    if (busy.current) {cancel(); setError('素材或处理区间已修改，请重新分离人物前景');}
    // The signature intentionally includes the selected source and processing interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  useEffect(() => () => {
    generation.current++; controller.current?.abort();
    if (jobId.current) void fetch(`/api/person-cutout/${jobId.current}`, {method: 'DELETE'}).catch(() => {});
  }, []);
  useEffect(() => {
    let active = true;
    setMetadata(null); setMetadataError('');
    if (!manifestSrc) return;
    if (!/^\/person-cutouts\/[a-f0-9]{24}\/manifest\.json$/.test(manifestSrc)) {setMetadataError('人物前景地址无效，请重新分离'); return;}
    void fetch(manifestSrc, {cache: 'no-store'}).then(async response => {
      if (!response.ok) throw new Error('已有的人物前景读取失败，请重新分离');
      const data = await response.json() as CutoutMetadata;
      if (active) setMetadata(data);
    }).catch(cause => {if (active) setMetadataError(cause instanceof Error ? cause.message : '人物前景读取失败');});
    return () => {active = false;};
  }, [manifestSrc]);

  const process = async () => {
    if (busy.current) return;
    const run = ++generation.current, captured = signature;
    const abort = new AbortController(); controller.current = abort; busy.current = true;
    setError(''); setJob({jobId: '', status: 'processing', progress: 0, frame: 0, total: Math.ceil(duration * fps)});
    try {
      // Let the short POST return its id even if the component is closed meanwhile,
      // so cancellation can stop the native task rather than leaving it orphaned.
      let state = await jsonResponse(await fetch('/api/person-cutout', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: captured}));
      if (generation.current !== run || currentSignature.current !== captured) {if (state.status === 'processing') await fetch(`/api/person-cutout/${state.jobId}`, {method: 'DELETE'}); return;}
      jobId.current = state.jobId;
      while (state.status === 'processing') {
        setJob(state); await waitForPoll(abort.signal);
        state = await jsonResponse(await fetch(`/api/person-cutout/${state.jobId}`, {signal: abort.signal, cache: 'no-store'}));
      }
      if (generation.current !== run || currentSignature.current !== captured) return;
      setJob(state);
      if (state.status !== 'complete' || !state.manifestSrc) throw new Error(state.error || '人物前景未生成，请重试');
      onChange(state.manifestSrc);
    } catch (cause) {
      if (generation.current === run) {setError(cause instanceof Error ? cause.message : '人物分离失败'); setJob(previous => previous ? {...previous, status: 'failed'} : null);}
    } finally {
      if (generation.current === run) {busy.current = false; jobId.current = ''; controller.current = null;}
    }
  };
  const working = job?.status === 'processing';
  const stale = metadata !== null && !personCutoutMatches(metadata, request);
  return <div className="ctrl person-cutout-control">
    <div className="ctrl-head"><span>{label}</span></div>
    <div style={{display: 'flex', flexWrap: 'wrap', gap: 8}}>
      <button type="button" className="video-btn" disabled={working || !sourceSrc} onClick={() => void process()}>{working ? '正在分离人物…' : manifestSrc ? '重新分离人物前景' : '分离人物前景'}</button>
      {working && <button type="button" className="video-btn video-btn--clear" onClick={cancel}>取消</button>}
      {manifestSrc && !working && <button type="button" className="video-btn video-btn--clear" onClick={() => {onChange(''); setJob(null); setError('');}}>清除前景</button>}
    </div>
    {!sourceSrc && <div className="demo-src">先选择要显示的人物图片或视频，再分离前景。</div>}
    {working && <div role="status" style={{marginTop: 8}}><progress max={1} value={job.progress} style={{width: '100%'}}/><div className="demo-src">{Math.round(job.progress * 100)}% · {job.frame}/{job.total} 帧，本机处理，不上传素材</div></div>}
    {job?.status === 'cancelled' && <div role="status" className="demo-src">已取消，本次结果未应用。</div>}
    {error && <div role="alert" style={{color: '#ef8b8b', marginTop: 8}}>{error}</div>}
    {metadataError && <div role="alert" style={{color: '#ef8b8b', marginTop: 8}}>{metadataError}</div>}
    {stale && <div role="alert" style={{color: '#e7c983', marginTop: 8}}>人物前景与当前素材或处理区间不一致，请重新分离。旧前景文件仍保留。</div>}
    {metadata && !stale && <div role="status" className="demo-src">人物前景已就绪。细发丝、手部或遮挡边缘请结合原片预览。</div>}
    {metadata?.frames?.[0] && <img src={metadata.frames[0]} alt="人物前景预览" style={{display: 'block', width: 160, height: 90, objectFit: 'contain', marginTop: 8, background: 'repeating-conic-gradient(#30323a 0 25%, #1b1d24 0 50%) 0 / 16px 16px'}}/>}
    <div className="demo-src">生成透明 PNG 帧供预览和导出共用；换人物素材、起播点、时长或帧率后，请重新分离。</div>
  </div>;
}
