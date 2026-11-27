import { createHash, randomUUID } from 'node:crypto';
import { runStudioLive } from './studio.mjs';

const operators = new Set(['equals', 'contains', 'not-contains', 'length', 'max', 'min', 'exists']);
export function validateDataset(dataset) {
  if (dataset?.version !== 1 || typeof dataset.id !== 'string' || !Array.isArray(dataset.cases) || !dataset.cases.length || dataset.cases.length > 200) throw new Error('数据集需要 version=1、id 和 1–200 条 cases');
  const ids = new Set();
  for (const item of dataset.cases) {
    if (typeof item.id !== 'string' || !item.id || item.id.length > 100 || typeof item.name !== 'string' || !item.name || typeof item.stage !== 'string' || ids.has(item.id) || !['synthetic', 'real'].includes(item.source) || !Array.isArray(item.checks) || !item.checks.length) throw new Error('每条样本需唯一 id、name、stage、source 和非空 checks');
    ids.add(item.id);
    if (item.taskType !== undefined && !['writing', 'motion', 'review', 'dispatch'].includes(item.taskType)) throw new Error('Studio taskType 无效');
    for (const check of item.checks) {
      if (!check.name || typeof check.path !== 'string' || check.path.split('.').some(key => ['__proto__', 'constructor', 'prototype'].includes(key)) || !operators.has(check.op)) throw new Error('评分项缺少名称、合法字段路径或受支持操作');
      if (check.weight !== undefined && (!Number.isFinite(check.weight) || check.weight <= 0)) throw new Error('评分权重必须为正数');
      if (['min','max','length'].includes(check.op) && !Number.isFinite(check.value)) throw new Error('数值评分项需有限数值');
    }
  }
  return dataset;
}
function at(value, field) { return field ? field.split('.').reduce((current, key) => current !== null && typeof current === 'object' && Object.hasOwn(current, key) ? current[key] : undefined, value) : value; }
export function scoreCase(item, output) {
  const checks = item.checks.map(check => {
    const value = at(output, check.path);
    let pass = false;
    switch (check.op) {
      case 'equals': pass = JSON.stringify(value) === JSON.stringify(check.value); break;
      case 'contains': pass = typeof value === 'string' ? value.includes(String(check.value)) : Array.isArray(value) && value.some(v => JSON.stringify(v) === JSON.stringify(check.value)); break;
      case 'not-contains': pass = typeof value === 'string' ? !value.includes(String(check.value)) : Array.isArray(value) && !value.some(v => JSON.stringify(v) === JSON.stringify(check.value)); break;
      case 'length': pass = (Array.isArray(value) || typeof value === 'string') && value.length === check.value; break;
      case 'max': pass = typeof value === 'number' && Number.isFinite(value) && value <= check.value; break;
      case 'min': pass = typeof value === 'number' && Number.isFinite(value) && value >= check.value; break;
      case 'exists': pass = value !== undefined && value !== null; break;
    }
    return { ...check, pass, actual: value ?? null };
  });
  const weight = checks.reduce((sum, check) => sum + (check.weight ?? 1), 0);
  const score = checks.reduce((sum, check) => sum + (check.pass ? check.weight ?? 1 : 0), 0) / weight;
  return { score, passed: checks.every(check => check.pass), checks };
}

function localBase(base) {
  const url = new URL(base);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('真实测评只连接本机 Overlay 服务');
  return url.origin;
}
/** Live mode uses the existing workflow APIs and their validation/agent handoff. */
export async function runLive(item, base, timeoutMs = 20 * 60_000) {
  base = localBase(base);
  if (item.taskType) return runStudioLive(item, base, timeoutMs);
  const isolation = await fetch(base + '/api/observability/state', { signal: AbortSignal.timeout(10_000) });
  if (!isolation.ok || (await isolation.json()).evaluationIsolated !== true) throw new Error('真实批量测评需独立实验服务（OVERLAY_EVAL_ISOLATED=1），避免改写日常记忆');
  if (!item.input?.audioUrl || !Array.isArray(item.input?.catalog)) throw new Error('真实测评需完整 WorkflowInput；先导入素材并提供实际模板目录');
  const deadline = Date.now() + timeoutMs;
  const request = async (route, body) => {
    const response = await fetch(base + '/api/workflow/' + route, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '工作流请求失败');
    return data.run;
  };
  const memoryResponse = await fetch(base + '/api/memory/state', { signal: AbortSignal.timeout(10_000) });
  if (!memoryResponse.ok) throw new Error('无法记录初始记忆状态，本次实验未开始');
  const memoryState = await memoryResponse.json();
  const initialMemoryHash = createHash('sha256').update(JSON.stringify(memoryState.entries ?? memoryState)).digest('hex');
  let run = await request('create', { ...item.input, name: '[测评] ' + item.name, evaluation: { caseId: item.id, initialMemoryHash, selection: item.selection ?? null } });
  const runId = run.id;
  const action = async (value) => { run = await request('action', { id: run.id, revision: run.revision, ...value }); };
  try {
    await action({ action: 'start' });
    while (Date.now() < deadline) {
      run = await request('run?id=' + encodeURIComponent(runId));
      if (['failed', 'cancelled', 'needs_attention', 'awaiting_approval', 'completed'].includes(run.status)) return run;
      if (run.status === 'ready') { if (item.export === true) await action({ action: 'export' }); else return run; }
      if (run.status === 'awaiting_style') {
        if (!Number.isInteger(item.selection?.styleIndex)) return run;
        const style = run.styleOptions?.[item.selection.styleIndex];
        if (!style) throw new Error('样本指定的风格序号无效');
        await action({ action: 'select_style', styleId: style.id });
      }
      if (run.status === 'awaiting_selection') {
        if (!Number.isInteger(item.selection?.candidateIndex)) return run;
        for (const segment of run.candidatePlan?.segments ?? []) {
          const candidate = segment.candidates[item.selection.candidateIndex];
          if (!candidate) throw new Error('样本指定的候选序号无效');
          await action({ action: 'select_candidate', segmentId: segment.id, candidateId: candidate.id, candidateRevision: run.candidatePlan.revision });
        }
        await action({ action: 'confirm_selections', candidateRevision: run.candidatePlan.revision });
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('测评等待超时，已请求取消本次制作');
  } catch (error) {
    try { run = await request('run?id=' + encodeURIComponent(runId)); if (['queued','analyzing','planning','reviewing','repairing','exporting'].includes(run.status)) await action({ action: 'cancel' }); } catch { /* Keep the original error when the service is unavailable. */ }
    throw error;
  }
}

export async function executeCase(item, options) {
  if (options.mode === 'live') return runLive(item, options.base, options.timeoutMs);
  if (!['smoke', 'replay'].includes(options.mode)) throw new Error('mode 必须为 smoke、replay 或 live');
  if (options.mode === 'smoke' && item.source !== 'synthetic') throw new Error('真实素材不能标为 smoke 示例');
  if (options.mode === 'replay' && (!item.recordedOutput || !item.provenance?.runId)) throw new Error('回放需 recordedOutput 和 provenance.runId');
  if (options.mode === 'smoke' && !item.smokeOutput) throw new Error('示例缺少 smokeOutput');
  return structuredClone(options.mode === 'smoke' ? item.smokeOutput : item.recordedOutput);
}
export async function evaluateDataset(dataset, options, execute = executeCase) {
  validateDataset(dataset);
  const results = [];
  for (const item of dataset.cases) {
    const start = Date.now();
    try { const output = await execute(item, options); results.push({ caseId: item.id, name: item.name, stage: item.stage, source: item.source, ...scoreCase(item, output), output, durationMs: Date.now() - start }); }
    catch (error) { results.push({ caseId: item.id, name: item.name, stage: item.stage, source: item.source, passed: false, score: 0, checks: [], error: error.message, durationMs: Date.now() - start }); }
  }
  const definition = { version: dataset.version, id: dataset.id, cases: dataset.cases.map(({ smokeOutput, recordedOutput, provenance, ...item }) => item) };
  return { version: 1, id: randomUUID(), traceId: options.traceId, createdAt: new Date().toISOString(), datasetId: dataset.id, datasetHash: createHash('sha256').update(JSON.stringify(definition)).digest('hex'), mode: options.mode, experiment: options.experiment ?? 'initial', results, summary: { total: results.length, passed: results.filter(r => r.passed).length, meanScore: results.reduce((sum, r) => sum + r.score, 0) / results.length }, notice: options.mode === 'smoke' ? '预设示例仅验证评分与报告链路，不代表 Agent 能力或改进效果。' : options.mode === 'replay' ? '对历史交付重新评分，未重新调用 Agent。' : '真实工作流测评；人工选择策略、初始记忆与角色配置需固定并记录。' };
}
