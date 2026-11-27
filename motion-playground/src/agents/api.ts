export async function agentApi<T>(route: string, input?: unknown): Promise<T> {
  const response = await fetch('/api/agents/' + route, input === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Overlay-Agent': '1' }, body: JSON.stringify(input) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Agent 操作失败');
  return value as T;
}
