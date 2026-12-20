import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { chromium } from "playwright";

// Check what is actually rendered, including sentences split by grammar and audio controls.
const browser = await chromium.launch({channel: process.env.JPY5_BROWSER_CHANNEL || "msedge"});
const page = await browser.newPage({serviceWorkers: "block"});
const errors = [];
page.on("pageerror", error => errors.push(error.message));
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  const file = url.pathname.slice(1);
  return url.origin === "http://localhost" && /^(chapter-\d+-\w+\.html|assets\/[\w.-]+\.(?:js|mjs|css|json))$/.test(file)
    ? route.fulfill({path: file}) : route.abort();
});

async function check(selector, lesson) {
  const lines = await page.locator(selector).evaluateAll(nodes => nodes.map(node => {
    const copy = node.cloneNode(true);
    const invalid = [...copy.querySelectorAll("ruby")].some(ruby =>
      ruby.querySelector("ruby") || !ruby.querySelector(":scope > rt")?.textContent.trim());
    copy.querySelectorAll("rt,rp").forEach(part => part.remove());
    const text = copy.textContent.trim();
    copy.querySelectorAll("ruby, .cloze-blank").forEach(part => part.remove());
    return {text, invalid, bare: copy.textContent.trim()};
  }));
  assert(lines.length, lesson + " missing " + selector);
  for (const {text, invalid, bare} of lines) {
    assert(!invalid, lesson + " invalid ruby in " + text);
    assert.doesNotMatch(bare, /[一-龯々]/u, lesson + " missing reading in " + text);
  }
  return lines.map(line => line.text);
}

try {
  const pronunciation = {window: {}};
  vm.runInNewContext(await readFile("assets/pronunciation.js", "utf8"), pronunciation);
  const {getPronunciationText} = pronunciation.window.JPY5Pronunciation;
  let words = 0;
  for (let n = 13; n <= 20; n++) {
    const prefix = n === 13 ? "" : "ch" + n + "-";
    const scope = {window: {}};
    vm.runInNewContext(await readFile("assets/" + prefix + "vocabulary-data.js", "utf8"), scope);
    const {items} = scope.window.JPY5_VOCABULARY;
    for (const item of items) {
      assert(getPronunciationText(item), n + " disabled pronunciation for " + item.id);
      assert.match(item.kana, /[ぁ-ゖァ-ヺ]/u, n + " word " + item.id);
      assert.doesNotMatch(item.kana, /[|]|／[）／]/u);
    }
    words += items.length;
    if (n === 19) assert.equal(items.find(w => w.written === "新入部員").kana, "しんにゅうぶいん");

    const open = section => page.goto("http://localhost/chapter-" + n + "-" + section + ".html");
    await open("notes");
    await check(".note-card .example-jp", n);
    if (n === 14) {
      const john = page.locator(".example-jp").filter({hasText: "ジョンさん"}).filter({hasText: "日本人"});
      assert.deepEqual(await john.locator("rt").allTextContents(), ["かあ", "にほんじん", "にほんご", "じょうず"]);
    }
    await open("reading");
    await check("[data-reading-sentence], .reader-article-heading h1", n);
    await open("textbook");
    const selector = ".dialogue-row > b, .dialogue-row > p";
    const withKana = await check(selector, n);
    if (n === 17) {
      const readings = await page.locator(".dialogue-row rt").allTextContents();
      assert(readings.includes("おかあさん") && readings.includes("おとうさん"));
    }
    await page.locator("#furigana-toggle").evaluate(button => button.click());
    assert.equal(await page.locator(".dialogue-row ruby").count(), 0);
    assert.deepEqual(await page.locator(selector).evaluateAll(nodes => nodes.map(node => node.textContent.trim())), withKana);
    await page.locator("#furigana-toggle").evaluate(button => button.click());
    if (n === 15 || n === 16) {
      await page.locator('[data-mode="focus"]').first().evaluate(button => button.click());
      assert.deepEqual(await check(".focus-card h3", n), await page.evaluate(() => window.JPY5_CONVERSATION.items.map(x => x.jp)));
      await page.locator('[data-mode="cloze"]').first().evaluate(button => button.click());
      await check(".cloze-list .dialogue-row > p", n);
    }
  }
  assert.deepEqual(errors, []);
  console.log("Verified passage, dialogue and grammar example coverage for lessons 13–20 and kana fields for " + words + " vocabulary entries.");
} finally {
  await browser.close();
}
