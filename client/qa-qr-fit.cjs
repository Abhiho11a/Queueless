const { chromium } = require('playwright');
const BASE='http://localhost:5173'; const PW='QaPassw0rd!';
(async()=>{
  const b=await chromium.launch();
  for (const vp of [{name:'1366x768',width:1366,height:768},{name:'1440x900',width:1440,height:900}]) {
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
      const rect = (el)=>{ if(!el) return null; const r=el.getBoundingClientRect(); return {top:Math.round(r.top),bottom:Math.round(r.bottom),left:Math.round(r.left),right:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height)}; };
      return {
        url: location.pathname,
        viewport: {w: window.innerWidth, h: window.innerHeight},
        docScrollHeight: root.scrollHeight,
        docClientHeight: root.clientHeight,
        mainScrollHeight: main?.scrollHeight,
        mainClientHeight: main?.clientHeight,
        bodyScrollHeight: document.body.scrollHeight,
        needsScroll: root.scrollHeight > root.clientHeight + 2,
        mainNeedsScroll: main ? main.scrollHeight > main.clientHeight + 2 : null,
        qrRect: rect(qr),
        qrImgRect: rect(qrImg),
        qrImgSrc: qrImg?.getAttribute('src')?.slice(0,30) || null,
        contentBottom: (()=>{ const els=[...document.querySelectorAll('main *')].filter(el=>{const r=el.getBoundingClientRect(); return r.width>0&&r.height>0;}); return Math.max(...els.map(el=>el.getBoundingClientRect().bottom)); })(),
      };
    });
    console.log('===', vp.name);
    console.log(JSON.stringify(m,null,2));
    await c.close();
  }
  await b.close();
})();
