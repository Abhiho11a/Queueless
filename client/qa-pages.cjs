const { chromium } = require('playwright');
const BASE='http://localhost:5173';
(async()=>{
  const b=await chromium.launch();
  const c=await b.newContext({viewport:{width:1366,height:900}});
  const p=await c.newPage();
  const errs=[];
  p.on('pageerror',e=>errs.push('PAGE:'+e.message));
  p.on('console',m=>{ if(m.type()==='error' || m.type()==='warning') errs.push(m.type()+':'+m.text()); });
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
      }).slice(0,8).map(el=>{const r=el.getBoundingClientRect(); return {tag:el.tagName, cls:(el.className&&el.className.toString().slice(0,140))||'', left:Math.round(r.left), right:Math.round(r.right), w:Math.round(r.width), h:Math.round(r.height), text:(el.innerText||'').trim().slice(0,60)};});
      const imgs=[...document.images].filter(img=>!img.complete||img.naturalWidth===0).map(img=>({src:img.getAttribute('src'),alt:img.alt}));
      const badText=[...document.querySelectorAll('h1,h2,h3,p,span,button,a,label')].filter(el=>{
        const t=(el.innerText||'').trim(); if(!t) return false;
        const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
        if(r.width===0||r.height===0||cs.visibility==='hidden'||cs.display==='none') return false;
        const c=cs.color.match(/rgba?\(([^)]+)\)/); if(!c) return false;
        const p=c[1].split(',').map(Number); const a=p.length>3?p[3]:1;
        return a>0 && a < 0.6 && r.height<60; // very faint text
      }).slice(0,12).map(el=>{const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); return {t:(el.innerText||'').trim().slice(0,60), color:cs.color, opacity:cs.opacity, tag:el.tagName, cls:(el.className&&el.className.toString().slice(0,120))||''};});
      const buttons=[...document.querySelectorAll('button,a')].filter(el=>{const r=el.getBoundingClientRect(); return r.width>30&&r.height>20;}).slice(0,30).map(el=>{const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); return {t:(el.innerText||'').trim().slice(0,40), tag:el.tagName, fg:cs.color, bg:cs.backgroundColor, bgImg:cs.backgroundImage.slice(0,70), radius:cs.borderRadius, bw:cs.borderWidth, bc:cs.borderColor, w:Math.round(r.width), h:Math.round(r.height)};});
      return {url:location.href, title:document.title, h1:[...document.querySelectorAll('h1')].map(h=>h.innerText.trim()), bodyText:bodyText.slice(0,900), overflow, imgs, badText, buttons};
    });
    console.log('===ROUTE===' + route);
    console.log(JSON.stringify({data, errs: [...new Set(errs)].slice(0,10)}, null, 2));
  }
  await b.close();
})();
