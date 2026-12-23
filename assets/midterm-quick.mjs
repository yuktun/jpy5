import { isFixed, matchesAnswer, shuffle } from "./midterm-engine.mjs";

const types = [
  "漢字與假名", "詞語及助詞填充", "片假名", "副詞", "文法選擇", "完成句子"
];
const quotas = [2, 2, 1, 2, 2, 1];
const escape = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function cleanContext(row) {
  // The quick paper has its own one-point scoring and independent word banks.
  // Keep every instruction needed for the original and omit whole-paper rules.
  return row.context.join("\n")
    .replace(/\n\n☆[^\n]*/gu, "")
    .replace(/言葉は1回しか使えません。|それぞれのことばは[1１]回しか使えません。|（選んだ動詞が間違っていたら、助詞も×です）/gu, "")
    .replace(/\n\n（例のとおりに書いてください）/gu, "")
    .replace(/\n\n例）[^\n]*/gu, "")
    .trim();
}

function choicesFor(row, item, context) {
  if (item.choices?.length) return [...item.choices];
  if (!["文法選擇", "副詞"].includes(row.type)) return null;
  const bank = context.match(/詞庫：([^\n]+)/u)?.[1]?.split(/\s*／\s*/u);
  return bank?.some(choice => matchesAnswer(item, choice)) ? bank : null;
}

// Adapt one source original (including all its scoring indexes) to a quick-paper
// question. Only select originals that can be asked independently and marked
// against their complete scoring fields.
export function buildQuickPool(rows, groups) {
  const byId = new Map(groups.map(group => [group.id, group]));
  const pool = [];
  for (const row of rows) {
    if (!types.includes(row.type) || row.dictation || !row.parts.length) continue;
    const quiz = row.section === "quiz";
    const manual = row.type === "完成句子";
    const items = row.itemIndexes.map(index => byId.get(row.groupId)?.items[index]);
    if (!items.length || items.some(item => !item)) continue;
    const slots = row.parts.filter(part => typeof part !== "string");
    if (row.context.some(part => typeof part !== "string") || slots.length !== items.length) continue;
    if (manual ? items.some(isFixed) : !items.every(isFixed)) continue;
    if (row.type === "漢字與假名" && (!quiz || slots.length !== 1)) continue;
    // Quiz III includes two fields in most originals. Teacher vocabulary rows
    // are restricted to short sentence blanks with an unambiguous answer field.
    if (row.type === "詞語及助詞填充" && !quiz &&
        !/^(?:13:exercise:l13-r-ii-|15:exercise:l15-r-i{1,2}-|16:exercise:l16-r-ii-)/u.test(row.id)) continue;
    if (row.type === "詞語及助詞填充" && !quiz && slots.length !== 1) continue;
    if (manual && (slots.length !== 1 || slots[0].kind)) continue;
    if (row.type === "副詞" && row.id === "14:exercise:l14-g-iv-2") continue;
    if (row.type === "文法選擇" && row.id === "15:exercise:l15-r-iii-1") continue;
    let context = cleanContext(row);
    if (quiz && row.type === "詞語及助詞填充" && slots.length === 1) {
      context = context.replace(/（　）にはひらがな(?:を)?一字を?入れてください。/gu, "").trim();
    }
    const fields = items.map((item, index) => ({
      item, slot: slots[index], choices: manual ? null : choicesFor(row, item, context)
    }));
    if (row.type === "文法選擇" && fields.some(field => !field.choices)) continue;
    if (fields.some(field => field.choices && !field.choices.some(choice => matchesAnswer(field.item, choice)))) continue;
    const bank = context.match(/詞庫：([^\n]+)/u)?.[1]?.split(/\s*／\s*/u);
    if (bank && fields.length === 1 && fields[0].choices?.length === bank.length &&
        fields[0].choices.every(choice => bank.includes(choice))) {
      context = context.replace(/\s*詞庫：[^\n]+/u, "").trim();
    }
    pool.push({ id: row.id, row, quiz, type: row.type, context, fields, manual });
  }
  return pool;
}

// Three Quiz questions are prescribed. The other seven positions vary, with
// exactly three more Quiz questions. Prefer fresh originals on every redraw.
export function generateQuickPaper(pool, previous = [], random = Math.random) {
  const previousIds = new Set(previous.map(question => question.id));
  const flexibleTypes = types.flatMap((type, index) =>
    Array.from({length: quotas[index] - (index === 0 ? 2 : index === 1 ? 1 : 0)}, () => type));
  let best = [];
  let bestRepeats = Infinity;
  for (let attempt = 0; attempt < 40; attempt++) {
    const quizPositions = new Set(shuffle(flexibleTypes.map((_, index) => index), random).slice(0, 3));
    const specs = [
      {type: types[0], quiz: true, chapter: 13},
      {type: types[0], quiz: true, chapter: 14},
      {type: types[1], quiz: true, paired: true},
      ...flexibleTypes.map((type, index) => ({type, quiz: quizPositions.has(index)}))
    ];
    const picked = [];
    for (const spec of specs) {
      const candidates = shuffle(pool.filter(question =>
        question.type === spec.type && question.quiz === spec.quiz &&
        (!spec.chapter || question.row.chapter === spec.chapter) &&
        (!spec.paired || question.fields.length === 2) &&
        !picked.some(entry => entry.id === question.id ||
          entry.fields[0].item.prompt === question.fields[0].item.prompt)), random);
      const choice = candidates.find(question => !previousIds.has(question.id)) ?? candidates[0];
      if (!choice) break;
      picked.push(choice);
    }
    if (picked.length !== 10) continue;
    const repeats = picked.filter(question => previousIds.has(question.id)).length;
    if (repeats < bestRepeats) {
      best = picked;
      bestRepeats = repeats;
    }
    if (repeats === 0) break;
  }
  return best.sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type));
}

export function scoreQuickQuestion(question, answers) {
  return !question.manual && question.fields.every((field, index) =>
    matchesAnswer(field.item, answers[index]));
}

function fieldLabel(question, field, index) {
  if (question.type === "漢字與假名") return /\p{Script=Han}/u.test(field.slot.prompt) ? "寫平假名" : "寫漢字";
  if (question.type === "片假名") return "寫完整片假名詞語";
  if (question.type === "詞語及助詞填充" && question.fields.length === 2) {
    return index === 0 ? "助詞" : "動詞形式";
  }
  if (field.choices) return "選擇答案";
  return question.manual ? "完成句子" : "填入答案";
}

const numberFor = index => "①②③④⑤⑥⑦⑧⑨⑩"[index];
const sourceName = question => question.quiz ? (question.row.chapter === 13 ? "Quiz ①" : "Quiz ②") :
  `第 ${question.row.chapter} 課 · ${question.row.section === "adverb" ? "老師副詞" : "老師練習"}`;

function questionPrompt(question) {
  let index = 0;
  return question.row.parts.map(part => {
    if (typeof part === "string") return escape(part);
    const number = question.fields.length > 1 ? numberFor(index) : "";
    index++;
    if (part.kind === "term") return `<u>${escape(part.prompt)}</u>`;
    const initial = question.type === "片假名" ? escape(part.prompt) : "";
    return `<span class="mt-quick-blank">${number}${initial}＿＿</span>`;
  }).join("");
}

function answerFields(question, questionIndex) {
  return question.fields.map((field, index) => {
    const id = `mt-quick-${questionIndex}-${index}`;
    const label = (question.fields.length > 1 ? numberFor(index) + " " : "") + fieldLabel(question, field, index);
    const accessibleLabel = `第 ${questionIndex + 1} 題 ${label}`;
    if (field.choices) {
      return `<fieldset class="mt-quick-choice-group">
        <legend>${escape(label)}</legend>
        <div class="mt-quick-options">${shuffle(field.choices).map(choice =>
          `<label><input type="radio" name="${id}" value="${escape(choice)}" aria-label="${escape(accessibleLabel + " " + choice)}" data-quick-answer><span lang="ja">${escape(choice)}</span></label>`).join("")}</div>
      </fieldset>`;
    }
    return `<label class="mt-quick-input"><span>${escape(label)}</span>
      <input type="text" name="${id}" autocomplete="off" autocapitalize="off" spellcheck="false" lang="ja" aria-label="${escape(accessibleLabel)}" data-quick-answer></label>`;
  }).join("");
}

function renderQuestion(question, index) {
  return `<section class="mt-quick-question" data-quick-question="${escape(question.id)}" data-quick-type="${escape(question.type)}" data-quick-source="${question.quiz ? "quiz" : "other"}">
    <header><h3>${index + 1}. ${escape(question.type)}</h3><span>${escape(sourceName(question))} · 1 分</span></header>
    ${question.context ? `<div class="mt-quick-context" lang="ja">${escape(question.context)}</div>` : ""}
    <p class="mt-quick-prompt" lang="ja">${questionPrompt(question)}</p>
    ${question.fields.length > 1 ? '<p class="mt-note">所有空格均答對才得 1 分。</p>' : ""}
    <div class="mt-quick-fields">${answerFields(question, index)}</div>
    <div class="mt-quick-feedback" id="mt-quick-feedback-${index}" hidden></div>
  </section>`;
}

function answerParagraph(question) {
  const accepted = question.fields.map((field, index) => {
    const answer = question.manual ? field.item.answer : field.item.accept.join("／");
    return (question.fields.length > 1 ? numberFor(index) + " " : "") + answer;
  }).join("\n");
  return `<p>${question.manual ? "參考答案" : "答案"} <span lang="ja">${escape(accepted)}</span></p>`;
}

function feedback(question, correct) {
  const status = question.manual ? "自行評分" : correct ? "答對 · 1 分" : "答錯或未作答 · 0 分";
  const explanation = question.row.explanation.replace(/\n*以下為填入空格的參考形式，並非官方評分；本頁不自動計分。/gu, "");
  return `<strong>${status}</strong>
    ${answerParagraph(question)}
    ${explanation ? `<p>${escape(explanation)}</p>` : ""}
    ${question.manual ? `<fieldset class="mt-quick-self-mark"><legend>按題意、文法及上下文評分</legend>
      <label><input type="radio" name="mt-quick-self-mark" value="0" data-quick-mark> 0 分</label>
      <label><input type="radio" name="mt-quick-self-mark" value="1" data-quick-mark> 1 分</label>
    </fieldset>` : ""}`;
}

export function createMidtermQuick(root, { rows, groups }) {
  const pool = buildQuickPool(rows, groups);
  let paper = [];
  let submitted = false;
  let autoScore = 0;
  let selfMark = null;
  let mounted = false;

  function updateScore() {
    const result = root.querySelector("[data-quick-result]");
    result.querySelector("[data-quick-total]").textContent = selfMark === null ? `${autoScore} / 9` : `${autoScore + selfMark} / 10`;
    result.querySelector("[data-quick-auto]").textContent = `自動批改 ${autoScore} / 9`;
    result.querySelector("[data-quick-manual]").textContent = selfMark === null ? "完成句子 · 待自行評分（1 分）" : `自行評分 ${selfMark} / 1`;
    root.querySelector("[data-quick-to-mark]").hidden = selfMark !== null;
    root.querySelector("[data-quick-final-score]").textContent = selfMark === null ?
      "待完成自行評分" : `總分 ${autoScore + selfMark} / 10`;
  }

  function mount() {
    paper = generateQuickPaper(pool, paper);
    submitted = false;
    autoScore = 0;
    selfMark = null;
    mounted = true;
    if (paper.length !== 10) {
      root.innerHTML = '<p class="mt-note" role="status">暫時未能抽出完整試卷，請稍後再試。</p><button type="button" class="mt-button" data-quick-new>再試一次</button>';
      return;
    }
    root.innerHTML = `<div class="mt-quick-header">
      <div class="mt-quick-header-row">
        <h2 tabindex="-1">10 題快速做卷</h2>
        <button type="button" class="mt-button" data-quick-toggle-answers aria-expanded="false" aria-controls="${paper.map((_,index) => `mt-quick-feedback-${index}`).join(" ")}">顯示全部答案</button>
      </div>
      <p>每題 1 分。交卷後自動批改 9 題，第 10 題對照參考答案自行評分。</p>
    </div>
    <section class="mt-quick-result" data-quick-result hidden>
      <div class="mt-quick-score" role="status" aria-live="polite">
        <h2 tabindex="-1">得分 <strong data-quick-total></strong></h2>
        <div data-quick-auto></div><div data-quick-manual></div>
      </div>
      <div class="mt-quick-result-actions">
        <button class="mt-button" type="button" data-quick-to-mark>到完成句子自評 ↓</button>
        <button class="mt-button" type="button" data-quick-new>換一份</button>
      </div>
    </section>
    <form class="mt-quick-paper" autocomplete="off">
      ${paper.map(renderQuestion).join("")}
      <div class="mt-quick-actions">
        <button type="button" class="mt-button mt-primary" data-quick-submit>交卷</button>
        <div class="mt-quick-final" data-quick-final hidden>
          <strong data-quick-final-score role="status" aria-live="polite"></strong>
          <button type="button" class="mt-button" data-quick-new>換一份</button>
        </div>
      </div>
    </form>`;
  }

  // A dedicated button accepts keyboard activation as well as touch. Enter in
  // an answer field (including an IME composition) must never hand in the paper.
  root.addEventListener("submit", event => event.preventDefault());

  function toggleAnswers(button) {
    if (submitted) return;
    const show = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded",String(show));
    button.textContent = show ? "隱藏全部答案" : "顯示全部答案";
    root.querySelectorAll(".mt-quick-feedback").forEach((area,index) => {
      area.innerHTML = show ? answerParagraph(paper[index]) : "";
      area.hidden = !show;
    });
  }

  function submitPaper() {
    if (submitted) return;
    submitted = true;
    const answerToggle = root.querySelector("[data-quick-toggle-answers]");
    answerToggle.hidden = true;
    answerToggle.setAttribute("aria-expanded","false");
    answerToggle.textContent = "顯示全部答案";
    const values = new FormData(root.querySelector(".mt-quick-paper"));
    const sections = [...root.querySelectorAll("[data-quick-question]")];
    paper.forEach((question, index) => {
      const answers = question.fields.map((_, fieldIndex) => values.get(`mt-quick-${index}-${fieldIndex}`) ?? "");
      const correct = scoreQuickQuestion(question, answers);
      if (correct) autoScore++;
      const area = sections[index].querySelector(".mt-quick-feedback");
      area.innerHTML = feedback(question, correct);
      area.hidden = false;
      if (!question.manual) area.dataset.correct = String(correct);
    });
    root.querySelectorAll("[data-quick-answer]").forEach(input => { input.disabled = true; });
    root.querySelector("[data-quick-submit]").hidden = true;
    root.querySelector("[data-quick-final]").hidden = false;
    const result = root.querySelector("[data-quick-result]");
    result.hidden = false;
    updateScore();
    result.querySelector("h2").focus({preventScroll: true});
    result.scrollIntoView({block: "start"});
  }

  root.addEventListener("change", event => {
    if (!event.target.matches("[data-quick-mark]") || !submitted) return;
    selfMark = Number(event.target.value);
    updateScore();
  });

  root.addEventListener("click", event => {
    const answerToggle = event.target.closest("[data-quick-toggle-answers]");
    if (answerToggle) {
      toggleAnswers(answerToggle);
    } else if (event.target.closest("[data-quick-submit]")) {
      submitPaper();
    } else if (event.target.closest("[data-quick-to-mark]")) {
      const mark = root.querySelector("[data-quick-mark]");
      mark?.focus({preventScroll: true});
      mark?.closest(".mt-quick-self-mark").scrollIntoView({block: "center"});
    } else if (event.target.closest("[data-quick-new]")) {
      mount();
      const heading = root.querySelector(".mt-quick-header h2");
      heading?.focus({preventScroll: true});
      root.scrollIntoView({block: "start"});
    }
  });

  return { render() { if (!mounted) mount(); } };
}
