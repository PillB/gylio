// Purposeful probe (see docs/wiki/ROUND-PROTOCOL.md). Run against `vite preview` on :4173 with NODE_PATH=$PWD/node_modules; set the executablePath for your Chromium.
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
for (const tz of ['America/Lima','Pacific/Kiritimati']){
const p=await (await b.newContext({viewport:{width:390,height:844},timezoneId:tz,locale:'es-PE'})).newPage();
p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url(),'<-',p.url())});
p.on('pageerror',e=>console.log('PAGEERR',e.message));
const txt=async()=>(await p.innerText('body')).replace(/\s+/g,' ');
await p.goto('http://localhost:4173/');await p.waitForTimeout(1200);
await p.selectOption('select','es-PE');
for(let i=0;i<4;i++){const nx=p.locator('button',{hasText:/^(Siguiente|Finalizar|Listo)/i}).first();if(await nx.count()){await nx.click();await p.waitForTimeout(300)}}
console.log(tz,'lang',await p.evaluate(()=>document.documentElement.lang),'title',await p.title());
const t=await txt();
const en=t.match(/\b(the|and|your|with|Add|Today|Settings|Upcoming|Remaining)\b/g)||[];
console.log('ES home english-ish words:',[...new Set(en)].join(','));
for(const tab of ['Calendario','Presupuesto','Rutinas','Recompensas','Ajustes','Social']){
  await p.click(`nav >> text=${tab}`,{timeout:3000}).catch(()=>{console.log('no tab',tab);return});
  await p.waitForTimeout(500);const tt=await txt();
  const e=tt.match(/\b(the|and|your|with|Add|Settings|Remaining|Income|Category|Save|Cancel|Delete)\b/g)||[];
  console.log(tab,'EN leaks:',[...new Set(e)].join(','));
}
await p.close();}
await b.close()})();
