const { chromium } = require('playwright');
const BASE='http://localhost:5173'; const PW='QaPassw0rd!';
(async()=>{
  const b=await chromium.launch();
  for (const vp of [{name:'1366x768',width:1366,height:768},{name:'1440x900',width:1440,height:900},{name:'1280x720',width:1280,height:720}]) {
    const c=await b.newContext({viewport:{width:vp.width,height:vp.height}});
    const p=await c.newPage();
    await p.goto(BASE+'/login',{waitUntil:'domcontentloaded'});
    await p.fill('input[name="email"]','qa.admin@queueless.qa');
    await p.fill('input[name="password"]',PW);
    await p.selectOption('select[name="role"]','ORGANIZATION_ADMIN');
    await p.click('button[type="submit"]');
    await p.waitForTimeout(3500);
    await p.goto(BASE+'/admin/qr',{waitUntil:'domcontentloaded'});
    await p.waitForTimeout(5000);
    const m = await p.evaluate(()=>{
      const main = document.querySelector('main');
      const root = document.scrollingElement || document.documentElement;
      const qr = document.getElementById('printable-kiosk-stand');
      const qrImg = qr?.querySelector('img');
      const rect = (el)=>{ if(!el) return null; const r=el.getBoundingClientRect(); return {top:Math.round(r.top),bottom:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)}; };
      return {
        viewport: {w: window.innerWidth, h: window.innerHeight},
        docScrollHeight: root.scrollHeight,
        docClientHeight: root.clientHeight,
        needsScroll: root.scrollHeight > root.clientHeight + 2,
        mainScrollHeight: main?.scrollHeight,
        mainClientHeight: main?.clientHeight,
        mainNeedsScroll: main ? main.scrollHeight > main.clientHeight + 2 : null,
        qrRect: rect(qr),
        qrImgRect: rect(qrImg),
        contentBottom: (()=>{ const els=[...document.querySelectorAll('main *')].filter(el=>{const r=el.getBoundingClientRect(); return r.width>0&&r.height>0;}); return Math.round(Math.max(...els.map(el=>el.getBoundingClientRect().bottom))); })(),
      };
    });
    console.log('===', vp.name, JSON.stringify(m));
  }
  await b.close();
})();
