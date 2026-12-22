#!/usr/bin/env node
import assert from "node:assert/strict";
import vm from "node:vm";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { buildStudyHeader } from "./study-navigation-template.mjs";

const root = process.cwd();
const pages = (await readdir(root)).filter(name => name.endsWith(".html")).sort();
const manifestSource = await readFile(join(root, "assets", "offline-assets.js"), "utf8");
const inventoryContext = { self: {} };
vm.runInNewContext(manifestSource, inventoryContext);
const assetMatches = inventoryContext.self.JPY5_OFFLINE_MANIFEST.assets;
const manifest = JSON.parse(await readFile(join(root, "manifest.webmanifest"), "utf8"));
const serviceWorker = await readFile(join(root, "sw.js"), "utf8");
const pwa = await readFile(join(root, "assets", "pwa.js"), "utf8");
const styles = await readFile(join(root, "assets", "styles.css"), "utf8");
const sharedDesign = await readFile(join(root, "assets", "study-design.css"), "utf8");
const analytics = await readFile(join(root, "assets", "analytics.js"), "utf8");
const navigation = JSON.parse(await readFile(join(root, "assets", "lesson-navigation.json"), "utf8"));
const quickSwitcher = await readFile(join(root, "assets", "lesson-quick-switcher.js"), "utf8");
const home = await readFile(join(root, "index.html"), "utf8");
const learningGuide = await readFile(join(root, "assets", "learning-guide.js"), "utf8");
const notes = await readFile(join(root, "assets", "notes.js"), "utf8");
const reading = await readFile(join(root, "assets", "reading.js"), "utf8");
const listeningStudy = await readFile(join(root, "assets", "listening-study.js"), "utf8");
const grammarExtraFiles = [13, 14, 15, 16, 17, 18, 19, 20].map(lesson => `ch${lesson}-grammar-extra-data.js`);
const conversationModules = ["conversation.js", ...[14, 15, 16, 17, 18, 19, 20].map(lesson => `ch${lesson}-conversation.js`)];
const conversationDataFiles = ["conversation-data.js", ...[14, 15, 16, 17, 18, 19, 20].map(lesson => `ch${lesson}-conversation-data.js`)];

async function grammarExtras(file) {
  const context = { window: {} };
  vm.runInNewContext(await readFile(join(root, "assets", file), "utf8"), context);
  return context.window.JPY5_GRAMMAR_EXTRA;
}

assert.equal(new Set(assetMatches).size, assetMatches.length, "offline inventory has duplicate entries");
for (const asset of assetMatches) await stat(join(root, asset));
for (const page of pages) {
  const html = await readFile(join(root, page), "utf8");
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/, `${page} has no app manifest`);
  assert.match(html, /<script src="assets\/pwa\.js(?:\?v=[2345])?" defer><\/script>/, `${page} does not register the PWA`);
  assert.match(html, /<script src="assets\/analytics\.js" defer><\/script>/, `${page} does not load production analytics`);
  assert.match(html, /<link rel="stylesheet" href="assets\/study-design\.css\?v=\d+">/, `${page} is missing the study design`);
  assert.match(html, /class="[^"]*site-utilities[^"]*">[\s\S]*?<div data-offline-slot><\/div>/, `${page} must render the tools offline slot in HTML`);
  assert(assetMatches.includes(page), `${page} is missing from the offline inventory`);
}
assert.equal(pages.length, 112, "unexpected page count; review the offline inventory");
assert(assetMatches.includes("midterm.html"), "midterm review must be available offline");
assert.match(home, /href="midterm\.html"/, "homepage must link to midterm review");
assert.equal(manifest.scope, "/jpy5/");
assert.equal(manifest.start_url, "/jpy5/");
assert(assetMatches.includes("assets/study-design.css"));
assert.match(serviceWorker, /importScripts\("assets\/offline-assets\.js"\)/);
assert.match(serviceWorker, /JPY5_DOWNLOAD/, "pack download requires an explicit message");
assert.match(serviceWorker, /JPY5_REMOVE/, "offline content must be removable");
assert.doesNotMatch(serviceWorker, /localStorage|indexedDB/, "worker must not touch learner stores");
assert(assetMatches.every(path => !/\.pdf$/i.test(path) && !/^(?:https?:|\/\/)/i.test(path)), "PDFs and external assets must be excluded");
assert.match(pwa, /visibilitychange/);
assert.match(pwa, /addEventListener\("online"/);
assert.match(pwa, /const slot = document\.querySelector\("\[data-offline-slot\]"\)/);
assert.match(pwa, /if \(slot\) slot\.append\(status\)/);
assert.match(pwa, /brand\.insertAdjacentElement\("afterend", status\)/);
assert.match(styles, /\.pwa-status\{display:inline-flex/);
assert.match(styles, /\.pwa-status\{grid-column:1\/-1;grid-row:2/, "narrow headers need a second status row");
assert.match(styles, /@media\(max-width:1200px\)\{\.vocab-complete-layout\{grid-template-columns:minmax\(0,1fr\)/, "iPad vocabulary panels must stack");
assert.match(styles, /\.vocab-row em\{display:block;grid-column:2\/-1\}/, "mobile rows must retain the word type");
assert.deepEqual(navigation.lessons, [13, 14, 15, 16, 17, 18, 19, 20], "lesson navigation must be generated from the available lesson pages");
for (const lesson of navigation.lessons) {
  assert.equal(navigation.hubs[lesson], `chapter-${lesson}.html`, `lesson ${lesson} is missing its hub`);
  for (const module of ["vocabulary", "notes", "reading", "textbook", "review", "flashcards", "quiz", "history"]) {
    assert.equal(navigation.routes[lesson][module], `chapter-${lesson}-${module}.html`, `lesson ${lesson} is missing ${module} navigation`);
  }
}
const studyPages = pages.filter(page => /^chapter-\d+(?:-[a-z]+)?\.html$/.test(page));
for (const page of studyPages) {
  const html = await readFile(join(root, page), "utf8");
  assert.match(html, /assets\/lesson-quick-switcher\.js\?v=\d+/, `${page} must load the lesson navigation and resume recorder`);
  if (page.endsWith("-reading.html")) {
    assert.match(html, /data-reader-lesson-menu/, `${page} must use the compact reading menu`);
  } else {
    const [, lesson, module] = page.match(/^chapter-(\d+)(?:-([a-z]+))?\.html$/);
    const shared = buildStudyHeader(navigation, Number(lesson), module);
    assert(html.replace(/\r\n/g, "\n").includes(shared), `${page} must match the reusable study header`);
    assert.doesNotMatch(html, /<nav class="lesson-pills module-lesson-switcher"/, `${page} retains a duplicate lesson navigation`);
  }
}
assert.equal(studyPages.length, 72, "each lesson hub and all eight modules must load the consolidated navigation");
assert.match(quickSwitcher, /\["textbook", "聽力"\]/, "Listening must remain in visit names");
assert.match(quickSwitcher, /\["review", "本課練習"\]/, "Review must remain in visit names");
assert.match(sharedDesign, /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/, "the five sections must share the available width");
assert.doesNotMatch(quickSwitcher, /const lessons\s*=\s*\[/, "available lessons must not be hardcoded in the browser navigation");
assert.match(home, /class="header-guide-button learning-guide-open"/, "homepage header must retain the learning guide trigger");
assert.doesNotMatch(home, /learning-guide-preview|learning-guide-card/, "homepage must not render a learning guide content section");
assert(home.indexOf("header-guide-button") < home.indexOf("<main "), "learning guide access must stay outside homepage content");
assert.match(learningGuide, /document\.documentElement\.classList\.add\("learning-guide-open"\)/, "guide opening must lock root scrolling");
assert.match(learningGuide, /document\.documentElement\.classList\.remove\("learning-guide-open"\)/, "guide closing must restore root scrolling");
assert.match(learningGuide, /window\.scrollTo\(0, savedScrollY\)/, "guide closing must restore the prior scroll position");
assert.match(styles, /\.learning-guide-dialog\[open\]\{position:fixed;inset:0\}/, "guide dialog must be centred independently of page scroll");
assert.match(styles, /html\.learning-guide-open\{overflow:hidden\}/, "guide modal must prevent background scrolling");
assert.match(styles, /\.grammar-extra-body\{flex:1 1 auto;min-height:0;max-height:none;overflow-x:hidden;overflow-y:auto\}/, "only the modal body may scroll");
assert.match(styles, /\.grammar-extra-dialog:not\(\[open\]\)\{display:none\}/, "closed grammar dialogs must not enter the page layout");
assert.match(styles, /\.grammar-extra-dialog\[open\]\{display:flex;flex-direction:column\}/, "grammar dialogs must use the flex frame only while open");
assert.match(notes, /dialog\.replaceChildren\(\)/, "closed grammar dialogs must discard their generated content");
assert.match(notes, /✗ 未作答。正確答案：/, "grammar quizzes must reveal correct answers for unanswered questions");
assert.match(notes, /classList\.add\("is-correct"\)/, "grammar quizzes must mark correct options");
assert.match(notes, /classList\.add\("is-incorrect"\)/, "grammar quizzes must mark incorrect selections");
assert.match(notes, /input\.disabled = false/, "grammar quiz retry must re-enable questions");
assert.match(notes, /root\.style\.scrollBehavior = "auto"/, "grammar modal restoration must bypass global smooth scrolling");
assert.match(notes, /focus\(\{ preventScroll: true \}\)/, "grammar modal focus restoration must not scroll the page");
assert.match(styles, /\.grammar-extra-option\.is-correct/, "grammar quiz feedback must visibly mark correct options");
assert.match(styles, /\.grammar-extra-option\.is-incorrect/, "grammar quiz feedback must visibly mark incorrect options");
const readingContext = { window: {} };
vm.runInNewContext(await readFile(join(root, "assets", "reading-data.js"), "utf8"), readingContext);
const finalReadingParagraph = readingContext.window.JPY5_READING.paragraphs.find(paragraph => paragraph.id === 5);
assert.deepEqual(JSON.parse(JSON.stringify(finalReadingParagraph.furiganaOverrides)), [{ word: "月極", occurrence: 2, reading: "ゲッキョク" }], "the second final 月極 must retain the source-specific ゲッキョク reading");
assert.equal(readingContext.window.JPY5_READING.furiganaContexts.monthlyParking["月極"], "つきぎめ", "the first final 月極駐車場 reading must remain つきぎめ");
const teacherReadingContext = { window: {} };
vm.runInNewContext(await readFile(join(root, "assets", "ch13-reading-teacher-notes.js"), "utf8"), teacherReadingContext);
const finalTeacherParagraph = teacherReadingContext.window.JPY5_READING_TEACHER_NOTES.paragraphs.find(paragraph => paragraph.id === 7);
const finalTeacherReadings = finalTeacherParagraph.annotations.filter(annotation => annotation.text === "月極").map(annotation => teacherReadingContext.window.JPY5_READING_TEACHER_NOTES.notes[annotation.note].reading);
assert.deepEqual(JSON.parse(JSON.stringify(finalTeacherReadings)), ["つきぎめ", "ゲッキョク"], "final teacher-note 月極 readings must preserve the source-specific first/second distinction");
assert.match(reading, /const override=furiganaOverrides\.find\(entry=>entry\.word===match\[0\]&&entry\.occurrence===occurrence\)/, "reading renderer must support occurrence-specific furigana overrides");
assert.match(styles, /\.focus-detail-dialog:not\(\[open\]\)\{display:none\}/, "closed listening dialogs must not enter the page layout");
assert.match(styles, /\.focus-detail-dialog\[open\]\{display:flex;position:fixed;top:50%;left:50%;flex-direction:column;margin:0;transform:translate\(-50%,-50%\)\}/, "open listening dialogs must be viewport-centred flex frames");
assert.doesNotMatch(styles, /\.focus-detail-dialog\{display:flex;flex-direction:column;height:/, "listening dialogs must not force a viewport-sized empty body");
assert.match(styles, /\.focus-detail-body\{flex:1 1 auto;min-height:0;overflow-x:hidden;overflow-y:auto/, "only the listening dialog body may scroll");
assert.match(listeningStudy, /const player = JPY5SegmentPlayer\.attach\(audio\)/, "the shared listening dock must use the verified segment player");
for (const module of conversationModules) {
  const source = await readFile(join(root, "assets", module), "utf8");
  if (module === "ch17-conversation.js") {
    assert.doesNotMatch(source, /showModal\(/, "Lesson 17 must keep its inline answer-and-replay interface");
    assert.match(source, /\$\{comprehension\(\)\}/, "The listening questions belong in textbook activities");
    const modes = source.match(/const renderers=\{([^}]+)\}/)?.[1].split(",");
    assert(["dialogue","activities","focus","blanks","guide"].every(mode=>modes?.includes(mode)), "Lesson 17 must retain all completed listening study modes");
    continue;
  }
  if (["ch18-conversation.js", "ch19-conversation.js", "ch20-conversation.js"].includes(module)) {
    assert.doesNotMatch(source, /showModal\(/, "Lesson 18 must keep its inline answer-and-replay interface");
    assert.match(source, /\$\{comprehension\(\)\}/, "The listening questions belong in textbook activities");
    const modes = source.match(/const renderers=\{([^}]+)\}/)?.[1].split(",");
    assert(["dialogue","activities","focus","blanks","guide"].every(mode=>modes?.includes(mode)), `${module} must retain all completed listening study modes`);
    assert.match(source, /const study = JPY5ListeningStudy\.attach\(audio, stage\)/, `${module} must attach the shared listening dock`);
    assert.match(source, /const segmentPlayer = study\.player/, `${module} must reuse the dock's verified segment player`);
    assert.match(source, /segmentPlayer\.play\(target\)/, `${module} must retain verified sentence replay`);
    continue;
  }
  assert.match(source, /root\.style\.scrollBehavior="auto"/, `${module} must restore background scroll without smooth animation`);
  assert.match(source, /focus\(\{preventScroll:true\}\)/, `${module} must restore focus without moving the page`);
  assert.match(source, /detailDialog\.addEventListener\("cancel"/, `${module} must retain Escape-to-close behavior`);
}
for (const file of conversationDataFiles) {
  const context = { window: {} };
  vm.runInNewContext(await readFile(join(root, "assets", file), "utf8"), context);
  if (["ch17-conversation-data.js", "ch18-conversation-data.js", "ch19-conversation-data.js", "ch20-conversation-data.js"].includes(file)) {
    assert(context.window.JPY5_CONVERSATION.listeningTargets.every(item => item.answer && item.context && Number.isFinite(item.start) && Number.isFinite(item.end)), `${file} must retain every verified answer, context, and replay interval`);
    continue;
  }
  assert(context.window.JPY5_CONVERSATION.items.every(item => item.zh && item.use && item.point), `${file} must retain the listening popup explanation, 情境, and 重點 data`);
}
assert.match(notes, /const hasRowLabel = comparison\.rows\.every\(row => row\.length === comparison\.headings\.length \+ 1\)/, "comparison tables must detect the optional row-label column from the data shape");
for (const file of grammarExtraFiles) {
  const extras = await grammarExtras(file);
  for (const extra of extras) {
    const { headings, rows } = extra.comparison;
    assert(rows.every(row => row.length === headings.length || row.length === headings.length + 1), `${file} ${extra.title} contains an unsupported comparison row`);
    assert(rows.every(row => row.length === rows[0].length), `${file} ${extra.title} must use a consistent comparison-table structure`);
    assert.equal(headings.length, 2, extra.title);
    assert(rows.length >= 5 && rows.every(row => row.length === 2 && row.every(cell => typeof cell === "string" && cell.trim())), extra.title);
    assert.equal(new Set(rows.map(row => row[0])).size, rows.length, extra.title);
    assert(extra.examples.length >= 4 && extra.examples.every(pair => pair.length === 2 && pair.every(text => text.trim())), extra.title);
  }
}
const lesson13Extras = await grammarExtras("ch13-grammar-extra-data.js");
const listeningExpressions = lesson13Extras.find(extra => extra.grammarIds.includes("ndatte"));
assert.deepEqual(Array.from(listeningExpressions.comparison.headings), ["相關文法", "用法與分別"]);
const listeningRows = new Map(listeningExpressions.comparison.rows);
assert.match(listeningRows.get("～んだって"), /轉述.*升調.*確認/);
assert.match(listeningRows.get("～そうです（傳聞）"), /禮貌.*轉述/);
assert.match(listeningRows.get("～よね"), /認同.*未必來自第三者/);
assert(listeningExpressions.comparison.rows.some(([form]) => form.includes("Nだって（第18課）")));
assert(notes.includes('const [label, ...values] = row;'), "two-column comparisons must render one row header and one value cell");
assert(notes.includes('values.map(value => `<td>${escapeHtml(value)}</td>`).join("")'), "three-column comparisons must retain every comparison value");
assert.match(analytics, /location\.origin !== "https:\/\/sasukimm\.github\.io"/);
assert.match(analytics, /location\.pathname\.startsWith\("\/jpy5\/"\)/);
assert.match(analytics, /https:\/\/sasukimm-jp5y\.goatcounter\.com\/count/);
assert.match(analytics, /https:\/\/gc\.zgo\.at\/count\.js/);
assert.match(analytics, /__JPY5_GOATCOUNTER_LOADED/);
assert.doesNotMatch(analytics, /sasukimm\.goatcounter\.com/);

function analyticsLoads(origin, pathname) {
  const appended = [];
  const context = {
    location: { origin, pathname },
    window: {},
    document: {
      querySelector: () => null,
      createElement: () => ({ dataset: {} }),
      head: { append: script => appended.push(script) }
    }
  };
  vm.runInNewContext(analytics, context);
  return appended;
}
const publicScripts = analyticsLoads("https://sasukimm.github.io", "/jpy5/");
assert.equal(publicScripts.length, 1, "public GitHub Pages deployment must load GoatCounter");
assert.equal(publicScripts[0].dataset.goatcounter, "https://sasukimm-jp5y.goatcounter.com/count");
assert.equal(analyticsLoads("https://yuktun.github.io", "/jpy5/").length, 0, "development GitHub Pages must not load GoatCounter");
assert.equal(analyticsLoads("http://localhost:8765", "/jpy5/").length, 0, "localhost must not load GoatCounter");
assert.equal(analyticsLoads("https://sasukimm.github.io", "/other/").length, 0, "unrelated public paths must not load GoatCounter");

console.log(`PWA checks passed: ${pages.length} pages and ${assetMatches.length} cached resources.`);


