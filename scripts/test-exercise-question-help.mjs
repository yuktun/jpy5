import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
const baseline='412c8c3126d7a64f31592aa0322b3b817a7df227';
const sourceInventory=JSON.parse(await readFile(new URL('./fixtures/exercise-question-help-inventory.json',import.meta.url),'utf8'));
const audited={13:39,14:45,15:37,16:31,17:44,18:38,19:63,20:59};
const expectedPanels={13:39,14:45,15:37,16:31,17:44,18:38,19:59,20:52};
const lessons=Object.keys(audited).map(Number),root=process.cwd(),dir=resolve('tmp/exercise-question-help');
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.JPY5_BROWSER_CHANNEL||'msedge'});
const parseContext=await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block'}),parse=await parseContext.newPage();
// DOM semantics, including every original text node, option, word-help attribute and answer.
// Only the new disclosures/source nodes, stylesheet, and two identifying attributes are removed.
async function canonical(html,strip){
 await parse.setContent(html);
 return parse.evaluate(strip=>{
  if(strip){document.querySelectorAll('.exercise-question-help,.exercise-source-page,.exercise-question-help-intro,link[href^="assets/exercise-question-help.css?"],script[src^="assets/exercise-question-help.js?"],script[src*="-exercise-help-data.js?"]').forEach(x=>x.remove());document.querySelectorAll('[data-exercise-question],[data-question-pages]').forEach(x=>{x.removeAttribute('data-exercise-question');x.removeAttribute('data-question-pages')})}
  // Cache-version changes are expected; source paths and all other attributes
  // remain part of the original DOM comparison.
  document.querySelectorAll('script[src]').forEach(x=>x.setAttribute('src',x.getAttribute('src').replace(/([?&]v=)[^&]+/,'$1VERSION')));
  function tree(n){if(n.nodeType===3){const t=n.textContent.replace(/\s+/g,' ').trim();return t?['text',t]:null}if(n.nodeType===8)return ['comment',n.textContent];if(n.nodeType!==1)return null;return[n.tagName,[...n.attributes].map(a=>[a.name,a.value]).sort((a,b)=>a[0].localeCompare(b[0])),[...n.childNodes].map(tree).filter(Boolean)]}
  return tree(document.documentElement);
 },strip);
}
const inventory={};
try{
 for(const n of lessons){
  const file=`chapter-${n}-review.html`,current=await readFile(file,'utf8'),before=execFileSync('git',['show',`${baseline}:${file}`],{encoding:'utf8'});
  const original=await canonical(before,false),after=await canonical(current,true);
  assert.deepEqual(after,original,`L${n}: original DOM/content changed`);
  await parse.setContent(current);
  inventory[n]=await parse.locator('#teacher-exercise').evaluate(el=>({audited:[...el.querySelectorAll('[data-question-count]')].reduce((s,x)=>s+Number(x.dataset.questionCount),0),questions:[...el.querySelectorAll('[data-exercise-question]')].map(q=>({id:q.dataset.exerciseQuestion,pages:q.dataset.questionPages})),helps:[...el.querySelectorAll('.exercise-question-help')].map(d=>({id:d.dataset.questionHelp,open:d.hasAttribute('open'),name:d.getAttribute('name'),lang:d.querySelector('div')?.lang,text:d.textContent})),labels:[...el.querySelectorAll('[data-question-source]')].map(x=>({id:x.dataset.questionSource,text:x.textContent,href:x.querySelector('a')?.getAttribute('href')}))}));
  const inv=inventory[n],ids=inv.questions.map(q=>q.id);
  assert.deepEqual(Object.fromEntries(inv.questions.map(q=>[q.id,q.pages])),sourceInventory.lessons[n].questions,`L${n}: manually verified question/page inventory`);
  assert.equal(ids.length,expectedPanels[n],`L${n}: incomplete prompt coverage`);assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(inv.helps.map(h=>h.id).sort(),[...ids].sort());assert.deepEqual(inv.labels.map(h=>h.id).sort(),[...ids].sort());
  if(n!==13)assert.equal(inv.audited,audited[n],'original response inventory');
  for(const q of inv.questions){assert.match(q.id,new RegExp(`^l${n}-[rsg]-[ivx]+-\\d+(?:-\\d+)?$`));assert.match(q.pages,/^[1-6]( [1-6])*$/);assert(new Set(q.pages.split(' ')).size===q.pages.split(' ').length);const label=inv.labels.find(x=>x.id===q.id);assert(label.text.includes('PDF第'));assert(label.href.includes('#page='+q.pages.split(' ')[0]));}
  for(const h of inv.helps){assert(!h.open&&!h.name,'help initially closed, independent');assert.equal(h.lang,'zh-Hant');assert(h.text.length>=40,`${h.id}: missing substantive content`);assert(!/正確答案[是為]|答案[是為][:：]?\s*[a-dA-D1-4]|正確選項[是為]/.test(h.text),`${h.id}: explicit answer key`)}
  assert.equal(new Set(inv.helps.map(x=>x.text)).size,inv.helps.length,'per-question explanations must be distinct');
  if(n===13)assert.equal(inv.questions.find(q=>q.id==='l13-r-ii-4').pages,'1 2');
  if(n===19){const dialogue=inv.helps.find(h=>h.id==='l19-s-i-1').text;for(const mark of ['①','②','③','④','⑤'])assert(dialogue.includes(mark),'L19 dialogue must explain every blank');assert.equal(inv.questions.find(q=>q.id==='l19-r-ii-2').pages,'1');assert.equal(inv.questions.find(q=>q.id==='l19-r-ii-3').pages,'2');}
  if(n===20){const dialogue=inv.helps.find(h=>h.id==='l20-s-iii-1').text;for(const mark of ['①','②','③','④','⑤','⑥','⑦','⑧'])assert(dialogue.includes(mark),'L20 dialogue must explain every blank');assert.equal(inv.questions.find(q=>q.id==='l20-r-iii-2').pages,'1');assert.equal(inv.questions.find(q=>q.id==='l20-r-iii-3').pages,'2');}
  console.log(`PASS L${n}: original DOM unchanged; ${ids.length} prompt/help/source associations`);
 }
}finally{await parseContext.close()}
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const p=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!p.startsWith(root+sep))return res.writeHead(403).end();res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404).end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`,errors=[],pdfRequests=[];
const ctx=await browser.newContext({serviceWorkers:'block'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/\.pdf(?:[?#]|$)|drive\.google\.com/.test(r.url()))pdfRequests.push(r.url())});
await ctx.route('https://**/*',r=>r.abort());await ctx.addInitScript(()=>localStorage.setItem('jpy5-sync-local-owner','guest'));
const snapshot=()=>page.evaluate(()=>JSON.stringify(Object.entries({...localStorage}).sort(([a],[b])=>a.localeCompare(b))));
try{
 for(const width of [390,810,1280])for(const theme of ['light','dark'])for(const n of lessons){
  await page.setViewportSize({width,height:900});await page.goto(`${base}/chapter-${n}-review.html`);
  await page.locator('#teacher-exercise [data-review-group-toggle]').waitFor();
  await page.waitForFunction(n=>JSON.parse(localStorage.getItem('jpy5-navigation-last-visit-v1'))?.lesson===n,n);
  await page.locator('[data-theme-select]').selectOption(theme);
  await page.evaluate(()=>localStorage.setItem('jpy5.chapter13.exerciseHelpSentinel','unchanged'));
  const before=await snapshot(),shell=page.locator('#teacher-exercise'),bulk=shell.locator('[data-review-group-toggle]');
  assert.equal(await shell.locator('.exercise-question-help[open],.teacher-answer:not([hidden])').count(),0);
  await bulk.click();assert.equal(await shell.locator(':scope > details.teacher-exercise[open]').count(),3);
  assert.equal(await shell.locator('.exercise-question-help[open]').count(),0,'all-expand only opens outer groups');
  const help=shell.locator('.exercise-question-help').first(),sum=help.locator(':scope > summary');await sum.focus();await page.keyboard.press('Enter');assert(await help.evaluate(d=>d.open));await page.keyboard.press('Space');assert(!await help.evaluate(d=>d.open));await sum.click();assert(await help.evaluate(d=>d.open));
  assert.equal(await shell.locator('.exercise-question-help[open]').count(),1);assert.equal(await shell.locator('.teacher-answer:not([hidden])').count(),0);
  const answer=shell.locator('[data-answer-toggle]').first();await answer.click();assert.equal(await shell.locator('.teacher-answer:not([hidden])').count(),1);assert(await help.evaluate(d=>d.open));await answer.click();
  await shell.locator('.exercise-question-help').evaluateAll(ds=>ds.forEach(d=>d.open=true));
  const sizes=await shell.locator('.exercise-question-help > summary').evaluateAll(ss=>ss.map(s=>({w:s.getBoundingClientRect().width,h:s.getBoundingClientRect().height})));assert(sizes.every(s=>s.w>=44&&s.h>=44),'44px minimum target');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`L${n} ${width}px ${theme}: overflow`);
  if(width===390&&theme==='light')await page.screenshot({path:resolve(dir,`L${n}-mobile.png`),fullPage:true});
  assert.equal(await snapshot(),before,'help/answer toggles must not change local storage');
  await page.reload();await page.locator('#teacher-exercise [data-review-group-toggle]').waitFor();assert.equal(await page.locator('.exercise-question-help[open]').count(),0,'reload resets all help closed');
 }
 // Pointer activation in an emulated mobile/touch context.
 const touch=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},serviceWorkers:'block'}),tp=await touch.newPage();await touch.route('https://**/*',r=>r.abort());await tp.goto(`${base}/chapter-13-review.html`);await tp.locator('#teacher-exercise [data-review-group-toggle]').click();await tp.locator('.exercise-question-help summary').first().tap();assert.equal(await tp.locator('.exercise-question-help[open]').count(),1);await touch.close();
 assert.deepEqual(errors,[]);assert.deepEqual(pdfRequests,[],'source links must not automatically request PDFs');
 console.log('PASS 48 viewport/theme/lesson combinations, keyboard, pointer, touch, independent answers, closed reload, storage and no PDF requests');
 // Real explicit offline-package download, then all eight unvisited review pages.
 const offline=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844}});await offline.route('https://**/*',r=>r.abort());const op=await offline.newPage();op.on('pageerror',e=>errors.push(e.message));await op.goto(base+'/index.html');await op.waitForFunction(()=>navigator.serviceWorker?.controller,null,{timeout:30000});
 await op.evaluate(()=>localStorage.setItem('jpy5.chapter13.exerciseHelpSentinel','offline-preserve'));
 const utilities=op.locator('.site-utilities:not([open]) > summary');if(await utilities.count())await utilities.click();await op.locator('.pwa-status').click();await op.locator('[data-offline-download]').click();await op.waitForFunction(()=>document.querySelector('.pwa-status')?.dataset.state==='ready',null,{timeout:120000});
 await offline.setOffline(true);
 for(const n of lessons){await op.goto(`${base}/chapter-${n}-review.html`);assert.equal(await op.locator('#teacher-exercise .exercise-question-help').count(),inventory[n].questions.length);await op.locator('#teacher-exercise [data-review-group-toggle]').click();await op.locator('#teacher-exercise .exercise-question-help summary').first().click();assert.equal(await op.locator('#teacher-exercise .exercise-question-help[open]').count(),1);assert.equal(await op.evaluate(()=>localStorage.getItem('jpy5.chapter13.exerciseHelpSentinel')),'offline-preserve');}
 await offline.close();assert.deepEqual(errors,[]);console.log('PASS explicitly downloaded package: all8 review pages and explanations work offline, progress preserved');
 const summary={baseline,auditedResponseUnits:356,panels:Object.fromEntries(lessons.map(n=>[n,inventory[n].questions.length])),viewports:[390,810,1280],themes:['light','dark'],errors,pdfRequests,inventory};await writeFile(resolve(dir,'verification.json'),JSON.stringify(summary,null,2));
}finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r))}
