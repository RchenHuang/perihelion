import path from 'node:path';
import { PlatformJobs } from '../server/platform-jobs.js';

/** A separate worker owns only the SQLite queue. The single application service owns QualityLab and its media adapters. */
const args = process.argv.slice(2);
const argument = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
async function main() {
  if (args.includes('--help')) { console.log('Usage: npm run platform:worker -- --data-dir /path/to/.memory/data-platform --url http://127.0.0.1:5177 [--once]\nRun the app with OVERLAY_PLATFORM_WORKER=external to use this separate worker. No model configuration is changed.'); return; }
  const endpoint = new URL(argument('--url') ?? 'http://127.0.0.1:5177');
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname) || endpoint.username || endpoint.password) throw new Error('Worker requires a local HTTP application service');
  const dir = path.resolve(argument('--data-dir') ?? path.join(process.env.OVERLAY_MEMORY_DATA_DIR ?? '.memory', 'data-platform'));
  const worker = new PlatformJobs({ dir, executor: async (job, context) => {
    const response = await fetch(new URL('/api/data-platform/execute', endpoint), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: job.id, fencingToken: context.fencingToken }), signal: context.signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Evaluation application service failed');
    context.checkpoint(result.result); return result.result;
  } });
  process.once('SIGINT', () => { worker.close(); process.exitCode = 0; });
  process.once('SIGTERM', () => { worker.close(); process.exitCode = 0; });
  if (args.includes('--once')) { try { await worker.runOnce(); } finally { worker.close(); } }
  else { worker.start(); console.log('Local evaluation worker started; press Ctrl+C to stop after saving progress.'); }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
