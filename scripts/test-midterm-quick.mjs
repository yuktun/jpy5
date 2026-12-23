import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright";
import { buildPaper } from "../assets/midterm-paper.mjs";
import { buildQuickPool, generateQuickPaper, scoreQuickQuestion } from "../assets/midterm-quick.mjs";

const window = {};
runInNewContext(await readFile("assets/midterm-priority.js", "utf8"), {window});
const groups = window.MIDTERM_PRIORITY.groups;
const rows = buildPaper(groups);
const pool = buildQuickPool(rows, groups);
const byId = new Map(pool.map(question => [question.id, question]));
assert(!byId.has("14:exercise:l14-r-i-6"), "the already answered katakana original must be excluded");
for (const question of pool) {
  assert.doesNotMatch(question.context, /－１点|0点|助詞も×|1回しか使えません|１回しか使えません/);
}
const counts = {"漢字與假名": 2, "詞語及助詞填充": 2, "片假名": 1, "副詞": 2, "文法選擇": 2, "完成句子": 1};
let seed = 198476;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
let previous = [];
const seen = new Set();

for (let round = 0; round < 300; round++) {
  const paper = generateQuickPaper(pool, previous, random);
  assert.equal(paper.length, 10);
  assert.equal(paper.filter(question => question.quiz).length, 6);
  assert.equal(paper.filter(question => question.manual).length, 1);
  assert.equal(new Set(paper.map(question => question.id)).size, 10);
  assert(!paper.some(question => previous.some(item => item.id === question.id)), "immediate redraw should avoid the previous paper");
  assert(paper.some(question => question.quiz && question.type === "詞語及助詞填充" && question.fields.length === 2));
  assert.equal(paper.filter(question => question.quiz && question.type === "漢字與假名").length, 2);
  for (const [type, count] of Object.entries(counts)) assert.equal(paper.filter(question => question.type === type).length, count);
  for (const question of paper) {
    seen.add(question.id);
    assert.equal(question, byId.get(question.id));
    assert.equal(question.fields.length, question.row.itemIndexes.length);
    if (question.manual) continue;
    const answers = question.fields.map(field => field.item.accept[0]);
    assert(scoreQuickQuestion(question, answers));
    assert(!scoreQuickQuestion(question, answers.map(() => "")));
    assert(!scoreQuickQuestion(question, ["incorrect", ...answers.slice(1)]));
    if (question.fields.length > 1) assert(!scoreQuickQuestion(question, [answers[0], "incorrect"]));
    if (question.fields[0].item.accept.length > 1) {
      assert(scoreQuickQuestion(question, [question.fields[0].item.accept.at(-1), ...answers.slice(1)]));
    }
  }
  previous = paper;
}
assert(seen.size > 70, "generation should use a varied pool of originals");
console.log(`Quick pool: ${pool.length} originals; ${seen.size} sampled in 300 consecutive papers with exact quotas and no immediate repeats`);

const browser = await chromium.launch();
const base = process.env.JPY5_TEST_URL ?? "http://127.0.0.1:8000";
const screenshotDir = "tmp/midterm-quick-check";
await mkdir(screenshotDir, {recursive: true});
const page = await browser.newPage({ viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true });
await page.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("light")));
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const root = page.locator(".mt-quick-root");
const questions = root.locator("[data-quick-question]");
const toggleAnswers = root.locator("[data-quick-toggle-answers]");
const getIds = () => questions.evaluateAll(elements => elements.map(el => el.dataset.quickQuestion));
const tab = mode => page.locator(`[data-review-mode="${mode}"]`);
const fillQuestion = async (index, fieldValues) => {
  const fields = questions.nth(index).locator(".mt-quick-fields > *");
  for (const [fieldIndex, value] of fieldValues.entries()) {
    const field = fields.nth(fieldIndex);
    if (await field.locator('input[type="radio"]').count()) {
      const options = await field.locator('input[type="radio"]').all();
      for (const option of options) {
        if (await option.getAttribute("value") === value) {
          await option.check();
          break;
        }
      }
    } else {
      await field.locator('input[type="text"]').fill(value);
    }
  }
};
const stateValues = () => root.locator("[data-quick-answer]").evaluateAll(inputs =>
  inputs.map(input => input.type === "radio" ? input.checked : input.value));
const fieldStructure = () => root.locator("[data-quick-answer]").evaluateAll(inputs =>
  inputs.map(input => [input.name,input.type,input.type === "radio" ? input.value : ""]));
const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const assertPreviewState = async (paper, shown) => {
  assert.equal(await toggleAnswers.isVisible(),true);
  assert.equal(await toggleAnswers.textContent(),shown ? "隱藏全部答案" : "顯示全部答案");
  assert.equal(await toggleAnswers.getAttribute("aria-expanded"),String(shown));
  const areas = root.locator(".mt-quick-feedback");
  assert.equal(await areas.count(),10);
  for (const [index,question] of paper.entries()) {
    const area = areas.nth(index);
    assert.equal(await area.isVisible(),shown);
    if (!shown) {
      assert.equal(await area.innerHTML(),"");
      continue;
    }
    const accepted = question.fields.map((field,position)=> {
      const answer = question.manual ? field.item.answer : field.item.accept.join("／");
      return (question.fields.length > 1 ? "①②③④⑤⑥⑦⑧⑨⑩"[position] + " " : "") + answer;
    }).join("\n");
    assert.equal(await area.locator(":scope > *").count(),1);
    assert.equal(await area.locator("p").textContent(),`${question.manual ? "參考答案" : "答案"} ${accepted}`);
    assert.equal(await area.locator('p span[lang="ja"]').textContent(),accepted);
    assert.equal(await area.locator("strong,fieldset,[data-quick-mark]").count(),0);
  }
  assert.equal(await root.locator(".mt-quick-feedback[data-correct]").count(),0);
  assert.equal(await root.locator("[data-quick-mark]").count(),0);
  assert.equal(await root.locator("[data-quick-result]").isVisible(),false);
  assert.equal(await root.locator("[data-quick-submit]").isVisible(),true);
  assert.equal(await root.locator("[data-quick-new]").first().isVisible(),false);
  assert.equal(await root.locator("[data-quick-answer]").evaluateAll(inputs => inputs.every(input => !input.disabled)),true);
};
const capturePreview = async name => {
  await page.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  assert.equal(await noOverflow(),true);
  const layout = await toggleAnswers.evaluate(element=>{
    const rect=element.getBoundingClientRect();
    return rect.width > 0 && rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
  });
  assert(layout,`answer toggle must be visible in ${name} viewport`);
  await page.screenshot({path:`${screenshotDir}/${name}.png`});
};
try {
  await page.goto(`${base}/midterm.html`);
  // This seed includes the original that accepts either を or が alongside a paired field.
  await page.evaluate(()=>{
    let state=1;
    Math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  });
  await tab("quick").click();
  await root.locator("[data-quick-submit]").waitFor();
  const ids = await getIds();
  assert.equal(ids.length, 10);
  const questionsInPaper = ids.map(id => byId.get(id));
  assert(questionsInPaper.every(Boolean));
  assert(questionsInPaper.some(question => question.fields.some(field => field.item.accept?.length > 1)),"browser paper must include accepted alternatives");
  assert.equal(questionsInPaper.filter(question => question.quiz).length, 6);
  assert.equal(await root.locator("[data-quick-answer]:checked").count(), 0);
  assert.equal(await root.locator(".mt-quick-input input").evaluateAll(inputs => inputs.every(input => input.value === "")), true);
  assert.equal(await root.locator(".mt-quick-feedback").evaluateAll(items => items.every(item => item.hidden && !item.textContent)), true);
  assert.equal(await root.locator("[data-quick-mark]").count(), 0);
  assert.equal(await root.locator("[data-quick-result]").isVisible(), false);
  assert.equal(await root.locator("[data-quick-new]").first().isVisible(), false);
  assert(!/答對 ·|答錯|參考答案|－１点|0点|助詞も×/.test(await root.innerText().then(text => text.replace("對照參考答案自行評分", ""))));
  for (const [index, question] of questionsInPaper.entries()) {
    const html = await questions.nth(index).innerHTML();
    assert(!html.includes(question.row.explanation), question.id);
    assert.equal(await questions.nth(index).locator(".mt-quick-fields > *").count(), question.fields.length);
    for (const [fieldIndex, field] of question.fields.entries()) {
      const values = await questions.nth(index).locator(".mt-quick-fields > *").nth(fieldIndex)
        .locator('input[type="radio"]').evaluateAll(inputs => inputs.map(input => input.value).sort());
      assert.deepEqual(values, (field.choices ?? []).slice().sort());
    }
  }
  assert.equal(await noOverflow(), true);
  await page.screenshot({path: `${screenshotDir}/mobile-before.png`, fullPage: true});
  assert.equal(await toggleAnswers.evaluate(element=>element.tagName),"BUTTON");
  assert.equal(await toggleAnswers.getAttribute("type"),"button");
  await assertPreviewState(questionsInPaper,false);
  const initialValues = await stateValues();
  const originalFields = await fieldStructure();
  await toggleAnswers.press("Enter");
  await assertPreviewState(questionsInPaper,true);
  assert.equal(await toggleAnswers.evaluate(element=>element === document.activeElement),true);
  assert.deepEqual(await stateValues(),initialValues);
  assert.deepEqual(await fieldStructure(),originalFields);
  assert.deepEqual(await getIds(),ids);
  await capturePreview("mobile-390-revealed");
  await page.setViewportSize({width:320,height:844});
  await capturePreview("mobile-320-revealed");
  await page.setViewportSize({width:390,height:844});
  await toggleAnswers.press("Space");
  await assertPreviewState(questionsInPaper,false);
  assert.equal(await toggleAnswers.evaluate(element=>element === document.activeElement),true);
  assert.deepEqual(await stateValues(),initialValues);
  await toggleAnswers.tap();
  await assertPreviewState(questionsInPaper,true);

  const pairIndex = questionsInPaper.findIndex(question => question.quiz && question.fields.length === 2 && question.type === "詞語及助詞填充");
  const emptyIndex = questionsInPaper.findIndex((question, index) => !question.manual && index !== pairIndex);
  const marker = "quick-test-private-marker";
  for (const [index, question] of questionsInPaper.entries()) {
    if (index === emptyIndex) continue;
    if (question.manual) {
      await fillQuestion(index, [marker]);
      continue;
    }
    const values = question.fields.map(field => field.item.accept[0]);
    if (index === pairIndex) values[1] = "incorrect";
    await fillQuestion(index, values);
  }
  // Enter inside an input must not implicitly submit (including composition).
  await root.locator('input[type="text"]').first().press("Enter");
  assert.equal(await root.locator("[data-quick-result]").isVisible(), false);
  const filled = await stateValues();
  assert.deepEqual(await fieldStructure(),originalFields);
  await assertPreviewState(questionsInPaper,true);
  await tab("focus").click();
  await tab("quick").click();
  assert.deepEqual(await getIds(), ids);
  assert.deepEqual(await stateValues(), filled);
  await assertPreviewState(questionsInPaper,true);
  await toggleAnswers.tap();
  await assertPreviewState(questionsInPaper,false);
  await tab("cards").click();
  await tab("quick").click();
  await assertPreviewState(questionsInPaper,false);
  assert.deepEqual(await getIds(),ids);
  assert.deepEqual(await stateValues(),filled);
  assert.deepEqual(await fieldStructure(),originalFields);
  await toggleAnswers.press("Enter");
  await assertPreviewState(questionsInPaper,true);
  assert.deepEqual(await stateValues(),filled);
  await root.locator("[data-quick-submit]").press("Enter");
  assert.equal(await toggleAnswers.isVisible(),false);
  assert.equal(await toggleAnswers.getAttribute("aria-expanded"),"false");
  assert.equal(await root.locator("[data-quick-total]").innerText(), "7 / 9");
  assert.equal(await root.locator("[data-quick-auto]").innerText(), "自動批改 7 / 9");
  assert.match(await root.locator("[data-quick-manual]").innerText(), /待自行評分/);
  assert.equal(await root.locator('.mt-quick-feedback[data-correct="true"]').count(), 7);
  assert.equal(await root.locator('.mt-quick-feedback[data-correct="false"]').count(), 2);
  assert.equal(await root.locator(".mt-quick-feedback > p:first-of-type").count(),10);
  assert.equal(await root.locator(".mt-quick-feedback > strong").count(),10);
  assert.equal(await root.locator("[data-quick-answer]").evaluateAll(inputs => inputs.every(input => input.disabled)), true);
  assert.match(await root.locator(".mt-quick-feedback").last().innerText(), /參考答案/);
  await root.locator("[data-quick-to-mark]").click();
  assert.equal(await root.locator("[data-quick-mark]").first().evaluate(el => el === document.activeElement), true);
  await root.locator('[data-quick-mark][value="1"]').check();
  assert.equal(await root.locator("[data-quick-total]").innerText(), "8 / 10");
  assert.equal(await root.locator("[data-quick-final-score]").innerText(), "總分 8 / 10");
  await root.locator('[data-quick-mark][value="0"]').check();
  assert.equal(await root.locator("[data-quick-total]").innerText(), "7 / 10");
  await tab("cards").click();
  await tab("quick").click();
  assert.deepEqual(await getIds(), ids);
  assert.equal(await root.locator("[data-quick-total]").innerText(), "7 / 10");
  assert.equal(await root.locator('[data-quick-mark][value="0"]').isChecked(), true);
  const storage = await page.evaluate(() => JSON.stringify({...localStorage, ...sessionStorage}));
  assert(!storage.includes(marker), "quick paper answers must not be stored in browser storage");
  assert.equal(await noOverflow(), true);
  await page.screenshot({path: `${screenshotDir}/mobile-result.png`, fullPage: true});

  await root.locator("[data-quick-new]").last().click();
  const freshIds = await getIds();
  assert.equal(freshIds.length, 10);
  assert(!freshIds.some(id => ids.includes(id)));
  assert.equal(await root.locator("[data-quick-result]").isVisible(), false);
  assert.equal(await root.locator("[data-quick-answer]:checked").count(), 0);
  assert.equal(await root.locator(".mt-quick-input input").evaluateAll(inputs => inputs.every(input => input.value === "")), true);
  assert.equal(await root.locator(".mt-quick-feedback").evaluateAll(items => items.every(item => item.hidden && !item.textContent)), true);
  const freshPaper = freshIds.map(id=>byId.get(id));
  assert(freshPaper.every(Boolean));
  await assertPreviewState(freshPaper,false);

  await page.setViewportSize({width: 1280, height: 900});
  assert.equal(await noOverflow(), true);
  await page.screenshot({path: `${screenshotDir}/desktop-before.png`, fullPage: true});
  await page.locator("[data-theme-select]").selectOption("dark", {force: true});
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await toggleAnswers.click();
  await assertPreviewState(freshPaper,true);
  await capturePreview("desktop-dark-revealed");
  await toggleAnswers.click();
  await assertPreviewState(freshPaper,false);
  await root.locator("[data-quick-submit]").press("Enter");
  assert.equal(await root.locator("[data-quick-total]").innerText(), "0 / 9");
  assert.equal(await root.locator("[data-quick-auto]").innerText(), "自動批改 0 / 9");
  assert.equal(await noOverflow(), true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({path: `${screenshotDir}/desktop-dark-result.png`, fullPage: true});
  assert.deepEqual(errors, []);
  console.log("Quick test: original choices/inputs, exact ungraded answer reveal and hide, keyboard/touch, tab persistence, unchanged fields and grading, self-mark changes, fresh redraw, storage privacy, empty submit and mobile/desktop layout passed");
} finally {
  await browser.close();
}
