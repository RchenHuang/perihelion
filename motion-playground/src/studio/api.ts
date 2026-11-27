import type { StudioAttachment, StudioProject } from './types';

export async function studioApi<T>(route: string, input?: unknown): Promise<T> {
  const response = await fetch('/api/studio/' + route, {
    cache: 'no-store',
    ...(input === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Overlay-Agent': '1' }, body: JSON.stringify(input) }),
  });
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('制作助手需要本地服务，请重新启动工作台。');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '操作没有完成，请稍后重试。');
  return result as T;
}

export async function uploadStudioMedia(projectId: string, file: File): Promise<{ attachment: StudioAttachment; project: StudioProject }> {
  const response = await fetch('/api/studio/upload?projectId=' + encodeURIComponent(projectId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(file.name), 'X-Overlay-Agent': '1' },
    body: file,
  });
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('素材上传需要本地服务，请重新启动工作台。');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '素材上传失败。');
  return result;
}
