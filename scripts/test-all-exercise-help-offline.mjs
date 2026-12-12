// Upgrade the actual prior installed package, then open every affected route offline.
import {chooseListeningMode} from "./listening-study-test-helpers.mjs";
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import vm from 'node:vm';
import { chooseReadingActivity } from './reading-reader-test-helpers.mjs';
const baseline='06e6c638550a9975f3759005a2fed498fed51755',root=process.cwd(),old=new Map();
const historic = { self: {} };
vm.runInNewContext(execFileSync('git',['show',`${baseline}:assets/offline-assets.js`],{encoding:'utf8'}), historic);
const oldFiles = new Set([...historic.self.JPY5_OFFLINE_MANIFEST.assets, 'assets/offline-assets.js', 'sw.js']);
const changed=execFileSync('git',['diff','--name-only',baseline],{encoding:'utf8'}).trim().split(/\r?\n/);
for(const file of changed) if(oldFiles.has(file)) old.set(file,execFileSync('git',['show',`${baseline}:${file}`]));
let upgraded=false;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html',p=resolve(root,file);if(!p.startsWith(root+sep)||(!upgraded&&!oldFiles.has(file)))return res.writeHead(404).end();res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(!upgraded&&old.has(file)?old.get(file):await readFile(p));}catch{res.writeHead(404).end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true,channel:process.env.JPY5_BROWSER_CHANNEL||'msedge'}),context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());const p=await context.newPage(),errors=[],messages=[];p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>navigator.serviceWorker?.addEventListener('message',e=>{window.__offlineMessages??=[];window.__offlineMessages.push(e.data)}));
async function ready(){await p.waitForFunction(()=>document.querySelector('.pwa-status')?.dataset.state==='ready',null,{timeout:120000})}
async function tools(){const utilities=p.locator('.site-utilities:not([open]) > summary');if(await utilities.count())await utilities.click();await p.locator('.pwa-status').click();}
const routes=[];
try{
 await p.goto(base+'/chapter-13-reading.html?mode=questions');await p.waitForFunction(()=>navigator.serviceWorker?.controller);assert.equal(await p.locator('.exercise-question-guidance').count(),0);await p.evaluate(()=>localStorage.setItem('jpy5.chapter13.exerciseHelpUpgradeSentinel','preserved'));
 await tools();await p.locator('[data-offline-download]').click();await ready();console.log('PASS actual baseline package downloaded');
 upgraded=true;await p.locator('[data-offline-check]').click();await p.waitForFunction(()=>document.querySelector('.pwa-status')?.textContent.includes('有更新'),null,{timeout:60000});assert.equal(await p.locator('.exercise-question-guidance').count(),0,'metadata check keeps the saved old document');await p.locator('[data-offline-download]').click();await ready();
 await p.waitForFunction(()=>document.querySelector('[data-offline-download]')?.hidden===true,null,{timeout:120000});assert.equal(await p.locator('[data-offline-status]').evaluate(x=>/下載未完成|不完整|不足/.test(x.textContent)),false);messages.push(...await p.evaluate(()=>window.__offlineMessages||[]));await p.reload();assert.equal(await p.locator('.exercise-question-guidance').count(),19);
 await context.setOffline(true);
 for(const n of[13,14,15,16,17,18,19,20])for(const family of['notes','reading','textbook','quiz','flashcards','vocabulary','review']){
  await p.goto(`${base}/chapter-${n}-${family}.html`);await p.waitForFunction(()=>document.querySelector('.pwa-status')?.dataset.state==='ready');
  if(family==='reading')await chooseReadingActivity(p, await p.locator('[data-reading-mode="questions"]').count() ? 'questions' : 'source');
  if(family==='textbook')await chooseListeningMode(p, 'comprehension');
  if(family==='quiz')await p.locator('#start-quiz').click();
  if(family==='review'&&n>=15){assert(await p.locator('#teacher-exercise .exercise-question-help').count()>0);await p.locator('#teacher-exercise [data-review-group-toggle]').click();await p.locator('#teacher-exercise .exercise-question-help > summary').first().click();assert.equal(await p.locator('#teacher-exercise .exercise-question-help[open]').count(),1);}
  else{if(family==='notes')await p.locator('.textbook-practice > summary').first().click();if(family==='review')await p.locator('.quiz13-section > summary').first().click();const h=p.locator('.exercise-question-guidance details:visible').first();assert(await h.count(),`missingofflinehelp L${n}${family}`);await h.locator('summary').click();assert(await h.evaluate(x=>x.open));}
  assert.equal(await p.evaluate(()=>localStorage.getItem('jpy5.chapter13.exerciseHelpUpgradeSentinel')),'preserved');routes.push({lesson:n,family});
 }
 assert.deepEqual(errors,[]);await mkdir('tmp/all-exercise-help',{recursive:true});await writeFile('tmp/all-exercise-help/offline-upgrade-verification.json',JSON.stringify({baseline,routes,errors,messages},null,2));console.log('PASS actual old package → current explicit update; all56 routes work offline with help and original progress retained');
}catch(error){await mkdir('tmp/all-exercise-help',{recursive:true});await writeFile('tmp/all-exercise-help/offline-upgrade-failure.json',JSON.stringify({message:error.message,state:await p.evaluate(()=>({status:document.querySelector('.pwa-status')?.outerHTML,detail:document.querySelector('[data-offline-status]')?.textContent,messages:window.__offlineMessages}))},null,2));throw error;}finally{await browser.close();await new Promise(r=>server.close(r))}
