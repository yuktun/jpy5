import { paperTypes } from "./midterm-paper.mjs";
import { shuffle } from "./midterm-engine.mjs";

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const sourceLabels = {
  quiz: "Quiz ①・②",
  exercise: "老師練習",
  adverb: "老師副詞",
  dialogue: "聽力課本原題（5. 練習しよう）"
};
const emptyFilters = () => ({ chapter: "", type: "", section: "", question: "" });

function questionLabel(row) {
  let source = sourceLabels[row.section];
  let number = row.originalId;
  if (row.section === "quiz") source = row.chapter === 13 ? "Quiz ①" : "Quiz ②";
  if (row.section === "exercise") {
    const [, part, roman, index] = number.match(/^l\d+-(r|s|g)-([ivx]+)-(\d+)$/i) ?? [];
    if (part) number = `${{ r: "閱讀", s: "會話", g: "文法" }[part]} ${roman.toUpperCase()}-${index}`;
  }
  if (row.section === "dialogue") number = number.replace(/^practice-(?:5-)?/, "");
  let text = row.parts.map(part => typeof part === "string" ? part : part.prompt || "＿＿").join("");
  if (!text) {
    const index = row.context.findIndex(part => typeof part === "object" && row.slotIds?.includes(part.id));
    if (index >= 0) {
      const before = row.context.slice(0, index).filter(part => typeof part === "string").slice(-2)
        .join("").split("\n").at(-1).slice(-12);
      const after = row.context.slice(index + 1).find(part => typeof part === "string")?.split("\n")[0] ?? "";
      text = `${before}＿＿${after}`;
    } else text = row.context.find(part => typeof part === "string") ?? "";
  }
  text = row.dictation ? "聽寫" : text.replace(/\s+/g, " ").trim();
  const cue = text.length > 20 ? `${text.slice(0, 20)}…` : text;
  return `第 ${row.chapter} 課 · ${source} ${number}${cue ? ` · ${cue}` : ""}`;
}

function options(entries, selected) {
  return entries.map(([value, label]) =>
    `<option value="${escapeHtml(value)}" ${selected === value ? "selected" : ""}>${escapeHtml(label)}</option>`).join("");
}

function katakanaQuestions(groups) {
  const exercise = groups.find(group => group.id === "p-14-exercise-l14-r-i" && !group.variant);
  const quiz = groups.find(group => group.id === "p-14-quiz-V" && !group.variant);
  const words = [...new Set(exercise?.items.map(item => item.answer) ?? [])];
  const questions = [exercise, quiz].filter(Boolean).flatMap(group => group.items.map(item => ({
    id: `${group.id}:${item.originalId}`,
    source: group.section === "quiz" ? "Quiz ② V" : "老師練習 · 閱讀 I",
    number: item.originalId,
    // Adapt the contents of the original blank for multiple-choice practice.
    // This also removes the printed answer in exercise item 6 and quiz initials.
    prompt: item.prompt.replace(/（[\s\u3000]*[ァ-ヺー]*[\s\u3000]+）/u, "（　　　）"),
    answer: item.answer,
    choices: shuffle(words)
  })));
  return { words, questions };
}

export function createMidtermFocus(root, { rows, groups, renderRows, onAdvanced }) {
  let filters = emptyFilters();
  let mode = "original";
  const { words, questions } = katakanaQuestions(groups);
  const selections = new Map();

  function eligibleRows() {
    return rows.filter(row =>
      (!filters.chapter || String(row.chapter) === filters.chapter) &&
      (!filters.type || row.type === filters.type) &&
      (!filters.section || row.section === filters.section));
  }

  function renderFilteredRows() {
    const eligible = eligibleRows();
    const questionSelect = root.querySelector('[data-focus-filter="question"]');
    if (filters.question && !eligible.some(row => row.id === filters.question)) filters.question = "";
    const matching = eligible.filter(row => !filters.question || row.id === filters.question);
    questionSelect.innerHTML = options([
      ["", "全部原題"],
      ...eligible.map(row => [row.id, questionLabel(row)])
    ], filters.question);
    root.querySelector(".mt-focus-count").textContent = `${matching.length} 道原題`;
    const results = root.querySelector(".mt-focus-results");
    if (!matching.length) {
      results.innerHTML = '<p class="mt-focus-empty">沒有符合的原題。請調整篩選條件或清除篩選。</p>';
      return;
    }
    const container = document.createElement("div");
    container.className = "mt-focus-paper-rows";
    results.replaceChildren(container);
    renderRows(container, matching);
  }

  function originalMarkup() {
    return `<div class="mt-focus-tools">
      <label>課次<select class="mt-select" data-focus-filter="chapter">${options([
        ["", "全部課次"], ...[13, 14, 15, 16].map(chapter => [String(chapter), `第 ${chapter} 課`])
      ], filters.chapter)}</select></label>
      <label>題型<select class="mt-select" data-focus-filter="type">${options([
        ["", "全部題型"], ...paperTypes.map(type => [type, type])
      ], filters.type)}</select></label>
      <label>來源<select class="mt-select" data-focus-filter="section">${options([
        ["", "全部來源"], ...Object.entries(sourceLabels)
      ], filters.section)}</select></label>
      <label>指定原題<select class="mt-select" data-focus-filter="question"></select></label>
    </div>
    <div class="mt-focus-result-bar">
      <span class="mt-focus-count mt-note" role="status"></span>
      <button class="mt-button" type="button" data-focus-action="clear">清除篩選</button>
    </div>
    <div class="mt-focus-results"></div>`;
  }

  function katakanaScore() {
    const correct = questions.filter(question => selections.get(question.id) === question.answer).length;
    return `答對 ${correct} / ${questions.length} 題 · 已作答 ${selections.size} 題`;
  }

  function choiceFeedback(question) {
    const selected = selections.get(question.id);
    return selected ? (selected === question.answer ? "答對了。" : "再試一次。") : "";
  }

  function katakanaMarkup() {
    if (!questions.length || !words.length) return '<p class="mt-focus-empty">暫時未能載入片假名選擇練習。</p>';
    return `<section class="mt-focus-katakana">
      <h2>片假名選擇練習</h2>
      <p class="mt-note">改編自第 14 課老師練習（閱讀 I）及 Quiz ②（V），每題從六個片假名詞語中選出合適的一個。</p>
      <div class="mt-focus-result-bar">
        <span class="mt-focus-katakana-score mt-note" role="status">${katakanaScore()}</span>
        <button class="mt-button" type="button" data-focus-action="reset-katakana">重新作答</button>
      </div>
      ${questions.map((question, index) => `<fieldset class="mt-focus-mc-question" data-focus-mc="${escapeHtml(question.id)}">
        <legend lang="ja"><span class="mt-focus-mc-number">${index + 1}.</span> ${escapeHtml(question.prompt)}</legend>
        <p class="mt-focus-mc-source mt-note">${escapeHtml(question.source)} · ${escapeHtml(question.number)}</p>
        <div class="mt-focus-mc-options" lang="ja">${question.choices.map(word => `<label>
          <input type="radio" name="mt-focus-mc-${index}" value="${escapeHtml(word)}" ${selections.get(question.id) === word ? "checked" : ""}>
          <span>${escapeHtml(word)}</span>
        </label>`).join("")}</div>
        <p class="mt-focus-mc-feedback" data-correct="${selections.get(question.id) === question.answer}" role="status">${choiceFeedback(question)}</p>
      </fieldset>`).join("")}
    </section>`;
  }

  function render() {
    root.innerHTML = `<div class="mt-focus-navigation">
      <button class="mt-button" type="button" data-focus-action="mode" aria-pressed="${mode === "katakana"}">${mode === "original" ?
        `片假名選擇練習（${questions.length} 題）` : "返回原題篩選"}</button>
      <button class="mt-button" type="button" data-focus-action="advanced">更多練習、模擬試及錯題紀錄 →</button>
    </div>${mode === "katakana" ? katakanaMarkup() : originalMarkup()}`;
    if (mode === "original") renderFilteredRows();
  }

  root.addEventListener("change", event => {
    const filter = event.target.closest("[data-focus-filter]");
    if (filter) {
      filters[filter.dataset.focusFilter] = filter.value;
      renderFilteredRows();
      return;
    }
    const fieldset = event.target.closest("[data-focus-mc]");
    if (!fieldset || event.target.type !== "radio") return;
    const question = questions.find(entry => entry.id === fieldset.dataset.focusMc);
    if (!question) return;
    selections.set(question.id, event.target.value);
    const feedback = fieldset.querySelector(".mt-focus-mc-feedback");
    feedback.textContent = choiceFeedback(question);
    feedback.dataset.correct = String(event.target.value === question.answer);
    root.querySelector(".mt-focus-katakana-score").textContent = katakanaScore();
  });

  root.addEventListener("click", event => {
    const button = event.target.closest("[data-focus-action]");
    if (!button) return;
    const action = button.dataset.focusAction;
    switch (action) {
      case "advanced":
        onAdvanced();
        return;
      case "mode":
        mode = mode === "original" ? "katakana" : "original";
        break;
      case "clear":
        filters = emptyFilters();
        break;
      case "reset-katakana":
        selections.clear();
        break;
      default:
        return;
    }
    render();
    root.querySelector(`[data-focus-action="${action}"]`)?.focus({ preventScroll: true });
  });

  return { render };
}
