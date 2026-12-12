const { chromium } = require('playwright');
const BASE = 'http://localhost:5173';
const PASSWORD = 'QaPassw0rd!';
const roles = [
  { key: 'admin', email: 'qa.admin@queueless.qa', role: 'ORGANIZATION_ADMIN' },
  { key: 'staff', email: 'qa.staff@queueless.qa', role: 'STAFF' },
];
(async () => {
  const browser = await chromium.launch();
  const out = [];
  for (const r of roles) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
    await page.fill('input[name="email"]', r.email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.selectOption('select[name="role"]', r.role);
    await page.click('button[type="submit"]');
    await page.waitForTimeout(6000);
    const url = page.url();
    const body = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 500);
    const ls = await page.evaluate(() => ({
      ws: !!localStorage.getItem('queueless_workspace'),
      wsMid: localStorage.getItem('queueless_workspace_membership_id'),
    }));
    await page.screenshot({ path: `qa-shots/login-${r.key}.png`, fullPage: true });
    out.push({ key: r.key, url, ls, body, errors: errors.slice(0, 10) });
    await ctx.close();
  }
  await browser.close();
  console.log(JSON.stringify(out, null, 2));
})();
