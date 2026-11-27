import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { LabDataset } from '../src/observability/lab-types.js';
import type { QualityGateMetadata } from '../src/observability/platform-runner-types.js';
import { labHash } from './quality-lab.js';
import { QUALITY_JUDGE_SYSTEM } from './quality-prompts.js';

/** HEAD alone never identifies this project's frequently uncommitted working state. */
export function qualityCodeVersion(root: string) {
  const files: [string, string][] = [];
  const walk = (directory: string) => {
    if (!fs.existsSync(directory)) return;
    for (const name of fs.readdirSync(directory).sort()) {
      const file = path.join(directory, name), stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) walk(file);
      else if (/\.(?:[cm]?[jt]sx?|json|css|md)$/.test(name)) files.push([path.relative(root, file), labHash(fs.readFileSync(file).toString('utf8'))]);
    }
  };
  for (const folder of ['server', 'src', 'evals', 'scripts']) walk(path.join(root, folder));
  for (const file of ['package.json', 'package-lock.json', 'vite.config.ts']) if (fs.existsSync(path.join(root, file))) files.push([file, labHash(fs.readFileSync(path.join(root, file)).toString('utf8'))]);
  let gitCommit = 'local-uncommitted';
  if ([root, path.dirname(root)].some(directory => fs.existsSync(path.join(directory, '.git')))) {
    try { gitCommit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* The content digest remains authoritative. */ }
  }
  return { gitCommit, codeVersion: labHash(files) };
}

export function qualityProvenance(root: string, dataset: LabDataset): QualityGateMetadata {
  const bridgeFile = path.join(root, 'server', 'studio-lab-bridge.ts');
  const bridge = fs.existsSync(bridgeFile) ? fs.readFileSync(bridgeFile, 'utf8') : '';
  const judgeImplementation = bridge.slice(bridge.indexOf('  const judge = '), bridge.indexOf('  const propose = '));
  const configs = dataset.samples.map(sample => {
    const data = sample.snapshot.data;
    return data && typeof data === 'object' && !Array.isArray(data) ? data.configs ?? null : null;
  });
  return {
    ...qualityCodeVersion(root),
    ...(dataset.sourceReleaseId ? { datasetReleaseId: dataset.sourceReleaseId } : {}),
    evaluator: { id: 'overlay-independent-rubric', version: labHash({ prompt: QUALITY_JUDGE_SYSTEM, implementation: judgeImplementation, rules: fs.existsSync(path.join(root, 'server', 'quality-lab.ts')) ? fs.readFileSync(path.join(root, 'server', 'quality-lab.ts'), 'utf8').match(/export function scoreLabRules[\s\S]*?(?=export function summarizeLab)/)?.[0] ?? 'unavailable' : 'unavailable' }), rubricHash: labHash(dataset.samples.map(sample => ({ id: sample.id, rules: sample.rules, rubrics: sample.rubrics }))) },
    cohort: { modelConfigHash: labHash(configs), contextPolicy: 'immutable-snapshot;learning=false;arm-explicit', seedPolicy: 'independent-trials;randomized-arm-order;paired-by-sample-arm-repetition' },
  };
}
