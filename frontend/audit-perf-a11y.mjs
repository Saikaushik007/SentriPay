/**
 * Production Build Performance, Accessibility & Theme-Persistence Audit
 * Runs against vite preview (http://localhost:4173) for / and /dashboard in Light & Night.
 */
import { chromium } from '@playwright/test';

const PREVIEW_URL = 'http://localhost:4173';
const browser = await chromium.launch({ headless: true });

async function auditPage(path, mode) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  let jsBytes = 0;
  page.on('response', async resp => {
    if (resp.url().endsWith('.js')) {
      try { jsBytes += (await resp.body()).length; } catch {}
    }
  });

  await page.addInitScript((m) => {
    localStorage.setItem('sentripay_color_mode', m);
  }, mode);

  const navStart = Date.now();
  await page.goto(`${PREVIEW_URL}${path}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(400);
  const loadMs = Date.now() - navStart;

  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0];
    const imgsWithoutAlt = Array.from(document.querySelectorAll('img')).filter(i => !i.alt).length;
    const buttonsWithoutLabel = Array.from(document.querySelectorAll('button')).filter(
      b => !(b.textContent || '').trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')
    ).length;
    const hasH1 = Boolean(document.querySelector('h1'));
    const hasLang = Boolean(document.documentElement.lang);
    const hasTitle = Boolean(document.title);
    return {
      fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      theme: document.documentElement.dataset.theme,
      htmlBg: document.documentElement.style.backgroundColor,
      a11y: { hasLang, hasTitle, hasH1, imgsWithoutAlt, buttonsWithoutLabel },
    };
  });

  await ctx.close();
  return { path, mode, loadMs, jsKB: Math.round((jsBytes / 1024) * 10) / 10, ...metrics };
}

const results = [
  await auditPage('/', 'night'),
  await auditPage('/', 'light'),
  await auditPage('/dashboard', 'light'),
  await auditPage('/dashboard', 'night'),
];

// Verify toggle persists across navigation & reload
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${PREVIEW_URL}/dashboard`, { waitUntil: 'load' });
await page.waitForTimeout(300);
await page.getByTestId('theme-toggle').click();
await page.waitForTimeout(200);
const afterToggle = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  saved: localStorage.getItem('sentripay_color_mode'),
}));
await page.reload({ waitUntil: 'domcontentloaded' });
const afterReload = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  htmlBg: document.documentElement.style.backgroundColor,
}));
await ctx.close();
await browser.close();

console.log(JSON.stringify({ results, persistence: { afterToggle, afterReload } }, null, 2));
