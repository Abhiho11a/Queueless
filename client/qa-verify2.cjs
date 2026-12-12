const { chromium } = require('playwright');
const BASE = 'http://localhost:5173';
const PW = 'QaPassw0rd!';

async function login(page, email, role) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PW);
  await page.selectOption('select[name="role"]', role);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(3500);
}

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 768, height: 1024 } });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e.message || e)));
  await login(p, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
  for (const route of ['/workspace/operations', '/staff/dashboard', '/admin/counters', '/admin/settings']) {
    await p.goto(BASE + route, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(5000);
    const body = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 280));
    const overflow = await p.evaluate(() => Array.from(document.querySelectorAll('body *')).filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && (r.right > 769 || r.left < -1);
    }).slice(0, 5).map((el) => {
      const r = el.getBoundingClientRect();
      return { tag: el.tagName, t: (el.innerText || '').trim().slice(0, 30), cls: (el.className && el.className.toString().slice(0, 90)) || '', right: Math.round(r.right), w: Math.round(r.width) };
    }));
    console.log('---', route, 'url=' + p.url(), 'len=' + body.length, 'overflow=' + overflow.length);
    console.log(body);
    if (overflow.length) console.log(JSON.stringify(overflow));
  }
  console.log('ERRS', JSON.stringify(errs.slice(0, 6)));
  await c.close();
  await b.close();
})();
