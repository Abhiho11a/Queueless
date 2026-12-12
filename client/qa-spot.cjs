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
const body = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());

(async () => {
  const b = await chromium.launch();
  // admin reports
  {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await login(p, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
    await p.goto(BASE + '/workspace/reports', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(5000);
    console.log('REPORTS_URL', p.url());
    console.log('REPORTS', (await body(p)).slice(0, 1000));
    console.log('ERR1', JSON.stringify(errs));
    await c.close();
  }
  // admin dashboard
  {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await c.newPage();
    await login(p, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
    await p.goto(BASE + '/admin/dashboard', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(5000);
    console.log('DASH_URL', p.url());
    console.log('DASH', (await body(p)).slice(0, 700));
    await c.close();
  }
  // customer dashboard
  {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await login(p, 'qa.customer@queueless.qa', 'CUSTOMER');
    await p.goto(BASE + '/customer/dashboard', { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(4000);
    console.log('CUST_URL', p.url());
    console.log('CUST', (await body(p)).slice(0, 600));
    console.log('ERR3', JSON.stringify(errs));
    await c.close();
  }
  await b.close();
})();
