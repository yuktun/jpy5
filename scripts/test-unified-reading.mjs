import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { chromium } from "playwright";
import { chooseReadingActivity, openReadingTools, showReadingWorkspace } from "./reading-reader-test-helpers.mjs";

const root = process.cwd();
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = createServer(async (request, response) => {
  const path = resolve(root, "." + new URL(request.url, "http://localhost").pathname);
  if (!path.startsWith(root + sep) || path.includes(sep + ".git" + sep)) return response.writeHead(403).end();
  try {
    const body = await readFile(path);
    response.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream" }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ headless: true, channel: process.env.JPY5_BROWSER_CHANNEL || "msedge" });
const errors = [];

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const context = await browser.newContext({ serviceWorkers: "block", viewport: { width, height } });
    const page = await context.newPage();
    await page.route("https://**/*", route => route.abort());
    page.on("pageerror", error => errors.push(error.message));
    const passage = page.locator("#reading-stage");
    const practice = page.locator("#reading-practice-stage");
    const translationToggle = passage.locator("[data-reader-translation]");

    for (let lesson = 13; lesson <= 20; lesson++) {
      const url = base + `chapter-${lesson}-reading.html`;
      await page.goto(url);
      await passage.locator(".translation-original").first().waitFor();
      await page.evaluate(() => window.scrollTo({top: 500, behavior: "instant"}));
      assert(await page.locator(".reader-mobile-tabs").evaluate(node => node.getBoundingClientRect().bottom < 0));
      await page.evaluate(() => window.scrollTo({top: 0, behavior: "instant"}));
      assert.equal(await translationToggle.getAttribute("aria-pressed"), "false");
      assert.equal(await page.locator(".lesson-quick-switcher").count(), 0);
      assert.equal(await page.getByRole("button", { name: "雙語對照" }).count(), 0);
      assert.equal(await page.locator('.reader-sections a').count(), 5);
      assert.equal(await page.locator('.reader-sections a').last().getAttribute('href'), `chapter-${lesson}-review.html`);
      await page.locator('[data-reader-lessons]').click();
      const overview = page.getByRole('link', { name: '本課總覽' });
      assert(await overview.isVisible());
      assert.equal(await overview.getAttribute('href'), `chapter-${lesson}.html`);
      await page.keyboard.press('Escape');
      assert(await overview.isHidden());

      if (width === 1280) {
        const [left, right] = await Promise.all([passage.boundingBox(), practice.boundingBox()]);
        assert(left && right && left.x + left.width < right.x, `Lesson ${lesson} has two columns`);
      } else {
        assert.equal(await practice.isVisible(), false);
        await showReadingWorkspace(page, "practice");
        assert(await practice.isVisible());
        assert.equal(await passage.isVisible(), false);
      }
      assert.equal(await practice.locator("[data-reader-quiz]").count(), 0);
      assert(await practice.locator('textarea').count() > 0, 'Textbook activities load first');
      if ([14, 15, 18].includes(lesson)) {
        const rows = practice.locator('.ch14-truth-list article');
        assert(await rows.count() > 0);
        assert(await rows.evaluateAll(nodes => nodes.every(row => {
          const [left, right] = [...row.querySelectorAll('button')].map(el => el.getBoundingClientRect());
          const help = row.querySelector('.exercise-question-guidance');
          return left.height >= 44 && left.width >= 44 && left.top === right.top &&
            Math.abs(left.width - right.width) < 1 && left.top >= row.querySelector('p').getBoundingClientRect().bottom &&
            (!help || help.getBoundingClientRect().top >= left.bottom);
        })), 'Choice buttons need a full row between question and explanation');
        await rows.first().locator('button').first().click();
        assert.equal(await rows.first().locator('button.selected').count(), 1);
      }
      await chooseReadingActivity(page, 'find');
      for (const theme of ['dark', 'light']) {
        const contrast = await practice.locator('.find-prompt').evaluate((box, theme) => {
          document.documentElement.dataset.theme = theme;
          const luminance = color => color.match(/\d+/g).slice(0, 3).map(value => value / 255)
            .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
            .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], .05);
          const bg = luminance(getComputedStyle(box).backgroundColor);
          return Array.from(box.querySelectorAll(':scope > h3, :scope > p, .exercise-source-page, a'), node => {
            const fg = luminance(getComputedStyle(node).color);
            return Math.max(fg / bg, bg / fg);
          });
        }, theme);
        assert(contrast.length >= 2 && Math.min(...contrast) >= 4.5, 'Find question and source contrast in ' + theme);
      }
      await chooseReadingActivity(page, 'quiz');
      assert.equal(await practice.locator("[data-reader-quiz]").count(), 1);
      assert.equal(await practice.locator("[data-reader-quiz] fieldset legend").count(), 1);
      const questions = await page.evaluate(() => window.JPY5_READING.questions);
      const question = questions[0];
      await practice.locator(`input[name="reader-answer"][value="${question.answer}"]`).check();
      await practice.getByRole("button", { name: "確定答案" }).click();
      assert.match(await practice.locator(".reader-quiz-feedback").innerText(), /答對/);
      await practice.getByRole("button", { name: "查看原文" }).click();
      const preview = page.locator('.reader-preview[open]');
      assert(await preview.isVisible());
      assert(await preview.locator(`[data-preview-paragraph="${question.paragraph}"]`).evaluate(node => {
        const box = node.parentElement.getBoundingClientRect();
        const top = node.getBoundingClientRect().top;
        return top >= box.top && top < box.bottom;
      }));
      assert.equal(await preview.locator('p').count(),await passage.locator("[data-reading-paragraph]").count());
      await page.keyboard.press('Escape');
      assert(await preview.isHidden());
      assert(await practice.locator('[data-reader-jump]').evaluate(el => el === document.activeElement));
      assert.match(await practice.locator(".reader-quiz-feedback").innerText(), /答對/);
      await practice.getByRole("button", { name: "下一題" }).click();
      assert.match(await practice.locator(".reader-quiz-count").innerText(), /第 2 題/);

      // Exercise the remaining questions before submission, including the last paragraph.
      for (const [index, item] of questions.entries()) {
        if (!index) continue;
        const choice = practice.locator('input[name="reader-answer"]').first();
        await choice.check();
        const jump = practice.locator('[data-reader-jump]');
        await jump.scrollIntoViewIfNeeded();
        const position = () => practice.evaluate(node => [window.scrollY, node.scrollTop]);
        const before = await position();
        await jump.click();
        const target = preview.locator(`[data-preview-paragraph="${item.paragraph}"]`);
        assert(await target.evaluate(node => {
          const box = node.parentElement.getBoundingClientRect();
          const top = node.getBoundingClientRect().top;
          return top >= box.top && top < box.bottom;
        }), `Lesson ${lesson} Q${index + 1} opens at the correct paragraph`);
        if (index % 2) await preview.getByRole('button', {name:'關閉原文'}).click();
        else await page.mouse.click(4, 4);
        await preview.waitFor({state:'detached'});
        assert.deepEqual(await position(), before);
        assert(await choice.isChecked());
        if (index + 1 < questions.length) {
          await practice.locator('button[type="submit"]').click();
          await practice.locator('[data-reader-quiz-next]').click();
        }
      }

      const source = await page.evaluate(() => window.JPY5_READING.paragraphs.map(paragraph => paragraph.zh));
      await showReadingWorkspace(page, "original");
      await translationToggle.click();
      assert.deepEqual(await passage.locator(".reader-translation:visible").allTextContents(), source);
      if (width === 1280) assert(await practice.isVisible(), "Inline translation keeps desktop practice visible");
      await translationToggle.click();

      if (lesson <= 15) {
        const first = passage.locator(".unified-reading-paragraph").first();
        await first.locator("[data-peek-notes]").click();
        const notes = first.locator("[data-teacher-paragraph]");
        assert(await notes.first().isVisible());
        assert((await notes.first().innerText()).trim().length > 0);
        await first.locator("[data-peek-notes]").click();
        assert.equal(await notes.first().isVisible(), false);
      }
      const ids = await page.locator("[id]").evaluateAll(nodes => nodes.map(node => node.id));
      assert.equal(new Set(ids).size, ids.length, `Lesson ${lesson} duplicate anchors`);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Lesson ${lesson} overflow at ${width}px`);

      if (width !== 390) continue;
      await page.goto(url + "?mode=translation");
      assert.equal(await translationToggle.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await passage.locator(".reader-translation:visible").allTextContents(), source);
      const key = `jpy5.chapter${lesson}.reading`;
      await page.evaluate((storageKey) => {
        const state = JSON.parse(localStorage.getItem(storageKey) || "{}");
        state.sentinel = "preserve";
        state.mode = "translation";
        state.textbookDrafts = { ...state.textbookDrafts, retained: "草稿" };
        localStorage.setItem(storageKey, JSON.stringify(state));
      }, key);
      await page.goto(url);
      assert.equal(await translationToggle.getAttribute("aria-pressed"), "false", "Fresh visits open the unassisted passage");
      await translationToggle.press("Enter");
      assert.deepEqual(await passage.locator(".reader-translation:visible").allTextContents(), source);
      await translationToggle.press("Enter");
      assert.equal(await passage.locator(".reader-translation:visible").count(), 0);
      await passage.locator("[data-peek-paragraph]").first().press("Space");
      assert.deepEqual(await passage.locator(".reader-translation:visible").allTextContents(), source.slice(0, 1));
      await page.reload();
      assert.equal(await passage.locator(".reader-translation:visible").count(), 0);
      const saved = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)), key);
      assert.equal(saved.sentinel, "preserve");
      assert.equal(saved.textbookDrafts.retained, "草稿");
    }

    if (width === 390) {
      await page.goto(base + "chapter-13-reading.html?mode=teacher");
      assert.equal(await page.locator(".unified-reading-paragraph").count(), 5);
      assert.equal(await page.locator("[data-teacher-paragraph]").count(), 7);
      const annotationCount = await page.evaluate(() =>
        window.JPY5_READING_TEACHER_NOTES.paragraphs.reduce((total, paragraph) => total + (paragraph.annotations?.length || 0), 1)
      );
      assert.equal(annotationCount, 62, "61 paragraph annotations plus the title annotation");
      assert.equal(await page.locator("[data-teacher-note]").count(), annotationCount);
      assert.equal(await page.locator("[data-reading-sentence] [data-teacher-note]").count(), 0);
      const annotations = page.locator("[data-teacher-note]:visible");
      assert.equal(await annotations.count(), annotationCount);
      for (const note of await annotations.all()) {
        await note.click();
        assert(await page.locator(".teacher-note-popup").isVisible());
        assert((await page.locator(".teacher-note-meaning").textContent()).trim());
        await page.keyboard.press("Escape");
        assert.equal(await page.locator(".teacher-note-popup").count(), 0);
      }
      await annotations.first().click();
      await page.mouse.wheel(0, 200);
      await page.waitForFunction(() => !document.querySelector(".teacher-note-popup"));
      await page.goto(base + "chapter-15-reading.html?mode=teacher#teacher-culture");
      assert(await page.locator("#teacher-culture").isVisible());
      await page.goto(base + "chapter-15-reading.html?mode=questions#teacher-main-idea");
      assert(await page.locator("#teacher-main-idea").isVisible());
      await (await openReadingTools(page)).locator("[data-reader-sources]").click();
      assert(await page.locator(".reader-source-dialog[open]").isVisible());
      assert.match(await page.locator(".reader-source-dialog").innerText(), /大家的日語 中級Ⅱ/);
    }
    await context.close();
  }

  assert.deepEqual(errors, []);
  console.log("Focus reader passed Lessons 13–20 on desktop and mobile, one-question practice, inline notes and translation, saved state, annotations, source dialog, and teacher deep links.");
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
