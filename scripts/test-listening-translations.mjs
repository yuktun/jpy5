#!/usr/bin/env node
import {chooseListeningMode} from "./listening-study-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import vm from "node:vm";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = process.cwd();
const lessons = [
  { number: 13, data: "assets/conversation-data.js" },
  ...[14, 15, 16, 17, 18, 19, 20].map(number => ({ number, data: `assets/ch${number}-conversation-data.js` })),
];

for (const lesson of lessons) {
  const context = { window: {} };
  vm.runInNewContext(await readFile(resolve(root, lesson.data), "utf8"), context);
  lesson.count = context.window.JPY5_CONVERSATION.dialogue.length;
  assert.equal(context.window.JPY5_CONVERSATION.translation.length, lesson.count, `Lesson ${lesson.number} translation count`);
}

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
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
const errors = [];
page.on("pageerror", error => errors.push(error.message));

try {
  for (const lesson of lessons) {
    await page.goto(`${base}/chapter-${lesson.number}-textbook.html`);
    assert.equal(await page.locator('#conversation-stage').getAttribute('data-listening-mode'), 'dialogue');
    const line = page.locator('.dialogue-row[data-speaker-tone]');
    assert.equal(await line.count(), lesson.count);
    const rows = await line.evaluateAll(rows => rows.map(row => {
      const speaker = row.querySelector(':scope > b').cloneNode(true);
      speaker.querySelectorAll('rt').forEach(rt => rt.remove());
      return [speaker.textContent.trim(), row.querySelector('.listening-line-translation').textContent];
    }));
    assert.deepEqual(rows, await page.evaluate(() => JPY5_CONVERSATION.dialogue.map(([speaker], index) => [speaker, JPY5_CONVERSATION.translation[index][1]])));
    const translation = line.first().locator('.listening-line-translation');
    const showTranslation = line.first().getByRole('button', {name: '顯示中文翻譯'});
    assert(await translation.isHidden());
    await showTranslation.click();
    assert(await translation.isVisible());
    await showTranslation.click();
    assert(await translation.isHidden());
    if (lesson.number === 15) {
      const note = page.getByRole('button', {name: '顯示老師筆記'}).first();
      const panel = page.locator(`#${await note.getAttribute('aria-controls')}`);
      assert(await panel.isHidden());
      await note.click();
      assert(await panel.locator('.teacher-addition-body').first().isVisible());
    }
    if ([14, 15, 16].includes(lesson.number)) {
      const marathon = lesson.number === 16;
      await chooseListeningMode(page, marathon ? "activities" : "comprehension");
      const ruby = await page.locator("ruby").evaluateAll(nodes => nodes.map(node => [node.firstChild.textContent, node.querySelector("rt").textContent]));
      const expected = marathon ? [["市民", "しみん"], ["大会", "たいかい"], ["幸", "さいわ"]] : [["聞", "き"], ["取", "と"]];
      for (const [baseText, kana] of expected) assert(ruby.some(([base, rt]) => base === baseText && rt === kana), `Lesson ${lesson.number} listening reading of ${baseText}`);
      assert(ruby.every(([, rt]) => rt.length > 0), "each annotated base must have a reading");
    }
    await chooseListeningMode(page, "dialogue");
    assert.equal(await page.locator('[data-mode="translation"]').count(), 0);
    const full = page.locator("[data-listening-translation]");
    const visibleTranslations = page.locator(".listening-line-translation:visible");
    await full.click();
    assert.equal(await visibleTranslations.count(), lesson.count);
    await showTranslation.click();
    assert.equal(await visibleTranslations.count(), lesson.count - 1);
    await page.locator("#furigana-toggle").click();
    assert.equal(await visibleTranslations.count(), lesson.count - 1);
    await full.click();
    assert.equal(await visibleTranslations.count(), 0);
    const originals = await line.locator(":scope > p").evaluateAll(nodes => nodes.map(node => node.textContent.trim()));
    assert.equal(originals.length, lesson.count);
    assert(originals.every(text => text && !/[＿]/.test(text)), "Each translation has a complete Japanese line");
    if (lesson.number <= 16) {
      const focus = page.locator("#toggle-focus");
      await focus.click();
      assert.equal(await focus.getAttribute("aria-pressed"), "false");
      assert(await line.locator(".focus-line").first().isDisabled());
      await focus.click();
      assert.equal(await focus.getAttribute("aria-pressed"), "true");
    }
    if ([14, 15].includes(lesson.number)) {
      await line.first().getByRole("button", { name: "顯示老師筆記" }).click();
      assert(await line.first().getByText("會話總覽", { exact: true }).isVisible());
    }
    await page.locator(".site-utilities > summary").click();
    assert(await page.locator(".site-utility-panel #reset-conversation").isVisible());
    await page.keyboard.press("Escape");
    await chooseListeningMode(page, lesson.number <= 16 ? 'cloze' : 'blanks');
    assert.equal(await page.locator('.translation-list, .listening-line-translation, .dialogue-list:not(.cloze-list)').count(), 0);
    assert.equal(await page.locator('.reference-answer:visible, #cloze-official-answers:visible').count(), 0);
    assert.equal(await page.locator('#conversation-stage').count(), 1);
    assert.equal(await page.locator('#lesson-audio').count(), 1);
    const url = base + "/chapter-" + lesson.number + "-textbook.html";
    await page.goto(url + "?mode=translation");
    assert.equal(await visibleTranslations.count(), lesson.count);
    await page.evaluate(() => JPY5.write("conversation", { ...JPY5.read("conversation", {}), mode: "translation" }));
    await page.goto(url);
    assert.equal(await page.locator("#conversation-stage").getAttribute("data-listening-mode"), "dialogue");
    assert.equal(await visibleTranslations.count(), lesson.count);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `Lesson ${lesson.number} mobile overflow`);
    if (lesson.number === 20) await page.screenshot({ path: resolve("tmp/listening-translation-20-mobile.png"), fullPage: true });
  }
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log("Listening inline translations, notes and legacy links passed for Lessons 13–20.");
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
