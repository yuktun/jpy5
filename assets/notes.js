const { patterns } = window.JPY5_DATA;
const ruby = window.JPY5GrammarRuby.render;
const renderExample = window.JPY5GrammarRuby.renderExample;
const extras = window.JPY5_GRAMMAR_EXTRA || [];
let returnFocus = null;
let savedScrollY = 0;

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
const extraFor = id => extras.find(extra => extra.grammarIds.includes(id));
function noteCard(pattern, index) {
  const hasExtra = Boolean(extraFor(pattern.id));
  return `<article class="grammar-card note-card"><div class="card-topline"><span>${pattern.group}</span><span>${String(index + 1).padStart(2,"0")}</span></div><h3 lang="ja">${ruby(pattern.title)}</h3><p class="meaning">${pattern.meaning}</p><div class="formation" lang="zh-Hant">${window.JPY5GrammarText.formation(pattern.formation)}</div><p class="usage-note">${pattern.note}</p><p class="contrast-note"><b>辨析</b>${pattern.contrast}</p>${pattern.exampleLabel?`<p class="kicker">${escapeHtml(pattern.exampleLabel)}</p>`:""}<div class="examples-list">${pattern.examples.map(([jp, zh]) => `<p class="example"><span class="example-jp" lang="ja">${renderExample(jp, pattern.id)}</span><span class="example-zh">${zh}</span></p>`).join("")}</div>${window.JPY5_TEXTBOOK_EXERCISES?.render(pattern.id) || ""}${window.JPY5_TEACHER?.block(window.JPY5_TEACHER.grammar[pattern.id]) || ""}${hasExtra ? `<div class="grammar-extra-action"><button class="grammar-extra-button" type="button" data-extra-id="${pattern.id}" aria-haspopup="dialog">${pattern.exampleLabel?"📖 延伸學習":"📖 附加資訊"}</button></div>` : ""}</article>`;
}
function section(title, content) { return `<section class="grammar-extra-section"><h3>${title}</h3>${content}</section>`; }
function list(items) { return `<ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`; }
function comparisonTable(comparison) {
  const hasRowLabel = comparison.rows.every(row => row.length === comparison.headings.length + 1);
  const header = `<tr>${hasRowLabel ? '<th scope="col"></th>' : ""}${comparison.headings.map(heading => `<th scope="col">${escapeHtml(heading)}</th>`).join("")}</tr>`;
  const rows = comparison.rows.map(row => {
    const [label, ...values] = row;
    return `<tr><th scope="row">${escapeHtml(label)}</th>${values.map(value => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`;
  });
  return `<div class="grammar-extra-table-wrap"><table class="grammar-extra-table"><thead>${header}</thead><tbody>${rows.join("")}</tbody></table></div>`;
}
// Only the Japanese lines of the supplement use these readings.
const extraReadings = new Map(Object.entries(window.JPY5_EXTRA_READINGS || {}));
const extraWords = [...extraReadings.keys()].sort((a, b) => b.length - a.length);
const extraPattern = extraWords.length
  ? new RegExp(extraWords.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gu")
  : null;
function extraJapanese(text) {
  if (!extraPattern) return escapeHtml(text);
  let html = "", offset = 0;
  for (const match of text.matchAll(extraPattern)) {
    const word = match[0];
    html += escapeHtml(text.slice(offset, match.index));
    html += "<ruby>" + escapeHtml(word) + "<rt>" + escapeHtml(extraReadings.get(word)) + "</rt></ruby>";
    offset = match.index + word.length;
  }
  return html + escapeHtml(text.slice(offset));
}
function examples(items) { return `<div class="grammar-extra-examples">${items.map(([jp, zh]) => `<article><p lang="ja">${extraJapanese(jp)}</p><p>${escapeHtml(zh)}</p></article>`).join("")}</div>`; }
function dialogue(items) { return `<div class="grammar-extra-dialogue">${items.map(([speaker, jp, zh]) => `<article><b>${escapeHtml(speaker)}</b><p lang="ja">${extraJapanese(jp)}</p><small>${escapeHtml(zh)}</small></article>`).join("")}</div>`; }
function quiz(exercises, helpKey) { if (!exercises?.length) return ""; return section("小練習（可選）", `<form class="grammar-extra-quiz">${exercises.map((exercise, question) => `<fieldset data-answer="${exercise.answer}"><legend>${question + 1}. ${escapeHtml(exercise.prompt)}</legend>${window.JPY5ExerciseHelp?.renderInline(`notes-extra:${helpKey}:${question+1}`,exercise.prompt)||""}${JPY5.shuffle(exercise.options.map((_, index) => index)).map(index => `<label class="grammar-extra-option"><input type="radio" name="extra-answer-${question}" value="${index}"> ${escapeHtml(exercise.options[index])}</label>`).join("")}<p class="grammar-extra-question-feedback" hidden></p><p class="grammar-extra-explanation" hidden>${escapeHtml(exercise.explanation)}</p></fieldset>`).join("")}<div><button class="secondary-button" type="submit">提交答案</button><button class="text-button" type="button" data-quiz-retry>再試一次</button></div><p class="grammar-extra-feedback" aria-live="polite"></p></form>`); }
function modalContent(extra) { const lesson = document.title.match(/第\s*(\d+)\s*課/)?.[1] || "13"; const provenance = '<p class="teacher-source-note" data-grammar-extra-provenance>本 App 整理的學習補充，並非官方答案。課文引文及來源校訂會註明；其餘例句用於辨析語法。小練習只供核對這部分內容。</p>'; return `<div class="grammar-extra-head"><div><span>延伸學習 · 第 ${lesson} 課</span><h2 id="grammar-extra-title" lang="ja">${escapeHtml(extra.title)}</h2></div><button type="button" class="grammar-extra-icon-close" aria-label="關閉附加資訊">×</button></div><div class="grammar-extra-body">${provenance}<p class="grammar-extra-summary">${escapeHtml(extra.summary)}</p>${extra.lessonFocus ? section("今課點用", `<p data-lesson-focus>${escapeHtml(extra.lessonFocus)}</p>`) : ""}${extra.priorLearning ? section("接返以前學過嘅內容", `<p data-prior-learning>${escapeHtml(extra.priorLearning)}</p>`) : ""}${section("核心說明", extra.explanation.map(text => `<p>${escapeHtml(text)}</p>`).join(""))}${section("接續", list(extra.formation))}${section("比較", comparisonTable(extra.comparison))}${section("實用例句", examples(extra.examples))}${extra.dialogue ? section("情境對話", dialogue(extra.dialogue)) : ""}${section("常見誤解與重點", list(extra.commonMistakes))}${section("一句記住", `<p class="grammar-extra-takeaway">${escapeHtml(extra.keyTakeaway)}</p>`)}${quiz(extra.exercises,extra.grammarIds[0])}</div><div class="grammar-extra-footer"><button type="button" class="secondary-button" data-extra-close>關閉</button></div>`; }
function lockBackground() { savedScrollY = window.scrollY; document.body.classList.add("grammar-extra-open"); document.body.style.top = `-${savedScrollY}px`; }
function unlockBackground() {
  const root = document.documentElement, previousScrollBehavior = root.style.scrollBehavior;
  // The site normally scrolls smoothly. Restoring the fixed body's offset must not
  // inherit that animation or the page visibly travels to its saved position.
  root.style.scrollBehavior = "auto";
  document.body.classList.remove("grammar-extra-open");
  document.body.style.top = "";
  window.scrollTo({ left: 0, top: savedScrollY, behavior: "auto" });
  requestAnimationFrame(() => { root.style.scrollBehavior = previousScrollBehavior; });
}
function focusable(dialog) { return [...dialog.querySelectorAll('button:not([disabled]), summary, input:not([disabled]), [href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]; }
function trapFocus(event) { if (event.key !== "Tab") return; const items = focusable(event.currentTarget); if (!items.length) return; const first = items[0], last = items.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
function closeExtra(dialog) { if (!dialog.open) return; dialog.close(); returnFocus?.focus({ preventScroll: true }); unlockBackground(); dialog.replaceChildren(); returnFocus = null; }
function openExtra(patternId) { const extra = extraFor(patternId); if (!extra) return; const dialog = document.querySelector("#grammar-extra-dialog"); returnFocus = document.activeElement; dialog.innerHTML = modalContent(extra); lockBackground(); dialog.showModal(); dialog.querySelector(".grammar-extra-icon-close").focus(); }
document.querySelectorAll("[data-group]").forEach(grid => { grid.innerHTML = patterns.map((pattern, index) => pattern.group === grid.dataset.group ? noteCard(pattern, index) : "").join(""); });
document.body.insertAdjacentHTML("beforeend", `<dialog id="grammar-extra-dialog" class="grammar-extra-dialog" aria-labelledby="grammar-extra-title"></dialog>`);
const dialog = document.querySelector("#grammar-extra-dialog");
document.addEventListener("click", event => { const trigger = event.target.closest("[data-extra-id]"); if (trigger) openExtra(trigger.dataset.extraId); if (event.target.closest("[data-extra-close], .grammar-extra-icon-close")) closeExtra(dialog); if (event.target.matches("[data-quiz-retry]")) { const form = event.target.closest("form"); form.reset(); form.querySelector(".grammar-extra-feedback").textContent = ""; form.querySelectorAll("input").forEach(input => { input.disabled = false; }); form.querySelectorAll(".grammar-extra-option").forEach(option => option.classList.remove("is-correct", "is-incorrect")); form.querySelectorAll(".grammar-extra-question-feedback").forEach(node => { node.textContent = ""; node.hidden = true; }); form.querySelectorAll(".grammar-extra-explanation").forEach(node => { node.hidden = true; }); form.querySelector("button[type=submit]").disabled = false; } });
dialog.addEventListener("click", event => { if (event.target === dialog) closeExtra(dialog); });
dialog.addEventListener("cancel", event => { event.preventDefault(); closeExtra(dialog); });
dialog.addEventListener("keydown", trapFocus);
dialog.addEventListener("submit", event => {
  if (!event.target.matches(".grammar-extra-quiz")) return;
  event.preventDefault();
  const questions = [...event.target.querySelectorAll("fieldset")], feedback = event.target.querySelector(".grammar-extra-feedback");
  let score = 0;
  questions.forEach(question => {
    const correct = Number(question.dataset.answer), selectedInput = question.querySelector("input:checked");
    const options = [...question.querySelectorAll(".grammar-extra-option")], correctOption = question.querySelector(`input[value="${correct}"]`).closest(".grammar-extra-option");
    const questionFeedback = question.querySelector(".grammar-extra-question-feedback"), explanation = question.querySelector(".grammar-extra-explanation");
    options.forEach(option => option.classList.remove("is-correct", "is-incorrect"));
    correctOption.classList.add("is-correct");
    question.querySelectorAll("input").forEach(input => { input.disabled = true; });
    if (selectedInput && Number(selectedInput.value) === correct) {
      score++;
      questionFeedback.textContent = "✓ 正確！";
    } else if (selectedInput) {
      selectedInput.closest(".grammar-extra-option").classList.add("is-incorrect");
      questionFeedback.textContent = `✗ 答錯了。正確答案：${correctOption.textContent.trim()}`;
    } else {
      questionFeedback.textContent = `✗ 未作答。正確答案：${correctOption.textContent.trim()}`;
    }
    questionFeedback.hidden = false;
    explanation.hidden = false;
  });
  event.target.querySelector("button[type=submit]").disabled = true;
  feedback.textContent = `答對 ${score} / ${questions.length} 題`;
});
