export async function memoryApi<T>(endpoint: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/memory/' + endpoint, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('记忆功能需要本地服务，请使用本地启动器打开');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? '记忆操作没有完成');
  return result as T;
}
