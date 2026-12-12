const { chromium } = require('playwright');
const fs = require('fs');

const BASE = 'http://localhost:5173';
const PASSWORD = 'QaPassw0rd!';
const SERVICE_ID = '6b17834ea4d210aafd616a8a';

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
};

const ROLES = [
  {
    key: 'customer',
    email: 'qa.customer@queueless.qa',
    role: 'CUSTOMER',
    routes: [
      '/directory',
      '/org/org5',
      '/org/org5/services',
      `/join/org5/${SERVICE_ID}`,
      `/book/org5/${SERVICE_ID}`,
      '/customer/dashboard',
      '/customer/my-queue',
      '/customer/history',
      '/my-appointments',
    ],
  },
  {
    key: 'admin',
    email: 'qa.admin@queueless.qa',
    role: 'ORGANIZATION_ADMIN',
    routes: [
      '/workspace',
      '/workspace/operations',
      '/workspace/manage',
      '/workspace/team',
      '/workspace/reports',
      '/admin/dashboard',
      '/admin/services',
      '/admin/counters',
      '/admin/staff',
      '/admin/qr',
      '/admin/settings',
      '/staff/dashboard',
    ],
  },
  {
    key: 'staff',
    email: 'qa.staff@queueless.qa',
    role: 'STAFF',
    routes: ['/staff/dashboard'],
  },
  {
    key: 'super',
    email: 'qa.super@queueless.qa',
    role: 'SUPER_ADMIN',
    routes: ['/super-admin/dashboard'],
  },
];

const PUBLIC_ROUTES = ['/login', '/register'];

// Injected into the page.
function pageAudit() {
  const parse = (c) => {
    if (!c || c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return { r: 0, g: 0, b: 0, a: 0 };
    const p = m[1].split(',').map((x) => parseFloat(x.trim()));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const effBg = (el) => {
    let e = el;
    while (e && e !== document.documentElement) {
      const cs = getComputedStyle(e);
      const c = parse(cs.backgroundColor);
      if (c.a > 0.5) return c;
      e = e.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };

  const badClass = [];
  document.querySelectorAll('*').forEach((el) => {
    const cn = el.getAttribute && el.getAttribute('class');
    if (!cn) return;
    const toks = cn.split(/\s+/).filter((t) => /_[a-z0-9]/.test(t) && !/[A-Z]/.test(t) && !t.includes('_id'));
    if (toks.length) badClass.push({ tag: el.tagName, cls: toks.slice(0, 4).join(' '), text: (el.textContent || '').trim().slice(0, 50) });
  });

  const dark = [];
  document.querySelectorAll('div,section,header,aside,main,article,nav,footer').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width * r.height < 20000) return;
    const cs = getComputedStyle(el);
    const c = parse(cs.backgroundColor);
    if (c.a < 0.5) return;
    if (lum(c) < 0.1) dark.push({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 70), bg: cs.backgroundColor });
  });

  const low = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const txt = n.textContent.trim();
    if (!txt || txt.length < 2) continue;
    const el = n.parentElement;
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.35) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const fg = parse(cs.color);
    if (fg.a < 0.4) continue;
    const bg = effBg(el);
    const L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 600;
    const large = size >= 24 || (size >= 18.66 && bold);
    const min = large ? 3 : 4.5;
    if (ratio < min - 0.05) {
      low.push({ text: txt.slice(0, 45), ratio: +ratio.toFixed(2), fg: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`, size, cls: (el.className || '').toString().slice(0, 55) });
    }
  }

  const docW = document.documentElement.scrollWidth;
  const winW = window.innerWidth;
  const overflow = [];
  if (docW > winW + 2) {
    document.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.right > winW + 4 && r.width > 24 && r.height > 8) {
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed') return;
        overflow.push({ tag: el.tagName, right: Math.round(r.right), w: Math.round(r.width), cls: (el.className || '').toString().slice(0, 65) });
      }
    });
  }

  return {
    title: document.title,
    textLen: document.body.innerText.trim().length,
    bodyText: document.body.innerText.replace(/\s+/g, ' ').slice(0, 160),
    docW, winW,
    badClassCount: badClass.length, badClass: badClass.slice(0, 10),
    darkCount: dark.length, dark: dark.slice(0, 6),
    lowCount: low.length, low: low.slice(0, 10),
    overflowCount: overflow.length, overflow: overflow.slice(0, 6),
  };
}

async function loginAndAudit(browser, role, viewportName) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[viewportName] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message.slice(0, 180)));

  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', role.email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.selectOption('select[name="role"]', role.role);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(3500);
  // Workspace auto-select may need a moment
  if (role.key === 'admin') {
    for (let i = 0; i < 10; i++) {
      const ws = await page.evaluate(() => !!localStorage.getItem('queueless_workspace'));
      if (ws) break;
      await page.waitForTimeout(500);
    }
  }

  const results = [];
  for (const route of role.routes) {
    errors.length = 0;
    let navErr = null;
    try {
      await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(1600);
    } catch (e) {
      navErr = e.message.slice(0, 120);
    }
    let audit = null;
    try { audit = await page.evaluate(pageAudit); } catch (e) { audit = { evalError: String(e).slice(0, 140) }; }
    const url = page.url().replace(BASE, '');
    if (viewportName === 'desktop') {
      try { await page.screenshot({ path: `qa-shots/${role.key}${route.replace(/[/]/g, '_')}.png`, fullPage: true }); } catch {}
    }
    results.push({ route, url, redirected: url.split('?')[0] !== route, navErr, errors: [...new Set(errors)].slice(0, 8), audit });
  }
  await ctx.close();
  return results;
}

async function auditPublic(browser, viewportName) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[viewportName] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message.slice(0, 180)));
  const results = [];
  for (const route of PUBLIC_ROUTES) {
    errors.length = 0;
    await page.goto(BASE + route, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const audit = await page.evaluate(pageAudit);
    if (viewportName === 'desktop') {
      try { await page.screenshot({ path: `qa-shots/public${route.replace(/[/]/g, '_')}.png`, fullPage: true }); } catch {}
    }
    results.push({ route, url: page.url().replace(BASE, ''), errors: [...new Set(errors)].slice(0, 6), audit });
  }
  await ctx.close();
  return results;
}

(async () => {
  const viewportName = process.argv[2] || 'desktop';
  fs.mkdirSync('qa-shots', { recursive: true });
  const browser = await chromium.launch();
  const out = { viewport: viewportName, public: await auditPublic(browser, viewportName), roles: {} };
  for (const role of ROLES) {
    out.roles[role.key] = await loginAndAudit(browser, role, viewportName);
  }
  await browser.close();
  fs.writeFileSync(`qa-audit-${viewportName}.json`, JSON.stringify(out, null, 2));
  console.log('wrote qa-audit-' + viewportName + '.json');
})();
