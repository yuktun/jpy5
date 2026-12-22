import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import vm from "node:vm";
import { chromium } from "playwright";
import { createMock, groupPoints, isFixed, itemKey, score } from "../assets/midterm-engine.mjs";
import { buildPaper } from "../assets/midterm-paper.mjs";

const context = { window: {} };
for (const name of ["priority", "wide"]) {
  vm.runInNewContext(await readFile(`assets/midterm-${name}.js`, "utf8"), context);
}
const { MIDTERM_PRIORITY, MIDTERM_WIDE } = context.window;
const groups = [...MIDTERM_PRIORITY.groups.map(group => ({ ...group, priority: true })),
  ...MIDTERM_WIDE.groups.map(group => ({ ...group, priority: false }))];
const groupById = new Map(groups.map(group => [group.id, group]));
const paperRows = buildPaper(MIDTERM_PRIORITY.groups,MIDTERM_WIDE.groups);
const paperSlots = rows => new Map(rows.flatMap(row => [...row.context,...row.parts]).filter(part => typeof part === "object").map(slot => [slot.id,slot]));
const allPaperSlots = paperSlots(paperRows);
const quizRows = paperRows.filter(row => row.section === "quiz");
const quizSlots = paperSlots(quizRows);
const allChapters = [13, 14, 15, 16];
assert.equal(groupById.size, groups.length);
assert.equal(MIDTERM_PRIORITY.cards.length,20);
for (const card of MIDTERM_PRIORITY.cards) {
  assert(card.word && card.reading && card.meaning && card.front && card.back);
  const group = groupById.get(card.groupId);
  assert(group?.section === "quiz");
  assert(group.items[card.itemIndex].originalId.startsWith("II-"));
}
for (const percentage of [40, 60, 80, 100]) {
  for (const points of [10, 20, 30, 40]) {
    for (const chapters of [allChapters, [13], [14], [15], [16]]) {
      const picked = createMock(groups, { chapters, percentage, points });
      if (!picked) {
        assert.notDeepEqual(chapters, allChapters, "all-chapters pool should always be sufficient");
        continue;
      }
      assert.equal(picked.reduce((sum, group) => sum + groupPoints(group), 0), points);
      assert.equal(picked.filter(group => group.priority && !group.variant).reduce((sum, group) => sum + groupPoints(group), 0), points * percentage / 100);
      assert(picked.every(group => chapters.includes(group.chapter) && !group.dictation));
      assert.equal(picked.length, new Set(picked.map(group => group.id)).size);
      if (chapters === allChapters && points === 20 && percentage !== 100) assert(picked.some(group => group.variant));
    }
  }
}
const sample = [{ id: "g", items: [{ answer: "猫", accept: ["猫", "ねこ"], points: 2 }, { answer: "例" }] }];
assert.equal(createMock(sample, { chapters: [13], percentage: 40, points: 10 }), null);
const pending = score(sample, { "g:0": " ねこ " }, {});
assert.equal(pending.auto, 2);
assert.equal(pending.pending, 1);
assert.equal(score(sample, { "g:0": "ねこ" }, { "g:1": 0 }).wrong.length, 1);
assert.equal(score(sample, { "g:0": "ねこ" }, { "g:1": 1 }).earned, 3);

// The public-only local preview must already be running.
const url = process.env.JPY5_TEST_URL ?? "http://127.0.0.1:8000";
const browser = await chromium.launch();
const errors = [];
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
page.on("dialog", dialog => dialog.accept());
page.on("pageerror", error => errors.push(error.message));
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("jpy5-midterm-v1")));
const open = async () => {
  await page.goto(`${url}/midterm.html`);
  await page.locator('[data-review-mode="focus"]').click();
  await page.locator('[data-focus-action="advanced"]').click();
  await page.locator('[data-mode="original"]').waitFor();
};
const click = action => page.locator(`[data-action="${action}"]`).first().click();
const paperRoot = page.locator("#mt-paper-rows");
const slot = id => paperRoot.locator(`[data-paper-slot="${id}"]`);
const row = id => paperRoot.locator(`[data-paper-row="${id}"]`);
const global = page.locator("[data-paper-show]");
const tab = name => page.locator(`[data-review-mode="${name}"]`);
const scope = name => page.locator(`[data-paper-scope="${name}"]`);
const openSlots = () => paperRoot.locator('[data-paper-slot][aria-pressed="true"]');
const scrollToRow = async id => {
  await row(id).evaluate(element => window.scrollTo({top:window.scrollY+element.getBoundingClientRect().top-document.querySelector(".mt-review-sticky").getBoundingClientRect().height-2,behavior:"instant"}));
  await page.waitForFunction(id => {
    const state = JSON.parse(localStorage.getItem("jpy5-midterm-paper-v1"));
    return state?.anchors?.[state.scope]?.id === id;
  },id);
};
const anchored = id => page.waitForFunction(id => {
  const node = document.querySelector(`[data-paper-row="${id}"]`);
  return node && Math.abs(node.getBoundingClientRect().top-document.querySelector(".mt-review-sticky").getBoundingClientRect().bottom) < 12;
},id);
const answer = async (group, index, answerValue) => {
  const key = itemKey(group, index);
  const inputs = page.locator(`[data-answer="${key}"]`);
  if (await inputs.first().getAttribute("type") === "radio") {
    await inputs.evaluateAll((nodes, value) => {
      const chosen = nodes.find(node => node.value === value);
      if (chosen) chosen.click();
    }, answerValue);
  } else await inputs.first().fill(answerValue);
};
try {
  await page.goto(url);
  await page.getByRole("link", { name: /期中考溫習/ }).click();
  await paperRoot.locator("[data-paper-row]").first().waitFor();
  assert.equal(await paperRoot.locator("[data-paper-row]").count(),282);
  assert.equal(await paperRoot.locator("[data-paper-slot]").count(),allPaperSlots.size);
  assert.equal(await page.locator(".mt-paper-count").innerText(),"282 題");
  assert.equal(await page.locator("#midterm-advanced").isVisible(), false);
  assert.equal(await page.locator("[data-review-mode]").count(), 3);
  assert.equal(await openSlots().count(),0);
  assert.equal(await paperRoot.locator(".mt-paper-explanation:not([hidden])").count(),0);
  assert.equal(await slot("13:quiz:II-1:1").textContent(),"甘党");
  await slot("13:quiz:II-1:1").focus();
  await page.keyboard.press("Enter");
  assert.equal(await slot("13:quiz:II-1:1").textContent(),"甘党（あまとう）");
  const explanation = row("13:quiz:II-1").locator(".mt-paper-explanation");
  assert.equal(await explanation.isVisible(),true);
  assert.equal(await explanation.getAttribute("open"),null);
  await slot("13:quiz:II-1:1").click();
  assert.equal(await explanation.isVisible(),false);
  const multi = row("14:quiz:III-1");
  await multi.locator("[data-paper-slot]").first().click();
  assert.equal(await slot("14:quiz:III-1:1").textContent(),"を");
  assert.equal(await slot("14:quiz:III-1:2").textContent(),"");
  assert.equal(await multi.locator(".mt-paper-explanation").isVisible(),false);
  await multi.locator("[data-paper-slot]").last().click();
  assert.equal(await slot("14:quiz:III-1:2").textContent(),"経て");
  assert.equal(await multi.locator(".mt-paper-explanation").isVisible(),true);
  const allAnchor = "14:quiz:III-1";
  await scrollToRow(allAnchor);
  await global.click();
  assert.equal(await openSlots().count(),allPaperSlots.size);
  assert.equal(await global.innerText(),"隱藏全部答案");
  await anchored(allAnchor);
  for (const [id,expected] of allPaperSlots) {
    assert.equal(await slot(id).textContent(),expected.kind === "term" ? `${expected.prompt}（${expected.answer}）` : expected.answer);
  }
  await global.click();
  await anchored(allAnchor);
  assert.equal(await openSlots().count(),0);
  await scope("quiz").click();
  assert.equal(await paperRoot.locator("[data-paper-row]").count(),81);
  assert.equal(await paperRoot.locator("[data-paper-slot]").count(),quizSlots.size);
  assert.equal(await paperRoot.locator('[data-paper-row*=":exercise:"]').count(),0);
  assert.equal(await paperRoot.locator(".mt-paper-dictation").count(),2);
  assert.match(await row("13:quiz:I-1").locator(".mt-paper-model").textContent(),/未經真人聽校/);
  assert.doesNotMatch(await row("13:quiz:I-1").locator(".mt-paper-prompt").textContent(),/I-1\.\s*[１1]）/);
  const quizAnchor = "14:quiz:VII-1";
  await scrollToRow(quizAnchor);
  await global.click();
  await anchored(quizAnchor);
  assert.equal(await openSlots().count(),quizSlots.size);
  await scope("all").click();
  await anchored(allAnchor);
  assert.equal(await openSlots().count(),quizSlots.size);
  assert.equal(await global.innerText(),"顯示全部答案");
  await global.click();
  await anchored(allAnchor);
  assert.equal(await openSlots().count(),allPaperSlots.size);
  await scope("quiz").click();
  await anchored(quizAnchor);
  await global.click();
  await anchored(quizAnchor);
  assert.equal(await openSlots().count(),0);
  await scope("all").click();
  await anchored(allAnchor);
  assert.equal(await openSlots().count(),allPaperSlots.size-quizSlots.size);
  await scope("quiz").click();
  await anchored(quizAnchor);
  await tab("cards").click();
  assert.equal(await page.locator("[data-paper-card]").count(),20);
  for (const reverse of [false,true]) {
    for (let i=0; i<MIDTERM_PRIORITY.cards.length; i++) {
      const card = MIDTERM_PRIORITY.cards[i];
      const cardButton = page.locator(`[data-paper-card="${i}"]`);
      assert.equal(await cardButton.locator(".mt-card-face").textContent(),reverse ? card.reading : card.word);
      const hint = await cardButton.locator(".mt-card-hint").textContent();
      assert(!hint.includes(card.word) && !hint.includes(card.reading));
      assert.match(hint,/＿＿/);
      assert.equal(await cardButton.locator(".mt-card-meaning").count(),0);
      await cardButton.click();
      assert.equal(await cardButton.locator(".mt-card-face").textContent(),reverse ? card.word : card.reading);
      assert.equal(await cardButton.locator(".mt-card-meaning").textContent(),card.meaning);
    }
    await page.locator("[data-card-direction]").click();
    assert.equal(await page.locator('[data-paper-card][aria-pressed="true"]').count(),0);
  }
  await tab("paper").click();
  await anchored(quizAnchor);
  await page.reload();
  await anchored(quizAnchor);
  assert.equal(await scope("quiz").getAttribute("aria-pressed"),"true");
  assert.equal(await openSlots().count(),0);
  await tab("focus").click();
  await page.locator('[data-focus-action="advanced"]').click();
  await page.locator('[data-mode="original"]').waitFor();
  assert.equal(await page.locator("[data-chapter]:checked").count(), 4);
  await page.locator('[data-chapter="16"]').uncheck();
  assert.deepEqual((await stored()).settings.chapters, [13,14,15]);
  await click("all");
  assert.equal(await page.locator("[data-chapter]:checked").count(), 4);
  await page.locator('[data-section="quiz"]').click();
  assert.equal(await page.getByRole("link", { name: /開啟原課次播放器/ }).count(), 1);
  const practice = (await stored()).drafts["original:quiz"];
  const fixedGroup = practice.groupIds.map(id => groupById.get(id)).find(group => group.items.every(isFixed));
  const position = practice.groupIds.indexOf(fixedGroup.id);
  await page.locator(`[data-action="goto"][data-index="${position}"]`).click();
  await answer(fixedGroup, 0, fixedGroup.items[0].accept[0]);
  await click("check");
  assert.equal(await page.locator(".mt-feedback[data-correct=true]").count(), 1);
  await click("home");
  await open();
  await page.locator('[data-key="original:quiz"]').click();
  assert.equal(await page.locator(".mt-feedback[data-correct=true]").count(), 1);
  await click("uncheck");
  await answer(fixedGroup, 0, "わざと間違った回答");
  await click("check");
  assert.equal(await page.locator(".mt-feedback[data-correct=false]").count(), 1);
  await click("submit");
  assert.equal((await stored()).history[0].groupIds.length, 1);
  await click("retry");
  assert.deepEqual((await stored()).drafts.retry.groupIds, [fixedGroup.id]);
  await answer(fixedGroup, 0, fixedGroup.items[0].accept[0]);
  await click("check");
  assert.equal(await page.locator(".mt-feedback[data-correct=true]").count(), 1);
  await click("submit");
  await click("home");
  await page.locator('[data-mode="variation"]').click();
  await page.locator("[data-practice-length]").selectOption("10");
  await page.locator('[data-section="grammar"]').click();
  assert.equal((await stored()).drafts["variation:grammar"].groupIds.length, 10);
  await click("home");
  await page.locator('[data-mode="mock"]').click();
  await click("start-mock");
  const mock = (await stored()).drafts.mock;
  const paper = mock.groupIds.map(id => groupById.get(id));
  assert.equal(paper.reduce((sum, group) => sum + groupPoints(group), 0), 20);
  assert.equal(paper.filter(group => group.priority && !group.variant).reduce((sum, group) => sum + groupPoints(group), 0), 8);
  assert.equal(await page.locator(".mt-feedback").count(), 0);
  for (let i = 0; i < paper.length; i++) {
    if (i > 0) await page.locator(`[data-action="goto"][data-index="${i}"]`).click();
    for (let j = 0; j < paper[i].items.length; j++) {
      const item = paper[i].items[j];
      await answer(paper[i], j, item.accept?.[0] ?? item.answer);
    }
    assert.equal(await page.locator(".mt-feedback").count(), 0);
  }
  await click("home");
  await open();
  await page.locator('[data-key="mock"]').click();
  await click("submit");
  assert.equal(await page.locator(".mt-result").count(), 1);
  assert.equal(await page.locator(".mt-feedback").count() > 0, true);
  let result = (await stored()).history[0];
  assert.equal(result.mode, "mock");
  if (paper.some(group => group.items.some(item => !isFixed(item)))) {
    await click("next-pending");
    assert(await page.locator("[data-selfmark]").count() > 0);
  }
  for (const group of paper) {
    if (!group.items.some(item => !isFixed(item))) continue;
    await page.locator(`[data-action="goto"][data-index="${paper.indexOf(group)}"]`).click();
    for (let i = 0; i < group.items.length; i++) {
      if (!isFixed(group.items[i])) await page.locator(`[data-selfmark="${itemKey(group,i)}"]`).selectOption(String(group.items[i].points ?? 1));
    }
  }
  result = (await stored()).history[0];
  const final = score(paper,result.answers,result.selfMarks);
  assert.equal(final.pending,0);
  assert.equal(final.earned, final.total);
  assert.match(await page.locator(".mt-score-value").innerText(), /100 \/ 100/);
  await page.locator('[data-view="history"]').click();
  assert.match(await page.locator(".mt-history-row").first().innerText(), /100\/100/);
  await page.locator('[data-view="review"]').click();
  assert.equal(await tab("focus").getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator("#midterm-advanced").isVisible(),false);
  assert.deepEqual(errors, []);
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mkdir("tmp", { recursive: true });
  await mobile.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("light")));
  await mobile.goto(`${url}/midterm.html`);
  await mobile.locator("#mt-paper-rows [data-paper-row]").first().waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await mobile.screenshot({ path: "tmp/midterm-paper-mobile-first.png" });
  await mobile.locator("#mt-paper-rows [data-paper-slot]").first().tap();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await mobile.screenshot({ path: "tmp/midterm-paper-mobile-answer.png" });
  await mobile.locator('[data-review-mode="cards"]').click();
  await mobile.screenshot({ path: "tmp/midterm-paper-mobile-cards.png" });
  const desktopPreview = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await desktopPreview.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("light")));
  await desktopPreview.goto(`${url}/midterm.html`);
  await desktopPreview.locator("#mt-paper-rows [data-paper-row]").first().waitFor();
  await desktopPreview.screenshot({ path: "tmp/midterm-paper-desktop-first.png" });
  await desktopPreview.locator("#mt-paper-rows [data-paper-slot]").first().click();
  await desktopPreview.screenshot({ path: "tmp/midterm-paper-desktop-answer.png" });
  const dark = await browser.newPage({ viewport: { width: 390,height: 844 }, isMobile: true, hasTouch: true });
  await dark.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("dark")));
  await dark.goto(`${url}/midterm.html`);
  await dark.locator("#mt-paper-rows [data-paper-row]").first().waitFor();
  assert.equal(await dark.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  await dark.screenshot({ path: "tmp/midterm-paper-dark.png" });
} finally {
  await browser.close();
}
console.log("282 original questions / 81 Quiz originals, every inline slot, 40 directed card pairs, scoped scroll restore, precise mixed scores and responsive workflows passed.");
