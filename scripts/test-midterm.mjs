import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import vm from "node:vm";
import { chromium } from "playwright";
import { createMock, groupPoints, isFixed, itemKey, score } from "../assets/midterm-engine.mjs";
import { buildPaper, paperTypes } from "../assets/midterm-paper.mjs";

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
const quizRows = paperRows.filter(row => row.section === "quiz");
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
const page = await browser.newPage({ viewport: { width: 1366, height: 620 } });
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
const show = page.locator("[data-paper-show]");
const hide = page.locator("[data-paper-hide]");
const section = page.locator("[data-paper-section-select]");
const choose = type => section.selectOption(type);
const tab = name => page.locator(`[data-review-mode="${name}"]`);
const scope = name => page.locator(`[data-paper-scope="${name}"]`);
const openSlots = () => paperRoot.locator('[data-paper-slot][aria-pressed="true"]');
const scrollToRow = async id => {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  await row(id).evaluate(element => window.scrollTo({top:window.scrollY+element.getBoundingClientRect().top-document.querySelector(".mt-review-sticky").getBoundingClientRect().height-2,behavior:"instant"}));
  await page.waitForFunction(id => {
    const state = JSON.parse(localStorage.getItem("jpy5-midterm-paper-v1"));
    return state?.anchors?.[state.scope]?.[state.section]?.id === id;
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
const cardCount = MIDTERM_PRIORITY.cards.length;
const sequential = Array.from({length:cardCount}, (_,index) => index);
const cardButton = target => target.locator("[data-paper-card]");
const cardControl = (target, name) => target.locator(`[data-card-${name}]`);
const cardOriginal = async target => Number(await cardButton(target).getAttribute("data-paper-card"));
const paperState = target => target.evaluate(() => JSON.parse(localStorage.getItem("jpy5-midterm-paper-v1")));
const cardId = original => {
  const card = MIDTERM_PRIORITY.cards[original];
  return `${card.groupId}:${card.itemIndex}`;
};
async function assertCard(target, original, position, reverse = false, open = false, total = cardCount) {
  const card = MIDTERM_PRIORITY.cards[original];
  const button = cardButton(target);
  const prompt = reverse ? card.reading : card.word;
  const solution = reverse ? card.word : card.reading;
  assert.equal(await button.count(),1);
  assert.equal(await button.isVisible(),true);
  assert.equal(await cardOriginal(target),original);
  assert.equal(await button.getAttribute("aria-pressed"),String(open));
  assert.match(await target.locator(".mt-card-index").textContent(),new RegExp(`\\b${position+1}\\s*/\\s*${total}\\b`));
  assert.equal(await button.locator(".mt-card-face").textContent(),open ? solution : prompt);
  assert.equal(await button.locator(".mt-card-hint").count(),0);
  assert.doesNotMatch(await button.textContent(),/＿＿|【|】|作答欄/);
  if (open) {
    assert.equal(await button.locator(".mt-card-prompt").textContent(),prompt);
    assert.equal(await button.locator(".mt-card-meaning").textContent(),card.meaning);
  } else {
    assert.equal(await button.locator(".mt-card-prompt,.mt-card-meaning").count(),0);
    const markup = await button.evaluate(element => element.outerHTML);
    assert(!markup.includes(solution),`closed card ${original} discloses its answer`);
    if (!prompt.includes(card.meaning)) assert(!markup.includes(card.meaning),`closed card ${original} discloses its meaning`);
  }
}
async function assertCardOrderMode(target, random, reverse = false) {
  assert.equal(await cardControl(target,"shuffle").getAttribute("aria-pressed"),String(random));
  assert.equal(await cardControl(target,"shuffle").textContent(),random ? "隨機次序" : "循序模式");
  assert.match(await cardControl(target,"direction").textContent(),reverse ? /^ひらがな → 漢字/ : /^漢字 → ひらがな/);
}
async function assertMarkedCards(target, originals, filtered = false) {
  const ids = originals.map(cardId);
  const state = await paperState(target);
  assert.deepEqual([...state.cardStarred].sort(),ids.sort());
  assert.equal(state.cardStarredOnly,filtered);
  const starred = originals.includes(await cardOriginal(target));
  const star = cardControl(target,"star");
  const filter = cardControl(target,"starred-only");
  assert.equal(await star.getAttribute("aria-pressed"),String(starred));
  assert.equal(await star.getAttribute("aria-label"),starred ? "已收藏" : "收藏");
  assert.match(await star.textContent(),starred ? /★.*已收藏/s : /☆.*收藏/s);
  assert.equal(await filter.getAttribute("aria-pressed"),String(filtered));
  assert.equal(await filter.isDisabled(),originals.length === 0);
  assert.match(await filter.getAttribute("aria-label"),filtered ? new RegExp(`全部.*${cardCount}`) : new RegExp(`只看收藏.*${originals.length}`));
  assert.match(await filter.textContent(),filtered ? /全部/ : /只看收藏/);
}
async function assertCardLayout(target, description, fitViewport = false) {
  const layout = await target.evaluate(fitViewport => {
    const bounds = [...document.querySelectorAll("[data-paper-card],[data-card-direction],[data-card-shuffle],[data-card-prev],[data-card-star],[data-card-starred-only],[data-card-next]")].map(element => element.getBoundingClientRect());
    return document.documentElement.scrollWidth <= innerWidth && bounds.length === 7 && bounds.every(rect => rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth+1 && (!fitViewport || (rect.top >= 0 && rect.bottom <= innerHeight+1)));
  },fitViewport);
  assert(layout,`flashcard layout: ${description}`);
}
async function captureCard(target, size, theme) {
  const button = cardButton(target);
  const index = await cardOriginal(target);
  await assertCardLayout(target,`${size}px/${theme} front`);
  await target.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  await target.screenshot({path:`tmp/midterm-cards-${size}-${theme}-front.png`});
  await button.click();
  await assertCard(target,index,0,false,true);
  await assertCardLayout(target,`${size}px/${theme} back`);
  await target.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  await target.screenshot({path:`tmp/midterm-cards-${size}-${theme}-back.png`});
  await button.click();
}
async function captureMarked(target, size, theme, original, position, fitViewport = false) {
  const star = cardControl(target,"star");
  const filter = cardControl(target,"starred-only");
  await star.click();
  await assertMarkedCards(target,[original]);
  await assertCard(target,original,position);
  await target.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  await assertCardLayout(target,`${size}/${theme} marked`,fitViewport);
  await target.screenshot({path:`tmp/midterm-cards-${size}-${theme}-marked.png`});
  await filter.click();
  await assertMarkedCards(target,[original],true);
  await assertCard(target,original,0,false,false,1);
  await target.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  await assertCardLayout(target,`${size}/${theme} filtered`,fitViewport);
  await target.screenshot({path:`tmp/midterm-cards-${size}-${theme}-filtered.png`});
  await filter.click();
  await star.click();
  await assertMarkedCards(target,[]);
  await assertCard(target,original,position);
}
try {
  await page.goto(url);
  await page.getByRole("link", { name: /期中考溫習/ }).click();
  await paperRoot.locator("[data-paper-row]").first().waitFor();
  assert.equal(await paperRoot.locator("[data-paper-row]").count(),25);
  assert.equal(await section.inputValue(),paperTypes[0]);
  assert.equal(await paperRoot.locator("[data-paper-type]").count(),1);
  assert.equal(await scope("all").textContent(),"全部內容 282");
  assert.equal(await scope("quiz").textContent(),"只睇 Quiz 81");
  assert.equal(await page.locator("#midterm-advanced").isVisible(), false);
  assert.equal(await page.locator("[data-review-mode]").count(), 4);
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
  await slot("13:quiz:II-1:1").click();
  await page.locator("[data-paper-next]").click();
  assert.equal(await section.inputValue(),paperTypes[1]);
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
  await show.click();
  assert.equal(await show.isDisabled(),true);
  assert.equal(await openSlots().count(),paperSlots(paperRows.filter(row=>row.type===paperTypes[1])).size);
  await anchored(allAnchor);
  await multi.locator("summary").click();
  await hide.click();
  await anchored(allAnchor);
  assert.equal(await openSlots().count(),0);
  assert.equal(await multi.locator("details").getAttribute("open"),null);
  assert.equal(await multi.locator("details p").textContent(),"");
  await choose(paperTypes[0]);
  assert.equal(await openSlots().count(),0,"global hide removes an individually revealed slot from a different section");

  // Every scope retains the original ordering and slot text, with exactly one mounted type.
  for (const [name,available] of [["all",paperRows],["quiz",quizRows]]) {
    await scope(name).click();
    let total = 0;
    for (const type of paperTypes) {
      await choose(type);
      const expectedRows = available.filter(row=>row.type===type);
      const expectedSlots = paperSlots(expectedRows);
      assert.equal(await paperRoot.locator("[data-paper-type]").count(),1);
      assert.deepEqual(await paperRoot.locator("[data-paper-row]").evaluateAll(nodes=>nodes.map(node=>node.dataset.paperRow)),expectedRows.map(row=>row.id));
      total += expectedRows.length;
      assert.equal(await paperRoot.locator("[data-paper-slot]").count(),expectedSlots.size);
      assert.equal(await section.locator(`option[value="${type}"]`).textContent(),`${type}（${expectedRows.length} 題）`);
      await hide.click();
      await show.click();
      assert.equal(await openSlots().count(),expectedSlots.size);
      for (const [id,expected] of expectedSlots) {
        assert.equal(await slot(id).textContent(),expected.kind === "term" ? `${expected.prompt}（${expected.answer}）` : expected.answer);
      }
    }
    assert.equal(total,name==="all" ? 282 : 81);
    assert.equal(await page.locator("[data-paper-next]").isVisible(),false);
    assert.equal(await paperRoot.locator(".mt-paper-dictation").count(),2);
    assert.match(await row("13:quiz:I-1").locator(".mt-paper-model").textContent(),/未經真人聽校/);
    assert.doesNotMatch(await row("13:quiz:I-1").locator(".mt-paper-prompt").textContent(),/I-1\.\s*[１1]）/);
  }
  await hide.click();
  await choose(paperTypes[1]);
  const quizAnchor = "13:quiz:III-3";
  await scrollToRow(quizAnchor);
  await row(quizAnchor).locator("[data-paper-slot]").first().click();
  assert.equal(await openSlots().count(),1);
  await page.reload();
  await anchored(quizAnchor);
  assert.equal(await openSlots().count(),1,"slot reveals persist through reload");
  await scope("all").click();
  assert.equal(await section.inputValue(),paperTypes[1]);
  await anchored(allAnchor);
  await show.click();
  await scope("quiz").click();
  await anchored(quizAnchor);
  assert.equal(await openSlots().count(),paperSlots(quizRows.filter(row=>row.type===paperTypes[1])).size);
  await choose(paperTypes[0]);
  assert.equal(await openSlots().count(),0);
  await hide.click(); // Must work even though this section has no answers showing.
  await page.reload();
  assert.equal(await section.inputValue(),paperTypes[0]);
  await choose(paperTypes[1]);
  await anchored(quizAnchor);
  assert.equal(await openSlots().count(),0);
  await scope("all").click();
  await anchored(allAnchor);
  assert.equal(await openSlots().count(),0);
  assert.equal(await paperRoot.locator("details:not([hidden])").count(),0);
  await scope("quiz").click();
  await anchored(quizAnchor);
  await tab("cards").click();
  await assertCardOrderMode(page,false);
  const button = cardButton(page);
  const cardNode = await button.elementHandle();
  assert.equal(await button.evaluate(element => element.tagName),"BUTTON");
  const nextCard = cardControl(page,"next");
  const previousCard = cardControl(page,"prev");
  const direction = cardControl(page,"direction");
  const shuffle = cardControl(page,"shuffle");
  for (const reverse of [false,true]) {
    await assertCardOrderMode(page,false,reverse);
    const visited = [];
    for (const index of sequential) {
      await assertCard(page,index,index,reverse);
      visited.push(await cardOriginal(page));
      await button.click();
      await assertCard(page,index,index,reverse,true);
      await nextCard.click();
    }
    assert.deepEqual(visited,sequential);
    await assertCard(page,0,0,reverse);
    await previousCard.click();
    await assertCard(page,cardCount-1,cardCount-1,reverse);
    await nextCard.click();
    await direction.click();
    await assertCard(page,0,0,!reverse);
  }
  await button.focus();
  await page.keyboard.press("Space");
  await assertCard(page,0,0,false,true);
  await page.keyboard.press("Enter");
  await assertCard(page,0,0);
  await page.keyboard.press("ArrowRight");
  await assertCard(page,1,1);
  await button.click();
  await page.keyboard.press("ArrowLeft");
  await assertCard(page,0,0);
  assert.equal(await button.evaluate((element,original) => element === original,cardNode),true,"flipping and moving retains the native card button");
  await nextCard.click();
  await button.click();
  await shuffle.click();
  await assertCardOrderMode(page,true);
  const randomOrder = [];
  for (const position of sequential) {
    const original = await cardOriginal(page);
    await assertCard(page,original,position);
    randomOrder.push(original);
    await nextCard.click();
  }
  assert.deepEqual([...randomOrder].sort((a,b) => a-b),sequential);
  assert.notDeepEqual(randomOrder,sequential,"shuffle changes the original order");
  assert.deepEqual((await paperState(page)).cardOrder,randomOrder);
  await assertCard(page,randomOrder[0],0);
  await nextCard.click();
  await button.click();
  await direction.click();
  await assertCard(page,randomOrder[1],1,true);
  await assertCardOrderMode(page,true,true);
  assert.deepEqual((await paperState(page)).cardOrder,randomOrder,"direction does not reshuffle");
  for (const position of sequential.slice(1)) {
    await assertCard(page,randomOrder[position],position,true);
    await nextCard.click();
  }
  await assertCard(page,randomOrder[0],0,true);
  await previousCard.click();
  await button.click();
  await tab("paper").click();
  await anchored(quizAnchor);
  await tab("cards").click();
  await assertCardOrderMode(page,true,true);
  await assertCard(page,randomOrder[cardCount-1],cardCount-1,true);
  await button.click();
  await page.reload();
  await anchored(quizAnchor);
  // Browser history restoration can continue scrolling after the application restore.
  await page.waitForTimeout(600);
  await anchored(quizAnchor);
  // Click the already-visible sticky tab without Playwright's automatic scrollIntoView.
  const cardsTab = await tab("cards").boundingBox();
  assert(cardsTab && cardsTab.y >= 0 && cardsTab.y+cardsTab.height <= 620);
  await page.mouse.click(cardsTab.x+cardsTab.width/2,cardsTab.y+cardsTab.height/2);
  await assertCardOrderMode(page,true,true);
  await assertCard(page,randomOrder[cardCount-1],cardCount-1,true);
  assert.deepEqual((await paperState(page)).cardOrder,randomOrder,"reload preserves the same permutation");
  await nextCard.click();
  await assertCard(page,randomOrder[0],0,true);
  await nextCard.click();
  await button.click();
  await shuffle.click();
  await assertCardOrderMode(page,false,true);
  await assertCard(page,0,0,true);
  await direction.click();
  await assertCard(page,0,0);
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
  const legacy = await browser.newPage({ viewport:{width:1366,height:900} });
  await legacy.addInitScript(() => localStorage.setItem("jpy5-midterm-paper-v1",JSON.stringify({
    scope:"all", reverse:true, anchors:{all:{id:"14:quiz:III-1",offset:2},quiz:{id:"missing",offset:"bad"}},
    revealed:["13:quiz:II-1:1","stale-slot",null]
  })));
  await legacy.goto(`${url}/midterm.html`);
  assert.equal(await legacy.locator("[data-paper-section-select]").inputValue(),paperTypes[1]);
  await legacy.waitForFunction(() => {
    const row = document.querySelector('[data-paper-row="14:quiz:III-1"]');
    return row && Math.abs(row.getBoundingClientRect().top-document.querySelector(".mt-review-sticky").getBoundingClientRect().bottom)<12;
  });
  const migrated = await legacy.evaluate(() => JSON.parse(localStorage.getItem("jpy5-midterm-paper-v1")));
  assert.deepEqual(migrated.revealed,["13:quiz:II-1:1"]);
  assert.deepEqual(migrated.anchors.quiz,{});
  await legacy.locator('[data-review-mode="cards"]').click();
  await assertCardOrderMode(legacy,false,true);
  await assertCard(legacy,0,0,true);
  await assertMarkedCards(legacy,[]);
  for (const malformed of [
    {reverse:true,cardRandom:true,cardOrder:[0,0,2],cardPosition:2},
    {reverse:"true",cardRandom:"true",cardOrder:[],cardPosition:"2"},
    {reverse:false,cardRandom:false,cardOrder:null,cardPosition:999}
  ]) {
    const restored = await browser.newPage();
    await restored.addInitScript(data => localStorage.setItem("jpy5-midterm-paper-v1",JSON.stringify(data)),malformed);
    await restored.goto(`${url}/midterm.html`);
    await restored.locator('[data-review-mode="cards"]').click();
    await assertCardOrderMode(restored,false,malformed.reverse === true);
    await assertCard(restored,0,0,malformed.reverse === true);
    await restored.close();
  }
  const invalidPosition = await browser.newPage();
  await invalidPosition.addInitScript(order => localStorage.setItem("jpy5-midterm-paper-v1",JSON.stringify({
    cardRandom:true,cardOrder:order,cardPosition:0.5
  })),randomOrder);
  await invalidPosition.goto(`${url}/midterm.html`);
  await invalidPosition.locator('[data-review-mode="cards"]').click();
  await assertCardOrderMode(invalidPosition,true);
  await assertCard(invalidPosition,randomOrder[0],0);
  assert.deepEqual((await paperState(invalidPosition)).cardOrder,randomOrder);
  await invalidPosition.close();

  // Marked review has its own cursor but shares the full deck's stable card IDs and order.
  const marked = await browser.newPage({viewport:{width:1366,height:900}});
  await marked.goto(`${url}/midterm.html`);
  await marked.locator('[data-review-mode="cards"]').click();
  const markedButton = cardButton(marked);
  const mark = cardControl(marked,"star");
  const onlyMarked = cardControl(marked,"starred-only");
  const markedNext = cardControl(marked,"next");
  const markedPrev = cardControl(marked,"prev");
  const markedDirection = cardControl(marked,"direction");
  const markedShuffle = cardControl(marked,"shuffle");
  for (const control of [mark,onlyMarked]) assert.equal(await control.evaluate(element=>element.tagName),"BUTTON");
  await assertMarkedCards(marked,[]);
  await mark.focus();
  await marked.keyboard.press("Enter");
  await assertCard(marked,0,0);
  await assertMarkedCards(marked,[0]);
  await markedNext.click();
  await markedButton.click();
  await mark.focus();
  await marked.keyboard.press("Space");
  await assertCard(marked,1,1,false,true);
  await assertMarkedCards(marked,[0,1]);
  await mark.click();
  await assertCard(marked,1,1,false,true);
  await assertMarkedCards(marked,[0]);
  await mark.click();
  await assertCard(marked,1,1,false,true);
  for (let position=1; position<5; position++) await markedNext.click();
  await mark.click();
  await assertMarkedCards(marked,[0,1,5]);
  await markedNext.click();
  await markedButton.click();
  await assertCard(marked,6,6,false,true);
  await onlyMarked.focus();
  await marked.keyboard.press("Space");
  await assertCard(marked,0,0,false,false,3);
  await assertMarkedCards(marked,[0,1,5],true);
  assert.equal((await paperState(marked)).cardPosition,6);
  await markedPrev.click();
  await assertCard(marked,5,2,false,false,3);
  await markedButton.focus();
  await marked.keyboard.press("ArrowRight");
  await assertCard(marked,0,0,false,false,3);
  await marked.keyboard.press("ArrowRight");
  await assertCard(marked,1,1,false,false,3);
  await markedButton.click();
  await markedDirection.click();
  await assertCard(marked,1,1,true,false,3);
  await assertMarkedCards(marked,[0,1,5],true);
  assert.equal((await paperState(marked)).cardStarredId,cardId(1));
  await onlyMarked.click();
  await assertCard(marked,6,6,true);
  await assertMarkedCards(marked,[0,1,5]);
  await onlyMarked.click();
  await assertCard(marked,1,1,true,false,3);
  await markedButton.click();
  await markedShuffle.click();
  await assertCardOrderMode(marked,true,true);
  const markedOrder = (await paperState(marked)).cardOrder;
  const markedSubset = markedOrder.filter(index=>[0,1,5].includes(index));
  assert.deepEqual([...markedOrder].sort((a,b)=>a-b),sequential);
  assert.notDeepEqual(markedOrder,sequential);
  for (const [position,original] of markedSubset.entries()) {
    await assertCard(marked,original,position,true,false,3);
    await assertMarkedCards(marked,[0,1,5],true);
    await markedNext.click();
  }
  await assertCard(marked,markedSubset[0],0,true,false,3);
  assert.equal((await paperState(marked)).cardPosition,0,"explicit shuffle resets the full-deck cursor");
  await markedNext.click();
  await onlyMarked.click();
  await assertCard(marked,markedOrder[0],0,true);
  await markedNext.click();
  await markedNext.click();
  await assertCard(marked,markedOrder[2],2,true);
  await onlyMarked.click();
  await assertCard(marked,markedSubset[1],1,true,false,3);
  await markedButton.click();
  await marked.locator('[data-review-mode="paper"]').click();
  await marked.locator('[data-review-mode="cards"]').click();
  await assertCard(marked,markedSubset[1],1,true,false,3);
  await markedButton.click();
  await marked.reload();
  await marked.locator('[data-review-mode="cards"]').click();
  await assertCardOrderMode(marked,true,true);
  await assertCard(marked,markedSubset[1],1,true,false,3);
  await assertMarkedCards(marked,[0,1,5],true);
  assert.deepEqual((await paperState(marked)).cardOrder,markedOrder);
  assert.equal((await paperState(marked)).cardPosition,2);

  // Removing a card from marked review proceeds to the next item, wrapping when needed.
  await markedButton.click();
  await mark.click();
  await assertCard(marked,markedSubset[2],1,true,false,2);
  await assertMarkedCards(marked,[markedSubset[0],markedSubset[2]],true);
  await mark.click();
  await assertCard(marked,markedSubset[0],0,true,false,1);
  await assertMarkedCards(marked,[markedSubset[0]],true);
  await markedNext.click();
  await assertCard(marked,markedSubset[0],0,true,false,1);
  await mark.click();
  await assertCard(marked,markedOrder[2],2,true);
  await assertMarkedCards(marked,[]);
  assert.equal((await paperState(marked)).cardStarredId,null);
  await mark.click();
  await onlyMarked.click();
  await markedShuffle.click();
  await assertCardOrderMode(marked,false,true);
  await assertCard(marked,markedOrder[2],0,true,false,1);
  await assertMarkedCards(marked,[markedOrder[2]],true);
  await onlyMarked.click();
  await assertCard(marked,0,0,true);
  await marked.close();

  for (const [seed,expectedMarks,filtered,original,position,total] of [
    [{cardStarred:[cardId(5),null,cardId(1),cardId(5),"stale-id",1,{}],cardStarredOnly:true,cardStarredId:"missing"},[1,5],true,1,0,2],
    [{cardStarred:[cardId(5),cardId(5)],cardStarredOnly:"true",cardStarredId:cardId(5)},[5],false,4,4,cardCount],
    [{cardStarred:cardId(5),cardStarredOnly:true,cardStarredId:cardId(5)},[],false,4,4,cardCount],
    [{cardStarred:["stale-id",false,null],cardStarredOnly:true,cardStarredId:"stale-id"},[],false,4,4,cardCount]
  ]) {
    const restored = await browser.newPage();
    await restored.addInitScript(data=>localStorage.setItem("jpy5-midterm-paper-v1",JSON.stringify(data)),{
      cardRandom:false,cardOrder:sequential,cardPosition:4,...seed
    });
    await restored.goto(`${url}/midterm.html`);
    await restored.locator('[data-review-mode="cards"]').click();
    await assertCard(restored,original,position,false,false,total);
    await assertMarkedCards(restored,expectedMarks,filtered);
    assert.equal((await paperState(restored)).cardPosition,4);
    await restored.close();
  }
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mkdir("tmp", { recursive: true });
  await mobile.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("light")));
  await mobile.goto(`${url}/midterm.html`);
  await mobile.locator("#mt-paper-rows [data-paper-row]").first().waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await mobile.locator("[data-review-mode]").count(),4);
  assert.equal(await mobile.evaluate(() => document.querySelector(".mt-review-sticky").getBoundingClientRect().height < 170),true);
  await mobile.screenshot({ path: "tmp/midterm-paper-mobile-first.png" });
  await mobile.locator("#mt-paper-rows [data-paper-slot]").first().tap();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await mobile.screenshot({ path: "tmp/midterm-paper-mobile-answer.png" });
  await mobile.locator('[data-review-mode="cards"]').click();
  await cardButton(mobile).tap();
  await assertCard(mobile,0,0,false,true);
  // Use real touch gestures, including the browser's potential follow-up click.
  const touch = await mobile.context().newCDPSession(mobile);
  async function swipeCard(deltaX) {
    const rect = await cardButton(mobile).boundingBox();
    const x = rect.x+rect.width/2-deltaX/2;
    const y = rect.y+rect.height/2;
    await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+deltaX/2,y}]});
    await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+deltaX,y}]});
    await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  }
  await swipeCard(-120);
  await assertCard(mobile,1,1);
  await swipeCard(120);
  await assertCard(mobile,0,0);
  await mobile.waitForTimeout(550); // Let the browser finish the horizontal gesture before the next tap.
  await cardControl(mobile,"star").tap();
  await assertMarkedCards(mobile,[0]);
  await cardControl(mobile,"next").tap();
  await cardControl(mobile,"star").tap();
  await cardControl(mobile,"starred-only").tap();
  await assertCard(mobile,0,0,false,false,2);
  await assertMarkedCards(mobile,[0,1],true);
  await swipeCard(-120);
  await assertCard(mobile,1,1,false,false,2);
  await swipeCard(-120);
  await assertCard(mobile,0,0,false,false,2);
  await mobile.waitForTimeout(550); // Let the browser finish the horizontal gesture before the next tap.
  await cardControl(mobile,"star").tap();
  await assertCard(mobile,1,0,false,false,1);
  await cardControl(mobile,"star").tap();
  await assertMarkedCards(mobile,[]);
  await assertCard(mobile,1,1);
  await cardControl(mobile,"prev").tap();
  await assertCard(mobile,0,0);
  await touch.detach();
  // Chapter cards suppress a trailing click for 500 ms after a recognized swipe.
  await mobile.waitForTimeout(550);
  await cardButton(mobile).tap();
  await assertCard(mobile,0,0,false,true);
  await cardButton(mobile).tap();
  await assertCard(mobile,0,0);
  await mobile.screenshot({ path: "tmp/midterm-paper-mobile-cards.png" });
  for (const width of [320,360,390]) {
    await mobile.setViewportSize({width,height:844});
    await mobile.locator('[data-review-mode="paper"]').click();
    await mobile.locator("[data-paper-section-select]").selectOption(paperTypes[1]);
    const layout = await mobile.evaluate(() => {
      const select = document.querySelector("[data-paper-section-select]");
      const canvas = document.createElement("canvas").getContext("2d");
      canvas.font = getComputedStyle(select).font;
      return {overflow:document.documentElement.scrollWidth-innerWidth,
        textFits:canvas.measureText(select.selectedOptions[0].text).width+30<select.clientWidth,
        height:document.querySelector(".mt-review-sticky").getBoundingClientRect().height};
    });
    assert(layout.overflow<=0 && layout.textFits && layout.height<170,`paper toolbar at ${width}px: ${JSON.stringify(layout)}`);
    await mobile.screenshot({path:`tmp/midterm-section-${width}-light.png`});
    await mobile.locator('[data-review-mode="cards"]').click();
    await assertCard(mobile,0,0);
    await captureCard(mobile,width,"light");
  }
  await mobile.setViewportSize({width:320,height:568});
  const longest = MIDTERM_PRIORITY.cards.findIndex(card => card.word === "試行錯誤");
  for (let index=0; index<longest; index++) await cardControl(mobile,"next").click();
  await cardButton(mobile).tap();
  await assertCard(mobile,longest,longest,false,true);
  await mobile.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert(await mobile.evaluate(() => document.querySelector(".mt-card-actions").getBoundingClientRect().bottom <= innerHeight));
  await mobile.screenshot({path:"tmp/midterm-cards-320x568-light-longest-back.png",fullPage:true});
  await cardControl(mobile,"next").tap();
  await assertCard(mobile,longest+1,longest+1);
  await captureMarked(mobile,"320x568","light",longest+1,longest+1,true);
  const desktopPreview = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await desktopPreview.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("light")));
  await desktopPreview.goto(`${url}/midterm.html`);
  await desktopPreview.locator("#mt-paper-rows [data-paper-row]").first().waitFor();
  await desktopPreview.screenshot({ path: "tmp/midterm-paper-desktop-first.png" });
  await desktopPreview.locator("#mt-paper-rows [data-paper-slot]").first().click();
  await desktopPreview.screenshot({ path: "tmp/midterm-paper-desktop-answer.png" });
  await desktopPreview.locator("[data-paper-section-select]").selectOption(paperTypes[1]);
  await desktopPreview.screenshot({path:"tmp/midterm-section-1366-light.png"});
  await desktopPreview.locator('[data-review-mode="cards"]').click();
  await captureCard(desktopPreview,1366,"light");
  await desktopPreview.setViewportSize({width:1265,height:712});
  for (let index=0; index<longest; index++) await cardControl(desktopPreview,"next").click();
  await cardButton(desktopPreview).click();
  await assertCard(desktopPreview,longest,longest,false,true);
  await desktopPreview.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  assert(await desktopPreview.evaluate(() => document.querySelector(".mt-card-actions").getBoundingClientRect().bottom <= innerHeight));
  await desktopPreview.screenshot({path:"tmp/midterm-cards-1265x712-light-longest-back.png"});
  await cardButton(desktopPreview).click();
  await captureMarked(desktopPreview,"1265x712","light",longest,longest,true);
  const dark = await browser.newPage({ viewport: { width: 390,height: 844 }, isMobile: true, hasTouch: true });
  await dark.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme",JSON.stringify("dark")));
  await dark.goto(`${url}/midterm.html`);
  await dark.locator("#mt-paper-rows [data-paper-row]").first().waitFor();
  assert.equal(await dark.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  await dark.screenshot({ path: "tmp/midterm-paper-dark.png" });
  await dark.locator("[data-paper-section-select]").selectOption(paperTypes[1]);
  await dark.screenshot({path:"tmp/midterm-section-390-dark.png"});
  await dark.locator('[data-review-mode="cards"]').click();
  await captureCard(dark,390,"dark");
  await captureMarked(dark,390,"dark",0,0,true);
  await dark.locator('[data-review-mode="paper"]').click();
  await dark.setViewportSize({width:1366,height:900});
  await dark.screenshot({path:"tmp/midterm-section-1366-dark.png"});
  await dark.locator('[data-review-mode="cards"]').click();
  await captureCard(dark,1366,"dark");
  await captureMarked(dark,1366,"dark",0,0,true);
} finally {
  await browser.close();
}
console.log("282 original questions / 81 Quiz originals, every inline slot, 40 directed card pairs, persistent shuffle, marked vocabulary review and card navigation, scoped scroll restore, precise mixed scores and responsive workflows passed.");
