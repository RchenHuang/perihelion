import type { PlatformJob } from '../src/observability/platform-runner-types.js';
import type { PlatformJobContext } from './platform-jobs.js';
import { QualityLab } from './quality-lab.js';
const owners = new WeakMap<QualityLab, Map<string, string>>();

/** An attempt always reattaches to its original experiment, including the crash-before-checkpoint window. */
export async function executePlatformEvaluation(lab: QualityLab, job: PlatformJob, context: PlatformJobContext) {
  if (context.signal.aborted || !context.heartbeat()) throw new Error('评测任务已取消或租约失效');
  let experiment = job.result ? lab.experiment(job.result.experimentId) : lab.createExperiment({ ...job.input, externalJobId: job.id });
  if (experiment.externalJobId !== job.id) throw new Error('任务与实验身份不匹配，拒绝恢复到其他实验');
  const ownership = owners.get(lab) ?? new Map<string, string>(); owners.set(lab, ownership);
  ownership.set(experiment.id, context.fencingToken);
  const abort = () => { if (ownership.get(experiment.id) === context.fencingToken) lab.stopExperiment(experiment.id); };
  context.signal.addEventListener('abort', abort, { once: true });
  try {
    context.checkpoint({ experimentId: experiment.id });
    if (context.signal.aborted) { abort(); throw new Error('评测已停止'); }
    if (['interrupted', 'stopped', 'failed'].includes(experiment.status)) {
      // Resumption retains trial accounting, including cost and previously failed attempts.
      experiment = lab.resumeExperiment(experiment.id, false);
    }
    await lab.wait(experiment.id);
    experiment = lab.experiment(experiment.id);
    if (context.signal.aborted) throw new Error('评测已停止，迟到结果未采用');
    if (experiment.status !== 'completed') throw new Error(experiment.error ?? '评测尚未完成，预算与进度已经保留');
    return { experimentId: experiment.id };
  } catch (error) {
    if (context.signal.aborted) abort();
    throw error;
  } finally { context.signal.removeEventListener('abort', abort); if (ownership.get(experiment.id) === context.fencingToken) ownership.delete(experiment.id); }
}
