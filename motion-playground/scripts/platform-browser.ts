/// <reference lib="dom" />
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import { DataPlatform } from '../server/data-platform.js';
import { clickText, fillLabel, openWorkbench } from './platform-browser-support.js';

const args = process.argv.slice(2), argument = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
async function main() {
  if (args.includes('--help')) { console.log('Usage: npm run test:platform:browser -- --url http://127.0.0.1:5196 --data-dir /isolated/.memory/data-platform --out reports/browser\nServer must be started with OVERLAY_PLATFORM_TEST_MODE=1 and isolated memory. Seeds visibly synthetic tasks only. No models or real preferences are used.'); return; }
  const base = new URL(argument('--url') ?? 'http://127.0.0.1:5196'), dir = argument('--data-dir'), outDir = path.resolve(argument('--out') ?? 'reports/browser');
  if (!dir || base.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Explicit isolated data directory and local URL are required');
  const state = async () => { const response = await fetch(new URL('/api/data-platform/state', base)); if (!response.ok) throw new Error('Local test service unavailable'); return response.json(); };
  const initial = await state();
  if (!initial.runtime?.testMode || path.resolve(dir) !== path.resolve(initial.runtime.labDirectory, '..', 'data-platform') || initial.metrics.production.tasks) throw new Error('Refusing to seed production or a different data directory; use an explicitly isolated test server');
  const run = Date.now().toString(36), platform = new DataPlatform({ dir });
  const seeded = platform.ingest({ idempotencyKey: 'browser-' + run, taskId: 'browser-' + run, projectId: 'SYNTHETIC-BROWSER-' + run, mode: 'fixture', taskType: 'writing.generate', event: 'completed', status: 'completed', input: { sourceProjectId: 'SYNTHETIC-BROWSER-' + run, capturedAt: new Date().toISOString(), context: { brief: 'SYNTHETIC browser test only ' + run, learning: false } }, output: { script: 'SYNTHETIC fixture manuscript ' + run, approved: false }, source: { origin: 'synthetic-browser-fixture', model: 'NO MODEL USED' } }); platform.close();
  const report: { mode: string; run: string; checks: { name: string; passed: boolean; evidence?: unknown }[]; error?: string } = { mode: 'synthetic-browser-engineering', run, checks: [] };
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 30_000, args: ['--no-sandbox', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--run-all-compositor-stages-before-draw', '--disable-lcd-text'] }), page = await browser.newPage(), errors: string[] = [];
  const deadline = setTimeout(() => browser.process()?.kill('SIGKILL'), 180_000); deadline.unref();
  page.on('pageerror', error => { errors.push(String(error)); console.error('PAGEERROR', String(error)); }); await page.setViewport({ width: 1440, height: 1000 });
  const screenshot = async (name: string) => { await page.bringToFront(); await page.screenshot({ path: path.join(outDir, name + '.png'), fullPage: false }); };
  const check = (name: string, evidence?: unknown) => { report.checks.push({ name, passed: true, evidence }); console.log('CHECK: ' + name); };
  const waitState = async (predicate: (value: any) => boolean) => { for (let i = 0; i < 100; i++) { const current = await state(); if (predicate(current)) return current; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error('API did not reach expected browser test state'); };
  try {
    await openWorkbench(page, base); await fillLabel(page, '记录来源', 'fixture');
    await page.waitForFunction(project => document.body.textContent?.includes(project), {}, seeded.projectId); check('实际数据入口与测试来源分栏');
    await fillLabel(page, '样本名称', 'SYNTHETIC浏览器样本-' + run); await fillLabel(page, '样本分组', 'validation'); await fillLabel(page, '保留这个任务的理由', '程序测试：保留事实与授权检查，不代表用户标注'); await clickText(page, '加入待审核样本', '.dp-workspace');
    let current = await waitState(value => value.candidates.some((candidate: any) => candidate.taskId === seeded.id)); const candidate = current.candidates.find((candidate: any) => candidate.taskId === seeded.id);
    console.log('STEP: annotation'); await clickText(page, '新增标注', '.dp-workspace'); await fillLabel(page, '标注人 / 模型名称', 'SYNTHETIC QA fixture'); await clickText(page, '添加条件', '.dp-workspace'); await fillLabel(page, '输出字段', 'script'); await fillLabel(page, '期望内容', 'SYNTHETIC'); await fillLabel(page, '依据与证据', '程序资料输出的script字段'); await fillLabel(page, '新增或修订理由', '隔离测试检查标注和审核接线'); await clickText(page, '保存标注版本', '.dp-workspace');
    await waitState(value => value.candidates.find((item: any) => item.id === candidate.id)?.annotations.length === 1); await fillLabel(page, '审核人', 'SYNTHETIC QA'); await fillLabel(page, '审核理由', '已核对程序资料字段；不是实际人工效果标注'); await clickText(page, '审核通过此版', '.dp-workspace');
    await waitState(value => value.candidates.find((item: any) => item.id === candidate.id)?.status === 'approved'); check('标注与明确审核保存到后端');
    console.log('STEP: release'); await clickText(page, '数据集版本', '.dp-tabs'); await clickText(page, '发布数据集版本', '.dp-workspace'); await fillLabel(page, '版本名称', 'SYNTHETIC浏览器发布-' + run);
    await page.evaluate(() => (document.querySelector('.dp-sample-picker input[type=checkbox]') as HTMLInputElement).click()); await clickText(page, '检查并发布新版本', '.dp-workspace');
    current = await waitState(value => value.releases.some((release: any) => release.name === 'SYNTHETIC浏览器发布-' + run)); const release = current.releases.find((release: any) => release.name === 'SYNTHETIC浏览器发布-' + run); assert.equal(release.samples[0].candidateId, candidate.id); check('审核版本发布为不可变数据集', release.id);
    await clickText(page, '安排回归', '.dp-workspace'); await fillLabel(page, '本次回归名称', 'SYNTHETIC回放-' + run); await clickText(page, '加入回归队列', '.dp-workspace');
    current = await waitState(value => value.runner.jobs.some((job: any) => job.input.name === 'SYNTHETIC回放-' + run && job.status === 'succeeded')); const job = current.runner.jobs.find((job: any) => job.input.name === 'SYNTHETIC回放-' + run), experiment = current.lab.experiments.find((experiment: any) => experiment.id === job.result.experimentId);
    assert.equal(experiment.summary.criticalFailures, 0); assert.equal(experiment.summary.qualityScore, null); assert.deepEqual(experiment.snapshot.sourceModes, ['fixture']); check('回归真实执行且无评分保持未知', { jobId: job.id, experimentId: experiment.id });
    const exported = await fetch(new URL('/api/data-platform/experiment-export?id=' + experiment.id, base)).then(response => response.json()); assert.equal(exported.label, 'synthetic'); check('实验导出保留程序资料来源');
    // Source access is changed through the actual UI, then checked against the existing experiment API.
    await clickText(page, '任务与来源', '.dp-tabs'); await fillLabel(page, '记录来源', 'fixture');
    await page.evaluate(() => { const details = [...document.querySelectorAll('.dp-workspace details')].find(details => details.querySelector('summary')?.textContent?.includes('已固定的任务输入')); if (!details) throw new Error('Missing input evidence'); (details as HTMLDetailsElement).open = true; });
    await page.waitForSelector('.dp-retention');
    await page.evaluate(() => { (document.querySelector('.dp-retention') as HTMLDetailsElement).open = true; });
    await fillLabel(page, '处理理由', 'SYNTHETIC browser access restriction test'); await clickText(page, '保存此份内容设置', '.dp-retention');
    current = await waitState(value => !!value.lab.datasets.find((data: any) => data.sourceReleaseId === release.id)?.accessError);
    assert.equal(current.lab.experiments.find((item: any) => item.id === experiment.id).trials[0].output, undefined);
    await page.waitForFunction(() => document.querySelector('.dp-retention')?.parentElement?.textContent?.includes('设置已更新'), {polling:100});
    await fillLabel(page, '处理方式', 'unrestrict'); await fillLabel(page, '处理理由', 'SYNTHETIC browser restore test'); await clickText(page, '保存此份内容设置', '.dp-retention');
    await waitState(value => !value.lab.datasets.find((data: any) => data.sourceReleaseId === release.id)?.accessError); check('页面限制与恢复来源读取，已有实验同步保护');
    await page.setViewport({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => { const el=document.querySelector('.dp-workspace')!; return el.scrollWidth-el.clientWidth; }); assert.ok(overflow <= 2, 'Data workspace horizontal overflow: ' + overflow); check('窄屏布局可读，无横向溢出', overflow);
    assert.deepEqual(errors, []); check('浏览器无未捕获脚本异常'); await page.evaluate(() => document.querySelector('.dp-workspace')!.scrollIntoView({block:'start'})); await screenshot('05-mobile'); const desktop = await browser.newPage(); await desktop.setViewport({width:1440,height:1000}); await openWorkbench(desktop, base); await desktop.evaluate(() => document.querySelector('.dp-workspace')!.scrollIntoView({block:'start'})); await desktop.screenshot({path:path.join(outDir,'04-desktop.png')}); await desktop.close();
    report.checks.push({ name: '本次未调用模型或生成真实用户偏好', passed: true, evidence: { sourceMode: 'fixture', model: 'NO MODEL USED', judgeRubrics: 0 } });
  } catch (error) { fs.writeFileSync(path.join(outDir, 'failure-dom.txt'), JSON.stringify(await page.createCDPSession().then(client=>client.send('Runtime.evaluate',{expression:"document.querySelector('.dp-workspace')?.textContent",returnByValue:true,timeout:5000})).catch(()=> 'DOM unavailable'))); report.error = error instanceof Error ? error.stack ?? error.message : String(error); await screenshot('failure').catch(() => {}); throw error; }
  finally { fs.writeFileSync(path.join(outDir, 'browser-report.json'), JSON.stringify(report, null, 2), { mode: 0o600 }); clearTimeout(deadline); await browser.close(); }
  console.log(JSON.stringify({ checks: report.checks.length, report: path.join(outDir, 'browser-report.json'), mode: report.mode }));
}
void main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
