import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import vm from 'node:vm';
import {chromium} from 'playwright';

const inventory={self:{}};
vm.runInNewContext(await readFile('assets/offline-assets.js','utf8'),inventory);
const allowed=new Set([...inventory.self.JPY5_OFFLINE_MANIFEST.assets,'sw.js','assets/offline-assets.js']);
const server=createServer(async(req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!allowed.has(file))return res.writeHead(404).end();
  try{res.setHeader('Content-Type',({html:'text/html; charset=utf-8',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json'})[file.split('.').at(-1)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=`http://127.0.0.1:${server.address().port}/`,screens=join(tmpdir(),'jpy5-grammar-reaudit-20261204','screenshots');
await mkdir(screens,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.JPY5_BROWSER_CHANNEL||'msedge'});
const context=await browser.newContext({serviceWorkers:'block',hasTouch:true}),page=await context.newPage(),errors=[];
await context.route('https://**/*',r=>r.abort());
await context.route('**/assets/firebase-sync.mjs',r=>r.fulfill({contentType:'text/javascript',body:'export const initialiseFirebaseSync=()=>{};'}));
page.on('pageerror',e=>errors.push(e.message));
const storage=()=>page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(localStorage).sort())));
const dialog=page.locator('#grammar-extra-dialog');
let opened=0,practices=0;
try{
  for(const width of [390,810,1280])for(const theme of ['light','dark'])for(let lesson=13;lesson<=20;lesson++){
    await page.setViewportSize({width,height:900});
    await page.goto(base+`chapter-${lesson}-notes.html`);
    await page.locator('[data-extra-id]').first().waitFor();
    await page.evaluate(({theme,lesson})=>{
      document.documentElement.dataset.theme=theme;
      document.documentElement.style.scrollBehavior='auto';
      localStorage.setItem(`jpy5.chapter${lesson}.history`,JSON.stringify([{date:'2026-12-01',score:7,total:10}]));
      localStorage.setItem(`jpy5.chapter${lesson}.favorites`,JSON.stringify([window.JPY5_DATA.patterns[0].id]));
    },{theme,lesson});
    const ids=await page.locator('[data-extra-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.extraId));
    const before=await storage();
    assert.equal(new Set(ids).size,ids.length,'unique triggers');
    for(const [index,id] of ids.entries()){
      const trigger=page.locator(`[data-extra-id="${id}"]`);
      await trigger.scrollIntoViewIfNeeded();
      await trigger.focus();
      const scroll=await page.evaluate(()=>scrollY);
      if(width===390)await trigger.tap();else await page.keyboard.press('Enter');
      await dialog.waitFor({state:'visible'});opened++;
      const extra=await page.evaluate(id=>window.JPY5_GRAMMAR_EXTRA.find(e=>e.grammarIds.includes(id)),id);
      assert.equal(await dialog.locator('#grammar-extra-title').textContent(),extra.title);
      assert.equal(await dialog.locator('[data-lesson-focus]').textContent(),extra.lessonFocus);
      assert.equal(await dialog.locator('[data-prior-learning]').textContent(),extra.priorLearning);
      assert.equal(await dialog.locator('[data-grammar-extra-provenance]').count(),1);
      assert.deepEqual(await dialog.locator('.grammar-extra-examples article p[lang="ja"]').evaluateAll(lines => lines.map(line => {
        const copy = line.cloneNode(true);
        copy.querySelectorAll('rt').forEach(rt => rt.remove());
        const base = copy.textContent;
        copy.querySelectorAll('ruby').forEach(ruby => ruby.remove());
        if (/[一-龯々]/u.test(copy.textContent)) throw new Error('Unannotated kanji in ' + copy.textContent);
        return base;
      })),extra.examples.map(e=>e[0]));
      assert.deepEqual(await dialog.locator('.grammar-extra-examples article p:not([lang])').allTextContents(),extra.examples.map(e=>e[1]));
      assert.equal(await dialog.locator('.grammar-extra-table tbody tr').count(),extra.comparison.rows.length);
      assert.deepEqual(await dialog.locator('.grammar-extra-table tbody tr').evaluateAll(rows =>
        rows.map(row => Array.from(row.cells, cell => cell.textContent))), extra.comparison.rows);
      assert(await dialog.locator('.grammar-extra-table-wrap').evaluate(wrap =>
        [wrap, ...wrap.querySelectorAll('th,td')].every(el => el.scrollWidth <= el.clientWidth + 1)),
        `comparison overflow ${lesson}/${id} ${width}/${theme}`);
      assert(!/undefined|開始了|職場情境對話/.test(await dialog.textContent()));
      assert(await dialog.evaluate(node=>{
        const box=node.getBoundingClientRect(),body=node.querySelector('.grammar-extra-body');
        return box.x>=-1&&box.right<=innerWidth+1&&box.y>=-1&&box.bottom<=innerHeight+1&&body.scrollWidth<=body.clientWidth+1;
      }),`modal overflow ${lesson}/${id} ${width}/${theme}`);
      if(index===0){
        await page.keyboard.press('Shift+Tab');
        assert.equal(await dialog.locator('[data-extra-close]').evaluate(n=>n===document.activeElement),true,'focus trap last');
        await page.keyboard.press('Tab');
        assert.equal(await dialog.locator('.grammar-extra-icon-close').evaluate(n=>n===document.activeElement),true,'focus trap first');
      }
      if(width===390&&theme==='light'&&extra.exercises?.length){
        const form=dialog.locator('form'),fields=form.locator('fieldset'),size=extra.exercises.length;
        await form.locator('[type=submit]').click();
        assert.equal(await form.locator('.grammar-extra-question-feedback:visible').count(),size);
        assert((await form.locator('.grammar-extra-question-feedback').allTextContents()).every(t=>t.includes('未作答')));
        await form.locator('[data-quiz-retry]').click();
        for(let i=0;i<size;i++)await fields.nth(i).locator(`input[value="${extra.exercises[i].answer}"]`).check();
        await form.locator('[type=submit]').click();
        assert.equal(await form.locator('.grammar-extra-feedback').textContent(),`答對 ${size} / ${size} 題`);
        assert.equal(await form.locator('.grammar-extra-explanation:visible').count(),size);
        await form.locator('[data-quiz-retry]').click();
        for(let i=0;i<size;i++)await fields.nth(i).locator(`input[value="${(extra.exercises[i].answer+1)%extra.exercises[i].options.length}"]`).check();
        await form.locator('[type=submit]').click();
        assert.equal(await form.locator('.grammar-extra-feedback').textContent(),`答對 0 / ${size} 題`);
        assert.equal(await form.locator('.is-incorrect').count(),size);
        await form.locator('[data-quiz-retry]').click();
        assert.equal(await form.locator('input:checked,input:disabled').count(),0);
        practices+=size;
      } else if(lesson>=17)assert.equal(await dialog.locator('form').count(),0);
      if((lesson===14&&id==='kke')||(lesson===19&&id==='tameniwa')||(lesson===20&&id==='sou')){
        await dialog.locator('.grammar-extra-body').evaluate(n=>n.scrollTop=0);
        await page.screenshot({path:join(screens,`${lesson}-${id}-${width}-${theme}.png`)});
      }
      if(index%2)await dialog.locator('[data-extra-close]').click();else await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(),false);
      assert.equal(await trigger.evaluate(n=>n===document.activeElement),true,'return focus');
      assert(Math.abs((await page.evaluate(()=>scrollY))-scroll)<=2,'return scroll');
    }
    assert.equal(await storage(),before,`saved progress changed ${lesson}/${width}/${theme}`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log(`PASS lesson ${lesson}, ${width}px ${theme}, ${ids.length} popups`);
  }
  // New metadata must be escaped too, not merely the pre-existing fields.
  await page.evaluate(()=>{
    const e=window.JPY5_GRAMMAR_EXTRA[0];
    e.lessonFocus='<img src=x onerror="window.UNSAFE=true">';
    e.priorLearning='<script>window.UNSAFE=true</script>';
  });
  await page.locator('[data-extra-id]').first().click();
  assert.equal(await dialog.locator('img,script').count(),0);
  assert((await dialog.locator('[data-lesson-focus]').textContent()).includes('<img'));
  assert.equal(await page.evaluate(()=>window.UNSAFE),undefined);
  assert.deepEqual(errors,[]);
  assert.equal(opened,456);assert.equal(practices,79);
  console.log(`PASS ${opened} popup cases; all ${practices} optional answers through unanswered/correct/wrong/retry; source rendering, escaping, focus, touch, progress and errors. Screenshots: ${screens}`);
}finally{await context.close();await browser.close();await new Promise(done=>server.close(done));}
