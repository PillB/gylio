// Seeded random-click fuzz of the built app (npm run build; npx vite preview --port 4173). Usage: node scripts/qa/fuzz.cjs <seed>. Skips sign-out/delete/external links.
const { chromium } = require('playwright');
const { fail, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']}); 
  const seed = Number(process.argv[2]||1); let s=seed; const rnd=()=> (s=(s*1664525+1013904223)%4294967296)/4294967296;
  const ctx = await b.newContext({viewport:{width:390,height:844}});
  const p = await ctx.newPage(); const errs=[]; const bad=[];
  p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/favicon/.test(m.location().url||''))errs.push(m.text().slice(0,160))});
  p.on('pageerror',e=>errs.push('PAGEERR '+e.message.slice(0,160)));
  p.on('requestfailed',r=>bad.push(r.url().slice(0,100)));
  await p.goto('http://localhost:4173/'); await p.waitForTimeout(1500);
  const junk=['','   ','<img src=x onerror=alert(1)>','a'.repeat(5000),'🙂'.repeat(50),'-1','1e999','\u202Eevil','"\'`;DROP'];
  let clicks=0;
  for(let i=0;i<150;i++){
    let els; try { els = await p.$$('button:visible, [role=tab]:visible, a:visible, input:visible, textarea:visible, select:visible'); } catch (e) { await p.waitForTimeout(300); continue; }
    if(!els.length) break; const el=els[Math.floor(rnd()*els.length)];
    try{
      const tag=await el.evaluate(e=>e.tagName+':'+(e.getAttribute('type')||'')+':'+(e.textContent||'').slice(0,20));
      if(/^A:/.test(tag)&&await el.evaluate(e=>e.target==='_blank'||(e.href&&!e.href.startsWith(location.origin))))continue; if(/delete account|sign|log ?out|clear|erase/i.test(tag)) continue;
      if(/INPUT|TEXTAREA/.test(tag)&&!/checkbox|radio|file/.test(tag)) await el.fill(junk[Math.floor(rnd()*junk.length)],{timeout:800});
      else await el.click({timeout:800,noWaitAfter:true}); clicks++;
    }catch(e){}
    try{ if(await p.$('text=/Something went wrong|undefined|NaN|\\[object/')) bad.push('error-text after step '+i+' url '+p.url());}catch(e){}
    await p.keyboard.press('Escape').catch(()=>{});
  }
  const ov = await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  console.log(JSON.stringify({seed,clicks,errs:[...new Set(errs)].slice(0,8),bad:[...new Set(bad)].slice(0,8),hscroll:ov}));
  if(errs.length) fail('console errors/warnings', [], [...new Set(errs)].slice(0,8));
  if(bad.length) fail('failed requests / error text', [], [...new Set(bad)].slice(0,8));
  if(ov) fail('horizontal scroll', false, ov);
  await b.close(); finish();
})().catch(e=>{console.error('FAIL (script error)',e.message);process.exit(1)});
