import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { chromium } from "playwright";
import { buildPaper } from "../assets/midterm-paper.mjs";

const context = { window: {} };
vm.runInNewContext(await readFile("assets/midterm-priority.js", "utf8"), context);
const groups = context.window.MIDTERM_PRIORITY.groups;
const rows = buildPaper(groups);
const url = process.env.JPY5_TEST_URL ?? "http://127.0.0.1:8000";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", error => errors.push(error.message));

const tab = mode => page.locator(`[data-review-mode="${mode}"]`);
const filter = key => page.locator(`[data-focus-filter="${key}"]`);
const action = key => page.locator(`[data-focus-action="${key}"]`);
const count = async expected => assert.equal(await page.locator(".mt-focus-count").textContent(), `${expected} 道原題`);
const content = () => page.locator(".mt-focus-results").innerText();

try {
  await page.goto(`${url}/midterm.html`);
  await tab("focus").click();
  await filter("chapter").waitFor();
  await count(rows.length);
  await filter("chapter").selectOption("14");
  await count(rows.filter(row => row.chapter === 14).length);
  await filter("type").selectOption("片假名");
  await count(10);
  await filter("section").selectOption("exercise");
  await count(6);
  const label = await filter("question").locator('option[value="14:exercise:l14-r-i-6"]').textContent();
  assert.match(label, /老師練習 閱讀 I-6 · いくら歌が上手でも/);
  assert(!label.includes("l14-r-i-6"));
  await filter("question").selectOption("14:exercise:l14-r-i-6");
  await count(1);
  assert.match(await content(), /いくら歌が上手でも/);
  assert.match(await content(), /プロ/);
  assert.match(await content(), /詞庫/);
  await filter("section").selectOption("quiz");
  assert.equal(await filter("question").inputValue(), "");
  await count(4);
  await filter("chapter").selectOption("16");
  await count(0);
  assert.match(await content(), /沒有符合的原題/);
  await action("clear").click();
  await count(rows.length);
  for (const key of ["chapter", "type", "section", "question"]) assert.equal(await filter(key).inputValue(), "");

  await filter("chapter").selectOption("13");
  await filter("section").selectOption("quiz");
  await filter("type").selectOption("詞語及助詞填充");
  await filter("question").selectOption("13:quiz:III-1");
  await count(1);
  assert.match(await content(), /のみこむ/);
  const focusSlot = page.locator('.mt-focus-results [data-paper-slot="13:quiz:III-1:1"]');
  assert.equal(await focusSlot.getAttribute("aria-pressed"), "false");
  await focusSlot.click();
  assert.equal(await focusSlot.getAttribute("aria-pressed"), "true");

  await filter("type").selectOption("完成會話");
  const dialogueOption = filter("question").locator('option[value="13:quiz:V-2"]');
  assert.match(await dialogueOption.textContent(), /ワン：②|発音のことば|ワン:②/);
  await filter("question").selectOption("13:quiz:V-2");
  await count(1);
  const dialogue = page.locator(".mt-focus-results .mt-paper-context");
  assert.match(await dialogue.innerText(), /方向音痴/);
  assert.equal(await dialogue.locator("[data-paper-slot]").count(), 4);
  await filter("type").selectOption("詞語及助詞填充");
  await filter("question").selectOption("13:quiz:III-1");

  // Opening the supplemental exercise preserves the original filters.
  await action("mode").click();
  const exercise = groups.find(group => group.id === "p-14-exercise-l14-r-i");
  const quiz = groups.find(group => group.id === "p-14-quiz-V");
  const intendedQuestions = [...exercise.items, ...quiz.items];
  const mc = page.locator("[data-focus-mc]");
  const correctCount = page.locator(".mt-focus-katakana-score");
  const wordBank = Array.from(exercise.items, item => item.answer).sort();
  assert.equal(await mc.count(), 10);
  assert.match(await correctCount.innerText(), /答對 0 \/ 10 題/);
  for (const [index, item] of intendedQuestions.entries()) {
    const question = mc.nth(index);
    const prompt = await question.locator("legend").textContent();
    assert.match(prompt, /（　　　）/);
    assert(!prompt.includes(`（　${item.answer}　）`));
    const options = await question.locator('input[type="radio"]').evaluateAll(inputs => inputs.map(input => input.value).sort());
    assert.deepEqual(options, wordBank);
    if (index === 0) {
      const bad = wordBank.find(word => word !== item.answer);
      await question.locator(`input[value="${bad}"]`).check();
      assert.match(await question.locator(".mt-focus-mc-feedback").innerText(), /再試一次/);
      assert.match(await correctCount.innerText(), /答對 0 \/ 10 題 · 已作答 1 題/);
    }
    await question.locator(`input[value="${item.answer}"]`).check();
    assert.match(await question.locator(".mt-focus-mc-feedback").innerText(), /答對了/);
  }
  assert.match(await correctCount.innerText(), /答對 10 \/ 10 題 · 已作答 10 題/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "focus on mobile should not overflow");
  await action("reset-katakana").click();
  assert.equal(await page.locator("[data-focus-mc] input:checked").count(), 0);
  assert.match(await correctCount.innerText(), /答對 0 \/ 10 題 · 已作答 0 題/);
  await action("mode").click();
  await count(1);
  assert.equal(await filter("question").inputValue(), "13:quiz:III-1");

  // Each view keeps its own scope, and advanced exercise settings are untouched.
  await tab("paper").click();
  await page.locator("[data-paper-section-select]").selectOption("詞語及助詞填充");
  const paperSlot = page.locator('#mt-paper-rows [data-paper-slot="13:quiz:III-1:1"]');
  assert.equal(await paperSlot.getAttribute("aria-pressed"), "false");
  await tab("focus").click();
  assert.equal(await filter("question").inputValue(), "13:quiz:III-1");
  assert.equal(await focusSlot.getAttribute("aria-pressed"), "true");
  await count(1);
  await action("advanced").click();
  await page.locator('[data-mode="original"]').waitFor();
  assert.equal(await page.locator("[data-chapter]:checked").count(), 4);
  assert.deepEqual(errors, []);
  console.log("Midterm focus: original filters, exact question, context, no-match/reset, 10 katakana MCs, mobile and advanced navigation passed");
} finally {
  await browser.close();
}
