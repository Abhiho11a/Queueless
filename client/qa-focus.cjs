const { chromium } = require('playwright');
const BASE = 'http://localhost:5173';
const PASSWORD = 'QaPassw0rd!';

async function login(page, email, role) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.selectOption('select[name="role"]', role);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(3500);
}

const body = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());

(async () => {
  const browser = await chromium.launch();
  const out = {};

  // Customer /join polling
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await login(page, 'qa.customer@queueless.qa', 'CUSTOMER');
    await page.goto(BASE + '/join/org5/6b17834ea4d210aafd616a8a', { waitUntil: 'domcontentloaded' });
    const samples = [];
    for (let i = 0; i < 7; i++) {
      await page.waitForTimeout(2000);
      samples.push((await body(page)).slice(0, 220));
    }
    out.join = { samples, errors: [...new Set(errs)].slice(0, 6) };
    await ctx.close();
  }

  // Admin dashboard + reports
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await login(page, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
    await page.waitForTimeout(2000);
    await page.goto(BASE + '/admin/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(5000);
    const dash = await body(page);
    await page.goto(BASE + '/workspace/reports', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(5000);
    const reports = await body(page);
    out.admin = { dashboard: dash.slice(0, 1200), reports: reports.slice(0, 1200), errors: [...new Set(errs)].slice(0, 8) };
    await ctx.close();
  }

  // Super admin tabs
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await login(page, 'qa.super@queueless.qa', 'SUPER_ADMIN');
    await page.waitForTimeout(3000);
    const tabs = ['Overview', 'Organizations', 'Invitations', 'Platform Users', 'Audit Logs'];
    const results = [];
    for (const tab of tabs) {
      try {
        const el = page.getByText(tab, { exact: true }).first();
        await el.click({ timeout: 5000 });
        await page.waitForTimeout(2500);
        const t = await body(page);
        results.push({ tab, len: t.length, body: t.slice(0, 500) });
      } catch (e) {
        results.push({ tab, error: e.message.slice(0, 120) });
      }
    }
    out.super = { results, errors: [...new Set(errs)].slice(0, 8) };
    await ctx.close();
  }

  // Staff console
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await login(page, 'qa.staff@queueless.qa', 'STAFF');
    await page.waitForTimeout(4000);
    // audit solid action buttons
    const buttons = await page.evaluate(() => {
      const parse = (s) => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
      const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const out = [];
      document.querySelectorAll('button, a').forEach((el) => {
        const txt = el.innerText.trim();
        if (!txt || txt.length > 30) return;
        const cs = getComputedStyle(el);
        const fg = parse(cs.color); const bg = parse(cs.backgroundColor);
        if (!fg || !bg || bg.a < 0.5) return;
        const L1 = lum(fg), L2 = lum(bg);
        const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        if (ratio < 4.5) out.push({ txt, ratio: +ratio.toFixed(2), fg: cs.color, bg: cs.backgroundColor });
      });
      return out;
    });
    out.staff = { body: (await body(page)).slice(0, 900), lowButtons: buttons.slice(0, 12), errors: [...new Set(errs)].slice(0, 8) };
    await ctx.close();
  }

  await browser.close();
  console.log(JSON.stringify(out, null, 2));
})();
