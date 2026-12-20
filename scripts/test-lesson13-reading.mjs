#!/usr/bin/env node
import { chooseReadingActivity, toggleReadingFurigana } from "./reading-reader-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import vm from "node:vm";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = process.cwd();
const artifacts = resolve("tmp/lesson13-reading-browser");
await mkdir(artifacts, { recursive: true });

const dataContext = { window: {} };
vm.runInNewContext(await readFile(resolve(root, "assets/reading-data.js"), "utf8"), dataContext);
const data = dataContext.window.JPY5_READING;
assert.equal(data.questions.length, 13, "the mock exam must retain all 13 questions");
assert.deepEqual(Array.from(data.questions, question => question.id), Array.from({ length: 13 }, (_, index) => `q${index + 1}`), "mock-exam question IDs changed");
assert.deepEqual(Array.from(data.questions, question => question.answer), [1,1,1,1,2,1,1,1,1,2,2,1,1], "mock-exam answer key changed");
assert.equal(data.textbookExercises.sections.length, 4);
assert.deepEqual(Array.from(data.textbookExercises.sections[0].items, item => item.answer), ["4", "3", "1", "2", "5"]);
assert.deepEqual(Array.from(data.textbookExercises.sections[1].items, item => Array.from(item.answers)), [
  ["時間がかかる"],
  ["辞書", "駐車場（パーキング）"],
  ["見つからなかった（出ていなかった）"],
  ["月決め", "目に入った"],
  ["ゲッキョクとは読まない"]
]);
assert.equal(data.textbookActivities.length, 3);
assert.deepEqual(Array.from(data.textbookActivities, activity => `${activity.number}. ${activity.title}`), ["1. 考えてみよう", "4. 考えよう・話そう", "5. チャレンジしよう"]);
assert.equal(data.textbookActivities[0].items[0].prompt, "漢字の読み方が分からないとき、どうやって調べていますか。");
assert.deepEqual(Array.from(data.textbookActivities[0].items[0].followUps), ["辞書と答えた人：それはどんな辞書ですか。","辞書以外のものと答えた人：その方法を具体的に話してください。"]);
assert.equal(data.textbookActivities[0].items[1].modelSections[0].text, "大人 → おとな\n小人 → しょうにん");
assert.equal(data.furigana["小人"], "しょうにん", "admission-price 小人 must use the lesson's reading");
assert.equal(data.textbookActivities[1].items[0].prompt, "あなたにとって日本語を勉強していて、\nいちばん難しいと思うことは何ですか。");
assert.equal(data.textbookActivities[1].items[1].readings.length, 11);
assert.match(data.textbookActivities[1].items[1].note, /正解一覧ではなく学習用の代表例/);
assert.equal(data.textbookActivities[2].items[0].modelAnswers.length, 3);

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async (request, response) => {
  try {
    const path = resolve(root, `.${decodeURIComponent(new URL(request.url, "http://localhost").pathname)}`);
    if (!path.startsWith(`${root}${sep}`)) return response.writeHead(403).end();
    response.setHeader("Content-Type", types[extname(path)] || "application/octet-stream");
    response.end(await readFile(path));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, ...(process.env.JPY5_BROWSER_CHANNEL ? { channel: process.env.JPY5_BROWSER_CHANNEL } : {}) });
const context = await browser.newContext({ serviceWorkers: "block" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));

try {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 810, height: 1080 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${base}/chapter-13-reading.html`);
    await chooseReadingActivity(page, "questions");
    assert.equal(await page.locator("#reading-practice-stage .reading-stage-head h2").innerText(), "課本「読む・書く」原題");
    assert.equal(await page.locator(".textbook-activity-group").count(), 4);
    assert.deepEqual(await page.locator(".textbook-activity-heading h2").evaluateAll(headings => headings.map(heading => {
      const copy = heading.cloneNode(true);
      copy.querySelectorAll("rt").forEach(rt => rt.remove());
      return copy.textContent;
    })), ["1. 考えてみよう","3. 確かめよう","4. 考えよう・話そう","5. チャレンジしよう"]);
    assert.equal(await page.locator(".textbook-exercise").count(), 4);
    assert.equal(await page.locator(".textbook-activity-card").count(), 6);
    assert.equal(await page.locator(".textbook-answer:not([hidden])").count(), 0, "answers must start hidden");
    assert.equal(await page.locator(".textbook-model-answer:not([hidden])").count(), 0, "reference examples must start hidden");
    assert.equal(await page.locator('.textbook-activity-group').first().locator(".textbook-model-answer[hidden]").count(), 2, "section 1 models must start hidden");
    assert.equal(await page.locator("[data-q]").count(), 0, "legacy scored questions leaked into textbook mode");
    assert.equal(await page.locator(".textbook-completion-list input").count(), 7);
    assert.equal(await page.locator("textarea[data-textbook-draft]").count(), 10);
    assert.equal(await page.locator("[data-textbook-model-toggle]").count(), 5);
    assert.equal(await page.getByText("課本第 3 頁的原題", { exact: false }).count(), 0);
    assert.equal(await page.locator(".textbook-model-answer>span").nth(0).innerText(), "參考回答例（非課本官方答案）");
    assert.equal(await page.locator(".textbook-model-answer>span").nth(1).innerText(), "參考回答例（非課本官方答案）");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `reading exercises overflow at ${viewport.width}px`);

    const toggles = page.locator("[data-textbook-answer-toggle]");
    for (let index = 0; index < await toggles.count(); index += 1) {
      const toggle = toggles.nth(index);
      const answer = page.locator(`#${await toggle.getAttribute("aria-controls")}`);
      await toggle.click();
      assert.equal(await answer.isVisible(), true);
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      await toggle.click();
      assert.equal(await answer.isHidden(), true);
    }
    const modelToggles = page.locator("[data-textbook-model-toggle]");
    for (let index = 0; index < await modelToggles.count(); index += 1) {
      const toggle = modelToggles.nth(index);
      const answer = page.locator(`#${await toggle.getAttribute("aria-controls")}`);
      assert.equal(await toggle.innerText(), "參考回答例を見る");
      await toggle.click();
      assert.equal(await answer.isVisible(), true);
      await toggle.click();
      assert.equal(await answer.isHidden(), true);
    }

    const rubyCount = await page.locator(".textbook-exercise rt:visible").count();
    assert(rubyCount > 0, "furigana should be available in textbook exercises");
    assert((await page.locator(".textbook-activity-group").first().locator("rt:visible").count()) > 0, "furigana should be available in new section 1 text");
    const savedDraft = `手書きの辞書で調べます。${viewport.width}`;
    const activityDraft = page.locator('[data-textbook-draft="activity-kanji-lookup"]');
    await activityDraft.fill(savedDraft);
    await toggleReadingFurigana(page);
    assert.equal(await page.locator(".textbook-exercise rt:visible").count(), 0, "furigana OFF did not update textbook exercises");
    assert.equal(await page.locator(".textbook-activity-group").first().locator("rt:visible").count(), 0, "furigana OFF did not update section 1");
    assert.equal(await page.locator('[data-textbook-draft="activity-kanji-lookup"]').inputValue(), savedDraft, "section 1 draft did not survive furigana rerender");
    await toggleReadingFurigana(page);
    await chooseReadingActivity(page, "original");
    await chooseReadingActivity(page, "questions");
    assert.equal(await page.locator('[data-textbook-draft="activity-kanji-lookup"]').inputValue(), savedDraft, "section 1 draft did not survive tab switching");

    await page.screenshot({ path: `${artifacts}/questions-${viewport.width}.png`, fullPage: true });
    if (viewport.width === 810) {
      await page.locator('[data-textbook-model-toggle="textbook-model-think-speak-sei-research"]').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "open research reference overflows at iPad width");
      await page.locator('[data-textbook-model-toggle="textbook-model-think-speak-sei-research"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${artifacts}/research-reference-810.png`, fullPage: true });
    }
    if (viewport.width === 390) {
      await page.locator('[data-textbook-model-toggle="textbook-model-challenge-unusual-reading"]').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "open challenge references overflow at mobile width");
      await page.locator('[data-textbook-model-toggle="textbook-model-challenge-unusual-reading"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${artifacts}/challenge-reference-390.png`, fullPage: true });
    }
  }

  await page.goto(`${base}/chapter-13-reading.html`);
  await chooseReadingActivity(page, "exam");
  assert.equal(await page.locator(".exam-list article").count(), 13, "mock exam question count changed");
  assert.deepEqual(await page.locator(".exam-list input").evaluateAll(inputs => [...new Set(inputs.map(input => input.name))]), Array.from({ length: 13 }, (_, index) => `q${index + 1}`), "mock exam question IDs changed");
  const furigana = page.locator("#furigana-toggle");
  if (await furigana.getAttribute("aria-pressed") === "false") await toggleReadingFurigana(page);
  assert(await page.locator(".exam-list rt").count() > 0, "exam keeps furigana for other words");
  assert.equal(await page.locator(".exam-list rt").filter({hasText:"つきぎめ"}).count(), 0, "exam ruby must not reveal the tested reading");
  const choices = () => page.locator(".exam-list input").evaluateAll(inputs => inputs.map(input => input.value));
  const optionOrder = await choices();
  const positions = data.questions.map((question, index) => optionOrder.slice(index * 4, index * 4 + 4).indexOf(String(question.answer)));
  assert.deepEqual([0, 1, 2, 3].map(position => positions.filter(choice => choice === position).length).sort(), [3, 3, 3, 4]);
  const firstAnswer = page.locator('input[name="q1"][value="2"]');
  await firstAnswer.check();
  await page.reload();
  await chooseReadingActivity(page, "exam");
  assert(await firstAnswer.isChecked(), "a saved answer must retain its original option index");
  assert.deepEqual(await choices(), optionOrder, "option order must survive reload");
  for(const [index,question] of data.questions.entries())await page.locator(`input[name="${question.id}"][value="${index===0?(question.answer+1)%question.options.length:question.answer}"]`).check();
  await page.locator("#submit-reading-exam").click();
  assert.equal(await page.locator(".reading-result strong").innerText(),"12 / 13","mock exam scoring changed");
  await toggleReadingFurigana(page);
  assert.equal(await page.locator(".reading-result strong").innerText(), "12 / 13", "furigana toggle must keep the submitted score");
  assert.equal(await page.locator("#submit-reading-exam").count(), 0);
  await page.locator("#restart-reading-exam").click();
  assert.equal(await page.locator(".exam-list input:checked").count(), 0);
  assert.equal(await page.locator("#exam-status").innerText(), "已答 0 / 13");
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log("Lesson 13 textbook reading checks passed for desktop, iPad, and mobile layouts.");
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
