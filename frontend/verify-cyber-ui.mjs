/**
 * Dual-theme (Light + Night) Playwright verification & WCAG AA Night contrast audit.
 * Saves screenshots to docs/cyber-ui/ (gitignored).
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'http://localhost:5173';
const SCREENSHOT_DIR = path.resolve('..', 'docs', 'cyber-ui');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const ROUTES = [
  { name: 'landing', path: '/' },
  { name: 'dashboard', path: '/dashboard' },
  { name: 'transactions', path: '/transactions' },
  { name: 'approvals', path: '/approvals' },
  { name: 'agents', path: '/agents' },
  { name: 'agent-detail', path: '/agents/agent-alpha-001' },
  { name: 'policies', path: '/policies' },
  { name: 'merchants', path: '/merchants' },
  { name: 'merchant-detail', path: '/merchants/OpenAI%20API' },
  { name: 'analytics', path: '/analytics' },
  { name: 'red-team', path: '/red-team' },
  { name: 'incidents', path: '/incidents' },
  { name: 'posture', path: '/posture' },
  { name: 'alerts', path: '/alerts' },
  { name: 'integrate', path: '/integrate' },
  { name: 'docs', path: '/docs' },
  { name: 'login', path: '/login' },
  { name: 'settings', path: '/settings' },
];

const browser = await chromium.launch({ headless: true });

async function auditTheme(themeMode) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const rows = [];

  for (const r of ROUTES) {
    const consoleErrors = [];
    const failedRequests = [];
    const onConsole = msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); };
    const onResp = resp => { if (resp.status() >= 400 && !resp.url().includes('favicon')) failedRequests.push(`${resp.status()} ${resp.url()}`); };
    page.on('console', onConsole);
    page.on('response', onResp);

    await page.addInitScript((m) => {
      localStorage.setItem('sentripay_color_mode', m);
      document.documentElement.dataset.theme = m;
    }, themeMode);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}${r.path}`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(550);
    await page.evaluate((m) => { document.documentElement.dataset.theme = m; }, themeMode);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${r.name}-${themeMode}-1440.png`) });

    // WCAG AA contrast check on primary heading & body in Night mode
    let contrast = null;
    if (themeMode === 'night') {
      contrast = await page.evaluate(() => {
        function parseRgb(str) {
          const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          return m ? [+m[1], +m[2], +m[3]] : null;
        }
        function lum([r, g, b]) {
          const a = [r, g, b].map(v => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
        }
        function ratio(c1, c2) {
          const l1 = lum(c1), l2 = lum(c2);
          return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
        }
        const bg = [6, 11, 30]; // #060B1E
        const h1 = document.querySelector('h1');
        const h1Color = h1 ? parseRgb(getComputedStyle(h1).color) : null;
        const bodyColor = parseRgb(getComputedStyle(document.body).color);
        return {
          h1Ratio: h1Color ? ratio(h1Color, bg) : null,
          bodyRatio: bodyColor ? ratio(bodyColor, bg) : null,
        };
      });
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${r.name}-${themeMode}-390.png`) });

    page.off('console', onConsole);
    page.off('response', onResp);

    rows.push({
      page: r.name,
      path: r.path,
      theme: themeMode,
      consoleErrors,
      failedRequests,
      overflow390,
      contrast,
    });
  }

  await context.close();
  return rows;
}

const lightResults = await auditTheme('light');
const nightResults = await auditTheme('night');
await browser.close();

console.log(JSON.stringify({ lightResults, nightResults }, null, 2));
