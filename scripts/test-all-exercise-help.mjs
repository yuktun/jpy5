import {chooseListeningMode} from "./listening-study-test-helpers.mjs";
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {chromium} from 'playwright';
import { chooseReadingActivity } from './reading-reader-test-helpers.mjs';
const fixture=JSON.parse(await readFile(new URL('./fixtures/all-exercise-help-inventory.json',import.meta.url),'utf8'));
const lessons=Object.keys(fixture.lessons).map(Number),root=process.cwd(),artifacts=resolve('tmp/all-exercise-help');await mkdir(artifacts,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const p=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+sep))return res.writeHead(403).end();res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404).end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true,channel:process.env.JPY5_BROWSER_CHANNEL||'msedge'}),context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});await context.route('https://**/*',r=>r.abort());const page=await context.newPage(),errors=[],sourceRequests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/drive\.google\.com|\.pdf(?:[?#]|$)/.test(r.url()))sourceRequests.push(r.url())});
const report={baseline:fixture.baseline,core:{},inline:{},rendered:{},memory:{},errors,sourceRequests};
const seen=new Set(),inline=new Set();
async function collect(n){const ids=await page.locator('.exercise-question-guidance').evaluateAll(xs=>xs.map(x=>x.dataset.exerciseGuidance));assert.equal(new Set(ids).size,ids.length,'duplicate help on one rendered page');for(const id of ids){if(id.startsWith('notes-extra:'))inline.add(id);else if(fixture.lessons[n].entries[id])seen.add(id);}}
async function checkHelp(){const scope=await page.locator('dialog[open]').count()?page.locator('dialog[open]'):page;const ds=scope.locator('.exercise-question-guidance details:visible');if(!await ds.count())return;const d=ds.first(),s=d.locator(':scope > summary');assert(!await d.evaluate(x=>x.open));const before=await page.evaluate(()=>JSON.stringify({...localStorage})),checked=await page.locator('input:checked').count(),openAnswers=await page.locator('.textbook-answer[open],.quiz13-answer[open],.teacher-answer:not([hidden])').count();await s.focus();await page.keyboard.press('Space');assert(await d.evaluate(x=>x.open));assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage})),before);assert.equal(await page.locator('input:checked').count(),checked);assert.equal(await page.locator('.textbook-answer[open],.quiz13-answer[open],.teacher-answer:not([hidden])').count(),openAnswers);await page.keyboard.press('Enter');assert(!await d.evaluate(x=>x.open));assert(await s.evaluate(x=>x.getBoundingClientRect().height>=44));}
async function goto(n,family){await page.goto(`${base}/chapter-${n}-${family}.html`);if(family==='review'&&n>=16)await page.locator('#teacher-exercise').waitFor();else await page.waitForFunction(()=>Boolean(window.JPY5ExerciseHelp&&window.JPY5_EXERCISE_HELP));}
try{
 // Existing source data, official answers and stable scoring IDs must not change.
 const stable=['data.js','reading-data.js','conversation-data.js','vocabulary-data.js','ch13-textbook-exercises.js'];
 for(const n of lessons)if(n!==13)stable.push(`ch${n}-data.js`,`ch${n}-reading-data.js`,`ch${n}-conversation-data.js`,`ch${n}-vocabulary-data.js`,`ch${n}-textbook-exercises-data.js`);
 for(const f of stable.filter(f=>f!=='ch13-textbook-exercises.js')){let current;try{current=await readFile('assets/'+f,'utf8')}catch{continue}const old=execFileSync('git',['show',`${fixture.baseline}:assets/${f}`],{encoding:'utf8'});assert.equal(current.replace(/\r\n/g,'\n'),old.replace(/\r\n/g,'\n'),`${f}: original source/answers changed`);}
 let total=0;
 for(const n of lessons){seen.clear();inline.clear();const c={window:{}};vm.runInNewContext(await readFile(`assets/ch${n}-exercise-help-data.js`,'utf8'),c);const entries=c.window.JPY5_EXERCISE_HELP.entries;assert.equal(Object.keys(entries).length,fixture.lessons[n].count);assert.deepEqual(Object.keys(entries).sort(),Object.keys(fixture.lessons[n].entries).sort());for(const[id,e]of Object.entries(entries)){assert(e.meaning&&e.task,id);assert(['textbook','teacher','authored'].includes(e.source.kind));assert.deepEqual(JSON.parse(JSON.stringify(e.source)),fixture.lessons[n].entries[id].source,id+' pages');}
  await goto(n,'notes');await collect(n);const extraIds=await page.locator('[data-extra-id]').evaluateAll(xs=>xs.map(x=>x.dataset.extraId));for(const id of extraIds){await page.locator(`[data-extra-id="${id}"]`).click();await collect(n);assert.equal(await page.locator('#grammar-extra-dialog fieldset').count(),await page.locator('#grammar-extra-dialog .exercise-question-guidance').count());await checkHelp();await page.locator('#grammar-extra-dialog .grammar-extra-icon-close').click();}assert.equal(inline.size,fixture.inlineCounts[n],`L${n} inline inventory`);
  await goto(n,'reading');const readingModes=await page.locator('#reader-practice [data-reading-mode]').evaluateAll(xs=>xs.map(x=>x.dataset.readingMode));for(const mode of readingModes){await chooseReadingActivity(page,mode);await collect(n);await checkHelp();if(mode==='find'){const findCount=await page.evaluate(()=>window.JPY5_READING.find.length);for(let i=1;i<findCount;i++){await page.locator('[data-find]').first().click();await page.locator('.find-next').click();await collect(n);}}}
  await goto(n,'textbook');const modes=await page.locator('.listening-modes [data-mode]').evaluateAll(xs=>xs.map(x=>x.dataset.mode));for(const mode of modes){await chooseListeningMode(page, mode);await collect(n);await checkHelp();}
  await goto(n,'quiz');
  const modesQuiz=['practice',...(await page.locator('[data-mode="challenge"]').count()?['challenge']:[])];
  let quizCount=0;
  for(const mode of modesQuiz){
   if(mode==='challenge')await page.locator('[data-mode="challenge"]').click();
   await page.locator('#start-quiz').click();
   for(let guard=0;guard<120;guard++){
    if(mode==='practice'){
     await collect(n);
     if(guard===0)await checkHelp();
    }else assert.equal(await page.locator('#quiz-runner .exercise-question-help').count(),0,'Challenge help appears only after an answer');
    quizCount++;
    const next=page.locator('#next-question');
    await page.locator('#quiz-options [data-answer]').first().click();
    if(mode==='challenge'){
     await collect(n);
     if(guard===0)await checkHelp();
    }
    const last=(await next.textContent()).includes('完成');
    await next.click();
    if(last)break;
   }
   if(mode==='practice'&&modesQuiz.length>1)await goto(n,'quiz');
  }
  await goto(n,'review');await collect(n);assert.equal(await page.locator('#teacher-exercise .exercise-question-help').count(),fixture.teacherPanels[n]);
  await goto(n,'vocabulary');await collect(n);await checkHelp();await page.locator('[data-card-settings]').click();await page.locator('[data-vocab-filter="wrong"]').click();assert.equal(await page.locator('[data-question-help^="vocabulary:"]').count(),0,'empty vocabulary deck removes old help');
  await goto(n,'flashcards');await checkHelp();await page.locator('[data-card-settings]').click();await page.locator('[data-filter="wrong"]').click();assert.equal(await page.locator('[data-question-help^="flashcard:"]').count(),0,'empty grammar deck removes old help');
  const expected=Object.keys(entries).sort(),actual=[...seen].sort();assert.deepEqual(actual,expected,`L${n} missing rendered help: ${expected.filter(x=>!seen.has(x)).join(', ')}`);total+=actual.length;report.core[n]=actual.length;report.inline[n]=inline.size;report.rendered[n]=actual;console.log(`PASS L${n}: ${actual.length} core + ${inline.size} inline prompts; every authored key rendered; ${quizCount} quiz questions`);
 }
 assert.equal(total,fixture.coreCount);assert.deepEqual(errors,[]);assert.deepEqual(sourceRequests,[]);await writeFile(resolve(artifacts,'all-help-verification.json'),JSON.stringify(report,null,2));console.log('PASS all source/question/answer preservation, complete rendered key coverage, native keyboard, independent answers/progress, empty decks and no source requests');
}finally{await context.close();await browser.close();await new Promise(r=>server.close(r))}
