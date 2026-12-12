const { chromium } = require('playwright');
const BASE='http://localhost:5173'; const PW='QaPassw0rd!';
(async()=>{
  const b=await chromium.launch();
  const c=await b.newContext({viewport:{width:1366,height:768}});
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
    const root = document.scrollingElement || document.documentElement;
    const els=[...document.querySelectorAll('body *')].map(el=>{
      const r=el.getBoundingClientRect();
      return {tag:el.tagName, cls:(el.className&&el.className.toString().slice(0,120))||'', top:Math.round(r.top), bottom:Math.round(r.bottom), h:Math.round(r.height)};
    }).filter(x=>x.h>0 && x.bottom>700).sort((a,b)=>b.bottom-a.bottom).slice(0,15);
    return {docScrollHeight:root.scrollHeight, client:root.clientHeight, bodyH:document.body.getBoundingClientRect().height, mainH:document.querySelector('main')?.getBoundingClientRect().height, els};
  });
  console.log(JSON.stringify(m,null,2));
  await b.close();
})();
