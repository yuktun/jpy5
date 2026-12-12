import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {readFile,mkdir} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile('assets/ch14-quiz2.js','utf8');
const data=JSON.parse(source.match(/const data = ([\s\S]*?);\r?\n  const host/)[1]);
assert.deepEqual(data.sections.map(s=>s.items.length),[1,10,5,4,4,3,6,2,3,4,1]);
assert.equal(data.sections.flatMap(s=>s.items).length,43);
assert(data.sections.flatMap(s=>s.items).every(i=>i.answer&&i.explanation&&i.lessonContext.href));
assert.deepEqual(data.sections[1].items.map(i=>i.answer),['そう','ほしょう','みたない','ちょくぜん','しんぴてき','夢中','遺言','過剰','謎','犠牲']);
assert.deepEqual(data.sections[2].items.map(i=>i.answer),['を／経て','に／はまって','を／目指して','襲われた','受ける']);
assert.deepEqual(data.sections[6].items.map(i=>i.answer[0]),['a','b','a','b','c','c']);
assert.equal(data.sections[10].items[0].answer,'④');
assert.equal(data.sections[0].items[0].answer,'オーストラリアの首都って、どこだったっけ？');
assert.match(data.sections[0].items[0].provenance,/機器轉寫.*シュート.*首都.*未經真人聽校/);
// Shared-renderer extraction must retain every L13 source datum and its draft identity.
const readData=s=>JSON.parse(s.match(/const data = ([\s\S]*?);\r?\n  const host/)[1]);
assert.deepEqual(readData(await readFile('assets/ch13-quiz1.js','utf8')),readData(execFileSync('git',['show','ea7c735:assets/ch13-quiz1.js'],{encoding:'utf8'})));
const manifest={self:{}};vm.runInNewContext(await readFile('assets/offline-assets.js','utf8'),manifest);
const inventory=manifest.self.JPY5_OFFLINE_MANIFEST.assets;
for(const path of ['assets/teacher-quiz-renderer.js','assets/ch14-quiz2.js'])assert(inventory.includes(path));
for(const path of ['assets/worksheets/lesson14-quiz2-26a.pdf','assets/audio/lesson14-quiz2-dictation.mp3'])assert(!inventory.includes(path));
const base='http://127.0.0.1:8000',server=spawn(process.execPath,['scripts/serve-public.mjs'],{stdio:['ignore','pipe','pipe']});
let browser;
try{
 await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Preview did not start');})]);
 for(const [path,type] of [['assets/worksheets/lesson14-quiz2-26a.pdf','application/pdf'],['assets/audio/lesson14-quiz2-dictation.mp3','audio/mpeg']]){
  const bytes=await readFile(path),r=await fetch(base+'/'+path);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),type);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
  const head=await fetch(base+'/'+path,{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(bytes.length));assert.equal((await head.arrayBuffer()).byteLength,0);
  if(path.endsWith('.mp3')){assert.equal(bytes.length,845701);const range=await fetch(base+'/'+path,{headers:{Range:'bytes=100-199'}});assert.equal(range.status,206);assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(100,200));const suffix=await fetch(base+'/'+path,{headers:{Range:'bytes=-20'}});assert.deepEqual(Buffer.from(await suffix.arrayBuffer()),bytes.subarray(-20));assert.equal((await fetch(base+'/'+path,{headers:{Range:`bytes=${bytes.length}-`}})).status,416);}
 }
 for(const path of ['.git/config','private-migration/example.mp3','assets/audio/lesson13-quiz1-dictation.mp3'])assert.equal((await fetch(base+'/'+path)).status,404);
 browser=await chromium.launch({headless:true,channel:process.env.JPY5_BROWSER_CHANNEL||'msedge'});
 const ctx=await browser.newContext({serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await ctx.route('https://**/*',route=>route.abort());
 await page.goto(base+'/chapter-14-review.html');await page.locator('#quiz14-I').waitFor({state:'attached'});
 const quiz=page.locator('#lesson14-quiz2'),exercise=page.locator('#teacher-exercise');
 assert.equal(await quiz.locator('[data-quiz14-question]').count(),43);assert.equal(await quiz.locator('textarea,fieldset').count(),51);
 assert.equal(await quiz.locator('.quiz13-answer').count(),43);assert.equal(await quiz.locator('.quiz13-answer[open],.quiz13-section[open]').count(),0);
 assert.equal(await quiz.locator('.quiz13-context-source:visible').count(),0);assert.equal(await quiz.locator('u').count(),10);assert.equal(await page.locator('#quiz14-II rt').count(),0);
 assert.equal(await page.locator('.review-path a').last().getAttribute('href'),'#lesson14-quiz2');
 assert(await page.locator('.book-review-intro a[href="#lesson14-quiz2"]').isVisible());
 assert.equal(await page.locator('main > #teacher-exercise + #lesson14-quiz2').count(),1);
 assert.equal(await quiz.locator('a[download]').getAttribute('href'),'assets/worksheets/lesson14-quiz2-26a.pdf');
 await page.addScriptTag({url:base+'/assets/ch14-quiz2.js'});assert.equal(await quiz.locator('[data-quiz14-question]').count(),43);
 await quiz.locator('[data-review-group-toggle]').focus();await page.keyboard.press('Enter');assert.equal(await quiz.locator(':scope > details[open]').count(),11);assert.equal(await exercise.locator(':scope > details[open]').count(),0);assert.equal(await quiz.locator('.quiz13-answer[open]').count(),0);
 for(const answer of await quiz.locator('.quiz13-answer').all()){await answer.locator('summary').focus();await page.keyboard.press('Enter');assert(await answer.locator(':scope > div').isVisible());await page.keyboard.press('Space');assert(!await answer.locator(':scope > div').isVisible());}
 await page.evaluate(()=>{localStorage.setItem('jpy5.lesson13.quiz1.26a.drafts.v1','{"sentinel":"keep"}');localStorage.setItem('jpy5.quiz-history-sentinel','keep');});
 await page.locator('#quiz14-I-1-0').fill('聽寫草稿');await page.locator('#quiz14-III-1-0').fill('を');await page.locator('#quiz14-III-1-1').fill('経て');await page.locator('[name="quiz14-VII-1"][value="0"]').check();
 await page.reload();assert.equal(await page.locator('#quiz14-I-1-0').inputValue(),'聽寫草稿');assert.equal(await page.locator('#quiz14-III-1-1').inputValue(),'経て');assert(await page.locator('[name="quiz14-VII-1"][value="0"]').isChecked());assert.equal(await quiz.locator('.quiz13-answer[open]').count(),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem('jpy5.lesson13.quiz1.26a.drafts.v1')),'{"sentinel":"keep"}');assert.equal(await page.evaluate(()=>localStorage.getItem('jpy5.quiz-history-sentinel')),'keep');
 const key='jpy5.lesson14.quiz2.26a.drafts.v1';await page.evaluate(k=>localStorage.setItem(k,JSON.stringify({'quiz14-II-1-0':'<img src=x onerror=alert(1)>'})),key);await page.reload();assert.equal(await quiz.locator('img').count(),0);assert.equal(await page.locator('#quiz14-II-1-0').inputValue(),'<img src=x onerror=alert(1)>');
 for(const width of [390,810,1280]){await page.setViewportSize({width,height:900});await page.evaluate(()=>document.querySelectorAll('#lesson14-quiz2 details').forEach(d=>d.open=true));for(const theme of ['light','dark']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+theme);}}
 await mkdir('tmp/lesson14-quiz2-browser',{recursive:true});await page.setViewportSize({width:390,height:844});await page.locator('#quiz14-II-1-0').fill('そう');await page.evaluate(()=>document.documentElement.dataset.theme='light');await page.locator('#quiz14-II').screenshot({path:'tmp/lesson14-quiz2-browser/kanji-phone-light.png'});await page.evaluate(()=>document.documentElement.dataset.theme='dark');await page.locator('#quiz14-VI').screenshot({path:'tmp/lesson14-quiz2-browser/dialogue-phone-dark.png'});
 for(const id of ['I','VI','XI']){await page.goto(base+'/chapter-14-reading.html');await page.goto(base+'/chapter-14-review.html#quiz14-'+id);assert.equal(await page.locator('#quiz14-'+id).getAttribute('open'),'');assert.equal(await quiz.locator('.quiz13-answer[open]').count(),0);}
 await page.evaluate(k=>localStorage.setItem(k,'bad-json'),key);await page.reload();assert.equal(await page.locator('#quiz14-II-1-0').inputValue(),'');
 const denied=await browser.newContext({serviceWorkers:'block'});await denied.route('https://**/*',r=>r.abort());await denied.addInitScript(()=>{Storage.prototype.getItem=Storage.prototype.setItem=()=>{throw Error('Storage unavailable');};});const dp=await denied.newPage();await dp.goto(base+'/chapter-14-review.html#quiz14-II');await dp.locator('#quiz14-II-1-0').fill('そう');assert.match(await dp.locator('#lesson14-quiz2 .quiz13-save-status').textContent(),/暫不可用/);await dp.locator('#quiz14-II .quiz13-answer summary').first().click();assert(await dp.locator('#quiz14-II .quiz13-answer > div').first().isVisible());await denied.close();
 const off=await browser.newContext(),op=await off.newPage();await off.route('https://**/*',r=>r.abort());await op.goto(base+'/chapter-14-review.html');await op.waitForFunction(()=>!!navigator.serviceWorker.controller&&document.querySelector('.pwa-status')?.dataset.state==='online');await op.locator('.site-utilities > summary').click();await op.locator('.pwa-status').click();await op.locator('[data-offline-download]').click();await op.waitForFunction(()=>document.querySelector('.pwa-status')?.dataset.state==='ready',null,{timeout:90000});await op.locator('[data-offline-close]').click();await off.setOffline(true);await op.reload();assert.equal(await op.locator('[data-quiz14-question]').count(),43);assert.equal(await op.locator('#lesson14-quiz2 .quiz13-answer[open]').count(),0);await op.locator('#lesson14-quiz2 [data-review-group-toggle]').click();await op.locator('#quiz14-II-1-0').fill('そう');for(const a of await op.locator('#lesson14-quiz2 .quiz13-answer').all()){await a.locator('summary').click();assert(await a.locator(':scope > div').isVisible());}await op.reload();assert.equal(await op.locator('#quiz14-II-1-0').inputValue(),'そう');assert.equal(await op.locator('#lesson14-quiz2 .quiz13-answer[open]').count(),0);await off.close();assert.deepEqual(errors,[]);
 console.log('PASS Lesson14 Quiz2: 11 parts/43 groups/51 response controls/100 source marks; exact L13 data retained; hidden keyboard answers, scoped bulk, native drafts/reload/safe optional storage, source targets/links, 390/810/1280 light/dark, anchors and fresh offline text/drafts. Supplied public PDF/MP3 GET/HEAD and MP3 range bytes match; historical protected preview exclusions retained.');
}finally{await browser?.close();server.kill();}
