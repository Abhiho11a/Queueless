const { chromium } = require('playwright');
const BASE='http://localhost:5173'; const PW='QaPassw0rd!';
(async()=>{
  const b=await chromium.launch();
  const c=await b.newContext({viewport:{width:1366,height:768}});
  const p=await c.newPage();
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded'});
  await p.fill('input[name="email"]','qa.super@queueless.qa');
  await p.fill('input[name="password"]',PW);
  await p.selectOption('select[name="role"]','SUPER_ADMIN');
  await p.click('button[type="submit"]');
  await p.waitForTimeout(3500);
  // go to users tab
  const usersTab = p.locator('button, a').filter({hasText:/Platform Users/i}).first();
  await usersTab.click();
  await p.waitForTimeout(3000);
  const data = await p.evaluate(()=>{
    const rows=[...document.querySelectorAll('div')].filter(d=>d.className && d.className.toString().includes('border-b') && d.innerText.includes('@'));
    return {
      url: location.href,
      body: document.body.innerText.replace(/\s+/g,' ').slice(0,500),
      deleteButtons: [...document.querySelectorAll('button[title]')].filter(b=>/Delete user|cannot delete/i.test(b.getAttribute('title'))).map(b=>({title:b.getAttribute('title'), disabled:b.disabled, text:(b.innerText||'').trim()})),
      rowCount: rows.length,
    };
  });
  console.log(JSON.stringify(data,null,2));
  await c.close(); await b.close();
})();
