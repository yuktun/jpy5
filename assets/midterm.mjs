import { sections, itemPoints, groupPoints, isFixed, matchesAnswer, score, selectGroups, createMock, shuffle, itemKey } from "./midterm-engine.mjs";
import { createMidtermReview } from "./midterm-review.mjs";

const priority = window.MIDTERM_PRIORITY ?? { groups: [], cards: [] };
const wide = window.MIDTERM_WIDE ?? { groups: [] };
const groups = [...priority.groups.map(group => ({ ...group, priority: true })),
  ...wide.groups.map(group => ({ ...group, priority: false }))];
const groupById = new Map(groups.map(group => [group.id, group]));
const cards = priority.cards ?? [];
const app = document.querySelector("#midterm-app");
const storageKey = "jpy5-midterm-v1";
const defaultSettings = { chapters: [13, 14, 15, 16], mode: "original", percentage: 40, points: 20, practiceLength: 0 };
const modes = { original: "原題重溫", variation: "變化練習", mock: "混合測驗", retry: "錯題重練" };
const descriptions = { original: "重做已有題目", variation: "轉換情境再練習", mock: "自選原題比重" };

function readState() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
  catch { return {}; }
}
const stored = readState();
const state = { settings: { ...defaultSettings, ...stored.settings }, drafts: stored.drafts ?? {},
  history: stored.history ?? [], missedCards: stored.missedCards ?? [] };
let active = null;
let mapOpen = innerWidth > 720;
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const safeHref = value => typeof value === "string" && /^[a-z0-9][a-z0-9._/#?=&%-]*$/i.test(value) && !value.includes("..") ? esc(value) : "";
const pluralCount = set => `${set.length} 組 · ${set.reduce((sum, group) => sum + group.items.length, 0)} 題`;
const runGroups = run => (run.groupIds ?? []).map(id => groupById.get(id)).filter(Boolean);
const runTitle = run => run.section ? `${modes[run.mode]}・${sections[run.section]}` : modes[run.mode];
const runKey = run => run.section ? `${run.mode}:${run.section}` : run.mode;
const allResults = run => score(runGroups(run), run.answers, run.selfMarks);
const dateLabel = date => new Intl.DateTimeFormat("zh-Hant-HK", { dateStyle: "short", timeStyle: "short" }).format(new Date(date));
const button = (label, action, attrs = "", primary = false) =>
  `<button type="button" class="mt-${primary ? "primary" : "button"}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
const returnBar = title => `<div class="mt-toolbar mt-run-header"><h2>${esc(title)}</h2>${button("返回溫習首頁", "home")}</div>`;
function sectionCount(set, section, variant) {
  if (variant || !["quiz","exercise"].includes(section)) return pluralCount(set);
  const questions = set.flatMap(group => group.items.map((item,index) => item.originalId ?
    `${group.chapter}:${item.originalId}` : itemKey(group,index)));
  return `${new Set(questions).size} 道原題 · ${questions.length} 小題`;
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    document.querySelector("#midterm-storage").textContent = "作答及紀錄儲存在本機瀏覽器，未完成練習可稍後繼續。";
  } catch {
    document.querySelector("#midterm-storage").textContent = "本機儲存暫不可用。請保持此頁開啟，避免遺失本次作答。";
  }
}
function saveRun() {
  if (active?.submitted) {
    const index = state.history.findIndex(record => record.id === active.id);
    if (index >= 0) state.history[index] = active;
    else state.history.unshift(active);
    state.history = state.history.slice(0, 50);
  } else if (active) {
    state.drafts[runKey(active)] = active;
  }
  save();
}
function jumpTop() {
  app.scrollIntoView({ block: "start", behavior: "instant" });
  const heading = app.querySelector("h2, h3");
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}
function chapterPicker() {
  return `<div class="mt-panel mt-filter"><fieldset><legend>溫習課次</legend><div class="mt-chapters">${[13, 14, 15, 16].map(chapter =>
    `<label><input type="checkbox" data-chapter="${chapter}" ${state.settings.chapters.includes(chapter) ? "checked" : ""}>第 ${chapter} 課</label>`).join("")}</div></fieldset>
    ${button("全選", "all")}</div>`;
}
function draftPanel() {
  const drafts = Object.entries(state.drafts).filter(([, run]) => runGroups(run).length);
  if (!drafts.length) return "";
  return `<div class="mt-panel mt-resume"><h2>繼續上次作答</h2>${drafts.map(([key, run]) => {
    const tally = allResults(run);
    return `<div class="mt-toolbar"><p><strong>${esc(runTitle(run))}</strong><br><span class="mt-note">${tally.answered} / ${tally.count} 題已作答</span></p>
      ${button("繼續", "resume", `data-key="${esc(key)}"`)} </div>`;
  }).join("")}</div>`;
}
function sectionGrid(keys, label, note) {
  const icons = { quiz: "試", exercise: "練", adverb: "副", dialogue: "聽", grammar: "文", vocabulary: "字", reading: "讀", listening: "音" };
  const variant = state.settings.mode === "variation";
  return `<section class="mt-section"><div class="mt-section-heading"><h2>${label}</h2><span class="mt-note">${note}</span></div>
    <div class="mt-grid">${keys.map(section => {
      const set = selectGroups(groups, { chapters: state.settings.chapters, section, variant });
      return `<button class="mt-section-button" type="button" data-action="section" data-section="${section}" ${set.length ? "" : "disabled"}>
        <span class="mt-section-icon" aria-hidden="true">${icons[section]}</span>
        <span><strong>${variant && section === "quiz" ? "Quiz 變化題" : sections[section]}</strong><small>${section === "dialogue" ? "5. 練習しよう · " : ""}${set.length ? sectionCount(set,section,variant) : "所選課次暫無題目"}</small></span>
        <span class="mt-section-arrow" aria-hidden="true">→</span></button>`;
    }).join("")}</div></section>`;
}
function mockOptions() {
  const { percentage, points, chapters } = state.settings;
  const possible = chapters.length && createMock(groups, { chapters, points, percentage });
  return `<section class="mt-panel mt-mock-form"><h2>自訂模擬試</h2><p class="mt-note">題組完整保留，原題比重按分數計算。交卷後才顯示答案與解說。</p>
    <fieldset><legend>優先原題佔總分</legend><div class="mt-ratio">${[40, 60, 80, 100].map(value =>
      `<label><input type="radio" name="ratio" value="${value}" ${percentage === value ? "checked" : ""}>${value}%</label>`).join("")}</div>
      <p class="mt-note">優先原題包括 Quiz 原題、老師練習、老師副詞、聽力課本原題。其餘分數由變化題及其他題目組成。</p></fieldset>
      <fieldset><legend>測驗長度</legend><select class="mt-select" aria-label="測驗長度" data-points>${[10, 20, 30, 40].map(value =>
        `<option value="${value}" ${points === value ? "selected" : ""}>${value} 基礎分（換算 100 分）</option>`).join("")}</select></fieldset>
      <div class="mt-mock-summary"><div class="mt-toolbar"><strong>優先原題 ${percentage} 分</strong><span>其他題目 ${100 - percentage} 分</span></div>
        <div class="mt-weight-bar" aria-hidden="true"><span style="width:${percentage}%"></span></div>
        <p class="mt-note">需要另外開啟原課次播放器的聽寫題保留在原題重溫。筆答題及可用的聽力題會納入測驗。</p>
        <p role="status" class="${possible ? "mt-note" : "mt-warning"}">${possible ? "所選課次可組成符合比分的測驗。" : "所選課次題組不足以精確配合此比重及長度。請調整課次、比重或長度。"}</p>
        ${button("開始混合測驗", "start-mock", possible ? "" : "disabled", true)}</div>
    </section>`;
}
function renderSetup() {
  active = null;
  app.innerHTML = `${draftPanel()}${chapterPicker()}<nav class="mt-mode-select" aria-label="溫習模式">${["original", "variation", "mock"].map(mode =>
    `<button class="mt-tab" type="button" aria-pressed="${state.settings.mode === mode}" data-action="mode" data-mode="${mode}"><strong>${modes[mode]}</strong><small>${descriptions[mode]}</small></button>`).join("")}</nav>
    ${!state.settings.chapters.length ? '<p class="mt-warning">請選擇至少一課。</p>' : ""}
    ${state.settings.mode === "mock" ? mockOptions() :
      `<div class="mt-toolbar"><label>練習長度 <select class="mt-select" data-practice-length aria-label="練習長度">${[0,10,20].map(length => `<option value="${length}" ${state.settings.practiceLength === length ? "selected" : ""}>${length ? `隨機 ${length} 組` : "全部題組（原有次序）"}</option>`).join("")}</select></label></div>` +
      sectionGrid(["quiz", "exercise", "adverb", "dialogue"], "優先溫習", "四類重點題目") +
      sectionGrid(["grammar", "vocabulary", "reading", "listening"], "全面溫習", "鞏固理解與應用")}`;
}
function startRun(mode, selected, section = null, options = {}) {
  if (!selected.length) return;
  const candidate = { mode, section };
  const previous = state.drafts[runKey(candidate)];
  if (previous && !confirm("此模式已有未完成作答。開始新練習會取代該份草稿。確定繼續？")) return;
  active = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, mode, section,
    chapters: [...state.settings.chapters], groupIds: selected.map(group => group.id),
    position: 0, answers: {}, checked: {}, selfMarks: {}, createdAt: new Date().toISOString(), ...options };
  saveRun();
  renderRun(true);
}
function sourceLink(group, label = "查看原課次材料") {
  const href = safeHref(group.source);
  return href ? `<a class="mt-source" href="${href}" target="_blank" rel="noopener">${label} ↗</a>` : "";
}
function itemMarkup(group, item, index) {
  const key = itemKey(group, index);
  const revealed = active.submitted || active.checked[key];
  const value = active.answers[key] ?? "";
  const fixed = isFixed(item);
  const points = itemPoints(item);
  const scale = active.mode === "mock" ? 100 / (active.points || allResults(active).total) : 1;
  const mark = active.selfMarks[key];
  const name = `q-${group.id}-${index}`;
  const answerControl = item.choices?.length ? `<fieldset class="mt-choices" aria-labelledby="${name}-prompt">${item.choices.map(choice =>
    `<label class="mt-choice"><input type="radio" name="${name}" data-answer="${esc(key)}" value="${esc(choice)}" ${choice === value ? "checked" : ""} ${revealed ? "disabled" : ""}><span lang="ja">${esc(choice)}</span></label>`).join("")}</fieldset>` :
    fixed ? `<input lang="ja" class="mt-text" type="text" data-answer="${esc(key)}" value="${esc(value)}" aria-labelledby="${name}-prompt" autocomplete="off" ${revealed ? "readonly" : ""}>` :
      `<textarea lang="ja" data-answer="${esc(key)}" aria-labelledby="${name}-prompt" placeholder="輸入作答" ${revealed ? "readonly" : ""}>${esc(value)}</textarea>`;
  const correct = matchesAnswer(item, value);
  return `<article class="mt-question" id="${name}">
    <div class="mt-question-top"><span>第 ${index + 1} 題 · ${fixed ? "自動評分" : "自行評分"}</span><span>${Number((points * scale).toFixed(2))} 分</span></div>
    <p class="mt-prompt" id="${name}-prompt" lang="ja">${esc(item.prompt)}</p>
    ${answerControl}
    ${!active.submitted && active.mode !== "mock" ? `<div class="mt-actions">${button(revealed ? "重新作答" : "核對答案", revealed ? "uncheck" : "check", `data-item="${esc(key)}"`, !revealed)}</div>` : ""}
    ${revealed ? `<div class="mt-feedback" ${fixed ? `data-correct="${correct}"` : ""}>
      <p><strong>${fixed ? correct ? "✓ 答對" : "需要重溫" : "參考答案・請自行評分"}</strong></p>
      <p class="mt-answer" lang="ja">${esc(item.answer)}</p>
      ${item.explanation ? `<p>${esc(item.explanation)}</p>` : ""}
      ${!fixed ? `<label class="mt-mark-row">本題得分<select class="mt-select" aria-label="第 ${index + 1} 題自行評分" data-selfmark="${esc(key)}">
        <option value="" ${!Number.isFinite(mark) ? "selected" : ""}>待自評</option>${Array.from({ length: points + 1 }, (_, i) => i).map(i =>
          `<option value="${i}" ${mark === i ? "selected" : ""}>${Number((i * scale).toFixed(2))} / ${Number((points * scale).toFixed(2))}</option>`).join("")}</select></label>` : ""}
      </div>` : ""}
  </article>`;
}
function resultBanner(run) {
  const result = allResults(run);
  const scale = run.mode === "mock" ? 100 / result.total : 1;
  const fmt = value => Number((value * scale).toFixed(2));
  return `<section class="mt-panel mt-result"><div class="mt-result-line"><h2>作答結果${result.pending ? "・待自評" : "・已完成"}</h2>
    <div class="mt-score-value">${fmt(result.earned)} / ${fmt(result.total)} 分</div></div>
    <div class="mt-result-line"><span>自動評分</span><strong>${fmt(result.auto)} / ${fmt(result.autoTotal)}</strong></div>
    <div class="mt-result-line"><span>開放題自評${result.pending ? `（尚有 ${fmt(result.pending)} 分待評）` : ""}</span><strong>${fmt(result.manual)} / ${fmt(result.manualTotal)}</strong></div>
    <div class="mt-result-line"><span>${result.pending ? "完成開放題自行評分後，總分會更新。" : `${result.wrong.length} 題需要重溫`}</span>
      <div class="mt-actions">${result.pending ? button("下一組待自評", "next-pending") : ""}${button("錯題重練", "retry", result.wrong.length ? "" : "disabled", true)}</div></div></section>`;
}
function renderRun(scroll = false) {
  const selected = runGroups(active);
  if (!selected.length) { renderSetup(); return; }
  active.position = Math.min(Math.max(active.position, 0), selected.length - 1);
  const group = selected[active.position];
  const tally = allResults(active);
  const highest = selected.length - 1;
  const groupAnswerCount = entry => entry.items.filter((_, index) => String(active.answers[itemKey(entry,index)] ?? "").trim()).length;
  const mock = active.mode === "mock";
  app.innerHTML = `
    <div class="mt-panel mt-run-header"><div class="mt-toolbar"><div><h2>${esc(runTitle(active))}</h2>
      <span class="mt-note">${tally.answered} / ${tally.count} 題已作答 · 第 ${active.position + 1} / ${selected.length} 組${mock ? ` · 原題 ${active.percentage}%` : ""}</span></div>
      <div class="mt-actions">${button(active.submitted ? "返回溫習首頁" : "儲存並返回", "home")}${!active.submitted ? button(mock ? "交卷" : "完成練習", "submit", "", true) : ""}</div></div>
      <progress class="mt-progress" max="${tally.count}" value="${tally.answered}" aria-label="作答進度"></progress>
    </div>
    ${active.submitted ? resultBanner(active) : ""}
    <div class="mt-run-layout">
      <details class="mt-panel mt-map" ${mapOpen ? "open" : ""}><summary>題組目錄（${selected.length} 組）</summary><div class="mt-map-list">${selected.map((entry, index) => {
        const answered = groupAnswerCount(entry);
        return `<button type="button" class="mt-compact" aria-pressed="${index === active.position}" data-action="goto" data-index="${index}" title="${esc(entry.title)}"><span>${index + 1}. ${esc(entry.title)}</span><span>${answered}/${entry.items.length}</span></button>`;
      }).join("")}</div></details>
      <div class="mt-run-content">
        <section class="mt-panel mt-context"><div class="mt-note">第 ${group.chapter} 課 · ${sections[group.section]} · ${group.variant ? "變化題" : "已有題目"}</div>
          <h2>${esc(group.title)}</h2>${group.context ? `<div class="mt-context-text" lang="ja">${esc(group.context)}</div>` : ""}
          ${group.audio && safeHref(group.audio) ? `<div class="mt-audio"><strong>聆聽錄音</strong><audio controls preload="none" src="${safeHref(group.audio)}"></audio><p class="mt-note">錄音需要網絡連線。</p></div>` : ""}
          ${group.dictation ? `<p class="mt-note">此聽寫需開啟原課次播放器；錄音依原有登入及存取規定提供。</p>${sourceLink(group,"開啟原課次播放器")}` : ""}
          ${!group.dictation && (!mock || active.submitted) ? sourceLink(group) : ""}</section>
        ${group.items.map((item,index) => itemMarkup(group,item,index)).join("")}
        <div class="mt-actions mt-page-actions">${button("← 上一組", "prev", active.position === 0 ? "disabled" : "")}
          <span class="mt-note">${active.position + 1} / ${selected.length}</span>
          ${active.position < highest ? button("下一組 →", "next", "", true) : active.submitted ? button("返回溫習首頁", "home", "", true) : button(mock ? "交卷" : "完成練習", "submit", "", true)}</div>
      </div>
    </div>`;
  app.querySelector(".mt-map").addEventListener("toggle", event => { mapOpen = event.target.open; });
  if (scroll) jumpTop();
}
function submitRun() {
  const tally = allResults(active);
  if (active.mode === "mock") {
    if (tally.answered < tally.count && !confirm(`尚有 ${tally.count - tally.answered} 題未作答。確定完成？`)) return;
  } else {
    const practiced = runGroups(active).filter(group => group.items.some((item, index) => {
      const key = itemKey(group,index);
      return String(active.answers[key] ?? "").trim() || active.checked[key];
    }));
    if (!practiced.length) {
      if (confirm("尚未開始作答。返回溫習首頁？")) renderSetup();
      return;
    }
    if (practiced.length < active.groupIds.length && !confirm("只完成已開始的題組，未開始的題組可以稍後另行練習。確定完成？")) return;
    active.groupIds = practiced.map(group => group.id);
  }
  delete state.drafts[runKey(active)];
  active.submitted = new Date().toISOString();
  active.position = 0;
  saveRun();
  renderRun(true);
}
function renderHistory() {
  active = null;
  app.innerHTML = `${returnBar("溫習紀錄")}<section class="mt-panel">${state.history.length ? state.history.map(run => {
    const result = allResults(run);
    const scale = run.mode === "mock" && result.total ? 100 / result.total : 1;
    return `<div class="mt-toolbar mt-history-row"><div><h3>${esc(runTitle(run))}</h3><p class="mt-note">${dateLabel(run.submitted)} · ${result.pending ? "待自評" : "已完成"} · ${Number((result.earned * scale).toFixed(2))}/${Number((result.total * scale).toFixed(2))} 分</p></div>
      ${button("查看結果", "history", `data-id="${esc(run.id)}"`)}</div>`;
  }).join("") : '<p class="mt-note">完成練習或測驗後，紀錄會在這裡顯示。</p>'}</section>`;
}
app.addEventListener("change", event => {
  const input = event.target;
  if (input.matches("[data-chapter]")) {
    const chapter = Number(input.dataset.chapter);
    state.settings.chapters = [13,14,15,16].filter(value => value === chapter ? input.checked : state.settings.chapters.includes(value));
    save();
    renderSetup();
    app.querySelector(`[data-chapter="${chapter}"]`)?.focus();
  } else if (input.name === "ratio" || input.matches("[data-points]")) {
    const isRatio = input.name === "ratio";
    state.settings[isRatio ? "percentage" : "points"] = Number(input.value);
    save();
    renderSetup();
    app.querySelector(isRatio ? `[name="ratio"][value="${input.value}"]` : "[data-points]")?.focus();
  } else if (input.matches("[data-practice-length]")) {
    state.settings.practiceLength = Number(input.value);
    save();
  } else if (input.matches("[data-selfmark]") && active) {
    const key = input.dataset.selfmark;
    if (input.value === "") delete active.selfMarks[key];
    else active.selfMarks[key] = Number(input.value);
    saveRun();
    renderRun();
    app.querySelector(`[data-selfmark="${CSS.escape(key)}"]`)?.focus();
  }
});
app.addEventListener("input", event => {
  const input = event.target;
  if (!input.matches("[data-answer]") || !active || active.submitted) return;
  active.answers[input.dataset.answer] = input.value;
  saveRun();
  const tally = allResults(active);
  app.querySelector("progress").value = tally.answered;
  const header = app.querySelector(".mt-run-header .mt-note");
  header.textContent = `${tally.answered} / ${tally.count} 題已作答 · 第 ${active.position + 1} / ${runGroups(active).length} 組${active.mode === "mock" ? ` · 原題 ${active.percentage}%` : ""}`;
  const currentMap = app.querySelector('.mt-map [aria-pressed="true"] span:last-child');
  const group = runGroups(active)[active.position];
  if (currentMap) currentMap.textContent = `${group.items.filter((_, index) => String(active.answers[itemKey(group,index)] ?? "").trim()).length}/${group.items.length}`;
});
app.addEventListener("click", event => {
  const control = event.target.closest("[data-action]");
  if (!control || control.disabled) return;
  const { action, mode, section, key, id, item, index } = control.dataset;
  switch (action) {
    case "home": renderSetup(); jumpTop(); break;
    case "all": state.settings.chapters = [13,14,15,16]; save(); renderSetup(); break;
    case "mode": state.settings.mode = mode; save(); renderSetup(); app.querySelector(`[data-mode="${mode}"]`)?.focus(); break;
    case "section": {
      const set = selectGroups(groups, { chapters: state.settings.chapters, section, variant: state.settings.mode === "variation" });
      const length = state.settings.practiceLength;
      startRun(state.settings.mode, length ? shuffle(set).slice(0,length) : set, section);
      break;
    }
    case "start-mock": {
      const { chapters, points, percentage } = state.settings;
      const picked = createMock(groups, { chapters, points, percentage });
      if (picked) startRun("mock", picked, null, { points, percentage });
      else renderSetup();
      break;
    }
    case "resume": active = state.drafts[key]; renderRun(true); break;
    case "history": active = state.history.find(run => run.id === id); renderRun(true); break;
    case "prev": case "next": case "goto":
      active.position = action === "goto" ? Number(index) : active.position + (action === "next" ? 1 : -1);
      saveRun(); renderRun(true); break;
    case "check": case "uncheck":
      if (action === "check") active.checked[item] = true;
      else { delete active.checked[item]; delete active.selfMarks[item]; }
      saveRun(); renderRun();
      app.querySelector(`[data-item="${CSS.escape(item)}"]`)?.focus({ preventScroll: true }); break;
    case "submit": submitRun(); break;
    case "next-pending": {
      const selected = runGroups(active);
      const ordered = [...selected.slice(active.position + 1), ...selected.slice(0,active.position + 1)];
      const next = ordered.find(group => group.items.some((question,index) =>
        !isFixed(question) && !Number.isFinite(active.selfMarks[itemKey(group,index)])));
      if (next) { active.position = selected.indexOf(next); saveRun(); renderRun(true); }
      break;
    }
    case "retry": {
      const ids = new Set(allResults(active).wrong.map(ref => ref.groupId));
      startRun("retry", runGroups(active).filter(group => ids.has(group.id))); break;
    }
  }
});
const reviewRoot = document.querySelector("#midterm-review");
const advancedRoot = document.querySelector("#midterm-advanced");
const review = createMidtermReview(reviewRoot, {
  groups: priority.groups, wideGroups: wide.groups, cards,
  onAdvanced() {
    reviewRoot.hidden = true;
    advancedRoot.hidden = false;
    if (groups.length) renderSetup();
    else app.innerHTML = '<p class="mt-panel mt-warning">溫習題庫未能載入，請重新開啟此頁。</p>';
    advancedRoot.scrollIntoView({ block: "start", behavior: "instant" });
  }
});
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
  if (button.dataset.view === "review") {
    advancedRoot.hidden = true;
    reviewRoot.hidden = false;
    active = null;
    review.render();
    reviewRoot.scrollIntoView({ block:"start",behavior:"instant" });
  } else {
    renderHistory();
    jumpTop();
  }
}));
review.render();
