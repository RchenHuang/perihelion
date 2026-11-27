export async function workflowApi<T>(endpoint: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/workflow/' + endpoint, {
    ...(body === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)}),
    cache:'no-store',
  });
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('口播制作需要本地服务，请重新启动工作台');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '制作操作没有完成');
  return result as T;
}

export async function uploadWorkflowMedia(file: File): Promise<string> {
  const filename = crypto.randomUUID() + '-' + file.name.slice(-40);
  const response = await fetch('/api/media', {method:'POST',headers:{'x-filename':encodeURIComponent(filename),'Content-Type':'application/octet-stream'},body:file});
  const result = await response.json();
  if (!response.ok || !result.url) throw new Error(result.error || '素材没有上传成功');
  return result.url;
}

export function audioDuration(file: File): Promise<number> {
  return new Promise((resolve,reject) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const finish = (error?: string) => {
      clearTimeout(timer); URL.revokeObjectURL(url);
      audio.removeAttribute('src'); audio.load();
      if (error) reject(new Error(error));
    };
    const timer = setTimeout(()=>finish('读取音频时长超时，请换用 WAV、MP3 或 M4A'),15000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      if (!Number.isFinite(duration) || duration <= 0) finish('音频时长无效');
      else {finish();resolve(duration);}
    };
    audio.onerror = () => finish('浏览器无法读取这份音频，请换用 WAV、MP3 或 M4A');
    audio.src = url;
  });
}
