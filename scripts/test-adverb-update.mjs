// Compare the working tree to a previous published Git revision and exercise
// the actual service-worker update, learner-data retention, and offline pages.
// Defaults to the published revision preceding public lesson 14 adverbs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import vm from "node:vm";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = process.cwd(), previousRef = process.env.JPY5_PREVIOUS_REF || "2cb386d9fe158d8ccc18b6d43c3f09d93afd8fee";
// Serve every changed package dependency from the old release during install.
// Otherwise an unrelated shared-script fix makes the old integrity check fail.
const decode = source => { const context={self:{}}; vm.runInNewContext(source,context); return context.self.JPY5_OFFLINE_MANIFEST; };
const oldManifest=decode(execFileSync('git',['show',`${previousRef}:assets/offline-assets.js`],{encoding:'utf8'}));
const newManifest=decode(await readFile('assets/offline-assets.js','utf8'));
const changed = [...new Set(['sw.js','assets/offline-assets.js','chapter-13-vocabulary.html',...oldManifest.assets.filter(file=>oldManifest.hashes[file]!==newManifest.hashes[file])])];
const oldFiles = new Map(changed.map(file => [file, execFileSync("git", ["show", `${previousRef}:${file}`], { cwd: root })]));
const previousVersion = oldFiles.get("assets/offline-assets.js").toString().match(/version: "([^"]+)"/)[1];
const nextVersion = (await readFile(resolve(root, "assets/offline-assets.js"), "utf8")).match(/version: "([^"]+)"/)[1];
assert.notEqual(previousVersion, nextVersion, "Regenerate the offline manifest; choose a revision preceding this release.");
const exerciseMarkup = html => {
  const node = new DOMParser().parseFromString(html, "text/html").querySelector("#teacher-adverbs");
  node?.removeAttribute("hidden");
  return node?.outerHTML ?? null;
};
const currentExercise = () => {
  const node = document.querySelector("#teacher-adverbs").cloneNode(true);
  node.removeAttribute("hidden");
  node.querySelectorAll(".internet-required, .exercise-question-guidance").forEach(note => note.remove());
  return node.outerHTML;
};
let serveNew = false;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async (request, response) => {
  try {
    const requested = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (!requested.startsWith("/jpy5/")) return response.writeHead(404).end();
    const file = requested.slice("/jpy5/".length) || "index.html";
    const path = resolve(root, file);
    if (!path.startsWith(`${root}${sep}`)) return response.writeHead(403).end();
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", types[extname(path)] || "application/octet-stream");
    response.end(!serveNew && oldFiles.has(file) ? oldFiles.get(file) : await readFile(path));
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/jpy5/`;
const browser = await chromium.launch({ headless: true, channel: process.env.JPY5_BROWSER_CHANNEL || 'msedge' });
const context = await browser.newContext();
await context.route('https://**/*',route=>route.abort());
const page = await context.newPage();
try {
  await page.goto(`${base}chapter-13-vocabulary.html`);
  await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector('.pwa-status')?.dataset.state === 'online');
  async function openOffline() {
    if (!await page.locator('.pwa-status').isVisible()) await page.locator('.site-utilities > summary').click();
    await page.locator('.pwa-status').click();
  }
  await openOffline();
  await page.locator('[data-offline-download]').click();
  await page.waitForFunction(() => document.querySelector('.pwa-status')?.dataset.state === 'ready', null, {timeout:90000});
  await page.locator('[data-offline-close]').click();
  const previousExercise = await page.evaluate(exerciseMarkup, oldFiles.get("chapter-13-vocabulary.html").toString());
  assert.equal(await page.evaluate(currentExercise), previousExercise, "Initial page must match the previous published revision.");
  await page.goto(`${base}chapter-14-vocabulary.html`);
  const previous14 = oldFiles.get("chapter-14-vocabulary.html").toString();
  const oldCards = (previous14.match(/class="teacher-adverb-card"/g) || []).length;
  if (!oldCards) assert.equal(await page.locator('[data-teacher-content]').textContent(),'');
  assert.equal(await page.locator('.teacher-adverb-card').count(),oldCards);
  const installed = await page.evaluate(currentExercise);
  await page.evaluate(() => {
    localStorage.setItem("jpy5.chapter14.teacherUpdateSentinel", JSON.stringify({ attempts: 3, starred: ["keep"] }));
    localStorage.setItem("jpy5.chapter20.teacherUpdateSentinel", "retained");
  });
  serveNew = true;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForFunction(() => document.querySelector('[data-offline-download]')?.hidden === false, null, {timeout:60000});
  // A detected version never replaces the installed package without consent.
  assert.equal(await page.evaluate(currentExercise), installed);
  await openOffline();
  await page.locator("[data-offline-download]").click();
  await page.waitForFunction(() => document.querySelector(".pwa-status")?.dataset.state === "ready", null, { timeout: 60000 });
  await page.locator("[data-offline-close]").click();
  const utilities = page.locator(".site-utilities[open] > summary");
  if (await utilities.count()) await utilities.click();
  await page.locator('.adverb-jump').click();
  await page.locator("#teacher-adverbs").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("jpy5.chapter14.teacherUpdateSentinel")), '{"attempts":3,"starred":["keep"]}');
  assert.equal(await page.evaluate(() => localStorage.getItem("jpy5.chapter20.teacherUpdateSentinel")), "retained");
  await context.setOffline(true);
  for (let lesson = 13; lesson <= 20; lesson++) {
    await page.goto(`${base}chapter-${lesson}-vocabulary.html`);
    assert(await page.locator('#teacher-adverbs').isHidden());
    await page.locator('.adverb-jump').click();
    await page.locator('#teacher-adverbs').waitFor();
    if(lesson===14){
      assert(await page.locator('#teacher-adverbs > .teacher-adverb-grid:first-child').isVisible());
      assert.equal(await page.locator('[data-teacher-content],[data-teacher-login]').count(),0);
      assert.equal(await page.locator('.teacher-adverb-card').count(),4);
      assert.equal(await page.locator('.adverb-ja').count(),8);
      assert.equal(await page.locator('.teacher-question-list > li').count(),7);
    }
    assert.equal(await page.locator("[data-lesson-target][href$='#teacher-adverbs']").count(), 8, `Lesson ${lesson} missing from updated offline cache`);
    const expected = await page.evaluate(exerciseMarkup, await readFile(resolve(root, `chapter-${lesson}-vocabulary.html`), "utf8"));
    assert.equal(await page.evaluate(currentExercise), expected, `Lesson ${lesson}: offline content must match the corrected release`);
    assert.equal(await page.locator('#teacher-adverbs .exercise-question-guidance').count(),
      await page.locator('#teacher-adverbs .teacher-question-list > li').count(), `Lesson ${lesson}: Chinese guidance loads offline`);
    const first = page.locator("#teacher-adverbs [data-answer-toggle]").first();
    const answerId = await first.getAttribute("aria-controls");
    await first.click();
    assert.equal(await page.locator(`#${answerId}`).isVisible(), true, `Lesson ${lesson}: offline answer control`);
    await first.click();
  }
  const cold=await context.newPage();
  await cold.goto(`${base}chapter-14-vocabulary.html`);
  assert.equal(await cold.locator('#teacher-adverbs').isHidden(),true);
  await cold.locator('.adverb-jump').click();
  await cold.locator('#teacher-adverbs [data-answer-toggle]').first().click();
  assert.equal(await cold.locator('#adverb-answer-1').isVisible(),true);
  await cold.goto(`${base}chapter-14-notes.html`);
  assert.equal(await cold.locator('[data-teacher-grammar]').count(),11);
  assert.equal(await cold.locator('[data-teacher-grammar][open]').count(),0);
  assert.equal(await cold.locator('[data-teacher-grammar] .teacher-example').count(),91);
  console.log(`Installed-app update passed: ${previousVersion} → ${nextVersion}; all eight adverb supplements work offline and learner records remain intact.`);
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
