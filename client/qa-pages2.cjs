const { chromium } = require('playwright');
const BASE='http://localhost:5173';
(async()=>{
  const b=await chromium.launch();
  for (const vp of [{name:'desktop',width:1366,height:900},{name:'mobile',width:390,height:844}]) {
    const c=await b.newContext({viewport:{width:vp.width,height:vp.height}});
    const p=await c.newPage();
    const errs=[];
    p.on('pageerror',e=>errs.push('PAGE:'+e.message));
    p.on('console',m=>{ if(m.type()==='error') errs.push('console:'+m.text()); });
    const routes=[
      '/org/org5',
      '/org/org5/services?branchId=6b17831ea4d210aafd616a3a',
      '/join/org5/6b17834ea4d210aafd616a8a'
    ];
    for(const route of routes){
      errs.length=0;
      await p.goto(BASE+route,{waitUntil:'domcontentloaded'});
      await p.waitForTimeout(5000);
      const data=await p.evaluate(()=>{
        const bodyText=document.body.innerText.replace(/\s+/g,' ').trim();
        const overflow=[...document.querySelectorAll('body *')].filter(el=>{
          const r=el.getBoundingClientRect(); const cs=getComputedStyle(el);
          return r.width>0&&r.height>0&&cs.display!=='none'&&cs.visibility!=='hidden'&&(r.right>window.innerWidth+2||r.left<-2);
        }).slice(0,6).map(el=>{const r=el.getBoundingClientRect(); return {tag:el.tagName, cls:(el.className&&el.className.toString().slice(0,120))||'', right:Math.round(r.right), w:Math.round(r.width), text:(el.innerText||'').trim().slice(0,40)};});
        const badText=[...document.querySelectorAll('h1,h2,h3,p,span,button,a,label,div')].filter(el=>{
          const t=(el.innerText||'').trim(); if(!t || t.length>60) return false;
          const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
          if(r.width===0||r.height===0||cs.visibility==='hidden'||cs.display==='none') return false;
          const m=cs.color.match(/rgba?\(([^)]+)\)/); if(!m) return false;
          const parts=m[1].split(',').map(Number); const a=parts.length>3?parts[3]:1;
          // flag very transparent text
          return a>0 && a < 0.5;
        }).slice(0,8).map(el=>{const cs=getComputedStyle(el); return {t:(el.innerText||'').trim().slice(0,60), color:cs.color, cls:(el.className&&el.className.toString().slice(0,100))||''};});
        const brokenImgs=[...document.images].filter(img=>!img.complete||img.naturalWidth===0).map(img=>img.getAttribute('src'));
        return {url:location.href,h1:[...document.querySelectorAll('h1')].map(h=>h.innerText.trim()), bodyText:bodyText.slice(0,500), overflow, badText, brokenImgs};
      });
      console.log('===',vp.name,route);
      console.log(JSON.stringify({data, errs:[...new Set(errs)].filter(e=>!e.includes('favicon') && !e.includes('third-party')).slice(0,6)}, null, 2));
    }
    await c.close();
  }
  await b.close();
})();
