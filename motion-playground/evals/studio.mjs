/** Task-level adapter for the current Studio: execution stays inside QualityLab's isolated runner. */
export async function runStudioLive(item, base, timeoutMs = 20 * 60_000) {
  const origin = new URL(base);
  if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Studio 测评只连接本机工作台');
  if (!['writing', 'motion', 'review', 'dispatch'].includes(item.taskType) || !item.input || typeof item.input !== 'object') throw new Error('Studio 测评需 taskType 和完整可恢复 input 快照');
  const request = async (route, body) => {
    const response = await fetch(origin.origin + '/api/quality-lab/' + route, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Studio 测评请求失败'); return data;
  };
  const { dataset } = await request('datasets', { name: '[命令行测评] ' + item.name, samples: [{ id: item.id, name: item.name, taskType: item.taskType, projectFamily: item.projectFamily || item.provenance?.runId || item.id, split: 'dev', snapshot: { data: item.input }, rules: [], rubrics: item.rubrics || [] }] });
  const { experiment } = await request('experiments', { datasetId: dataset.id, name: item.name, split: 'dev', arms: [item.arm || 'combined'], repetitions: 1, mode: 'live', budget: { maxTrials: 1, maxDurationMs: timeoutMs } });
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      const { experiment: current } = await request('experiment?id=' + encodeURIComponent(experiment.id));
      const trial = current.trials[0];
      if (current.status === 'completed') { if (trial.status !== 'completed') throw new Error(trial.error || 'Studio 任务执行失败'); return trial.output; }
      if (['stopped', 'failed', 'interrupted'].includes(current.status)) throw new Error(current.error || trial.error || 'Studio 测评已中断');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('Studio 测评超时，已请求取消隔离任务');
  } catch (error) { try { await request('experiments/' + experiment.id + '/stop', {}); } catch { /* Preserve the original execution error. */ } throw error; }
}
