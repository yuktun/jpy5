import assert from "node:assert/strict";
import { openReadingTools } from "./reading-reader-test-helpers.mjs";
import { createServer } from "node:http";
import { mkdir, readFile, readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import vm from "node:vm";
import { chromium } from "playwright";
import { lessons as lessonTitles } from "./study-navigation-template.mjs";
import { applySnapshot, mergeSnapshots, snapshotFromStorage, syncableKey } from "../assets/firebase-sync.mjs";

const visitKey = "jpy5-navigation-last-visit-v1";
const sizeKey = "jpy5-navigation-text-size-v1";
const visit = { version: 1, lesson: 19, module: "reading", visitedAt: "2026-11-15T04:00:00.000Z" };
const savedVisit = JSON.stringify(visit);
const progressKey = "jpy5.chapter19.reading";
const localData = new Map([[visitKey, savedVisit], [progressKey, '{"score":1}']]);
const storage = {
  get length() { return localData.size; },
  key: index => [...localData.keys()][index],
  getItem: key => localData.get(key) ?? null,
  setItem: (key, value) => localData.set(key, value)
};
assert.equal(syncableKey(visitKey), false);
assert.equal(syncableKey(sizeKey), false);
assert.deepEqual(snapshotFromStorage(storage), { [progressKey]: '{"score":1}' });
assert.deepEqual(mergeSnapshots({ [visitKey]: savedVisit }, { [visitKey]: "incoming" }), {});
applySnapshot({ [visitKey]: "incoming", [progressKey]: '{"score":2}' }, storage);
assert.equal(storage.getItem(visitKey), savedVisit);
assert.equal(storage.getItem(progressKey), '{"score":2}');

const readJson = async file => JSON.parse(await readFile(file, "utf8"));
const navigation = await readJson("assets/lesson-navigation.json");
const classLesson = 15;
const classHub = navigation.hubs[classLesson];
const posts = await readJson("assets/posts.json");
const slugs = posts.map(post => post.slug);
const readerPath = post => `article-${post.slug}.html`;
const sortedPosts = [...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug, "en"));
const topicLabels = { grammar: "文法詞彙", conversation: "會話聆聽", reading: "閱讀理解", writing: "寫作練習", study: "學習方法" };
const expectedSiteLinks = ["index.html", "index.html#lessons", "articles.html", "midterm.html"];
const expectedSiteLabels = ["首頁", "課程", "文章", "期中溫習"];
const activeSiteLink = file => file.startsWith("chapter-") ? "index.html#lessons" : file.startsWith("article-") ? "articles.html" : file;

const rootPages = (await readdir(".")).filter(file => file.endsWith(".html"));
assert.equal(rootPages.length, 112);
for (const file of rootPages) {
  const html = await readFile(file, "utf8");
  const navs = [...html.matchAll(/<nav class="site-nav" aria-label="網站導覽">([\s\S]*?)<\/nav>/g)];
  assert.equal(navs.length, 1, file);
  const anchors = [...navs[0][1].matchAll(/<a href="([^"]+)"([^>]*)>([^<]+)<\/a>/g)];
  assert.deepEqual(anchors.map(match => match[1]), expectedSiteLinks, file);
  assert.deepEqual(anchors.map(match => match[3]), expectedSiteLabels, file);
  const active = activeSiteLink(file);
  assert.deepEqual(anchors.filter(match => /aria-current=/.test(match[2])).map(match => match[1]), [active], file);
  assert.match(anchors.find(match => match[1] === active)[2], new RegExp(`aria-current="${active === file ? "page" : "location"}"`), file);
}
const modules = [
  ["vocabulary", "生字"], ["notes", "文法"], ["reading", "閱讀"], ["textbook", "聽力"],
  ["review", "練習"], ["flashcards", "記憶卡"], ["quiz", "文法測驗"], ["history", "測驗紀錄"]
];
const sections = modules.slice(0, 5);
const groupOf = { flashcards: "notes", quiz: "review", history: "review" };
const secondaryOf = { notes: ["notes", "flashcards"], review: ["review", "quiz", "history"] };
const submenuLabels = {
  vocabulary: ["生字卡", "詞表與搜尋", "老師副詞"],
  notes: ["文法筆記", "記憶卡"],
  reading: ["課文", "課本活動", "更多練習"],
  textbook: ["完整會話", "課本活動", "更多練習"],
  review: ["本課練習", "文法測驗", "測驗紀錄"]
};

async function checkStudyRows(page, module) {
  const group = groupOf[module] ?? module;
  const rows = await page.evaluate(() => {
    const bounds = node => node.getBoundingClientRect();
    const top = document.querySelector(".book-study-top, .reader-header-row");
    const primary = document.querySelector(".lesson-quick-sections, .reader-sections");
    const submenu = document.querySelector(".book-secondary-nav");
    const items = [...submenu.querySelectorAll(":scope > a, :scope > button, :scope > details > summary")];
    return {
      labels: items.map(item => item.textContent.trim()),
      selected: items.filter(item => item.matches('.active, [aria-pressed="true"]')).length,
      widths: [...primary.children].map(item => Math.round(bounds(item).width)),
      aligned: bounds(top).bottom === bounds(primary).top && bounds(primary).bottom < bounds(submenu).top
        && Math.abs(bounds(submenu).left - bounds(top).left) <= 4 && items.every(item =>
          Math.abs(bounds(item).width - bounds(items[0]).width) < 1 && bounds(item).top === bounds(items[0]).top && bounds(item).right <= innerWidth),
      titleHeight: bounds(document.querySelector("main h1")).height
    };
  });
  assert.deepEqual(rows.labels, submenuLabels[group], page.url());
  assert.equal(rows.selected, 1, page.url());
  assert.equal(rows.widths.length, 5);
  assert(Math.max(...rows.widths) - Math.min(...rows.widths) <= 1);
  assert(rows.aligned, page.url());
  if (module !== "reading") assert(rows.titleHeight <= 1, page.url());
}
assert.equal(slugs.length, new Set(slugs).size);
assert(posts.length >= 3);
for (const post of posts) {
  assert.match(post.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.match(post.publishedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(post.publishedAt).toISOString().slice(0, 10), post.publishedAt);
  if (post.updatedAt) {
    assert.equal(new Date(post.updatedAt).toISOString().slice(0, 10), post.updatedAt);
    assert(post.updatedAt >= post.publishedAt);
  }
  assert(post.title && post.category && post.summary && Number.isInteger(post.readingMinutes));
  if (post.topic !== undefined) assert(Object.hasOwn(topicLabels, post.topic) && typeof post.topic === "string", `invalid topic: ${post.slug}`);
  if (post.lesson !== undefined) assert(Number.isInteger(post.lesson) && post.lesson > 0, `invalid lesson: ${post.slug}`);
  await stat(readerPath(post));
}

const sandbox = { self: {} };
vm.runInNewContext(await readFile("assets/offline-assets.js", "utf8"), sandbox);
const files = new Set([...sandbox.self.JPY5_OFFLINE_MANIFEST.assets, "assets/offline-assets.js", "sw.js"]);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const file = pathname === "/jpy5/" ? "index.html" : pathname.slice("/jpy5/".length);
  if (!pathname.startsWith("/jpy5/") || !files.has(file)) return response.writeHead(404).end();
  try {
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": types[extname(file)] || "text/plain", "Cache-Control": "no-store" }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const base = `${origin}/jpy5/`;
const browser = await chromium.launch({ channel: process.env.JPY5_BROWSER_CHANNEL || "msedge", headless: true });
const screenshots = process.env.JPY5_NAV_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function isolatedContext(options = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, ...options });
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  return context;
}
async function goto(page, file) {
  assert.equal((await page.goto(base + file)).status(), 200, file);
}
async function home(page) {
  await goto(page, "index.html");
  await page.waitForFunction(() => !document.querySelector("[data-home-lesson-picker] select").disabled);
}
async function links(locator) {
  return locator.evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
}
async function storedVisit(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), visitKey);
}
async function setVisit(page, value) {
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: visitKey, value });
}
async function waitForVisit(page, lesson, module) {
  await page.waitForFunction(({ key, lesson, module }) => {
    const visit = JSON.parse(localStorage.getItem(key));
    return visit?.lesson === lesson && visit?.module === module;
  }, { key: visitKey, lesson, module });
}
async function assertClassUpdate(page) {
  const update = page.getByRole("region", { name: "課堂更新" });
  assert.equal(await update.locator("time").getAttribute("datetime"), "2026-12-12");
  assert.equal(await update.locator("time").innerText(), "12 Dec 2026");
  assert.deepEqual(await update.locator("dt").allInnerTexts(), ["課堂進度", "宿題"]);
  assert.deepEqual(
    (await update.locator("dd").allInnerTexts()).map(text => text.replace(/\s+/g, " ")),
    ["第 15 課・文法③ ～に関する／に関して", "第 2 頁"]
  );
  assert(await update.evaluate(node => node.previousElementSibling.matches(".study-entry")
    && node.nextElementSibling.getAttribute("aria-labelledby") === "latest-heading"));
}
async function selectTheme(page, theme) {
  const summary = page.locator(".site-utilities:not([open]) > summary");
  if (await summary.count()) await summary.click();
  await page.locator("[data-theme-select]").selectOption(theme);
  assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
  if (await page.locator(".site-utilities[open]").count()) await page.keyboard.press("Escape");
}

try {
  const context = await isolatedContext();
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const picker = page.locator("[data-home-lesson-picker] select");
  const resume = page.locator("[data-last-visit-link]");
  const chapterLinks = page.locator(".home-module-nav a");
  const currentActivity = page.locator(".lesson-quick-sections a[aria-current=page]");
  const siteLinks = page.locator(".site-nav a");
  const quickLinks = page.locator(".lesson-quick-sections a");
  const switcher = page.locator(".lesson-quick-switcher");
  const lessonPicker = page.locator(".book-lesson-picker");
  const lessonTitle = page.locator("[data-home-lesson-title]");
  const classLinks = sections.map(([module]) => navigation.routes[classLesson][module]);
  const selectedHub = page.locator("[data-selected-hub]");

  async function assertSiteNavigation(target, file) {
    const nav = target.locator(".site-nav");
    assert.equal(await nav.count(), 1);
    assert.deepEqual(await links(nav.locator("a")), expectedSiteLinks, file);
    assert.deepEqual(await nav.locator("a").allTextContents(), expectedSiteLabels, file);
    const current = nav.locator("a[aria-current]");
    const active = activeSiteLink(file);
    assert.equal(await current.count(), 1);
    assert.equal(await current.getAttribute("href"), active);
    assert.equal(await current.getAttribute("aria-current"), active === file ? "page" : "location");
  }

  async function assertHomeIcon() {
    const link = page.getByRole("link", { name: "返回首頁", exact: true });
    assert.equal(await link.getAttribute("href"), "index.html");
    assert.equal(await link.innerText(), "");
    assert(await link.locator('svg[aria-hidden="true"]').isVisible());
    const box = await link.boundingBox();
    assert(box.width >= 44 && box.height >= 44);
  }

  async function chooseStudyLesson(lesson, expected) {
    await lessonPicker.locator("summary").click();
    const link = lessonPicker.locator(`[data-lesson-target="${lesson}"]`);
    await page.waitForFunction(({ lesson, expected }) => document.querySelector(`[data-lesson-target="${lesson}"]`)?.getAttribute("href") === expected, { lesson, expected });
    await link.click();
    await page.waitForURL(base + expected);
  }

  async function assertClassChoice() {
    await page.waitForFunction(() => !document.querySelector("[data-home-lesson-picker] select").disabled);
    assert.equal(await picker.inputValue(), String(classLesson));
    assert.equal(await lessonTitle.innerText(), lessonTitles[classLesson]);
    assert.deepEqual(await links(chapterLinks), classLinks);
    assert.equal(await page.locator("[data-selected-hub]").getAttribute("href"), classHub);
  }

  await home(page);
  await assertClassChoice();
  await assertClassUpdate(page);
  assert.equal(await selectedHub.getAttribute("href"), classHub);
  assert.equal(await resume.isVisible(), false);
  await assertSiteNavigation(page, "index.html");
  await siteLinks.filter({ hasText: "期中溫習" }).click();
  await page.waitForURL(base + "midterm.html");
  await page.locator(".mt-review-tabs").waitFor();
  await assertSiteNavigation(page, "midterm.html");
  await siteLinks.filter({ hasText: "文章" }).click();
  await page.waitForURL(base + "articles.html");
  await assertSiteNavigation(page, "articles.html");
  await siteLinks.filter({ hasText: "首頁" }).click();
  await page.waitForURL(base + "index.html");
  await assertClassChoice();
  assert.deepEqual(await links(page.locator("#lessons li a")), Object.values(navigation.hubs));
  assert.equal(await storedVisit(page), null);

  for (const lesson of navigation.lessons) {
    await picker.selectOption(String(lesson));
    assert.equal(page.url(), base + "index.html");
    assert.equal(await lessonTitle.innerText(), lessonTitles[lesson]);
    assert.deepEqual(await links(chapterLinks), sections.map(([module]) => navigation.routes[lesson][module]));
    assert.deepEqual(await chapterLinks.evaluateAll(nodes => nodes.map(node => [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE).textContent.trim())), sections.map(([, label]) => label));
    assert.equal(await page.locator("[data-selected-hub]").getAttribute("href"), navigation.hubs[lesson]);
    await assertClassUpdate(page);
  }
  assert.equal(await storedVisit(page), null, "changing the lesson picker must not create a visit");
  await chapterLinks.filter({ hasText: "練習" }).click();
  await page.locator(".book-secondary-nav").getByRole("link", { name: "測驗紀錄" }).click();
  await page.waitForURL(base + "chapter-20-history.html");
  await switcher.waitFor();
  await waitForVisit(page, 20, "history");
  const first = await storedVisit(page);
  assert.deepEqual(first, { version: 1, lesson: 20, module: "history", visitedAt: new Date(first.visitedAt).toISOString() });
  await chooseStudyLesson(17, "chapter-17-history.html");
  await waitForVisit(page, 17, "history");
  assert.equal(await page.locator(".book-secondary-nav [aria-current=page]").innerText(), "測驗紀錄");
  await page.locator(".book-study-header .site-utilities > summary").click();
  await siteLinks.first().click();
  await resume.filter({ hasText: "繼續上次開啟的頁面" }).waitFor();
  await assertClassChoice();
  assert.equal(await resume.getAttribute("href"), "chapter-17-history.html");
  assert.match(await resume.innerText(), /第 17 課・測驗紀錄/);
  const beforeArticles = await storedVisit(page);
  await picker.selectOption("19");
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await assertClassChoice();
  assert.equal(await resume.getAttribute("href"), "chapter-17-history.html");
  await picker.selectOption("20");
  await siteLinks.filter({ hasText: "文章" }).click();
  await page.locator("[data-posts-ready]").waitFor();
  assert.deepEqual(await storedVisit(page), beforeArticles);
  await page.goBack();
  await assertClassChoice();
  assert.equal(await resume.getAttribute("href"), "chapter-17-history.html");
  await page.goForward();
  await page.locator("[data-posts-ready]").waitFor();
  await page.locator(".post-card a").first().click();
  assert.deepEqual(await storedVisit(page), beforeArticles);
  await page.locator(".reader-returns a").last().click();
  await resume.filter({ hasText: "繼續上次開啟的頁面" }).waitFor();
  await assertClassChoice();
  assert.deepEqual(await storedVisit(page), beforeArticles);

  for (const lesson of navigation.lessons) {
    const expected = sections.map(([module]) => navigation.routes[lesson][module]);
    for (const [module] of modules) {
      await goto(page, navigation.routes[lesson][module]);
      await waitForVisit(page, lesson, module);
      await assertHomeIcon();
      await checkStudyRows(page, module);
      await assertSiteNavigation(page, navigation.routes[lesson][module]);
      if (module === "reading") {
        assert.equal(await switcher.count(), 0);
        assert.deepEqual(await links(page.locator(".reader-sections a")), expected);
        assert.equal(await page.locator(".reader-sections [aria-current=page]").getAttribute("href"), navigation.routes[lesson].reading);
        continue;
      }
      const group = groupOf[module] ?? module;
      assert.deepEqual(await links(quickLinks), expected);
      assert.deepEqual(await links(currentActivity), module === group ? [navigation.routes[lesson][module]] : []);
      assert.deepEqual(await links(page.locator(".lesson-quick-sections .active")), [navigation.routes[lesson][group]]);
      assert.equal(await lessonPicker.locator(".book-hub-link").getAttribute("href"), navigation.hubs[lesson]);
      assert.deepEqual(await links(lessonPicker.locator("[data-lesson-target]")), navigation.lessons.map(target => navigation.routes[target][module]));
      const submenu = page.locator(".book-secondary-nav");
      assert.deepEqual(await links(submenu.locator("a")), (secondaryOf[group] || []).map(route => navigation.routes[lesson][route]));
      if (secondaryOf[group]) assert.equal(await submenu.locator("[aria-current=page]").getAttribute("href"), navigation.routes[lesson][module]);
    }
    await goto(page, navigation.hubs[lesson]);
    await waitForVisit(page, lesson, null);
    await assertHomeIcon();
    await assertSiteNavigation(page, navigation.hubs[lesson]);
    await switcher.waitFor();
    assert.deepEqual(await links(quickLinks), expected);
    assert.equal(await currentActivity.count(), 0);
    const hubVisit = await storedVisit(page);
    assert.equal(hubVisit.module, null);
    assert.equal(hubVisit.lesson, lesson);
  }
  await home(page);
  await assertClassChoice();
  assert.equal(await resume.getAttribute("href"), "chapter-20.html");
  await resume.click();
  await chooseStudyLesson(13, "chapter-13.html");
  await switcher.waitFor();
  console.log("PASS class lesson on load and history return, separate resume, all 64 module routes, all eight hubs, and same-module switching");

  for (const invalid of ["{", "null", JSON.stringify({ ...visit, version: 2 }), JSON.stringify({ ...visit, lesson: 99 }), JSON.stringify({ ...visit, module: "../index" }), JSON.stringify({ ...visit, visitedAt: "invalid" })]) {
    await setVisit(page, invalid);
    await home(page);
    assert.equal(await picker.inputValue(), String(classLesson));
    assert.equal(await resume.isVisible(), false);
    assert.equal(await selectedHub.getAttribute("href"), classHub);
  }
  await setVisit(page, JSON.stringify({ ...visit, url: "https://example.invalid/escape", route: "javascript:throw 1" }));
  await home(page);
  assert.equal(await resume.getAttribute("href"), "chapter-19-reading.html");
  const stale = structuredClone(navigation);
  delete stale.routes[19].reading;
  delete stale.routes[19].history;
  const staleRoute = route => route.fulfill({ json: stale });
  await page.route("**/assets/lesson-navigation.json", staleRoute);
  await home(page);
  assert.equal(await resume.isVisible(), false);
  await goto(page, "chapter-14-history.html");
  await chooseStudyLesson(19, "chapter-19.html");
  await page.unroute("**/assets/lesson-navigation.json", staleRoute);
  await goto(page, "chapter-15-reading.html");
  await waitForVisit(page, 15, "reading");
  assert.equal(await switcher.count(), 0, "visit can be recorded without rendering the switcher");
  await page.locator("[data-reader-lessons]").click();
  assert.deepEqual(await links(page.locator(".reader-lesson-menu a")), [navigation.hubs[15], ...navigation.lessons.map(lesson => navigation.routes[lesson].reading)]);
  await page.locator('.reader-lesson-menu a[href="chapter-14-reading.html"]').click();
  await waitForVisit(page, 14, "reading");
  await page.locator(".reader-course-link").click();
  await page.waitForURL(base + "index.html");
  await assertClassChoice();
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.equal(await resume.getAttribute("href"), "chapter-14-reading.html");
  await goto(page, "chapter-15-notes.html");
  await page.locator(".book-course-link").focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(base + "index.html");
  await assertClassChoice();
  assert.equal(await page.evaluate(() => scrollY), 0);
  await goto(page, "chapter-15-reading.html");
  await waitForVisit(page, 15, "reading");
  await home(page);
  assert.equal(await resume.getAttribute("href"), "chapter-15-reading.html");
  await assertClassUpdate(page);
  const denied = await isolatedContext();
  await denied.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } }));
  const deniedPage = await denied.newPage();
  await goto(deniedPage, "chapter-15-history.html");
  await deniedPage.locator(".lesson-quick-switcher").waitFor();
  await home(deniedPage);
  assert.equal(await deniedPage.locator("[data-last-visit-link]").isVisible(), false);
  assert.equal(await deniedPage.locator("[data-selected-hub]").getAttribute("href"), classHub);
  await assertClassUpdate(deniedPage);
  await denied.close();
  console.log("PASS device-only resume, malformed or missing routes, and disabled storage");

  await goto(page, "chapter-15-notes.html");
  const display = page.locator(".book-display");
  const displaySummary = display.locator("summary");
  const defaultSize = await page.locator("html").evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  await displaySummary.focus();
  await page.keyboard.press("Enter");
  await display.locator('[data-study-size="large"]').click();
  assert(await page.locator("html").evaluate(node => parseFloat(getComputedStyle(node).fontSize)) > defaultSize);
  assert.equal(await display.locator('[data-study-size="large"]').getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await display.getAttribute("open"), null);
  assert(await displaySummary.evaluate(node => node === document.activeElement));
  await page.locator('.book-secondary-nav a[href="chapter-15-flashcards.html"]').click();
  await page.waitForURL(base + "chapter-15-flashcards.html");
  assert.equal(await page.locator("html").getAttribute("data-study-size"), "large");
  await displaySummary.click();
  await display.locator('[data-study-size="normal"]').click();
  await page.keyboard.press("Escape");
  await page.goto(base + "chapter-14-review.html");
  await page.locator('.book-secondary-nav a[href="chapter-14-quiz.html"]').click();
  await page.waitForURL(base + "chapter-14-quiz.html");
  await waitForVisit(page, 14, "quiz");
  await home(page);
  assert.equal(await resume.getAttribute("href"), "chapter-14-quiz.html");
  console.log("PASS direct child navigation, exact quiz return, and keyboard text-size persistence");

  async function assertCards(target, expected) {
    const cards = target.locator(".post-card");
    assert.deepEqual(await links(cards.locator("a")), expected.map(readerPath));
    for (const [index, post] of expected.entries()) {
      const card = cards.nth(index);
      assert.equal(await card.locator("h2,h3").innerText(), post.title);
      assert.equal(await card.locator("time").getAttribute("datetime"), post.publishedAt);
      assert.equal(await card.locator("p:not(.post-meta)").innerText(), post.summary);
      assert.match(await card.locator(".post-meta").innerText(), new RegExp(post.category));
    }
  }
  async function assertSampledCards(target, candidates = sortedPosts) {
    const eligible = [...candidates].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug, "en")).slice(0, 15);
    const hrefs = await links(target.locator(".post-card a"));
    assert.equal(hrefs.length, Math.min(3, eligible.length));
    assert.equal(new Set(hrefs).size, hrefs.length, "homepage selections are distinct");
    const selected = hrefs.map(href => {
      const post = eligible.find(candidate => readerPath(candidate) === href);
      assert(post, `homepage selection belongs to newest 15: ${href}`);
      return post;
    });
    await assertCards(target, selected);
    return hrefs;
  }
  async function assertReader(target, post) {
    await assertSiteNavigation(target, readerPath(post));
    assert.equal(await target.locator("h1").innerText(), post.title);
    assert.equal(await target.locator('meta[name="description"]').getAttribute("content"), post.summary);
    assert.equal(await target.locator(".reader-heading time").first().getAttribute("datetime"), post.publishedAt);
    if (post.updatedAt) assert.equal(await target.locator(".reader-heading time").last().getAttribute("datetime"), post.updatedAt);
    assert.match(await target.locator(".reader-heading").innerText(), new RegExp(post.category));
    assert.equal(await target.locator("footer .source-credit").count(), 0);
    const related = await links(target.locator(".reader-practice a"));
    assert(related.length >= 1 && related.every(file => Object.values(navigation.routes).some(routes => Object.values(routes).includes(file))));
    assert.deepEqual(await links(target.locator(".reader-returns a")), ["articles.html", "index.html"]);
  }
  async function openFilters(target) {
    const filter = target.locator(".archive-filters");
    if (await filter.getAttribute("open") === null) await filter.locator("summary").click();
  }
  async function archiveFilters(target) {
    const visible = target.locator(".post-card:visible");
    const search = target.locator("[data-archive-search]");
    const lesson = target.locator("[data-archive-lesson]");
    const topic = value => target.locator(`[data-archive-topics] [data-topic="${value}"]`);
    const reset = target.locator("[data-archive-reset]");
    await target.locator("[data-archive-controls]").waitFor();
    await openFilters(target);
    assert.equal(await visible.count(), posts.length);
    for (const value of Object.keys(topicLabels)) {
      const count = posts.filter(post => post.topic === value).length;
      if (!count) continue;
      assert.equal(await topic(value).innerText(), `${topicLabels[value]} ${count}`);
      await topic(value).click();
      assert.equal(await topic(value).getAttribute("aria-pressed"), "true");
      assert.equal(await visible.count(), count);
      assert.equal(await topic(value).evaluate(node => node === document.activeElement), true);
    }
    await topic("all").click();
    for (const value of new Set(posts.map(post => String(post.lesson ?? "general")))) {
      const count = posts.filter(post => String(post.lesson ?? "general") === value).length;
      await lesson.selectOption(value);
      assert.equal(await visible.count(), count);
    }
    await lesson.selectOption("14");
    await topic("grammar").click();
    assert.equal(await target.locator("[data-archive-selection]").textContent(), "第 14 課・文法詞彙");
    const grammar14 = posts.filter(post => post.topic === "grammar" && post.lesson === 14);
    assert.equal(await visible.count(), grammar14.length);
    await search.fill("定義");
    assert.equal(await visible.count(), grammar14.filter(post => `${post.title} ${post.summary}`.includes("定義")).length);
    await reset.click();
    for (const query of ["諺語", "といった", "  ～たて  ", "第 １４ 課"]) {
      await search.fill(query);
      const normalized = query.normalize("NFKC").trim().toLowerCase();
      const expected = sortedPosts.filter(post => `${post.title} ${post.summary}`.normalize("NFKC").trim().toLowerCase().includes(normalized));
      assert(expected.length > 0);
      assert.deepEqual(await links(visible.locator("a")), expected.map(readerPath));
    }
    await search.fill("not-a-match.[*");
    assert.equal(await visible.count(), 0);
    assert.equal(await target.locator("[data-archive-empty]").isVisible(), true);
    assert.match(await target.locator("[data-archive-status]").innerText(), new RegExp(`顯示 0 / ${posts.length}`));
    await target.locator("[data-archive-empty] button").click();
    assert.equal(await visible.count(), posts.length);
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    await search.dispatchEvent("compositionstart");
    await search.fill("找不到的組字");
    assert.equal(await visible.count(), posts.length, "IME composition must defer filtering");
    await search.dispatchEvent("compositionend");
    assert.equal(await visible.count(), 0);
    await reset.click();
    await topic("grammar").click();
    await lesson.selectOption("14");
    await reset.focus();
    await target.keyboard.press("Tab");
    const href = await target.evaluate(() => document.activeElement.getAttribute("href"));
    assert.equal(href, readerPath(sortedPosts.find(post => post.topic === "grammar" && post.lesson === 14)));
    await target.keyboard.press("Enter");
    await target.waitForURL(base + href);
    await target.goBack();
    await target.locator("[data-archive-controls]").waitFor();
    // BFCache can retain filters; a fresh document starts with the complete archive.
    const selectedTopic = await target.locator('[data-archive-topics] [aria-pressed="true"]').getAttribute("data-topic");
    const selectedLesson = await lesson.inputValue();
    const expectedBack = sortedPosts.filter(post => (selectedTopic === "all" || post.topic === selectedTopic)
      && (selectedLesson === "all" || String(post.lesson ?? "general") === selectedLesson));
    assert.deepEqual(await links(visible.locator("a")), expectedBack.map(readerPath));
    await openFilters(target);
    await reset.click();
  }
  for (const file of ["index.html", "articles.html"]) {
    await goto(page, file);
    await page.locator("[data-posts-ready]").waitFor();
    if (file === "index.html") await assertSampledCards(page);
    else await assertCards(page, sortedPosts);
  }
  await archiveFilters(page);
  for (const post of posts) {
    await goto(page, readerPath(post));
    await assertReader(page, post);
  }
  await goto(page, "chapter-13-reading.html");
  await (await openReadingTools(page)).locator("[data-reader-sources]").click();
  const sourceDialog = page.locator(".reader-source-dialog[open]");
  assert.match(await sourceDialog.innerText(), /ttrw\.jp.*課本/s);
  assert.match(await sourceDialog.locator("[data-textbook-lesson]").getAttribute("href"), /^https:\/\/ttrw\.jp\/.+\.pdf$/);

  const firstPost = sortedPosts[0];
  const artificialPosts = [
    ...sortedPosts.slice(1),
    { ...firstPost, publishedAt: "2026-11-14", updatedAt: "2026-11-20" },
    { ...firstPost, slug: "fixture-newest", publishedAt: "2026-11-16" }
  ];
  const artificialOrder = [...artificialPosts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug, "en"));
  const fixturePosts = route => route.fulfill({ json: artificialPosts });
  await page.route("**/assets/posts.json", fixturePosts);
  for (const file of ["index.html", "articles.html"]) {
    await goto(page, file);
    await page.locator("[data-posts-ready]").waitFor();
    if (file === "index.html") await assertSampledCards(page, artificialPosts);
    else await assertCards(page, artificialOrder);
  }
  await page.unroute("**/assets/posts.json", fixturePosts);
  const sampleFixture = Array.from({ length: 17 }, (_, index) => ({
    ...firstPost, slug: `fixture-${String(index).padStart(2, "0")}`,
    publishedAt: index < 14 ? "2026-11-20" : index < 16 ? "2026-11-19" : "2026-11-18",
    updatedAt: "2026-12-05"
  }));
  const samples = [];
  for (const randomValue of [0, 0.999999]) {
    const sampling = await isolatedContext();
    await sampling.addInitScript(value => { Math.random = () => value; }, randomValue);
    await sampling.route("**/assets/posts.json", route => route.fulfill({ json: [...sampleFixture].reverse() }));
    const samplingPage = await sampling.newPage();
    await goto(samplingPage, "index.html");
    await samplingPage.locator("[data-posts-ready]").waitFor();
    const sampled = await assertSampledCards(samplingPage, sampleFixture);
    samples.push(sampled);
    if (randomValue > 0) assert.equal(sampled[0], readerPath(sampleFixture[14]), "15th eligible post can be selected");
    assert(!sampled.includes(readerPath(sampleFixture[15])), "slug tie-break excludes the 16th post");
    assert(!sampled.includes(readerPath(sampleFixture[16])), "updatedAt cannot promote an older publication");
    await samplingPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    assert.deepEqual(await links(samplingPage.locator(".post-card a")), sampled, "pageshow preserves this document's selection");
    await sampling.close();
  }
  assert.notDeepEqual(samples[0], samples[1], "controlled random streams can select different cards");
  for (const count of [1, 2, 3]) {
    const smallFixture = route => route.fulfill({ json: sampleFixture.slice(0, count) });
    await page.route("**/assets/posts.json", smallFixture);
    await goto(page, "index.html");
    await page.locator("[data-posts-ready]").waitFor();
    await assertSampledCards(page, sampleFixture.slice(0, count));
    await page.unroute("**/assets/posts.json", smallFixture);
  }
  let releaseHomeMetadata;
  const homeMetadata = new Promise(resolve => { releaseHomeMetadata = resolve; });
  const delayedHome = async route => { await homeMetadata; await route.fulfill({ json: sampleFixture }); };
  await page.route("**/assets/posts.json", delayedHome);
  await goto(page, "index.html");
  const fallbackLinks = page.locator(".post-card a");
  const fallbackHrefs = await links(fallbackLinks);
  await fallbackLinks.first().focus();
  const homeResponse = page.waitForResponse(response => response.url().endsWith("/assets/posts.json"));
  releaseHomeMetadata();
  await (await homeResponse).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator("[data-posts-ready]").count(), 0, "metadata waits for focused fallback cards");
  assert(await fallbackLinks.first().evaluate(node => node === document.activeElement));
  assert.deepEqual(await links(fallbackLinks), fallbackHrefs);
  await fallbackLinks.nth(1).focus();
  assert.equal(await page.locator("[data-posts-ready]").count(), 0, "moving within the list keeps fallback cards");
  await page.locator(".site-header .brand").focus();
  await page.locator("[data-posts-ready]").waitFor();
  await assertSampledCards(page, sampleFixture);
  assert(await page.locator(".site-header .brand").evaluate(node => node === document.activeElement), "pending render preserves focus outside the list");
  await page.unroute("**/assets/posts.json", delayedHome);
  console.log("PASS newest-15 random sampling, deterministic boundary/tie-break, small collections, stable pageshow and delayed keyboard focus");
  const optionalFixture = route => route.fulfill({ json: [
    { ...firstPost, slug: "fixture-legacy", title: "Dictogloss ABC", topic: undefined, lesson: undefined },
    { ...firstPost, slug: "fixture-invalid", topic: ["grammar"], lesson: "13" },
    { ...firstPost, slug: "fixture-unknown", topic: "unknown", lesson: -1 },
    { ...firstPost, slug: "fixture-valid", topic: "reading", lesson: 15 }
  ] });
  await page.route("**/assets/posts.json", optionalFixture);
  await goto(page, "articles.html");
  await page.locator("[data-posts-ready]").waitFor();
  await openFilters(page);
  assert.equal(await page.locator('[data-archive-topics] [data-topic="other"]').innerText(), "其他 3");
  assert.equal(await page.locator('[data-archive-lesson] option[value="general"]').innerText(), "通用（3）");
  assert.equal(await page.locator('[data-archive-lesson] option[value="15"]').innerText(), "第 15 課（1）");
  await page.locator("[data-archive-search]").fill("ｄＩＣＴＯＧＬＯＳＳ abc");
  assert.deepEqual(await links(page.locator(".post-card:visible a")), ["article-fixture-legacy.html"]);
  await page.unroute("**/assets/posts.json", optionalFixture);

  let releaseMetadata;
  const delayedMetadata = new Promise(resolve => { releaseMetadata = resolve; });
  const delayedFixture = async route => { await delayedMetadata; await route.fulfill({ json: posts }); };
  await page.route("**/assets/posts.json", delayedFixture);
  await goto(page, "articles.html");
  await openFilters(page);
  await page.locator('[data-archive-topics] [data-topic="grammar"]').click();
  await page.locator("[data-archive-lesson]").selectOption("14");
  await page.locator("[data-archive-search]").fill("定義");
  await page.locator("[data-archive-search]").dispatchEvent("compositionstart");
  await page.locator("[data-archive-search]").fill("尚未完成的組字");
  await page.locator('[data-archive-topics] [data-topic="grammar"]').focus();
  releaseMetadata();
  await page.locator("[data-posts-ready]").waitFor();
  assert.equal(await page.locator(".post-card:visible").count(), posts.filter(post => post.topic === "grammar" && post.lesson === 14 && `${post.title} ${post.summary}`.includes("定義")).length);
  assert.equal(await page.locator("[data-archive-lesson]").inputValue(), "14");
  assert.equal(await page.locator('[data-archive-topics] [data-topic="grammar"]').evaluate(node => document.activeElement === node), true);
  await page.locator("[data-archive-search]").dispatchEvent("compositionend");
  assert.equal(await page.locator(".post-card:visible").count(), 0);
  await page.unroute("**/assets/posts.json", delayedFixture);
  console.log("PASS archive topic/lesson/search AND filters, IME, keyboard, live refresh, and optional metadata recovery");
  for (const bad of [
    [],
    [...posts, { ...firstPost, slug: "../unsafe" }],
    [...posts, { ...firstPost, slug: "bad-date", publishedAt: "2026-02-30" }],
    [...posts, firstPost]
  ]) {
    const invalidPosts = route => route.fulfill({ json: bad });
    await page.route("**/assets/posts.json", invalidPosts);
    await goto(page, "index.html");
    await assertCards(page, sortedPosts.slice(0, 3));
    assert.equal(await page.locator("[data-posts-ready]").count(), 0);
    await goto(page, "articles.html");
    await assertCards(page, sortedPosts);
    assert.equal(await page.locator("[data-posts-ready]").count(), 0);
    await openFilters(page);
    await page.locator('[data-archive-topics] [data-topic="grammar"]').click();
    assert.equal(await page.locator(".post-card:visible").count(), posts.filter(post => post.topic === "grammar").length);
    await page.unroute("**/assets/posts.json", invalidPosts);
  }
  const failedFetch = route => route.fulfill({ status: 503 });
  await page.route("**/assets/posts.json", failedFetch);
  await page.route("**/assets/lesson-navigation.json", failedFetch);
  await goto(page, "index.html");
  assert.equal(await picker.isDisabled(), true);
  assert.equal(await picker.inputValue(), String(classLesson));
  assert.equal(await resume.isVisible(), false);
  assert.equal(await selectedHub.getAttribute("href"), classHub);
  assert.deepEqual(await links(chapterLinks), classLinks);
  await assertCards(page, sortedPosts.slice(0, 3));
  await goto(page, "articles.html");
  await assertCards(page, sortedPosts);
  await archiveFilters(page);
  await page.unroute("**/assets/posts.json", failedFetch);
  await page.unroute("**/assets/lesson-navigation.json", failedFetch);
  const noScript = await isolatedContext({ javaScriptEnabled: false });
  const staticPage = await noScript.newPage();
  await goto(staticPage, "index.html");
  assert.deepEqual(await links(staticPage.locator(".home-module-nav a")), classLinks);
  assert.equal(await staticPage.locator("[data-selected-hub]").getAttribute("href"), classHub);
  await assertCards(staticPage, sortedPosts.slice(0, 3));
  await staticPage.locator(".post-card a").first().click();
  await assertReader(staticPage, firstPost);
  await staticPage.locator(".reader-returns a").first().click();
  await assertCards(staticPage, sortedPosts);
  assert.equal(await staticPage.locator("[data-archive-controls]").isVisible(), false);
  for (const [index, post] of sortedPosts.entries()) {
    const row = staticPage.locator(".post-card").nth(index);
    assert.equal(await row.getAttribute("data-topic"), post.topic);
    assert.equal(await row.getAttribute("data-lesson"), String(post.lesson ?? "general"));
    assert.match(await row.locator(".post-meta").innerText(), new RegExp(topicLabels[post.topic]));
    assert.match(await row.locator(".post-meta").innerText(), new RegExp(post.lesson ? `第 ${post.lesson} 課` : "通用"));
  }
  await goto(staticPage, "chapter-15-notes.html");
  assert.deepEqual(await links(staticPage.locator(".lesson-quick-sections a")), classLinks);
  await staticPage.locator('.book-secondary-nav a[href="chapter-15-flashcards.html"]').click();
  await staticPage.waitForURL(base + "chapter-15-flashcards.html");
  await noScript.close();
  console.log("PASS article metadata, publication sorting, links, attribution, and static fallbacks");

  await home(page);
  const summary = page.locator(".site-utilities > summary");
  for (const [trigger, modal] of [
    [".learning-guide-open", ".learning-guide-dialog"],
    ["[data-install-app]", ".install-app-dialog"],
    [".pwa-status", ".pwa-offline-dialog"]
  ]) {
    await summary.focus();
    await page.keyboard.press("Enter");
    const button = page.locator(`.site-utility-panel ${trigger}`);
    await button.focus();
    await page.keyboard.press("Enter");
    const openDialog = page.locator(`${modal}[open]`);
    await openDialog.waitFor();
    assert.equal(await page.locator(".site-utilities").getAttribute("open"), "");
    await page.keyboard.press("Escape");
    await openDialog.waitFor({ state: "hidden" });
    await page.waitForFunction(selector => document.activeElement.matches(selector), `.site-utility-panel ${trigger}`);
    assert.equal(await button.isVisible(), true);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".site-utilities").getAttribute("open"), null);
    assert.equal(await summary.evaluate(node => node === document.activeElement), true);
  }
  console.log("PASS keyboard opening, dialog Escape, visible trigger focus, and disclosure Escape");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await summary.click();
  await lessonTitle.click();
  assert.equal(await page.locator(".site-utilities").getAttribute("open"), null);
  await summary.click();
  await siteLinks.filter({ hasText: "文章" }).click();
  await page.waitForURL(base + "articles.html");

  const touchContext = await isolatedContext({ hasTouch: true, isMobile: true });
  try {
    const touchPage = await touchContext.newPage();
    await home(touchPage);
    const menu = touchPage.locator(".site-utilities");
    await menu.locator("summary").tap();
    await menu.locator(".site-utility-panel").tap({ position: { x: 4, y: 4 } });
    assert.equal(await menu.getAttribute("open"), "");
    await menu.locator(".pwa-status").tap();
    await touchPage.locator(".pwa-offline-dialog[open] [data-offline-close]").tap();
    assert.equal(await menu.getAttribute("open"), "", "closing the dialog must preserve its menu");
    await touchPage.waitForFunction(() => document.activeElement.matches(".site-utility-panel .pwa-status"));
    const blank = { x: 6, y: 125 };
    assert(await touchPage.evaluate(({ x, y }) => {
      const target = document.elementFromPoint(x, y);
      return target && !target.closest(".site-utilities, a, button, summary, label, input");
    }, blank), "dismissal must work on non-interactive space");
    await touchPage.touchscreen.tap(blank.x, blank.y);
    assert.equal(await menu.getAttribute("open"), null);
    assert.equal(touchPage.url(), base + "index.html");
  } finally { await touchContext.close(); }
  console.log("PASS outside-click navigation and touch dismissal with dialog focus restoration");

  async function pendingBadge() {
    const trigger = page.locator(".site-utilities > summary");
    const before = await trigger.boundingBox();
    const accessibleBefore = await trigger.ariaSnapshot();
    await trigger.evaluate(node => {
      node.setAttribute("aria-describedby", "existing-tools-description");
      const note = document.createElement("span");
      note.id = "existing-tools-description";
      note.hidden = true;
      note.textContent = "工具選單";
      node.closest("details").after(note);
    });
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "JPY5_OFFLINE_STATUS", ready: true, updateAvailable: true } })));
    const badge = trigger.locator(".pwa-update-badge");
    const status = page.locator(".site-utility-panel .pwa-status");
    const inlineBadge = status.locator(".pwa-update-badge");
    assert.equal(await badge.count(), 1);
    assert.equal(await badge.isVisible(), true);
    assert.equal(await badge.getAttribute("aria-hidden"), "true");
    assert.equal(await inlineBadge.count(), 1);
    assert.equal(await inlineBadge.isVisible(), false, "inline badge stays inside the closed menu");
    assert.equal(await trigger.getAttribute("aria-describedby"), "existing-tools-description offline-update-notice");
    assert.match(accessibleBefore, /工具/);
    assert.equal(await trigger.ariaSnapshot(), accessibleBefore, "badge must preserve the summary's accessible name");
    assert.equal(await page.locator("#offline-update-notice").getAttribute("role"), "status");
    assert.equal(await page.locator("#offline-update-notice").getAttribute("aria-live"), "polite");
    assert.equal(await page.locator(".site-utilities #offline-update-notice").count(), 0);
    assert.equal(await page.locator(".site-utilities").getAttribute("open"), null);
    assert.deepEqual(await trigger.boundingBox(), before, "badge must not move or resize the tools control");
    const bounds = await badge.boundingBox();
    assert(bounds.x >= before.x + before.width / 2 && bounds.y < before.y, "badge belongs on the upper-right corner");
    assert(bounds.x + bounds.width <= await page.evaluate(() => innerWidth), "badge must fit the viewport");
    const colors = await badge.evaluate(node => {
      const style = getComputedStyle(node);
      return { color: style.color, background: style.backgroundColor, pointerEvents: style.pointerEvents };
    });
    assert.deepEqual(colors, { color: "rgb(255, 255, 255)", background: "rgb(197, 34, 51)", pointerEvents: "none" });
    await trigger.click();
    assert.equal(await inlineBadge.isVisible(), true);
    assert.equal(await inlineBadge.textContent(), "1");
    assert.equal(await page.getByRole("button", { name: "離線內容有更新", exact: true }).count(), 1);
    const labelBounds = await status.locator(".pwa-status-label").boundingBox();
    const inlineBounds = await inlineBadge.boundingBox();
    assert(inlineBounds.x >= labelBounds.x + labelBounds.width && inlineBounds.x - labelBounds.x - labelBounds.width <= 10,
      "inline badge sits immediately after the label");
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "JPY5_OFFLINE_STATUS", ready: true, updateAvailable: false } })));
    assert.equal(await badge.isVisible(), false);
    assert.equal(await inlineBadge.isVisible(), false);
    assert.equal(await trigger.getAttribute("aria-describedby"), "existing-tools-description");
    assert.equal(await page.locator("#offline-update-notice").textContent(), "");
    await page.keyboard.press("Escape");
  }

  async function noOverflow(width, selector) {
    const sizing = await page.evaluate(selector => ({
      document: document.documentElement.scrollWidth, viewport: innerWidth,
      linkBounds: Array.from(document.querySelectorAll(selector), node => {
        const bounds = node.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, bottom: bounds.bottom };
      })
    }), selector);
    assert(sizing.document <= sizing.viewport + 1, `${page.url()} overflows at ${width}px`);
    assert(sizing.linkBounds.every(({ left, right }) => left >= 0 && right <= width), `navigation clips at ${width}px`);
    return sizing.linkBounds;
  }
  const surfaces = [
    ["home", "index.html", ".home-module-nav a"],
    ["article", readerPath(firstPost), ".reader-practice a"],
    ["archive", "articles.html", ".post-card a"],
    ["midterm", "midterm.html", ".site-nav a"],
    ["study", "chapter-18-history.html", ".lesson-quick-sections a"]
  ];
  for (const [layout, width, height] of [["desktop", 1440, 1000], ["mobile", 390, 844], ["narrow", 320, 780], ["tablet", 768, 1024]]) {
    await page.setViewportSize({ width, height });
    for (const theme of ["light", "dark"]) {
      await setVisit(page, "null");
      await home(page);
      await selectTheme(page, theme);
      let headerLayout;
      for (const [name, file, selector] of surfaces) {
        if (name !== "home") await goto(page, file);
        await page.locator(selector).first().waitFor();
        if (name === "midterm") await page.locator(".mt-review-tabs").waitFor();
        if (name === "study") await selectTheme(page, theme);
        await assertSiteNavigation(page, file);
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme, file);
        const bounds = await noOverflow(width, selector);
        if (name !== "study") {
          await noOverflow(width, ".site-nav a");
          const layout = await page.locator(".site-header").evaluate(header =>
            [header, ...header.querySelectorAll(".brand, .site-nav a, .site-utilities > summary")].map(node => {
              const bounds = node.getBoundingClientRect();
              return [bounds.x, bounds.y, bounds.width, bounds.height].map(value => Math.round(value));
            }));
          if (name === "home") headerLayout = layout;
          else assert.deepEqual(layout, headerLayout, `${file} must match the homepage header at ${width}px`);
        }
        if (name === "home" && width === 390) assert(bounds.every(({ bottom }) => bottom < height), "all five study links must fit in the initial mobile viewport");
        await pendingBadge();
        await summary.click();
        await noOverflow(width, ".site-utility-panel button,.site-utility-panel a");
        assert.equal(await page.locator(".site-utility-panel .pwa-status").isVisible(), true);
        await page.keyboard.press("Escape");
        if (name === "archive") {
          await noOverflow(width, ".archive-controls input,.archive-controls select,.archive-controls button");
          assert.equal(await page.locator(".post-list").evaluate(node => getComputedStyle(node).gridTemplateColumns.split(" ").length), 1);
        }
        if (screenshots && (layout === "desktop" || layout === "mobile")) {
          await page.screenshot({ path: join(screenshots, `${name}-${layout}-${theme}.png`) });
        }
      }
    }
  }
  await context.close();
  console.log("PASS light and dark at 320, 390, 768 and 1440 px, including all shortcuts above the fold at 390×844");

  const offline = await isolatedContext({ serviceWorkers: "allow" });
  const onlinePage = await offline.newPage();
  await home(onlinePage);
  await onlinePage.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector(".pwa-status")?.dataset.state === "online");
  await onlinePage.locator(".site-utilities > summary").click();
  await onlinePage.locator(".pwa-status").click();
  await onlinePage.locator("[data-offline-download]").click();
  await onlinePage.waitForFunction(() => document.querySelector(".pwa-status")?.dataset.state === "ready", null, { timeout: 90000 });
  await onlinePage.close();
  await offline.setOffline(true);
  const freshHome = await offline.newPage();
  await home(freshHome);
  await assertClassUpdate(freshHome);
  assert.equal(await freshHome.locator("[data-home-lesson-picker] select").inputValue(), String(classLesson));
  assert.deepEqual(await links(freshHome.locator(".home-module-nav a")), classLinks);
  await freshHome.locator("[data-posts-ready]").waitFor();
  await assertSampledCards(freshHome);
  const freshArchive = await offline.newPage();
  await goto(freshArchive, "articles.html");
  await freshArchive.locator("[data-posts-ready]").waitFor();
  await assertCards(freshArchive, sortedPosts);
  await archiveFilters(freshArchive);
  for (const post of posts) {
    const freshReader = await offline.newPage();
    await goto(freshReader, readerPath(post));
    await assertReader(freshReader, post);
    const related = freshReader.locator(".reader-practice a").first();
    const reading = (await related.getAttribute("href")).match(/^chapter-(\d+)-reading\.html$/);
    await related.click();
    if (reading) {
      await waitForVisit(freshReader, Number(reading[1]), "reading");
      await freshReader.locator("#reading-stage .translation-original").first().waitFor();
    } else {
      await freshReader.locator(".lesson-quick-sections .active").waitFor();
    }
    await freshReader.close();
  }
  await offline.close();
  console.log("PASS fresh tabs offline after explicit download: home, archive, every reader and related study links");
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
