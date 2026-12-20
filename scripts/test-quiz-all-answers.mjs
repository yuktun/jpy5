import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
const quizzes=[];
for(const [lesson,file,prefix,host,count] of [[13,'assets/ch13-quiz1.js','quiz13','lesson13-quiz1',38],[14,'assets/ch14-quiz2.js','quiz14','lesson14-quiz2',43]]){
 const source=await readFile(file,'utf8');assert.equal(source,execFileSync('git',['show',`118b446:${file}`],{encoding:'utf8'}).replace(/\r?\n/g,'\r\n'),'answer dataset must remain byte-identical');
 const data=JSON.parse(source.match(/const data = ([\s\S]*?);\r?\n  const host/)[1]);quizzes.push({lesson,prefix,host,count,data});
}
const root=process.cwd(),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!path.startsWith(root+sep))return res.writeHead(403).end();res.setHeader('Content-Type',types[extname(path)]||'application/octet-stream');res.end(await readFile(path));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,channel:process.env.JPY5_BROWSER_CHANNEL||'msedge'}),ctx=await browser.newContext({serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await ctx.route('https://**/*',r=>r.abort());
const capture=p=>p.evaluate(()=>({storage:{...localStorage},details:[...document.querySelectorAll('details')].map(d=>[d.id,d.open]),drafts:[...document.querySelectorAll('[data-draft]')].map(e=>[e.dataset.draft,e.value,e.checked])}));
async function checkSheet(p,q){
 const host=p.locator('#'+q.host),dialog=host.locator('.quiz-answer-sheet'),trigger=host.locator('[data-quiz-all-answers]');
 assert.equal(await dialog.count(),1);assert.equal(await trigger.count(),1);assert.equal(await trigger.textContent(),'全卷答案');assert.equal(await trigger.getAttribute('aria-haspopup'),'dialog');assert.equal(await trigger.getAttribute('aria-controls'),`${q.prefix}-all-answers-dialog`);
 assert.equal(await host.locator(':scope > .teacher-supplement-header [data-quiz-all-answers]').count(),1);assert(!await dialog.isVisible());
 await trigger.focus();await p.keyboard.press('Enter');await dialog.waitFor({state:'visible'});assert(await dialog.evaluate(d=>d.matches(':modal')));
 assert.equal(await dialog.getAttribute('aria-labelledby'),`${q.prefix}-all-answers-title`);assert.match(await dialog.locator('h2').textContent(),new RegExp(`第${q.lesson}課`));
 assert.equal(await dialog.locator('[data-answer-sheet-answer]').count(),q.count);assert.deepEqual(await dialog.locator('[data-answer-sheet-answer]').allTextContents(),q.data.sections.flatMap(s=>s.items.map(i=>i.unavailable?'答案未提供':i.answer)));
 assert.deepEqual(await dialog.locator('[data-answer-sheet-reading]').allTextContents(),q.data.sections.flatMap(s=>s.items.filter(i=>i.reading&&!i.unavailable).map(i=>i.reading)));
 assert.deepEqual(await dialog.locator('[data-answer-sheet-section]').evaluateAll(a=>a.map(e=>e.dataset.answerSheetSection)),q.data.sections.map(s=>s.id));
 assert.deepEqual(await dialog.locator('[data-answer-sheet-section] > ol').evaluateAll(a=>a.map(e=>e.children.length)),q.data.sections.map(s=>s.items.length));
 assert.equal(await dialog.locator('input,textarea,fieldset,a,details,.quiz13-answer,.quiz13-context-source,[data-draft]').count(),0);
 assert.equal(await dialog.locator('.quiz-answer-sheet-note').count(),1);assert.equal(await dialog.locator('.quiz-answer-sheet-note').textContent(),'機器轉寫，未經真人聽校');
 for(const section of q.data.sections)for(const item of section.items){if(item.explanation)assert(!await dialog.evaluate((d,text)=>d.textContent.includes(text),item.explanation));}
 assert(!await dialog.evaluate(d=>d.textContent.includes('私人作答草稿，不應出現在答案頁')));
 const close=dialog.locator('[data-answer-sheet-close]');assert(await close.evaluate(e=>e===document.activeElement));
 for(const key of ['Tab','Shift+Tab','Tab']){await p.keyboard.press(key);assert(await p.evaluate(()=>document.activeElement.closest('dialog')!==null),'focus escaped the modal');}
 await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert(await trigger.evaluate(e=>e===document.activeElement));
 return {host,dialog,trigger,close};
}
try{
 await mkdir('tmp/quiz-all-answers-browser',{recursive:true});
 for(const q of quizzes){
  await page.goto(`${base}/chapter-${q.lesson}-review.html`);await page.locator(`#${q.prefix}-I`).waitFor({state:'attached'});
  await page.locator(`#${q.host} [data-review-group-toggle]`).click();await page.locator(`#${q.prefix}-I-1-0`).fill('私人作答草稿，不應出現在答案頁');await page.locator(`#${q.prefix}-I .quiz13-answer summary`).first().click();
  const before=await capture(page),{dialog,trigger,close}=await checkSheet(page,q);assert.deepEqual(await capture(page),before,'opening/closing must preserve draft/storage/disclosure state');
  for(const width of [390,810,1280])for(const theme of ['light','dark']){
   await page.setViewportSize({width,height:844});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);await trigger.click();
   const body=dialog.locator('.quiz-answer-sheet-body');await body.evaluate(e=>e.scrollTop=e.scrollHeight);assert(await body.evaluate(e=>e.scrollTop>0&&Math.abs(e.scrollHeight-e.clientHeight-e.scrollTop)<2));
   const bounds=await dialog.boundingBox(),cb=await close.boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=width+1);assert(bounds.y>=0&&bounds.y+bounds.height<=844+1);assert(cb.y>=bounds.y&&cb.y+cb.height<=bounds.y+bounds.height);
   assert(await body.evaluate(e=>e.scrollWidth<=e.clientWidth+1));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await dialog.locator('[data-answer-sheet-section]').last().locator('li').last().scrollIntoViewIfNeeded();const lastBox=await dialog.locator('[data-answer-sheet-answer]').last().boundingBox(),bodyBox=await body.boundingBox();assert(lastBox.y>=bodyBox.y-1&&lastBox.y+lastBox.height<=bodyBox.y+bodyBox.height+1);
   if(width===390&&theme==='dark')await page.screenshot({path:`tmp/quiz-all-answers-browser/lesson${q.lesson}-phone-bottom-dark.png`});
   await close.click();assert(await trigger.evaluate(e=>e===document.activeElement));await trigger.click();assert.equal(await body.evaluate(e=>e.scrollTop),0);
   if(width===390&&theme==='light')await page.screenshot({path:`tmp/quiz-all-answers-browser/lesson${q.lesson}-phone-top-light.png`});await close.click();
  }
  assert.deepEqual(await capture(page),before,'theme/viewport modal checks must preserve storage/drafts/disclosures');await page.reload();assert(!await page.locator(`#${q.host} .quiz-answer-sheet`).isVisible());assert.equal(await page.locator(`#${q.prefix}-I-1-0`).inputValue(),'私人作答草稿，不應出現在答案頁');
 }
 // Fresh downloaded package: both complete sheets open offline without a source/media request.
 const off=await browser.newContext(),op=await off.newPage();await off.route('https://**/*',r=>r.abort());await op.goto(base+'/chapter-13-review.html');await op.waitForFunction(()=>!!navigator.serviceWorker.controller&&document.querySelector('.pwa-status')?.dataset.state==='online');await op.locator('.site-utilities > summary').click();await op.locator('.pwa-status').click();await op.locator('[data-offline-download]').click();await op.waitForFunction(()=>document.querySelector('.pwa-status')?.dataset.state==='ready',null,{timeout:90000});await op.locator('[data-offline-close]').click();await off.setOffline(true);
 for(const q of quizzes){await op.goto(`${base}/chapter-${q.lesson}-review.html`);await checkSheet(op,q);}await off.close();assert.deepEqual(errors,[]);
 console.log('PASS full-answer modal: unchanged source datasets; all38/43 literal answers and2/1kana readings in source order, only answers/section+question numbers, provenance; native keyboard modal/Tab/Escape/close/focus, phone/tablet/desktop light+dark scroll-to-last-answer and visible close, scroll reset, unchanged drafts/storage/disclosures, hidden on reload, both sheets in fresh offline package.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
