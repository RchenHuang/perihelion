import path from 'node:path';
import fs from 'node:fs';
import puppeteer from 'puppeteer';
import { runPlatformVisual } from '../server/platform-visual.js';

const args = process.argv.slice(2), argument = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
async function main() {
  if (args.includes('--help')) { console.log('Usage: npm run test:platform:visual -- --url http://127.0.0.1:5196 --out reports/visual\nRequires optional tools/visual-tests and already configured MIDSCENE_MODEL_* variables. Uses a fresh browser, blocks all business mutations, and reports unavailable with exit 2 when no visual model is configured.'); return; }
  const base = new URL(argument('--url') ?? 'http://127.0.0.1:5196'), outDir = path.resolve(argument('--out') ?? 'reports/visual');
  if (base.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Visual tests require a local isolated application');
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const configured = !!(process.env.MIDSCENE_MODEL_NAME && (process.env.MIDSCENE_MODEL_API_KEY || process.env.OPENAI_API_KEY || process.env.MIDSCENE_MODEL_AUTH_MODE === 'siwc'));
  // No credential lookup, authentication flow or paid fallback is started just to check availability.
  if (!configured) { const result = await runPlatformVisual({ root: process.cwd(), page: {} as import('puppeteer').Page, outDir, modelConfigured: false }); console.log(JSON.stringify({ status: result.status, error: result.error })); process.exitCode = 2; return; }
  const response = await fetch(new URL('/api/data-platform/state', base)), state = await response.json();
  if (!response.ok || !state.runtime?.testMode || state.metrics?.production?.tasks) throw new Error('Use an explicit isolated test instance without production tasks for visual automation');
  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 30_000, args: ['--no-sandbox', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--run-all-compositor-stages-before-draw', '--disable-lcd-text'] }), page = await browser.newPage();
  try {
    page.on('dialog', dialog => void dialog.dismiss());
    await page.setViewport({ width: 1440, height: 1000 }); await page.setRequestInterception(true);
    page.on('request', request => { const target = new URL(request.url()); if (!['GET', 'HEAD'].includes(request.method()) || request.isNavigationRequest() && target.origin !== base.origin) void request.abort(); else void request.continue(); });
    await page.goto(base.href, { waitUntil: 'networkidle0' });
    // The fresh, disposable test browser uses its own local acceptance state, never the user's profile.
    if (await page.$('.eula-body')) { await page.$eval('.eula-body', el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll', { bubbles: true })); }); await page.waitForFunction(() => !(document.querySelector('.eula-btn') as HTMLButtonElement)?.disabled); await page.click('.eula-btn'); }
    const result = await runPlatformVisual({ root: process.cwd(), page, outDir, timeoutMs: Number(argument('--timeout-ms') ?? 180_000) });
    console.log(JSON.stringify({ status: result.status, reportFile: result.reportFile, scenarioVersion: result.scenarioVersion })); process.exitCode = result.status === 'passed' ? 0 : 1;
  } finally { await browser.close(); }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
