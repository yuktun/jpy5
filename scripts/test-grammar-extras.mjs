import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

// This baseline protects lesson sources independently of the newly authored
// supplements. Changing an example-copying test must not weaken source fidelity.
const baseline=JSON.parse(await readFile('scripts/fixtures/grammar-extra-source-baseline.json','utf8'));
for(const [file,hash] of Object.entries(baseline.sha256)) {
  const content=(await readFile(file,'utf8')).replace(/\r\n/g,'\n');
  assert.equal(createHash('sha256').update(content).digest('hex'),hash,`source changed: ${file}`);
}
const counts=[8,11,9,10,10,8,8,12], all=new Map();
let total=0, quizzes=0;
for(let lesson=13;lesson<=20;lesson++) {
  const html=await readFile(`chapter-${lesson}-notes.html`,'utf8'),context={window:{}};
  vm.createContext(context);
  // Follow the actual data/override order from HTML, including L17's fallback.
  const files=[...html.matchAll(/<script[^>]+src="([^"?]+)(?:\?[^"]*)?"/g)].map(m=>m[1]).filter(file=>
    file===(lesson===13?'assets/data.js':`assets/ch${lesson}-data.js`) || /grammar-extra-data\.js$|ch17-grammar-audit\.js$/.test(file));
  for(const file of files)vm.runInContext(await readFile(file,'utf8'),context,{filename:file});
  const {patterns}=context.window.JPY5_DATA,extras=context.window.JPY5_GRAMMAR_EXTRA;
  assert.equal(extras.length,counts[lesson-13]);
  assert.deepEqual(Array.from(extras,e=>e.grammarIds[0]),Array.from(patterns,p=>p.id));
  for(const e of extras) {
    const key=`${lesson}:${e.grammarIds[0]}`;total++;all.set(key,e);
    assert.equal(e.grammarIds.length,1,key);
    for(const field of ['title','summary','lessonFocus','priorLearning','keyTakeaway'])assert(typeof e[field]==='string'&&e[field].trim(),`${key}/${field}`);
    assert(e.explanation.length&&e.formation.length&&e.commonMistakes.length&&e.examples.length>=2,key);
    assert(e.examples.every(pair=>pair.length===2&&pair.every(text=>typeof text==='string'&&text.trim())),key);
    assert(e.comparison.rows.every(row=>row.length===e.comparison.rows[0].length&&(row.length===e.comparison.headings.length||row.length===e.comparison.headings.length+1)),key);
    assert(!e.comparison.headings.includes('來源'),`${key}: provenance is not a language comparison`);
    assert(!JSON.stringify(e).includes('接續與語義請按來源句型使用'),`${key}: stale generic advice`);
    for(const q of e.exercises||[]) {
      quizzes++;
      assert(Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length,key);
      assert.equal(new Set(q.options).size,q.options.length,`${key}: duplicate choices`);
      assert(q.prompt&&q.explanation,key);
      assert(!q.options.some(s=>s.includes('開始了')),`${key}: mixed-language Japanese option`);
    }
    if(lesson>=17)assert(!e.exercises,`${key}: no modal quiz policy`);
    if(lesson>=19) {
      const p=patterns.find(p=>p.id===e.grammarIds[0]);
      assert.notEqual(e.summary,p.note,key);
      assert(e.examples.every(([jp])=>!p.examples.some(([source])=>source===jp)),`${key}: examples must add practice beyond source`);
    }
  }
  assert.equal(new Set(extras.map(e=>e.lessonFocus)).size,extras.length,'individual lesson bridges');
  assert.equal(new Set(extras.map(e=>e.priorLearning)).size,extras.length,'individual prerequisites');
  if(lesson===17) {
    const before=JSON.stringify(extras);
    vm.runInContext(await readFile('assets/ch17-grammar-audit.js','utf8'),context);
    assert.equal(JSON.stringify(extras),before,'legacy override must not overwrite reviewed tables');
  }
}
assert.equal(total,76);
assert.match(all.get('13:tarishinai').keyTakeaway,/不是固定的強否定/);
assert.match(all.get('17:kotokara').formation.join(' '),/なA.*な.*である/);
assert.match(all.get('18:nichigainai').lessonFocus,/反事實/);
assert.match(all.get('18:monoda').explanation.join(' '),/不常發生.*不是/);
assert.match(all.get('19:tameniwa').explanation.join(' '),/不能.*所有.*主語相同/);
assert.match(all.get('20:shikanakatta').commonMistakes.join(' '),/誤印.*しかなかった/);
assert.match(all.get('20:tatotanni').commonMistakes.join(' '),/避免預定行動/);
assert.match(all.get('20:sou').lessonFocus,/尺八は本来そうであったように.*同句後面.*いやし/);
assert.match(all.get('20:badake').formation.join(' '),/た形/);
assert.match(all.get('20:badake').explanation.join(' '),/努力すれば努力しただけ報いられる/);
assert.match(all.get('19:bakaridenakumo').lessonFocus,/教育效果/);
assert.match(all.get('19:nihokanaranai').lessonFocus,/為何普及/);
assert(!all.get('14:wakeda').lessonFocus.includes('收視成績'));
console.log(`Grammar supplements: ${total} focused entries, ${quizzes} optional questions, actual override order, targeted language regressions and ${Object.keys(baseline.sha256).length} unchanged source files passed.`);
