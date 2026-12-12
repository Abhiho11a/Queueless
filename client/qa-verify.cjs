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
  // tablet overflow check
  {
    const c = await b.newContext({ viewport: { width: 768, height: 1024 } });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await login(p, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
    for (const route of ['/workspace/team', '/workspace/reports', '/admin/qr', '/admin/dashboard']) {
      await p.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      await p.waitForTimeout(4500);
      const body = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 220));
      const overflow = await p.evaluate(() => Array.from(document.querySelectorAll('body *')).filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && (r.right > 769 || r.left < -1);
      }).slice(0, 6).map((el) => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, cls: (el.className && el.className.toString().slice(0, 120)) || '', right: Math.round(r.right), left: Math.round(r.left), w: Math.round(r.width) };
      }));
      console.log('---', route, p.url(), 'overflow=' + overflow.length);
      console.log(body);
      if (overflow.length) console.log('OVERFLOW', JSON.stringify(overflow));
    }
    console.log('ERRS', JSON.stringify(errs.slice(0, 5)));
    await c.close();
  }

  // contrast check: directory logout + qr print stand
  {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await c.newPage();
    await login(p, 'qa.customer@queueless.qa', 'CUSTOMER');
    await p.goto(BASE + '/directory', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(3000);
    const logout = await p.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button,a')).find((el) => el.innerText.trim() === 'Logout');
      if (!btn) return null;
      const cs = getComputedStyle(btn);
      const r = btn.getBoundingClientRect();
      return { text: btn.innerText.trim(), fg: cs.color, bg: cs.backgroundColor, bgImg: cs.backgroundImage.slice(0, 80), w: r.width, h: r.height };
    });
    console.log('LOGOUT', JSON.stringify(logout));
    await c.close();
  }
  {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await c.newPage();
    await login(p, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
    await p.goto(BASE + '/admin/qr', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(4000);
    const btn = await p.evaluate(() => {
      const el = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('Print Stand'));
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { text: el.innerText.trim(), fg: cs.color, bg: cs.backgroundColor, bgImg: cs.backgroundImage.slice(0, 100) };
    });
    console.log('PRINT', JSON.stringify(btn));
    await c.close();
  }
  await b.close();
})();
