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
  await login(p, 'qa.admin@queueless.qa', 'ORGANIZATION_ADMIN');
  await p.goto(BASE + '/admin/qr', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(() => {
    const btns = [];
    document.querySelectorAll('button').forEach((el) => {
      const t = el.innerText.trim();
      if (!/Print|Download|Generate/i.test(t)) return;
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      btns.push({ t, fg: cs.color, bg: cs.backgroundColor, bgImg: cs.backgroundImage.slice(0, 80), opacity: cs.opacity, disabled: el.disabled, w: rect.width, h: rect.height, x: rect.x, y: rect.y, visible: rect.width > 0 && rect.height > 0 });
    });
    const overflow = Array.from(document.querySelectorAll('body *')).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.right > 769 || r.left < -1);
    }).slice(0, 12).map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { tag: el.tagName, cls: (el.className && el.className.toString().slice(0, 140)) || '', right: Math.round(r.right), left: Math.round(r.left), w: Math.round(r.width), display: cs.display, vis: cs.visibility, opacity: cs.opacity };
    });
    return { url: location.pathname, btns, overflow };
  });
  console.log(JSON.stringify(r, null, 2));
  await b.close();
})();
