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
// Set JPY5_READING_GRAMMAR_CAPTURE=1 to write screenshots under tmp/reading-grammar-15-popup/.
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
assert.equal(annotationCount, 168);
assert.equal(used.size, 82);
assert.deepEqual([...used].sort(), Object.keys(sources).sort(), "Every source must be used");
let olderRefs = 0;
let localRefs = 0;
let supplements = 0;
for (const [key, source] of Object.entries(sources)) {
  requiredText(source.pattern, `${key}: grammar pattern`);
  requiredText(source.gloss, `${key}: concise meaning`);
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

function passageInk(page) {
  return page.locator(rootSelector).evaluateAll(nodes => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const swatch = canvas.getContext("2d", { willReadFrequently: true });
    const swatches = new Map();
    const rgb = color => {
      if (!swatches.has(color)) {
        swatch.clearRect(0, 0, 1, 1);
        swatch.fillStyle = color;
        swatch.fillRect(0, 0, 1, 1);
        swatches.set(color, Array.from(swatch.getImageData(0, 0, 1, 1).data));
      }
      return swatches.get(color);
    };
    const background = element => {
      const layers = [];
      for (let entry = element; entry; entry = entry.parentElement) {
        const layer = rgb(getComputedStyle(entry).backgroundColor);
        if (!layer[3]) continue;
        layers.push(layer);
        if (layer[3] === 255) break;
      }
      return layers.reverse().reduce((under, over) => {
        const alpha = over[3] / 255;
        return under.map((value, channel) => over[channel] * alpha + value * (1 - alpha));
      }, [255, 255, 255]);
    };
    const luminance = channels => channels.slice(0, 3).map(channel => channel / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, channel) => sum + value * [0.2126, 0.7152, 0.0722][channel], 0);

    return nodes.map(node => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const glyphs = [];
      const hits = [...node.querySelectorAll("[data-grammar-hit]")];
      while (walker.nextNode()) {
        const leaf = walker.currentNode;
        const parent = leaf.parentElement;
        if (parent.closest("rp")) continue;
        const hit = parent.closest("[data-grammar-hit]");
        const foreground = getComputedStyle(parent).color;
        const [first, second] = [luminance(rgb(foreground)), luminance(background(parent))].sort((a, b) => b - a);
        for (const glyph of leaf.data) {
          glyphs.push({ glyph, foreground, contrast: (first + 0.05) / (second + 0.05), ruby: !!parent.closest("rt"), hit: hits.indexOf(hit) });
        }
      }
      return { id: node.dataset.readingSentence || "title", glyphs };
    });
  });
}

async function checkInk(page, theme) {
  const { grammar, sentences } = ui(page);
  await (await openReadingTools(page)).locator("[data-theme-select]").selectOption(theme);
  await page.locator("[data-reader-tools]").click();
  await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme);
  await mode(page, false, true);
  const baseline = await passageInk(page);
  await sentences.click();
  await grammar.click();
  const annotated = await passageInk(page);
  const palette = new Set();
  const rubyScopes = new Set();
  const rawScopes = new Set();

  for (const [index, { id, glyphs }] of annotated.entries()) {
    const originals = baseline[index].glyphs;
    assert.equal(glyphs.length, originals.length);
    const hitColors = new Map();
    let previous;
    for (const [offset, entry] of glyphs.entries()) {
      const { glyph, foreground, contrast, ruby, hit } = entry;
      assert.equal(glyph, originals[offset].glyph, `${theme}/${id}: original visible characters`);
      if (hit === -1) {
        assert.equal(foreground, originals[offset].foreground, `${theme}/${id}: plain 「${glyph}」 color`);
      } else {
        assert.notEqual(foreground, originals[offset].foreground, `${theme}/${id}: clickable 「${glyph}」 uses distinct ink`);
        assert(contrast >= 4.5, `${theme}/${id}: 「${glyph}」 contrast ${contrast.toFixed(2)}:1`);
        if (hitColors.has(hit)) assert.equal(foreground, hitColors.get(hit), `${theme}/${id}: same ink across the full hit and furigana`);
        hitColors.set(hit, foreground);
        palette.add(foreground);
        if (ruby) rubyScopes.add(id);
        else rawScopes.add(id);
        if (previous?.hit >= 0 && previous.hit !== hit) {
          assert.notEqual(foreground, previous.foreground, `${theme}/${id}: adjacent regions use distinct colors`);
        }
      }
      previous = entry;
    }
  }
  assert.equal(palette.size, 2, `${theme}: two alternating annotation colors`);
  assert(rubyScopes.has("title") && rubyScopes.has("1-1"), `${theme}: exercised title and body furigana`);
  assert(rawScopes.has("title") && rawScopes.has("1-1"), `${theme}: exercised title and body Japanese text`);

  await clickRegion(page, rashii(page));
  await checkOpen(page, rashii(page));
  const highlight = await rashii(page).evaluate(element => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, outline: style.outlineStyle, shadow: style.boxShadow };
  });
  assert.notEqual(highlight.background, "rgba(0, 0, 0, 0)", `${theme}: active background`);
  assert(highlight.outline !== "none" || highlight.shadow !== "none", `${theme}: active outline`);
  const activeInk = await passageInk(page);
  for (const [index, { glyphs }] of activeInk.entries()) {
    for (const [offset, glyph] of glyphs.entries()) {
      if (glyph.contrast !== annotated[index].glyphs[offset].contrast) {
        assert(glyph.contrast >= 4.5, `${theme}: active 「${glyph.glyph}」 contrast ${glyph.contrast.toFixed(2)}:1`);
      }
    }
  }
  await page.keyboard.press("Escape");
  await grammar.click();
  await sentences.click();
  await mode(page, false, true);
}

async function mode(page, active, sentenceEnabled) {
  const { grammar, sentences, hits } = ui(page);
  assert.equal(await grammar.getAttribute("aria-pressed"), String(active));
  assert.equal(await sentences.getAttribute("aria-pressed"), String(sentenceEnabled));
  assert.equal(await page.locator('[data-reading-sentence][role="button"]').count(), sentenceEnabled ? 16 : 0);
  assert.equal(await page.locator('[data-grammar-hit]:visible').count(), active ? await hits.count() : 0);
  if (active) {
    assert(await hits.count() > 0);
    assert(await hits.evaluateAll(elements => elements.every(element => /[\p{L}\p{N}]/u.test(element.getAttribute("aria-label") || ""))), "Every tap target needs meaningful text");
    assert(await hits.evaluateAll(elements => elements.every(element => element.tabIndex === 0 &&
      element.getAttribute("aria-haspopup") === "dialog" &&
      document.getElementById(element.getAttribute("aria-controls"))?.hasAttribute("data-grammar-dialog"))),
    "Every tap target must be keyboard reachable and identify the popup");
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

async function clickRegion(page, hit, { line = 0, touch = false } = {}) {
  await hit.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const point = await hit.evaluate((element, lineIndex) => {
    const lineBox = element.getClientRects()[lineIndex];
    if (!lineBox) return null;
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
          if (y < lineBox.top || y > lineBox.bottom) continue;
          if (document.elementFromPoint(x, y)?.closest("[data-grammar-hit]") === element) {
            return { x, y, top: lineBox.top, bottom: lineBox.bottom };
          }
        }
      }
    }
    return null;
  }, line);
  assert(point, `Cannot reach clickable fragment 「${await label(hit)}」`);
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  return point;
}

async function checkOpen(page, hit) {
  const { dialog } = ui(page);
  await dialog.locator("[data-grammar-close]").waitFor();
  assert(await dialog.evaluate(element => element.open && !element.matches(":modal")), "Grammar help remains non-modal");
  assert.equal(await hit.getAttribute("aria-expanded"), "true");
  assert.equal(await page.locator('[data-grammar-hit][aria-expanded="true"]').count(), 1);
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
  const point = await clickRegion(page, hit);
  assert.equal(await hit.getAttribute("aria-expanded"), "true", `${id}: clicking 「${hitText}」 at (${point.x}, ${point.y}) opens help`);
  await checkOpen(page, hit);
  const analyses = await dialog.locator("[data-grammar-analysis]").all();
  assert.equal(analyses.length, annotations.length, `${id}: analyses of 「${hitText}」`);
  for (const [index, analysis] of analyses.entries()) {
    const { key, note } = annotations[index];
    const source = sources[key];
    assert.equal(await analysis.getAttribute("data-grammar-analysis"), key, `${id}: key for 「${hitText}」`);
    const content = normalized(await analysis.textContent());
    const meaning = analysis.locator(".reading-grammar-meaning");
    assert.equal(await meaning.innerText(), source.gloss, `${key}: concise Chinese meaning`);
    assert(await meaning.isVisible(), `${key}: meaning visible without expanding`);
    assert(await meaning.evaluate(element => Number(getComputedStyle(element).fontWeight) >= 700), `${key}: bold meaning`);
    assert(content.includes(normalized(source.pattern)), `${key}: popup pattern`);
    assert.equal(await analysis.locator(".reading-grammar-note").innerText(), note, `${id}/${key}: passage-specific note`);
    assert(normalized(await analysis.locator(".reading-grammar-usage").innerText()).includes(normalized(source.explanation)), `${key}: popup usage`);
    const primary = source.refs.find(ref => !ref.related);
    if (!primary) assert(content.includes("本文補充"), `${key}: supplemental label`);
    const related = analysis.locator("details");
    if (source.refs.length > Number(Boolean(primary))) {
      assert.equal(await related.getAttribute("open"), null, `${key}: additional sources start collapsed`);
      await related.locator("summary").click();
      assert(await dialog.isVisible(), `${key}: expanding sources keeps the popup visible`);
    }
    for (const ref of source.refs) {
      const link = analysis.locator(`[data-grammar-reference="${ref.id}"]`);
      assert.equal(await link.getAttribute("href"), expectedRoute(ref), `${key}/${ref.id}: exact grammar link`);
      const linkText = normalized(await link.textContent());
      assert.equal(await link.getAttribute("data-grammar-reference-pattern"), ref.pattern, `${key}/${ref.id}: exact linked source pattern`);
      const comparablePattern = value => normalized(value).replace(/〜/g, "～");
      assert(linkText.includes(normalized(ref.pattern)) || comparablePattern(source.pattern) === comparablePattern(ref.pattern) ||
        (ref === primary && (await link.getAttribute("title"))?.includes(ref.pattern)), `${key}/${ref.id}: source pattern on the link or in its analysis`);
      const [year, book, lesson, order] = normalized(await link.locator(".reading-grammar-reference-label").innerText()).split("·");
      assert.equal(year, `第${ref.schoolYear}學年`, `${key}/${ref.id}: visible school year`);
      assert.equal(book.normalize("NFKC"), normalized(ref.book.normalize("NFKC")), `${key}/${ref.id}: exact linked book`);
      assert.equal(lesson, `第${ref.lesson}課`, `${key}/${ref.id}: visible lesson number`);
      assert.equal(order, ref.sourceOrder <= 20 ? String.fromCodePoint(0x245f + ref.sourceOrder) : String(ref.sourceOrder),
        `${key}/${ref.id}: visible source order ${ref.sourceOrder}`);
      assert(await link.isVisible(), `${key}: reference can be read`);
      assert.equal(await link.locator("xpath=ancestor::details").count(), ref === primary ? 0 : 1,
        `${key}/${ref.id}: first primary source remains immediately visible and other sources stay in the disclosure`);
      checked.add(ref.id);
    }
  }
  assert.equal(await clip.evaluate(audio => audio.dataset.playCount), counters, "A grammar click cannot start an audio clip");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await hit.getAttribute("aria-expanded"), "false");
  assert(await hit.evaluate(element => document.activeElement === element), "Closing should return focus to the annotation");
}

async function fits(page, dialog) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Reading page overflows horizontally");
  if (!await dialog.isVisible()) return;
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  assert(box.x >= -1 && box.x + box.width <= viewport.width + 1, "Popup extends past the viewport sides");
  assert(box.y >= -1 && box.y + box.height <= viewport.height + 1, "Popup extends past the viewport height");
  const content = dialog.locator("[data-grammar-content]");
  assert(await content.evaluate(element => element.scrollWidth <= element.clientWidth + 1), "Popup content overflows horizontally");
  for (const fixed of [page.locator(".reading-audio-dock"), page.locator(".reader-mobile-tabs")]) {
    if (!await fixed.isVisible()) continue;
    const obstruction = await fixed.boundingBox();
    const intersects = box.x < obstruction.x + obstruction.width - 1 && box.x + box.width > obstruction.x + 1 &&
      box.y < obstruction.y + obstruction.height - 1 && box.y + box.height > obstruction.y + 1;
    assert(!intersects, `Popup covers ${await fixed.getAttribute("class")}`);
  }
}

function setup(context) {
  context.on("page", page => page.on("pageerror", error => errors.push(error.stack || error.message)));
  return context.route("https://**/*", route => route.abort());
}

function rashii(page) {
  return ui(page).hits.filter({ hasText: /^らしい$/ }).first();
}

function moveRegionTo(hit, top, line = 0) {
  return hit.evaluate((element, position) => {
    window.scrollBy({ top: element.getClientRects()[position.line].top - position.top, behavior: "instant" });
  }, { top, line });
}

async function anchored(dialog, point, side) {
  const box = await dialog.boundingBox();
  assert(box, "Expected a visible anchored popup");
  const gap = side === "below" ? box.y - point.bottom : point.top - (box.y + box.height);
  assert(Math.abs(gap - 8) <= 2, `Popup ${side} should have an 8px gap from the tapped line, got ${gap.toFixed(1)}px`);
  assert(point.x >= box.x - 2 && point.x <= box.x + box.width + 2, "Popup stays horizontally aligned with the tap");
}

async function popupInteractions(page) {
  const { hits, dialog } = ui(page);
  const hit = rashii(page);
  const next = hits.nth((await hit.evaluate(element => [...document.querySelectorAll("[data-grammar-hit]")].indexOf(element))) + 1);
  const close = dialog.locator("[data-grammar-close]");
  const scrollStyles = () => page.evaluate(() => [document.documentElement, document.body]
    .map(element => getComputedStyle(element).overflowY));
  const before = await scrollStyles();
  await moveRegionTo(hit, 180);
  await clickRegion(page, hit);
  await checkOpen(page, hit);
  assert.equal(await dialog.getByRole("heading").first().innerText(), "らしい");
  const meaning = dialog.locator(".reading-grammar-meaning").first();
  assert.equal(await meaning.innerText(), "似乎……、據說……");
  assert(await meaning.evaluate(element => {
    const swatch = document.createElement("canvas").getContext("2d");
    swatch.fillStyle = getComputedStyle(element).color;
    swatch.fillRect(0, 0, 1, 1);
    const [red, green, blue] = swatch.getImageData(0, 0, 1, 1).data;
    return blue > green && green > red;
  }), "The Chinese meaning uses blue ink");
  assert.deepEqual(await scrollStyles(), before, "Opening the popup does not lock the reading page");
  const beforeWheel = await page.evaluate(() => scrollY);
  await page.mouse.move(2, 450);
  await page.mouse.wheel(0, 70);
  await page.waitForFunction(previous => scrollY > previous, beforeWheel);
  if (await dialog.isVisible()) await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });

  await moveRegionTo(hit, 180);
  await clickRegion(page, hit);
  await checkOpen(page, hit);
  await clickRegion(page, next);
  await checkOpen(page, next);
  assert.equal(await hit.getAttribute("aria-expanded"), "false", "Second tap replaces the first selection immediately");
  await clickRegion(page, next);
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await next.getAttribute("aria-expanded"), "false", "Tapping the same fragment closes its popup");

  await clickRegion(page, hit);
  await checkOpen(page, hit);
  const outside = page.locator("[data-dock-speed] select, .reading-audio-dock select").first();
  await outside.click();
  await dialog.waitFor({ state: "hidden" });
  assert(await outside.evaluate(element => document.activeElement === element), "Outside dismissal preserves the clicked control’s focus");
  await page.keyboard.press("Escape");

  for (const key of ["Enter", "Space"]) {
    await hit.press(key);
    await checkOpen(page, hit);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert(await hit.evaluate(element => document.activeElement === element), "Escape returns focus to the trigger");
  }
  await hit.press("Enter");
  await checkOpen(page, hit);
  await close.focus();
  await page.keyboard.press("Shift+Tab");
  assert(await dialog.evaluate(element => !element.contains(document.activeElement)), "Keyboard focus can leave the non-modal popup");
  if (await dialog.isVisible()) await page.keyboard.press("Escape");
  await hit.press("Enter");
  await checkOpen(page, hit);
  const scrollBeforeClose = await page.evaluate(() => scrollY);
  await close.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  assert(await hit.evaluate(element => document.activeElement === element), "Close returns focus to the trigger");
  assert.equal(await page.evaluate(() => scrollY), scrollBeforeClose, "Closing must preserve the reading position");
}

async function captures() {
  const out = resolve("tmp/reading-grammar-15-popup");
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
      await moveRegionTo(rashii(page), height * (width === 390 ? 0.32 : 0.22));
      const point = await clickRegion(page, rashii(page), { touch: width === 390 });
      await checkOpen(page, rashii(page));
      await anchored(dialog, point, "below");
      await screenshot("rashii");
      if (width === 390) {
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await (await openReadingTools(page)).locator("[data-theme-select]").selectOption("dark");
        await page.locator("[data-reader-tools]").click();
        await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await screenshot("dark-grammar");
        await moveRegionTo(rashii(page), height * 0.32);
        const darkPoint = await clickRegion(page, rashii(page), { touch: true });
        await checkOpen(page, rashii(page));
        await anchored(dialog, darkPoint, "below");
        await screenshot("dark-rashii");
        await page.keyboard.press("Escape");
        const sokode = ui(page).hits.filter({ hasText: /^そこで$/ }).first();
        await moveRegionTo(sokode, height * 0.27);
        const sokodePoint = await clickRegion(page, sokode, { touch: true });
        await checkOpen(page, sokode);
        await anchored(dialog, sokodePoint, "below");
        assert.equal(await dialog.locator(".reading-grammar-meaning").first().innerText(), "因此、於是");
        await screenshot("dark-sokode");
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
    await checkInk(page, "dark");
    await checkInk(page, "light");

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

    await popupInteractions(page);
    await rashii(page).click();
    const rashiiLink = await dialog.locator('[data-grammar-reference="y4-l11-g005"]').getAttribute("href");
    await page.mouse.click(2, 2);
    await dialog.waitFor({ state: "hidden" });

    const checked = new Set();
    const regions = await hits.all();
    assert.equal(regions.length, 187);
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
      for (const [side, top] of [["below", height * 0.2], ["above", height - 160]]) {
        const hit = side === "below" ? rashii(page) : hits.filter({ hasText: /^そこで$/ }).first();
        await moveRegionTo(hit, top);
        const point = await clickRegion(page, hit);
        await checkOpen(page, hit);
        await fits(page, dialog);
        await anchored(dialog, point, side);
        await dialog.locator("[data-grammar-close]").click();
        await dialog.waitFor({ state: "hidden" });
      }
    }
    const wrappedHits = page.locator("[data-reading-sentence] [data-grammar-hit]");
    const wrappedIndex = await wrappedHits.evaluateAll(elements => elements.findIndex(element => {
      const [firstLine, secondLine] = element.getClientRects();
      return secondLine?.top > firstLine.top + firstLine.height;
    }));
    assert(wrappedIndex >= 0, "Exercise a wrapped annotation at 320px with maximum font size");
    const wrapped = wrappedHits.nth(wrappedIndex);
    await moveRegionTo(wrapped, 160, 1);
    const wrappedPoint = await clickRegion(page, wrapped, { line: 1 });
    await checkOpen(page, wrapped);
    await fits(page, dialog);
    await anchored(dialog, wrappedPoint, "below");
    await page.keyboard.press("Escape");

    const withExtension = page.locator('[data-reading-sentence="3-1"] [data-grammar-hit~="onlyNoun"]').first();
    await moveRegionTo(withExtension, 540);
    const extensionPoint = await clickRegion(page, withExtension);
    await checkOpen(page, withExtension);
    await anchored(dialog, extensionPoint, "above");
    await dialog.locator("details summary").first().click();
    assert(await dialog.locator("details[open]").first().isVisible(), "Extension opens inside the popup");
    await anchored(dialog, extensionPoint, "above");
    await fits(page, dialog);
    await page.keyboard.press("Escape");

    await (await openReadingTools(page)).locator("[data-theme-select]").selectOption("dark");
    await page.locator("[data-reader-tools]").click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    const overlap = hits.filter({ hasNotText: /^\p{P}+$/u }).and(page.locator('[data-grammar-hit*=" "]')).first();
    await overlap.click();
    await fits(page, dialog);
    assert(await dialog.locator("[data-grammar-analysis]").count() > 1);
    const body = dialog.locator("[data-grammar-content]");
    const readingPosition = await page.evaluate(() => scrollY);
    await body.evaluate(element => element.scrollTop = element.scrollHeight);
    assert(await body.evaluate(element => element.scrollTop > 0), "Long overlapping help remains scrollable on a small phone");
    assert(await dialog.isVisible(), "Internal scrolling keeps the popup open");
    assert.equal(await page.evaluate(() => scrollY), readingPosition, "Internal scrolling keeps the reader at the same position");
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
    console.log(`PASS ${regions.length} clickable grammar regions, light/dark contrast and ruby ink, keyboard and non-modal controls, audio exclusivity, original aids, anchored and wrapped help at four widths and maximum font size, seven other lessons, exact Year 5 anchors${olderRoot ? " and the local Years 1–4 らしい destination" : ""}`);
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
