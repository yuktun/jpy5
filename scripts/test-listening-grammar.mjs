import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { chromium } from "playwright";
import { chooseListeningMode } from "./listening-study-test-helpers.mjs";
import { mockSegmentMedia } from "./segment-media-fixture.mjs";

// Set JPY5_OLDER_GRAMMAR_MANIFEST to validate Years 1–4 against Japanese Study.
async function verifyData(lesson, { title, dialogue, items, listeningTargets }, { sentences, sources }) {
  const catalog = new Map();
  const manifest = process.env.JPY5_OLDER_GRAMMAR_MANIFEST;
  const parseRoute = manifest && (await import(pathToFileURL(resolve(dirname(manifest), "../src/course-catalog.mjs")))).parseCourseRoute;
  if (manifest) {
    for (const { grammar } of JSON.parse(await readFile(manifest, "utf8")).lessons) {
      if (!grammar) continue;
      const file = resolve(dirname(manifest), "..", grammar);
      for (const record of JSON.parse(await readFile(file, "utf8"))) catalog.set(record.id, record);
    }
  }
  const used = new Set();
  assert.equal(dialogue.length, [21, 22, 25, 19, 29, 20, 9, 18][lesson - 13]);
  assert.equal((listeningTargets || items).length, [5, 8, 8, 10, 9, 13, 8, 7][lesson - 13]);
  const passage = { title };
  dialogue.forEach(([, before, id, after], index) => {
    const item = id && items.find(item => item.id === id);
    passage[index + 1] = listeningTargets
      ? before.replace(/([①-⑳])＿+/g, (_, number) => listeningTargets[number.codePointAt(0) - 9312].answer)
      : before + (item?.segments?.map(s => s.text).join("") || item?.jp || "") + (after || "");
  });
  assert.deepEqual(Object.keys(sentences).sort(), Object.keys(passage).sort());
  for (const [turn, text] of Object.entries(passage)) {
    const entries = sentences[turn];
    assert(entries?.length, `Missing annotations for ${turn}`);
    for (const { text: phrase, occurrence = 1, key, note } of entries) {
      assert(phrase.trim() && note.trim() && sources[key], `Incomplete entry ${key}`);
      assert(Number.isInteger(occurrence) && occurrence > 0 && text.split(phrase).length > occurrence,
        `Turn ${turn} has no occurrence ${occurrence} of 「${phrase}」`);
      used.add(key);
    }
  }
  assert.deepEqual(used, new Set(Object.keys(sources)));
  for (const [key, { pattern, gloss, explanation, refs }] of Object.entries(sources)) {
    assert(pattern.trim() && gloss.trim() && explanation.trim(), key);
    assert.equal(new Set(refs.map(ref => ref.id)).size, refs.length, `Duplicate references for ${key}`);
    for (const ref of refs) {
      if (ref.schoolYear === 5 && !catalog.has(ref.id)) {
        assert(ref.lesson >= 13 && ref.lesson <= lesson);
        const file = ref.lesson === 13 ? "data" : `ch${ref.lesson}-data`;
        const context = { window: {} };
        vm.runInNewContext(await readFile(`assets/${file}.js`, "utf8"), context);
        context.window.JPY5_DATA.patterns.forEach(({ id, title }, i) => {
          catalog.set(id, { schoolYear: 5, book: "中級 II", lesson: ref.lesson, sourceOrder: i + 1, pattern: title });
        });
      }
      if (ref.schoolYear !== 5) {
        assert([1, 2, 3, 4].includes(ref.schoolYear));
        assert.match(ref.id, new RegExp(`^y${ref.schoolYear}-l0*${ref.lesson}-g[0-9]+$`));
        if (!manifest) continue;
        const books = { "初級 I": "beginner-1", "初級 II": "beginner-2", "中級 I": "intermediate-1" };
        const lesson = `y${ref.schoolYear}-${books[ref.book]}-l${String(ref.lesson).padStart(2, "0")}`;
        assert.deepEqual(parseRoute(`#/lesson/${lesson}/grammar?item=${ref.id}`),
          { view: "lesson", key: lesson, module: "grammar", itemId: ref.id });
      }
      const record = catalog.get(ref.id);
      assert(record, `Unknown reference ${ref.id}`);
      for (const field of ["schoolYear", "book", "lesson", "sourceOrder", "pattern"]) {
        assert.equal(ref[field], record[field], `${key}/${ref.id} ${field}`);
      }
    }
  }
  const links = new Set(Object.values(sources).flatMap(source => source.refs.map(ref => ref.id)));
  console.log(`Lesson ${lesson}: title + ${dialogue.length} turns, ${used.size} annotations, ${links.size} distinct course references.`);
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".webmanifest": "application/manifest+json", ".mp3": "audio/mpeg",
  ".mjs": "text/javascript", ".md": "text/markdown", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (request, response) => {
  const path = resolve("." + new URL(request.url, "http://localhost").pathname);
  const type = types[extname(path)];
  if (!path.startsWith(process.cwd() + sep) || !type) return response.writeHead(404).end();
  try {
    response.setHeader("Content-Type", type);
    response.end(await readFile(path));
  } catch { response.writeHead(404).end(); }
});
const browser = await chromium.launch({ channel: process.env.JPY5_BROWSER_CHANNEL || "msedge" });
try {
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const page = await browser.newPage();
  await page.route("https://**/*", route => route.abort());
  await page.addInitScript(mockSegmentMedia);
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const toggle = page.locator("[data-listening-grammar]");
  const hits = page.locator("[data-grammar-hit]");
  const popup = page.locator("[data-grammar-dialog]");
  const lines = page.locator(".dialogue-row > p");
  const transcript = () => lines.evaluateAll(nodes => nodes.map(node => node.textContent));
  async function openAtCenter(hit) {
    // Complete scrolling before opening the popover (scrolling dismisses it).
    await hit.evaluate(element => {
      element.scrollIntoView({ block: "center", behavior: "instant" });
      return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    await hit.click();
    assert(await popup.isVisible());
  }

  const lessons = process.env.JPY5_LISTENING_LESSONS?.split(",").map(Number) || [13, 14, 16, 17, 18, 19, 20, 15];
  const url = n => `http://127.0.0.1:${server.address().port}/chapter-${n}-textbook.html`;
  const localLinks = new Set();
  async function checkLesson(lesson) {
    await page.goto(url(lesson));
    const [conversation, grammar] = await page.evaluate(() => [JPY5_CONVERSATION, JPY5_LISTENING_GRAMMAR]);
    await verifyData(lesson, conversation, grammar);
    for (const source of Object.values(grammar.sources)) {
      for (const ref of source.refs.filter(ref => ref.schoolYear === 5)) {
        localLinks.add(`chapter-${ref.lesson}-notes.html#ch${ref.lesson}-grammar-${ref.id}`);
      }
    }
    const targets = conversation.listeningTargets || conversation.items;
    const focusCount = await lines.locator(".focus-line").count();
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    assert.equal(await hits.count(), 0);
    const original = await transcript();
    const clips = page.locator(".dialogue-list [data-listen], .dialogue-list [data-listen-target]");
    assert.equal(await clips.count(), targets.length);
    await clips.first().click();
    await toggle.click();
    assert.deepEqual(await transcript(), original, "Grammar changed the dialogue or its ruby");
    const rendered = await page.locator(".stage-heading h2, .dialogue-row > p").evaluateAll(nodes => nodes.map(line =>
      [...line.querySelectorAll("[data-grammar-hit]")].flatMap(hit => hit.dataset.grammarHit.split(" "))));
    assert.equal(rendered.length, conversation.dialogue.length + 1);
    for (const [i, keys] of rendered.entries()) {
      assert.deepEqual(new Set(keys), new Set(grammar.sentences[i || "title"].map(entry => entry.key)), `Turn ${i || "title"}`);
    }
    assert.equal(await page.locator('button [data-grammar-hit], a [data-grammar-hit], [role="button"] [data-grammar-hit]').count(), 0);
    const words = text => text.replace(/[^\p{L}\p{N}]/gu, "");
    for (const target of targets) {
      const { id, segments, jp, answer } = target;
      const selector = answer ? `[data-answer-span="${id}"] [data-grammar-hit]` : `[data-grammar-focus="${id}"]`;
      const annotated = await lines.locator(selector).evaluateAll(nodes =>
        nodes.map(hit => hit.getAttribute("aria-label")).join(""));
      const expected = segments?.filter(s => s.type === "answer").map(s => s.text).join("") || answer || jp;
      assert.equal(words(annotated), words(expected), `Lesson ${lesson} target ${id}`);
    }
    if (lesson === 14) assert.equal(await lines.locator(".focus-fixed").count(), 1);
    if (lesson === 15) {
      await openAtCenter(lines.nth(12).locator('[data-grammar-hit][aria-label*="といえば"]').first());
      assert.equal(await popup.locator('[data-grammar-reference="toieba"]').first().getAttribute("href"),
        "chapter-15-notes.html#ch15-grammar-toieba");
      assert(await popup.locator("[data-grammar-focus-detail]").isHidden());
      await popup.locator("[data-grammar-close]").click();
    }
    const focus = page.locator(focusCount ? '[data-grammar-focus="2"]' : '[data-answer-span="2"] [data-grammar-hit]').first();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(w => {
        document.documentElement.dataset.studySize = "large";
        document.documentElement.dataset.theme = w === 320 || w === 768 ? "dark" : "light";
      }, width);
      // Each overlapping region can open multiple analyses. Expand the review
      // links too, since these can be substantially longer than the heading.
      const problems = await hits.evaluateAll(nodes => {
        const errors = [];
        const dialog = document.querySelector("[data-grammar-dialog]");
        const body = dialog.querySelector("[data-grammar-content]");
        const dock = document.querySelector(".listening-audio-dock");
        for (const hit of nodes) {
          hit.scrollIntoView({ block: "center", behavior: "instant" });
          hit.click();
          const key = hit.dataset.grammarHit;
          const shown = Array.from(dialog.querySelectorAll("[data-grammar-analysis]"), node => node.dataset.grammarAnalysis);
          if (!dialog.open || shown.join(" ") !== key) errors.push(`Wrong popup for ${key}`);
          if (innerWidth === 390) {
            for (const section of dialog.querySelectorAll("[data-grammar-analysis]")) {
              const id = section.dataset.grammarAnalysis;
              const refs = window.JPY5_LISTENING_GRAMMAR.sources[id].refs;
              const links = section.querySelectorAll("[data-grammar-reference]");
              if (links.length !== refs.length) errors.push(`Missing review link for ${id}`);
              refs.forEach((ref, i) => {
                const book = { "初級 I": "beginner-1", "初級 II": "beginner-2", "中級 I": "intermediate-1" }[ref.book];
                const lesson = `y${ref.schoolYear}-${book}-l${String(ref.lesson).padStart(2, "0")}`;
                const href = ref.schoolYear === 5
                  ? `chapter-${ref.lesson}-notes.html#ch${ref.lesson}-grammar-${ref.id}`
                  : `https://yuktun.github.io/japanese-study/#/lesson/${lesson}/grammar?item=${ref.id}`;
                if (links[i]?.getAttribute("href") !== href || links[i]?.dataset.grammarReferencePattern !== ref.pattern) {
                  errors.push(`Incorrect review link for ${id} / ${ref.id}`);
                }
              });
            }
          }
          if (Boolean(hit.dataset.grammarFocus) !== Boolean(dialog.querySelector("[data-grammar-focus-detail]:not([hidden])"))) {
            errors.push(`Wrong textbook detail control for ${key}`);
          }
          dialog.querySelectorAll("details").forEach(detail => { detail.open = true; });
          const box = dialog.getBoundingClientRect();
          if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > dock.getBoundingClientRect().top ||
            body.scrollWidth > body.clientWidth + 1) errors.push(`Popup overflow for ${key}`);
          dialog.querySelector("[data-grammar-close]").click();
        }
        return errors;
      });
      assert.deepEqual(problems, [], `Grammar popups at ${width}px`);
      await openAtCenter(focus);
      const box = await popup.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0);
      assert(box.y + box.height <= (await page.locator(".listening-audio-dock").boundingBox()).y);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow at ${width}px`);
      await page.keyboard.press("Escape");
      assert(await popup.isHidden() && await focus.evaluate(hit => hit === document.activeElement));
    }
    assert(await page.locator("#lesson-audio").evaluate(audio => !audio.paused && audio.dataset.playCount === "1"));
    if (focusCount) {
      await focus.press("Enter");
      await popup.locator("[data-grammar-focus-detail]").click();
      assert(await popup.isHidden() && await page.locator("#focus-detail-dialog").isVisible());
      assert.equal(await page.locator("[data-dialog-listen]").getAttribute("data-dialog-listen"), "2");
      await page.locator("[data-dialog-close]").first().click();

      await page.locator("#toggle-focus").click();
      assert.equal(await lines.locator(".focus-line:disabled").count(), focusCount);
      assert.equal(await lines.filter({ has: page.locator(".focus-line") }).locator("[data-grammar-hit]").count(), 0);
      assert.equal(await page.locator("[data-grammar-focus]").count(), 0);
      const masked = await lines.evaluateAll(nodes => nodes.map(node => {
        const copy = node.cloneNode(true);
        copy.querySelectorAll("rt, rp").forEach(rt => rt.remove());
        return copy.textContent;
      }));
      for (const [i, [, , id]] of conversation.dialogue.entries()) {
        if (!id) continue;
        const target = conversation.items.find(item => item.id === id);
        for (const { text } of target.segments?.filter(s => s.type === "answer") || [{ text: target.jp }]) {
          assert(!masked[i].includes(text), `Revealed answer ${id}`);
        }
      }
      assert(await hits.count() > 0);
      await page.locator("#toggle-focus").click();
      assert(await focus.isVisible());
    } else {
      for (const { id, start } of targets) {
        await page.locator(`.dialogue-list [data-listen-target="${id}"]`).click();
        assert.equal(await page.locator("#lesson-audio").evaluate(audio => audio.currentTime), start);
      }
    }
    if (lesson === 13) {
      await page.locator("[data-shadow-start]").click();
      await page.locator("[data-shadow-hide]").click();
      assert.equal(await page.locator(".shadowing-line").innerText(), "文字已隱藏");
      assert.equal(await lines.first().locator("[data-grammar-hit]").count(), 0);
      await page.locator("[data-shadow-hide]").click();
      assert(await lines.first().locator("[data-grammar-hit]").count());
      await page.locator("[data-shadow-close]").click();
    }
    await page.locator("[data-listening-translation]").click();
    if (lesson === 14 || lesson === 15) await page.getByRole("button", { name: "顯示老師筆記" }).first().click();
    await page.locator("#furigana-toggle").click();
    assert.equal(await lines.locator("ruby").count(), 0);
    assert(await focus.isVisible());
    assert.equal(await page.locator(".listening-line-translation:visible").count(), conversation.translation.filter(t => t[1]).length);
    if (lesson === 14 || lesson === 15) assert(await page.getByText("會話總覽", { exact: true }).isVisible());
    await page.locator("#furigana-toggle").click();
    await toggle.click();
    assert.deepEqual(await transcript(), original);
    assert.equal(await hits.count(), 0);
    assert.equal(await page.locator(".focus-line:enabled").count(), focusCount);
    await toggle.click();
    await chooseListeningMode(page, lesson === 15 ? "cloze" : "activities");
    assert(await toggle.isHidden() && await popup.isHidden());
    assert.equal(await hits.count(), 0);
    await chooseListeningMode(page, "dialogue");
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
  }

  for (const lesson of lessons) await checkLesson(lesson);
  if (process.env.JPY5_LISTENING_LESSONS) {
    console.log("Selected lessons passed, skipping shared offline download.");
  } else {
    await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector(".pwa-status")?.dataset.state === "online");
    await page.locator(".book-study-header .site-utilities > summary").click();
    await page.locator(".pwa-status").click();
    await page.locator("[data-offline-download]").click();
    await page.waitForFunction(() => ["ready", "error"].includes(document.querySelector(".pwa-status")?.dataset.state), null, { timeout: 90000 });
    assert.equal(await page.locator(".pwa-status").getAttribute("data-state"), "ready");
    await page.context().setOffline(true);
    for (const lesson of lessons) {
      await page.goto(url(lesson));
      assert.equal(await page.evaluate(() => navigator.onLine), false);
      await toggle.click();
      await openAtCenter(lines.first().locator("[data-grammar-hit]").first());
      await popup.locator("[data-grammar-close]").click();
    }
    await openAtCenter(lines.nth(12).locator('[data-grammar-hit][aria-label*="といえば"]').first());
    assert.match(await popup.innerText(), /說起太鼓/);
    const notes = await popup.locator('[data-grammar-reference="toieba"]').first().getAttribute("href");
    await page.goto(new URL(notes, page.url()).href);
    await page.locator("#ch15-grammar-toieba").waitFor();
    for (const href of localLinks) {
      const destination = new URL(href, page.url());
      await page.goto(destination.href);
      await page.locator(destination.hash).waitFor();
    }
    console.log(`Verified ${localLinks.size} distinct Year 5 listening review destinations offline.`);
    assert.deepEqual(errors, []);
    console.log("Listening grammar across lessons 13–20 passed for toggles, desktop/mobile popups, media, focus details, hidden answers and offline notes.");
  }
} finally {
  await browser.close();
  server.close();
}
