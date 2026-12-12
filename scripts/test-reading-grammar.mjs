import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { chromium } from "playwright";
import { openReadingDisplay, openReadingTools } from "./reading-reader-test-helpers.mjs";
import { mockSegmentMedia } from "./segment-media-fixture.mjs";

// Set JPY5_OLDER_GRAMMAR_MANIFEST to additionally verify against the Years 1–4 checkout.
// Set JPY5_READING_GRAMMAR_CAPTURE=1 to write screenshots under tmp/reading-grammar-15/.
const grammarFile = "assets/ch15-reading-grammar-data.js";
const sandbox = { window: {}, self: {} };
for (const file of [grammarFile, "assets/ch15-reading-data.js", "assets/reading-sentence-audio-15-data.js", "assets/ch15-data.js", "assets/offline-assets.js"]) {
  vm.runInNewContext(await readFile(file, "utf8"), sandbox, { filename: file });
}
const { JPY5_READING_GRAMMAR: { sources, sentences }, JPY5_READING: reading,
  JPY5_READING_SENTENCE_AUDIO: { sentences: timing }, JPY5_DATA: { patterns } } = sandbox.window;
assert.equal(reading.paragraphs.length, 6);
assert.equal(timing.length, 16);
assert(sandbox.self.JPY5_OFFLINE_MANIFEST.assets.includes(grammarFile), "The grammar data must be precached");
const passage = { title: reading.title, ...Object.fromEntries(timing.map(clip => [clip.id, clip.text])) };
assert.deepEqual(Object.keys(sentences).sort(), Object.keys(passage).sort());
const books = { "初級 I": "beginner-1", "初級 II": "beginner-2", "中級 I": "intermediate-1" };
const olderSite = "https://yuktun.github.io/japanese-study/";
const lessonKey = ref => `y${ref.schoolYear}-${books[ref.book]}-l${String(ref.lesson).padStart(2, "0")}`;
const expectedRoute = ref => ref.schoolYear === 5
  ? `chapter-${ref.lesson}-notes.html#ch${ref.lesson}-grammar-${ref.id}`
  : `${olderSite}#/lesson/${lessonKey(ref)}/grammar?item=${ref.id}`;
const normalized = value => value.replace(/\s+/g, "").trim();
const requiredText = (value, label) => assert(typeof value === "string" && value.trim(), label);

const olderManifestPath = process.env.JPY5_OLDER_GRAMMAR_MANIFEST;
const olderRoot = olderManifestPath && resolve(dirname(olderManifestPath), "..");
let older;
if (olderManifestPath) {
  older = new Map();
  const manifest = JSON.parse(await readFile(olderManifestPath, "utf8"));
  for (const lesson of manifest.lessons.filter(lesson => lesson.grammar)) {
    const items = JSON.parse(await readFile(resolve(olderRoot, lesson.grammar), "utf8"));
    for (const item of items) older.set(item.id, item);
  }
}
const parseCourseRoute = olderRoot && (await import(pathToFileURL(resolve(olderRoot, "src/course-catalog.mjs")))).parseCourseRoute;

const used = new Set();
const expected = {};
const annotationsBySentence = {};
let repeatedText = 0;
let overlaps = 0;
let annotationCount = 0;
for (const [id, text] of Object.entries(passage)) {
  assert(sentences[id].length, `${id} must contain annotations`);
  const positions = Array.from({ length: text.length }, () => new Set());
  const intervals = new Set();
  annotationsBySentence[id] = [];
  for (const item of sentences[id]) {
    const occurrence = item.occurrence ?? 1;
    assert(Number.isInteger(occurrence) && occurrence > 0, `${id}: invalid occurrence`);
    assert(Object.hasOwn(sources, item.key), `${id}: unknown grammar key ${item.key}`);
    requiredText(item.text, `${id}: passage excerpt`);
    requiredText(item.note, `${id}/${item.key}: contextual note`);
    let start = -1;
    for (let index = 0; index < occurrence; index++) {
      start = text.indexOf(item.text, index ? start + item.text.length : 0);
      assert.notEqual(start, -1, `${id}: could not find occurrence ${occurrence} of 「${item.text}」`);
    }
    if (occurrence > 1) repeatedText++;
    const end = start + item.text.length;
    const interval = `${start}:${end}:${item.key}`;
    assert(!intervals.has(interval), `${id}: duplicate instance of ${item.key}`);
    intervals.add(interval);
    annotationsBySentence[id].push({ ...item, start, end });
    used.add(item.key);
    for (let index = start; index < end; index++) {
      assert(!positions[index].has(item.key), `${id}: overlapping instances of ${item.key} at offset ${index}`);
      positions[index].add(item.key);
    }
    annotationCount++;
  }
  expected[id] = positions.map(keys => [...keys].sort());
  overlaps += positions.filter(keys => keys.size > 1).length;
}
assert(overlaps > 0, "Passage must exercise overlapping annotations");
assert.deepEqual([...used].sort(), Object.keys(sources).sort(), "Every source must be used");
let olderRefs = 0;
let localRefs = 0;
let supplements = 0;
for (const [key, source] of Object.entries(sources)) {
  requiredText(source.pattern, `${key}: grammar pattern`);
  requiredText(source.explanation, `${key}: explanation`);
  assert(Array.isArray(source.refs), `${key}: references must be an array`);
  if (!source.refs.some(ref => !ref.related)) supplements++;
  if (source.refs.some(ref => !ref.related)) assert(!source.refs[0].related, `${key}: lead with the matching reference`);
  assert.equal(new Set(source.refs.map(ref => ref.id)).size, source.refs.length, `${key}: duplicate reference`);
  for (const ref of source.refs) {
    requiredText(ref.id, `${key}: reference ID`);
    requiredText(ref.pattern, `${key}: exact source pattern`);
    assert(Number.isInteger(ref.schoolYear) && ref.schoolYear >= 1 && ref.schoolYear <= 5);
    assert(Number.isInteger(ref.lesson) && ref.lesson > 0);
    assert(Number.isInteger(ref.sourceOrder) && ref.sourceOrder > 0);
    if (ref.schoolYear === 5) {
      assert.equal(ref.lesson, 15);
      assert.equal(normalized(ref.book.normalize("NFKC")), "中級II");
      const index = patterns.findIndex(pattern => pattern.id === ref.id);
      assert.notEqual(index, -1, `${key}: unknown Year 5 grammar ID`);
      assert.equal(ref.sourceOrder, index + 1, `${key}: Year 5 source order`);
      assert.equal(ref.pattern, patterns[index].title, `${key}: Year 5 exact source pattern`);
      localRefs++;
    } else {
      assert(Object.hasOwn(books, ref.book), `${key}: unknown Years 1–4 book`);
      assert.match(ref.id, new RegExp(`^y${ref.schoolYear}-l0*${ref.lesson}-g\\d+$`));
      if (older) {
        const item = older.get(ref.id);
        assert(item, `${key}: ${ref.id} is missing from the Years 1–4 data`);
        for (const field of ["schoolYear", "book", "lesson", "sourceOrder", "pattern"]) {
          assert.equal(ref[field], item[field], `${key}/${ref.id}: verified ${field}`);
        }
        assert.deepEqual(parseCourseRoute(new URL(expectedRoute(ref)).hash), {
          view: "lesson", key: lessonKey(ref), module: "grammar", itemId: ref.id
        });
      }
      olderRefs++;
    }
  }
}
assert(olderRefs > 0 && localRefs > 0 && supplements > 0);
console.log(`PASS grammar data: 6 paragraphs, 16 sentences and title, ${annotationCount} annotations, ${used.size} patterns, ${repeatedText} repeated-text occurrences, ${overlaps} overlapping text positions, ${localRefs} Year 5 and ${olderRefs} Years 1–4 references${older ? " (checked against the local Years 1–4 manifest)" : " (route structure checked)"}`);

const root = process.cwd();
const types = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json", ".md": "text/markdown",
  ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".woff2": "font/woff2"
};
let disconnected = false;
const server = createServer(async (request, response) => {
  if (disconnected) { request.socket.destroy(); return; }
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const site = pathname.startsWith("/jpy5/") ? root : pathname.startsWith("/japanese-study/") ? olderRoot : null;
  const relative = pathname.replace(/^\/(jpy5|japanese-study)\//, "") || "index.html";
  if (!site || relative.startsWith(".") || relative.includes("/.") || relative.includes("\\")) return response.writeHead(404).end();
  const path = resolve(site, relative);
  const contentType = types[extname(path)];
  if (!path.startsWith(site + sep) || !contentType) return response.writeHead(404).end();
  try {
    const body = await readFile(path);
    const headers = { "Content-Type": contentType, "Cache-Control": "no-store" };
    if (contentType === "audio/mpeg") {
      headers["Accept-Ranges"] = "bytes";
      const range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
        headers["Content-Range"] = `bytes ${start}-${end}/${body.length}`;
        return response.writeHead(206, headers).end(body.subarray(start, end + 1));
      }
    }
    response.writeHead(200, headers).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/jpy5/`;
const pageUrl = `${base}chapter-15-reading.html`;
const olderBase = new URL("../japanese-study/", base).href;
const errors = [];
let browser;

const ui = page => ({
  grammar: page.locator("[data-reader-grammar]"), sentences: page.locator("[data-reader-sentences]"),
  hits: page.locator("[data-grammar-hit]"), dialog: page.locator("dialog[data-grammar-dialog]"),
  loop: page.locator("[data-dock-loop]"), clip: page.locator("audio[data-reading-paragraph-audio]"),
  full: page.locator(".reading-audio-workspace audio[controls]"), first: page.locator('[data-reading-sentence="1-1"]')
});
const rootSelector = '[data-reading-sentence], .reader-article-heading h1';
function passageSnapshot(page) {
  return page.locator(rootSelector).evaluateAll(nodes => Object.fromEntries(nodes.map(node => {
    const copy = node.cloneNode(true);
    const readings = [...node.querySelectorAll("rt")].map(rt => ({
      base: rt.parentNode.textContent.replace(rt.textContent, ""), reading: rt.textContent
    }));
    copy.querySelectorAll("rt, rp").forEach(mark => mark.remove());
    return [node.dataset.readingSentence || "title", { text: copy.textContent, readings }];
  })));
}

async function positionsIn(page) {
  return page.locator(rootSelector).evaluateAll(nodes => Object.fromEntries(nodes.map(node => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const positions = [];
    while (walker.nextNode()) {
      const leaf = walker.currentNode;
      if (leaf.parentElement.closest("rt, rp")) continue;
      const hit = leaf.parentElement.closest("[data-grammar-hit]");
      const keys = hit ? hit.dataset.grammarHit.trim().split(/\s+/).sort() : [];
      for (let index = 0; index < leaf.length; index++) positions.push(keys);
    }
    return [node.dataset.readingSentence || "title", positions];
  })));
}

async function mode(page, active, sentenceEnabled) {
  const { grammar, sentences, hits } = ui(page);
  assert.equal(await grammar.getAttribute("aria-pressed"), String(active));
  assert.equal(await sentences.getAttribute("aria-pressed"), String(sentenceEnabled));
  assert.equal(await page.locator('[data-reading-sentence][role="button"]').count(), sentenceEnabled ? 16 : 0);
  assert.equal(await page.locator('[data-grammar-hit]:visible').count(), active ? await hits.count() : 0);
  if (active) {
    assert(await hits.count() > 0);
    assert(await hits.evaluateAll(elements => elements.every(element => /[\p{L}\p{N}]/u.test(element.getAttribute("aria-label") || ""))), "Links need meaningful text at every tap target");
    assert.equal(await page.locator("[data-grammar-hit] [data-grammar-hit]").count(), 0);
    assert.equal(await page.locator('button [data-grammar-hit], [role="button"] [data-grammar-hit], a [data-grammar-hit]').count(), 0);
  }
}

function label(locator) {
  return locator.evaluate(element => {
    const copy = element.cloneNode(true);
    copy.querySelectorAll("rt, rp").forEach(reading => reading.remove());
    return copy.textContent;
  });
}

async function clickRegion(page, hit) {
  await hit.scrollIntoViewIfNeeded();
  const point = await hit.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest("rt, rp")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        for (const ratio of [0.5, 0.25, 0.75]) {
          const x = rect.left + rect.width * ratio;
          const y = rect.top + rect.height / 2;
          if (document.elementFromPoint(x, y)?.closest("[data-grammar-hit]") === element) return { x, y };
        }
      }
    }
    return null;
  });
  assert(point, `Cannot reach clickable fragment 「${await label(hit)}」`);
  await page.mouse.click(point.x, point.y);
}

async function checkPopup(page, hit, checked) {
  const { dialog, clip } = ui(page);
  const { id, start } = await hit.evaluate(element => {
    const scope = element.closest("[data-reading-sentence], h1");
    const prefix = document.createRange();
    prefix.setStart(scope, 0);
    prefix.setEndBefore(element);
    const copy = prefix.cloneContents();
    copy.querySelectorAll("rt, rp").forEach(reading => reading.remove());
    return { id: scope.dataset.readingSentence || "title", start: copy.textContent.length };
  });
  const hitText = await label(hit);
  const annotations = annotationsBySentence[id].filter(item => item.start <= start && item.end >= start + hitText.length);
  assert(annotations.length, `${id}: clickable fragment 「${hitText}」`);
  const counters = await clip.evaluate(audio => audio.dataset.playCount);
  await clickRegion(page, hit);
  await dialog.locator("[data-grammar-close]").waitFor();
  assert(await dialog.evaluate(element => element.matches(":modal")));
  const analyses = await dialog.locator("[data-grammar-analysis]").all();
  assert.equal(analyses.length, annotations.length, `${id}: analyses of 「${hitText}」`);
  for (const [index, analysis] of analyses.entries()) {
    const { key, note } = annotations[index];
    const source = sources[key];
    assert.equal(await analysis.getAttribute("data-grammar-analysis"), key, `${id}: key for 「${hitText}」`);
    const content = normalized(await analysis.textContent());
    assert(content.includes(normalized(source.pattern)), `${key}: popup pattern`);
    assert(content.includes(normalized(note)), `${id}/${key}: passage-specific note`);
    assert(content.includes(normalized(source.explanation)), `${key}: popup usage`);
    if (!source.refs.some(ref => !ref.related)) assert(content.includes("本文補充"), `${key}: supplemental label`);
    const related = analysis.locator("details");
    if (source.refs.some(ref => ref.related)) {
      assert.equal(await related.getAttribute("open"), null, `${key}: related sources start collapsed`);
      await related.locator("summary").click();
    }
    for (const ref of source.refs) {
      const link = analysis.locator(`[data-grammar-reference="${ref.id}"]`);
      assert.equal(await link.getAttribute("href"), expectedRoute(ref), `${key}/${ref.id}: exact grammar link`);
      const linkText = normalized(await link.textContent());
      assert.equal(await link.getAttribute("data-grammar-reference-pattern"), ref.pattern, `${key}/${ref.id}: exact linked source pattern`);
      const comparablePattern = value => normalized(value).replace(/〜/g, "～");
      assert(linkText.includes(normalized(ref.pattern)) || comparablePattern(source.pattern) === comparablePattern(ref.pattern), `${key}/${ref.id}: visible source pattern`);
      assert.match(linkText, new RegExp(`第${ref.schoolYear}學年.*第${ref.lesson}課`));
      assert(linkText.includes(normalized(ref.book)), `${key}/${ref.id}: exact linked book`);
      const circled = ref.sourceOrder <= 20 ? String.fromCodePoint(0x245f + ref.sourceOrder) : "";
      assert((circled && linkText.includes(`文法${circled}`)) || new RegExp(`文法${ref.sourceOrder}(?:[^0-9]|$)`).test(linkText), `${key}/${ref.id}: visible source order ${ref.sourceOrder}`);
      assert(await link.isVisible(), `${key}: reference can be read`);
      if (!ref.related) assert.equal(await link.locator("xpath=ancestor::details").count(), 0, `${key}: primary source visible without expanding`);
      checked.add(ref.id);
    }
  }
  assert.equal(await clip.evaluate(audio => audio.dataset.playCount), counters, "A grammar click cannot start an audio clip");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert(await hit.evaluate(element => document.activeElement === element), "Closing should return focus to the annotation");
}

async function fits(page, dialog) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Reading page overflows horizontally");
  if (!await dialog.isVisible()) return;
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  assert(box.x >= -1 && box.x + box.width <= viewport.width + 1, "Dialog extends past the viewport sides");
  assert(box.y >= -1 && box.y + box.height <= viewport.height + 1, "Dialog extends past the viewport height");
  assert(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), "Dialog content overflows horizontally");
}

function setup(context) {
  context.on("page", page => page.on("pageerror", error => errors.push(error.stack || error.message)));
  return context.route("https://**/*", route => route.abort());
}

function rashii(page) {
  return ui(page).hits.filter({ hasText: /^らしい$/ }).first();
}

async function captures() {
  const out = resolve("tmp/reading-grammar-15");
  await mkdir(out, { recursive: true });
  for (const [width, height, name] of [[1400, 900, "desktop"], [390, 844, "mobile"]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2,
      serviceWorkers: "block", colorScheme: "light", hasTouch: width === 390 });
    try {
      await setup(context);
      const page = await context.newPage();
      const { grammar, dialog } = ui(page);
      await page.goto(pageUrl);
      await page.evaluate(() => document.fonts.ready);
      const screenshot = state => page.screenshot({ path: resolve(out, `${name}-${state}.png`), animations: "disabled" });
      await grammar.waitFor();
      await (await openReadingTools(page)).locator("[data-theme-select]").selectOption("light");
      await page.locator("[data-reader-tools]").click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      await screenshot("default");
      await grammar.click();
      await screenshot("grammar");
      // Keep the chosen term in the upper third so the sheet leaves the context visible.
      await rashii(page).evaluate((hit, position) => window.scrollBy(0, hit.getBoundingClientRect().top - innerHeight * position), width === 390 ? 0.32 : 0.22);
      await rashii(page).click();
      await dialog.locator("[data-grammar-close]").waitFor();
      await screenshot("rashii");
      if (width === 390) {
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await (await openReadingTools(page)).locator("[data-theme-select]").selectOption("dark");
        await page.locator("[data-reader-tools]").click();
        await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
        await rashii(page).evaluate(hit => window.scrollBy(0, hit.getBoundingClientRect().top - innerHeight * 0.32));
        await rashii(page).click();
        await screenshot("dark-rashii");
      }
    } finally {
      await context.close();
    }
  }
  console.log(`Captured desktop and mobile default reader, annotated reader, らしい popup and mobile dark theme in ${out}`);
}

async function interactions() {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" });
  try {
    await setup(context);
    await context.addInitScript(mockSegmentMedia);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(pageUrl);
    const { grammar, sentences, hits, dialog, loop, clip, full, first } = ui(page);
    await grammar.waitFor();
    assert.equal(await grammar.innerText(), "文法註釋");
    assert.equal(await grammar.evaluate(element => element.previousElementSibling.hasAttribute("data-reader-sentences")), true);
    await mode(page, false, true);
    const original = await passageSnapshot(page);
    for (const [id, text] of Object.entries(passage)) assert.equal(original[id].text, text, `${id}: original text`);

    await loop.click();
    await first.press("Enter");
    assert.equal(await loop.getAttribute("aria-pressed"), "true");
    assert.equal(await clip.evaluate(audio => audio.paused), false);
    await grammar.press("Enter");
    await mode(page, true, false);
    assert.equal(await loop.getAttribute("aria-pressed"), "false");
    assert(await loop.isDisabled());
    assert.equal(await clip.evaluate(audio => audio.paused), true);
    assert.deepEqual(await passageSnapshot(page), original, "Grammar mode preserves the original text and ruby");
    assert.deepEqual(await positionsIn(page), expected, "Every annotated character and overlap remains clickable");

    await grammar.press("Space");
    await mode(page, false, true);
    assert.deepEqual(await passageSnapshot(page), original);
    assert.equal(await loop.getAttribute("aria-pressed"), "false", "The old loop should not restart");
    for (const prior of [false, true]) {
      if ((await sentences.getAttribute("aria-pressed") === "true") !== prior) await sentences.click();
      for (let attempt = 0; attempt < 2; attempt++) {
        await grammar.click();
        await mode(page, true, false);
        await grammar.click();
        await mode(page, false, prior);
      }
    }
    await grammar.click();
    await sentences.click();
    await mode(page, false, true);

    const paragraph = page.locator('[data-reading-play="1"]');
    await paragraph.click();
    assert.equal(await clip.evaluate(audio => audio.paused), false);
    await grammar.click();
    assert.equal(await paragraph.getAttribute("aria-pressed"), "true");
    assert.equal(await clip.evaluate(audio => audio.paused), false, "Grammar mode must preserve paragraph playback");
    await rashii(page).click();
    assert.equal(await clip.evaluate(audio => audio.paused), false, "Grammar popup must preserve paragraph playback");
    await dialog.locator("[data-grammar-close]").click();
    await dialog.waitFor({ state: "hidden" });
    await paragraph.click();
    await grammar.click();
    await page.locator("[data-dock-full]").click();
    assert.equal(await full.evaluate(audio => audio.paused), false);
    await grammar.click();
    assert.equal(await full.evaluate(audio => audio.paused), false, "Grammar mode must preserve full-track playback");
    await page.locator("[data-dock-play]").click();

    // Both activation keys, focus restoration and close-by-backdrop follow dialog semantics.
    for (const key of ["Enter", "Space"]) {
      await rashii(page).press(key);
      await dialog.locator("[data-grammar-close]").waitFor();
      assert(await dialog.evaluate(element => element.contains(document.activeElement)));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert(await rashii(page).evaluate(element => document.activeElement === element));
    }
    await rashii(page).click();
    const rashiiLink = await dialog.locator('[data-grammar-reference="y4-l11-g005"]').getAttribute("href");
    await page.mouse.click(2, 2);
    await dialog.waitFor({ state: "hidden" });

    const checked = new Set();
    const regions = await hits.all();
    for (const hit of regions) await checkPopup(page, hit, checked);
    assert.equal(checked.size, new Set(Object.values(sources).flatMap(source => source.refs.map(ref => ref.id))).size);

    // Plain punctuation is not interactive and existing display aids work while grammar is enabled.
    const clipCount = await clip.evaluate(audio => audio.dataset.playCount);
    const punctuation = await first.evaluate(sentence => {
      const walker = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT);
      let text;
      while (walker.nextNode()) {
        const candidate = walker.currentNode;
        if (!candidate.parentElement.closest("[data-grammar-hit], rt, rp") && candidate.data.includes("。")) text = candidate;
      }
      if (!text) throw new Error("Missing plain punctuation");
      sentence.scrollIntoView({ block: "center" });
      const range = document.createRange();
      const start = text.data.indexOf("。");
      range.setStart(text, start);
      range.setEnd(text, start + 1);
      const { left, top, width, height } = range.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    });
    await page.mouse.click(punctuation.x, punctuation.y);
    assert(await dialog.isHidden());
    assert.equal(await clip.evaluate(audio => audio.dataset.playCount), clipCount);
    await page.locator('[data-peek-notes="1"]').click();
    assert(await page.locator('#reader-teacher-1').isVisible());
    await page.locator('[data-peek-notes="1"]').click();
    await page.locator('[data-peek-paragraph="1"]').click();
    assert.equal(await page.locator('#reader-translation-1').innerText(), reading.paragraphs[0].zh);
    await page.locator('[data-peek-paragraph="1"]').click();
    await page.locator('[data-reader-translation]').click();
    assert.deepEqual(await page.locator('.reader-translation:visible').allTextContents(), Array.from(reading.paragraphs, item => item.zh));
    await page.locator('[data-reader-translation]').click();
    await page.locator('#furigana-toggle').click();
    assert.equal(await page.locator('.translation-original rt:visible').count(), 0);
    await page.locator('#furigana-toggle').click();
    assert.deepEqual(await passageSnapshot(page), original);

    const fullSize = (await openReadingDisplay(page)).locator("#font-up");
    while (await fullSize.isEnabled()) await fullSize.click();
    await page.locator("[data-reader-display]").click();
    for (const [width, height] of [[1400, 900], [810, 1080], [390, 844], [320, 700]]) {
      await page.setViewportSize({ width, height });
      await fits(page, dialog);
      await rashii(page).click();
      await fits(page, dialog);
      await dialog.locator("[data-grammar-close]").click();
      await dialog.waitFor({ state: "hidden" });
    }
    await (await openReadingTools(page)).locator("[data-theme-select]").selectOption("dark");
    await page.locator("[data-reader-tools]").click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    const overlap = hits.filter({ hasNotText: /^\p{P}+$/u }).and(page.locator('[data-grammar-hit*=" "]')).first();
    await overlap.click();
    await fits(page, dialog);
    assert(await dialog.locator("[data-grammar-analysis]").count() > 1);
    const body = dialog.locator("[data-grammar-content]");
    await body.evaluate(element => element.scrollTop = element.scrollHeight);
    assert(await body.evaluate(element => element.scrollTop > 0), "Long overlapping help remains scrollable on a small phone");
    await page.keyboard.press("Escape");

    await page.reload();
    await mode(page, false, true);
    for (const lesson of [13, 14, 16, 17, 18, 19, 20]) {
      await page.goto(`${base}chapter-${lesson}-reading.html`);
      assert.equal(await grammar.count(), 0);
      assert.equal(await hits.count(), 0);
      assert.equal(await dialog.count(), 0);
      assert.equal(await sentences.getAttribute("aria-pressed"), "true");
    }
    for (const id of new Set(Object.values(sources).flatMap(source => source.refs.filter(ref => ref.schoolYear === 5).map(ref => ref.id)))) {
      await page.goto(`${base}chapter-15-notes.html#ch15-grammar-${id}`);
      await page.locator(`#ch15-grammar-${id}`).waitFor({ state: "visible" });
    }
    if (olderRoot) {
      const url = new URL(rashiiLink);
      await page.goto(olderBase + url.hash);
      const source = page.locator("#source-y4-l11-g005");
      await source.waitFor();
      const title = await source.getByRole("heading").first().innerText();
      assert(normalized(title).includes(normalized(older.get("y4-l11-g005").pattern)));
      await page.waitForFunction(() => {
        const box = document.querySelector("#source-y4-l11-g005").getBoundingClientRect();
        return box.bottom > 0 && box.top < innerHeight;
      });
    }
    console.log(`PASS ${regions.length} clickable grammar regions, keyboard and modal controls, audio exclusivity, original aids, four widths and dark theme, seven other lessons, exact Year 5 anchors${olderRoot ? " and the local Years 1–4 らしい destination" : ""}`);
  } finally {
    await context.close();
  }
}

async function offline() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await setup(context);
    const page = await context.newPage();
    await page.goto(pageUrl);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await openReadingTools(page);
    await page.locator(".pwa-status").click();
    await page.locator("[data-offline-download]").click();
    await page.waitForFunction(() => ["ready", "error"].includes(document.querySelector(".pwa-status")?.dataset.state), null, { timeout: 90000 });
    const status = page.locator(".pwa-status");
    assert.equal(await status.getAttribute("data-state"), "ready", await status.innerText());
    assert(await page.evaluate(asset => caches.match(new URL(asset, location.href)).then(Boolean), grammarFile));

    await context.setOffline(true);
    disconnected = true;
    await page.reload();
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await mode(page, false, true);
    const { grammar, dialog } = ui(page);
    await grammar.tap();
    await mode(page, true, false);
    await rashii(page).tap();
    await dialog.locator("[data-grammar-close]").waitFor();
    assert(await dialog.locator('[data-grammar-reference="y4-l11-g005"]').isVisible());
    await fits(page, dialog);
    console.log("PASS grammar data and popup in Edge after the real offline download, with browser networking disabled and origin connections cut");
  } finally {
    disconnected = false;
    await context.close();
  }
}

try {
  browser = await chromium.launch({ headless: true, channel: process.env.JPY5_BROWSER_CHANNEL || "msedge" });
  if (process.env.JPY5_READING_GRAMMAR_CAPTURE === "1") await captures();
  await interactions();
  await offline();
  assert.deepEqual(errors, [], "Browser script errors");
} finally {
  await browser?.close();
  await new Promise(done => server.close(done));
}
