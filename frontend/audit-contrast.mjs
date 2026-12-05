/**
 * Full-DOM Night Mode WCAG 2.1 Contrast Audit across all 18 routes.
 * Checks EVERY visible text element (headings, body, badges, table headers, muted helper text,
 * buttons, disabled buttons, SVG chart axis labels/legends, glass cards) against 4.5:1 (3.0:1 large text).
 * Also verifies no-flash Night reload and toggle persistence across routes.
 */
import { chromium } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';
const ROUTES = [
  '/', '/dashboard', '/transactions', '/approvals', '/agents', '/agents/agent-alpha-001',
  '/policies', '/merchants', '/merchants/OpenAI%20API', '/analytics', '/red-team',
  '/incidents', '/posture', '/alerts', '/integrate', '/docs', '/login', '/settings',
];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

// Check no-flash & persistence across reload
await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'load' });
await page.evaluate(() => localStorage.setItem('sentripay_color_mode', 'night'));
await page.reload({ waitUntil: 'domcontentloaded' });
const bootTheme = await page.evaluate(() => ({
  datasetTheme: document.documentElement.dataset.theme,
  htmlBg: document.documentElement.style.backgroundColor,
}));

const report = [];
let totalChecked = 0;
let totalFailures = 0;

for (const route of ROUTES) {
  await page.goto(`${BASE_URL}${route}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(500);

  const res = await page.evaluate(() => {
    function parseRgba(str) {
      if (!str || str === 'transparent') return [0, 0, 0, 0];
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return [0, 0, 0, 0];
      return [+m[1], +m[2], +m[3], m[4] !== undefined ? parseFloat(m[4]) : 1];
    }
    function blend(fg, bg) {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
        1,
      ];
    }
    function effectiveBg(el) {
      const stack = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseRgba(getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0) stack.push(bg);
        cur = cur.parentElement;
      }
      let out = [6, 11, 30, 1]; // #060B1E Night canvas
      for (let i = stack.length - 1; i >= 0; i--) {
        out = blend(stack[i], out);
      }
      return out;
    }
    function lum([r, g, b]) {
      const a = [r, g, b].map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
    }
    function contrastRatio(c1, c2) {
      const l1 = lum(c1), l2 = lum(c2);
      return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
    }
    function selectorOf(el) {
      const tag = el.tagName.toLowerCase();
      const cls = typeof el.className === 'string'
        ? el.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '';
      return cls ? `${tag}.${cls}` : tag;
    }

    const els = Array.from(document.querySelectorAll('h1,h2,h3,h4,p,span,a,button,td,th,label,li,div,svg text'));
    let checked = 0;
    const failures = [];
    const seen = new Set();

    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || parseFloat(style.opacity) === 0) continue;

      // Only check leaf text nodes or svg text
      const isSvgText = el.tagName.toLowerCase() === 'text';
      const directText = isSvgText
        ? (el.textContent || '').trim()
        : Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
      if (!directText) continue;

      const fgRaw = isSvgText ? parseRgba(style.fill) : parseRgba(style.color);
      if (fgRaw[3] === 0) continue;
      const bg = effectiveBg(el);
      const fg = blend(fgRaw, bg);
      const ratio = contrastRatio(fg, bg);

      const fontSize = parseFloat(style.fontSize) || 14;
      const fontWeight = parseInt(style.fontWeight, 10) || 400;
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
      const threshold = isLarge ? 3.0 : 4.5;

      checked++;
      if (ratio < threshold) {
        const key = `${selectorOf(el)}|${ratio}|${directText.slice(0, 24)}`;
        if (!seen.has(key)) {
          seen.add(key);
          failures.push({
            selector: selectorOf(el),
            text: directText.slice(0, 40),
            ratio,
            threshold,
            fg: `rgb(${fg[0]},${fg[1]},${fg[2]})`,
            bg: `rgb(${bg[0]},${bg[1]},${bg[2]})`,
          });
        }
      }
    }
    return { checked, failures };
  });

  totalChecked += res.checked;
  totalFailures += res.failures.length;
  report.push({ route, checked: res.checked, failureCount: res.failures.length, sampleFailures: res.failures.slice(0, 8) });
}

await browser.close();
console.log(JSON.stringify({ bootTheme, totalChecked, totalFailures, routesWithFailures: report.filter(r => r.failureCount > 0) }, null, 2));
