// Purposeful probe (see docs/wiki/ROUND-PROTOCOL.md). Run against `vite preview` on :4173 with NODE_PATH=$PWD/node_modules; set the executablePath for your Chromium.
const { chromium } = require('playwright');
const { expectEqual, finish } = require('./lib.cjs');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
const p=await (await b.newContext({viewport:{width:390,height:844}})).newPage();
p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url())});
p.on('pageerror',e=>console.log('PAGEERR',e.message));
const txt=async()=>(await p.innerText('body')).replace(/\s+/g,' ');
await p.goto('http://localhost:4173/');await p.waitForTimeout(1000);
for(let i=0;i<4;i++){const nx=p.locator('button',{hasText:/^(Next|Finish|Done)/i}).first();if(await nx.count()){await nx.click();await p.waitForTimeout(200)}}
await p.click('nav >> text=Budget');await p.waitForTimeout(600);
const inputs=await p.evaluate(()=>[...document.querySelectorAll('input,select')].map(e=>(e.getAttribute('aria-label')||e.id||e.name)+':'+e.type));
const add=async(label,val)=>{const i=label==='Amount'?'input[type=number] >> nth=0':'input[type=text] >> nth=1';await p.locator(i).fill(val)};
await add('Income source','Salary');await add('Amount','0.1');
await p.locator('button',{hasText:'Add income'}).click();await p.waitForTimeout(300);
await add('Income source','Side');await add('Amount','0.2');
await p.locator('button',{hasText:'Add income'}).click();await p.waitForTimeout(300);
expectEqual('remaining after 0.1+0.2','0.30',(await txt()).match(/Remaining\s*i?\s*(-?[\d.,]+)/)?.[1]);
// bad inputs
await add('Income source','Neg');await add('Amount','-50');await p.locator('button',{hasText:'Add income'}).click();await p.waitForTimeout(300);
expectEqual('remaining after negative income rejected','0.30',(await txt()).match(/Remaining\s*i?\s*(-?[\d.,]+)/)?.[1]);
await add('Income source','Huge');await add('Amount','1e21');await p.locator('button',{hasText:'Add income'}).click();await p.waitForTimeout(300);
expectEqual('remaining after 1e21 income rejected','0.30',(await txt()).match(/Remaining\s*i?\s*(-?[\d.,]+)/)?.[1]);
await b.close(); finish()})().catch(e=>{console.error('FAIL (script error)',e.message);process.exit(1)});
