/// <reference lib="dom" />
import type { Page } from 'puppeteer';

export async function clickText(page: Page, text: string, scope = 'body') {
  await page.waitForFunction((root, label) => [...document.querySelectorAll(root + ' button')].some(button => (button as HTMLElement).offsetParent !== null && button.textContent?.trim().includes(label) && !(button as HTMLButtonElement).disabled), { timeout: 20_000, polling: 100 }, scope, text);
  // Dispatch through the real DOM and React handlers; no API response or application state is mocked.
  await page.evaluate((root, label) => ([...document.querySelectorAll(root + ' button')].find(button => (button as HTMLElement).offsetParent !== null && button.textContent?.trim().includes(label) && !(button as HTMLButtonElement).disabled) as HTMLButtonElement).click(), scope, text);
}
export async function fillLabel(page: Page, label: string, value: string, scope = '.dp-workspace') {
  await page.waitForFunction((root, name) => [...document.querySelectorAll(root + ' label')].some(label => label.textContent?.trim().startsWith(name) && label.querySelector('input:not([type=checkbox]),textarea,select')), {timeout: 20_000, polling: 100}, scope, label);
  await page.evaluate((root, name, next) => {
    const element = [...document.querySelectorAll(root + ' label')].find(label => label.textContent?.trim().startsWith(name))?.querySelector('input:not([type=checkbox]),textarea,select');
    if (!element) throw new Error('Missing form field: ' + name);
    const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, next);
    element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
  }, scope, label, value);
}
export async function openWorkbench(page: Page, base: URL) {
  // The first-visit example prompt is a native modal, which blocks all later JS until dismissed.
  page.on('dialog', dialog => { if (dialog.type() === 'confirm' && dialog.message().includes('第一次来')) void dialog.dismiss(); else { void dialog.dismiss(); page.emit('pageerror', new Error('Unexpected test-page dialog: ' + dialog.message())); } });
  await page.setRequestInterception(true);
  page.on('request', request => { const url = new URL(request.url()); if (['http:', 'https:'].includes(url.protocol) && url.origin !== base.origin) void request.abort(); else void request.continue(); });
  await page.goto(base.href, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!document.querySelector('.eula-body') || !!document.querySelector('.topbar') || document.querySelectorAll('button').length > 2, { timeout: 45_000 });
  if (await page.$('.eula-body')) {
    await page.$eval('.eula-body', el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll', { bubbles: true })); });
    await page.waitForFunction(() => !(document.querySelector('.eula-btn') as HTMLButtonElement)?.disabled);
    await page.click('.eula-btn');
  }
  await clickText(page, '测评'); await clickText(page, '数据与回归');
  await page.waitForSelector('.dp-overview');
}
