#!/usr/bin/env node
import { chooseReadingActivity, showReadingTranslation, toggleReadingFurigana } from './reading-reader-test-helpers.mjs';
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import vm from "node:vm";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = process.cwd();
const selectedLessons = process.env.JPY5_READING_LESSONS?.split(",").map(Number);
const lessons = [
  { number: 13, data: "assets/reading-data.js" },
  ...[14, 15, 16, 17, 18, 19, 20].map(number => ({ number, data: `assets/ch${number}-reading-data.js` })),
].filter(lesson => !selectedLessons || selectedLessons.includes(lesson.number));

for (const lesson of lessons) {
  const context = { window: {} };
  vm.runInNewContext(await readFile(resolve(root, lesson.data), "utf8"), context);
  lesson.paragraphs = Array.from(context.window.JPY5_READING.paragraphs, paragraph => ({ jp: paragraph.jp, zh: paragraph.zh }));
  assert(lesson.paragraphs.every(paragraph => paragraph.jp && paragraph.zh), `Lesson ${lesson.number} bilingual source data`);
}
const timingContext = { window: {} };
vm.runInNewContext(await readFile(resolve(root, "assets/reading-paragraph-audio-data.js"), "utf8"), timingContext);
for (const lesson of lessons) {
  lesson.timing = JSON.parse(JSON.stringify(timingContext.window.JPY5_READING_PARAGRAPH_AUDIO[lesson.number]));
  assert.equal(lesson.timing.paragraphs.length, lesson.paragraphs.length);
  for (const [index, range] of lesson.timing.paragraphs.entries()) {
    assert.equal(range.id, index + 1);
    assert(lesson.paragraphs[index].jp.startsWith(range.startText) && lesson.paragraphs[index].jp.endsWith(range.endText), "Audio ranges match paragraph text");
    assert(range.start >= 0 && range.end > range.start && range.end <= lesson.timing.duration);
    if (index) assert(range.start >= lesson.timing.paragraphs[index - 1].end, "Paragraph audio ranges must not overlap");
  }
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
await page.addInitScript(() => {
  window.SpeechSynthesisUtterance = class { constructor() { throw new Error("Paragraph playback must use original audio"); } };
  const states = new WeakMap();
  const state = audio => {
    if (!states.has(audio)) states.set(audio, { time: 0, paused: true, plays: 0 });
    return states.get(audio);
  };
  Object.defineProperty(HTMLMediaElement.prototype, "currentTime", { get() { return state(this).time; }, set(value) {
    state(this).time = value;
    // The range player coalesces rapid requests until the native seek completes.
    queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
  } });
  Object.defineProperty(HTMLMediaElement.prototype, "paused", { get() { return state(this).paused; } });
  Object.defineProperty(HTMLMediaElement.prototype, "readyState", { get() { return 4; } });
  HTMLMediaElement.prototype.play = function() {
    state(this).paused = false;
    state(this).plays++;
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  };
  HTMLMediaElement.prototype.pause = function() { state(this).paused = true; };
  HTMLMediaElement.prototype.load = function() {};
});
await page.route("**/*.mp3", route => route.abort());

try {
  for (const lesson of lessons) {
    await page.goto(`${base}/chapter-${lesson.number}-reading.html`);
    const expectedRuby = {
      13: [["最", "もっと"]], 14: [["最", "もっと"]],
      15: [["約", "やく"], ["60％", "ろくじゅっぱーせんと"]],
      16: [["1週間", "いっしゅうかん"]]
    }[lesson.number];
    if (expectedRuby) {
      const mode = lesson.number === 13 ? "exam" : "questions";
      await chooseReadingActivity(page, mode);
      const ruby = await page.locator("#reading-practice-stage ruby").evaluateAll(nodes => nodes.map(node => [node.firstChild.textContent, node.querySelector("rt").textContent]));
      for (const [baseText, kana] of expectedRuby) assert(ruby.some(([base, rt]) => base === baseText && rt === kana), `Lesson ${lesson.number} reading of ${baseText}`);
    }
    await chooseReadingActivity(page, "original");
    assert.equal(await page.locator(".reading-paper [data-reading-play]").count(), lesson.paragraphs.length);
    assert.equal(await page.locator('#reader-practice :is([data-reading-mode="translation"], [data-reading-mode="teacher"])').count(), 0, 'Teacher notes and translations are accessed from the passage');

    const first = page.locator(".unified-reading-paragraph").first();
    const firstOriginal = await first.locator(".translation-original").elementHandle();
    const firstPeek = first.locator("[data-peek-paragraph]");
    await firstPeek.click();
    assert.equal(await first.locator(".reader-translation").isVisible(), true);
    assert.equal(await page.locator(".reader-translation:visible").count(), 1, "One paragraph toggles independently");
    assert(await firstOriginal.evaluate(node => node.isConnected), "Translation toggle retains original DOM");
    await showReadingTranslation(page);
    const allTranslations = page.locator(".reader-translation:visible");
    assert.deepEqual(await allTranslations.allTextContents(), lesson.paragraphs.map(paragraph => paragraph.zh));
    assert.equal(await page.locator(".unified-reading-paragraph").count(), lesson.paragraphs.length);
    const originals = await page.locator(".unified-reading-paragraph .translation-original").evaluateAll(nodes => nodes.map(node => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll("rt").forEach(rt => rt.remove());
      return copy.textContent.trim();
    }));
    assert.deepEqual(originals, lesson.paragraphs.map(paragraph => paragraph.jp), `Lesson ${lesson.number} original text`);

    const rubyReadings = page.locator(".translation-original rt:visible");
    assert(await rubyReadings.count() > 0);
    await toggleReadingFurigana(page);
    assert.equal(await rubyReadings.count(), 0);
    await toggleReadingFurigana(page);

    const play = page.locator(".unified-reading-paragraph [data-reading-play]");
    assert.equal(await play.count(), lesson.paragraphs.length);
    await play.first().click();
    const clip = page.locator("audio[data-reading-paragraph-audio]");
    assert.equal(await clip.getAttribute("src"), lesson.timing.src);
    const start = lesson.timing.paragraphs[0].start;
    const retainedOriginal = await first.locator(".translation-original").elementHandle();
    const assertClipRetained = async () => {
      assert.equal(await play.first().getAttribute("aria-pressed"), "true");
      assert.equal(await clip.evaluate(audio => audio.paused), false);
      assert.equal(await clip.evaluate(audio => audio.currentTime), start);
      assert(await retainedOriginal.evaluate(node => node.isConnected), "Help controls preserve the source paragraph");
    };
    await assertClipRetained();
    await page.locator("[data-reader-translation]").click();
    assert.equal(await allTranslations.count(), 0);
    await assertClipRetained();
    await firstPeek.click();
    assert.equal(await allTranslations.count(), 1);
    await assertClipRetained();
    const note = first.locator("[data-peek-notes]");
    if (lesson.number <= 15) {
      await note.click();
      assert(await first.locator("[data-teacher-paragraph]:visible").count() > 0);
      await assertClipRetained();
      await note.click();
      assert.equal(await first.locator("[data-teacher-paragraph]:visible").count(), 0);
    } else {
      assert.equal(await note.count(), 0, "No empty teacher notes control");
    }
    await toggleReadingFurigana(page);
    await assertClipRetained();
    await toggleReadingFurigana(page);
    await assertClipRetained();
    await play.first().click();
    assert.equal(await clip.evaluate(audio => audio.paused), true);
    await showReadingTranslation(page);
    assert.equal(await allTranslations.count(), lesson.paragraphs.length);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 ? [] : Array.from(document.querySelectorAll("body *")).filter(node => {
      if (node.closest(".mode-tabs, .lesson-pills")) return false;
      const rect = node.getBoundingClientRect();
      return rect.right > innerWidth + 1 || rect.left < -1;
    }).map(node => `${node.tagName.toLowerCase()}.${node.className || ""}:${Math.round(node.getBoundingClientRect().right)}`).slice(0, 12));
    assert.deepEqual(overflow, [], `Lesson ${lesson.number} mobile overflow: ${overflow.join(", ")}`);
    if (lesson.number === 20) await page.screenshot({ path: resolve("tmp/reading-translation-20-mobile.png"), fullPage: true });
  }
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`Bilingual source integrity, reading aids, and uninterrupted original-track paragraph playback passed for lessons ${lessons.map(lesson => lesson.number).join(", ")}.`);
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
