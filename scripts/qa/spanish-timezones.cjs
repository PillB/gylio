// Purposeful probe (see docs/wiki/ROUND-PROTOCOL.md). Run against `vite preview` on :4173 with NODE_PATH=$PWD/node_modules; set the executablePath for your Chromium.
const { chromium } = require('playwright');
const { fail, expectEqual, finish } = require('./lib.cjs');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
for (const tz of ['America/Lima','Pacific/Kiritimati']){
const p=await (await b.newContext({viewport:{width:390,height:844},timezoneId:tz,locale:'es-PE'})).newPage();
p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url(),'<-',p.url())});
p.on('pageerror',e=>console.log('PAGEERR',e.message));
const txt=async()=>(await p.innerText('body')).replace(/\s+/g,' ');
await p.goto('http://localhost:4173/');await p.waitForTimeout(1200);
await p.selectOption('select','es-PE');
for(let i=0;i<4;i++){const nx=p.locator('button',{hasText:/^(Siguiente|Finalizar|Listo)/i}).first();if(await nx.count()){await nx.click();await p.waitForTimeout(300)}}
expectEqual(tz+' html lang','es-PE',await p.evaluate(()=>document.documentElement.lang));expectEqual(tz+' title','Tareas · GYLIO',await p.title());
const t=await txt();
const en=t.match(/\b(the|and|your|with|Add|Today|Settings|Upcoming|Remaining)\b/g)||[];
if(en.length) fail(tz+' home English words',[],[...new Set(en)]);
for(const tab of ['Calendario','Presupuesto','Rutinas','Recompensas','Configuración','Social']){
  await p.click(`nav >> text=${tab}`,{timeout:3000}).catch(()=>{fail(tz+' tab present',tab,'missing');return});
  await p.waitForTimeout(500);const tt=await txt();
  const e=tt.match(/\b(the|and|your|with|Add|Settings|Remaining|Income|Category|Save|Cancel|Delete)\b/g)||[];
  if(e.length) fail(tz+' '+tab+' English words',[],[...new Set(e)]);
}
await p.close();}
await b.close(); finish()})().catch(e=>{console.error('FAIL (script error)',e.message);process.exit(1)});
