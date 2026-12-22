import { buildPaper, paperTypes } from "./midterm-paper.mjs";
import { createMidtermFocus } from "./midterm-focus.mjs";

const storageKey = "jpy5-midterm-paper-v1";
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const safeHref = value => typeof value === "string" && /^[a-z0-9][a-z0-9._/#?=&%-]*$/i.test(value) && !value.includes("..") ? esc(value) : "";
const sourceName = row => row.section === "quiz" ? (row.chapter === 13 ? "Quiz ①" : "Quiz ②") :
  `第 ${row.chapter} 課 · ${({exercise:"老師練習",adverb:"老師副詞",dialogue:"聽力課本"})[row.section] ?? ""}`;
const slotText = (slot, open) => open ?
  (slot.kind === "term" && slot.prompt ? `${slot.prompt}（${slot.answer}）` : slot.answer) : slot.prompt;
const slotsIn = parts => parts.filter(part => typeof part === "object" && part?.id);
const rowSlots = row => row.slotIds ?? (slotsIn(row.parts).length ? slotsIn(row.parts) : slotsIn(row.context)).map(slot => slot.id);

function questionNumber(row) {
  if (row.number) return row.number;
  if (row.section === "exercise") {
    const [, category, part, number] = row.originalId.match(/^l\d+-(r|s|g)-([ivx]+)-(\d+)$/i) ?? [];
    if (category) return `${{r:"閱讀",s:"會話",g:"文法"}[category]} ${part.toUpperCase()}-${number}`;
  }
  if (row.section === "dialogue") return row.originalId.replace(/^practice-(?:5-)?/,"");
  return row.originalId;
}

function inline(parts, registry, revealed) {
  return parts.map(part => {
    if (typeof part === "string") return esc(part);
    registry.set(part.id,part);
    const open = revealed.has(part.id);
    const content = slotText(part,open);
    return `<button type="button" class="mt-paper-slot" data-paper-slot="${esc(part.id)}" aria-pressed="${open}" aria-label="${esc(`${open ? "隱藏答案" : "查看答案"} ${content || "空格"}`)}">${esc(content)}</button>`;
  }).join("");
}

function rowSource(row) {
  const href = safeHref(row.source);
  const label = esc(sourceName(row));
  const title = esc(row.title);
  return href ? `<a class="mt-paper-source" href="${href}" title="${title}" target="_blank" rel="noopener">${label}</a>` :
    `<span class="mt-paper-source" title="${title}">${label}</span>`;
}
function choiceLabel(row,index) {
  if (row.type === "閱讀理解") return row.section === "quiz" ? "①②③④⑤⑥"[index] ?? "" : `${index+1}.`;
  return `${String.fromCharCode(97+index)}.`;
}

// The registry stays outside the DOM so unopened slots cannot disclose answers.
function mountRows(container, rows, revealed, onChange = () => {}) {
  const registry = new Map();
  const explanationSlots = new Map();
  const typeNames = [...new Set([...paperTypes, ...rows.map(row => row.type)])];
  const markup = typeNames.map((type,index) => {
    const set = rows.filter(row => row.type === type);
    if (!set.length) return "";
    let lastContext = "";
    return `<section class="mt-paper-section" data-paper-type="${esc(type)}">
      <h2>${["一","二","三","四","五","六","七","八","九","十","十一"][index] ?? index+1}　${esc(type)}</h2>
      ${set.map(row => {
        const contextOnly = !row.parts.length;
        const parts = row.dictation ? row.parts.map((part,index) =>
          index === 0 && typeof part === "string" ? part.replace(/^[\s０-９0-9]+[）)]\s*/u,"") : part) : row.parts;
        const key = row.context.length ? `${row.chapter}:${row.section}:${JSON.stringify(row.context)}` : "";
        const relatedRows = contextOnly ? set.filter(entry => entry.chapter === row.chapter && entry.section === row.section &&
          JSON.stringify(entry.context) === JSON.stringify(row.context)) : [];
        const contextModel = relatedRows.some(entry => entry.reference) ?
          (relatedRows.every(entry => entry.reference) ? "參考例句" : "含參考例句") : "";
        const context = key && key !== lastContext ?
          `<div class="mt-paper-context" data-paper-anchor="${esc(row.id)}:context" lang="ja">${inline(row.context,registry,revealed)}${contextOnly ? `<span class="mt-paper-context-credit"><span class="mt-paper-number">${esc(questionNumber(row))}</span>${contextModel ? `<span class="mt-paper-model">${contextModel}</span>` : ""}${rowSource(row)}</span>` : ""}${row.dictation && safeHref(row.source) ? `<a class="mt-paper-source mt-paper-dictation" href="${safeHref(row.source)}" target="_blank" rel="noopener">開啟原小測播放器（需符合原有存取規定） ↗</a>` : ""}</div>` : "";
        lastContext = key;
        const ownSlots = [...new Set([...rowSlots(row),...slotsIn(row.context).map(slot => slot.id)])];
        explanationSlots.set(row.id,ownSlots);
        const explanation = row.explanation ? `<details class="mt-paper-explanation" data-paper-explanation="${esc(row.id)}" lang="zh-Hant" hidden><summary>${contextOnly ? `${esc(questionNumber(row))}　` : ""}解說</summary><p></p></details>` : "";
        return `${context}
          <div class="mt-paper-question${contextOnly ? " mt-paper-context-only" : ""}" data-paper-row="${esc(row.id)}" data-paper-anchor="${esc(row.id)}">
            ${contextOnly ? "" : `<div class="mt-paper-prompt" lang="ja"><span class="mt-paper-number">${esc(questionNumber(row))}.</span>${inline(parts,registry,revealed)}${row.dictation ? '<span class="mt-paper-model" lang="zh-Hant">參考聽寫稿（未經真人聽校）</span>' : row.reference ? '<span class="mt-paper-model" lang="zh-Hant">參考例句</span>' : ""}${rowSource(row)}</div>`}
            ${row.choices?.length ? `<div class="mt-paper-choices" lang="ja">${row.choices.map((choice,index) => `<span>${choiceLabel(row,index)} ${esc(choice)}</span>`).join("")}</div>` : ""}
            ${explanation}
          </div>`;
      }).join("")}
      </section>`;
  }).join("");
  container.innerHTML = markup;
  const buttons = [...container.querySelectorAll("[data-paper-slot]")];
  const explanations = new Map([...container.querySelectorAll("[data-paper-explanation]")].map(el => [el.dataset.paperExplanation,el]));
  const rowById = new Map(rows.map(row => [row.id,row]));
  function refresh(changed) {
    for (const button of buttons) {
      const id = button.dataset.paperSlot;
      if (changed && !changed.has(id)) continue;
      const slot = registry.get(id);
      const open = revealed.has(id);
      const content = slotText(slot,open) ?? "";
      button.textContent = content;
      button.setAttribute("aria-pressed",String(open));
      button.setAttribute("aria-label",`${open ? "隱藏答案" : "查看答案"} ${content || "空格"}`);
    }
    for (const [id,element] of explanations) {
      const related = explanationSlots.get(id);
      if (changed && !related.some(slot => changed.has(slot))) continue;
      const show = related.length > 0 && related.every(slot => revealed.has(slot));
      element.hidden = !show;
      if (!show) element.open = false;
      element.querySelector("p").textContent = show ? rowById.get(id).explanation : "";
    }
    onChange();
  }
  container.onclick = event => {
    const button = event.target.closest("[data-paper-slot]");
    if (!button || !container.contains(button)) return;
    const id = button.dataset.paperSlot;
    if (revealed.has(id)) revealed.delete(id);
    else revealed.add(id);
    refresh(new Set([id]));
  };
  refresh();
  return { ids: [...registry.keys()], refresh };
}

function readStorage() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
  catch { return {}; }
}

export function createMidtermReview(root, { groups, wideGroups = [], cards, onAdvanced }) {
  const rows = buildPaper(groups,wideGroups);
  const groupById = new Map(groups.map(group => [group.id,group]));
  const stored = readStorage();
  const state = { scope: stored.scope === "quiz" ? "quiz" : "all", anchors: { ...stored.anchors }, reverse: stored.reverse === true };
  let mode = "paper";
  const paperRevealed = new Set();
  const focusRevealed = new Set();
  const turned = new Set();
  let paperView;
  let restorePending = false;
  let scrollTimer = null;
  root.innerHTML = `<div class="mt-review-sticky">
      <nav class="mt-review-tabs" aria-label="溫習方式">
        <button type="button" data-review-mode="paper" aria-pressed="true">全卷溫習</button>
        <button type="button" data-review-mode="focus" aria-pressed="false">專項練習</button>
        <button type="button" data-review-mode="cards" aria-pressed="false">生字卡</button>
      </nav>
      <div class="mt-paper-controls">
        <div class="mt-paper-scope" role="group" aria-label="全卷溫習範圍">
          <button type="button" data-paper-scope="all">全部內容</button>
          <button type="button" data-paper-scope="quiz">只睇 Quiz</button>
        </div>
        <button type="button" class="mt-paper-show" data-paper-show aria-pressed="false">顯示全部答案</button>
      </div>
      <div class="mt-card-controls" hidden><button type="button" class="mt-button" data-card-direction></button><span class="mt-note">第 II 部分 · ${cards.length} 張</span></div>
    </div>
    <div class="mt-paper-count"></div>
    <div class="mt-paper-rows" id="mt-paper-rows"></div>
    <div class="mt-focus-root" hidden></div>
    <div class="mt-paper-cards" hidden></div>`;
  const toolbar = root.querySelector(".mt-review-sticky");
  const paperRoot = root.querySelector("#mt-paper-rows");
  const paperControls = root.querySelector(".mt-paper-controls");
  const count = root.querySelector(".mt-paper-count");
  const scopeButtons = [...root.querySelectorAll("[data-paper-scope]")];
  const globalButton = root.querySelector("[data-paper-show]");
  const focusRoot = root.querySelector(".mt-focus-root");
  const cardRoot = root.querySelector(".mt-paper-cards");
  const cardControls = root.querySelector(".mt-card-controls");
  const direction = root.querySelector("[data-card-direction]");
  const focus = createMidtermFocus(focusRoot, {
    rows, groups,
    renderRows: (container, filteredRows) => mountRows(container,filteredRows,focusRevealed),
    onAdvanced
  });

  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify(state)); } catch {}
  }

  function captureAnchor() {
    if (mode !== "paper" || root.hidden || restorePending) return;
    if (window.scrollY <= 8) {
      state.anchors[state.scope] = { top:true };
      save();
      return;
    }
    const offset = Math.max(0,toolbar.getBoundingClientRect().bottom);
    const first = [...paperRoot.querySelectorAll("[data-paper-anchor]")].find(element => element.getBoundingClientRect().bottom > offset);
    if (!first) return;
    state.anchors[state.scope] = { id:first.dataset.paperAnchor, offset:first.getBoundingClientRect().top - offset };
    save();
  }

  function restoreAnchor(allowTop = true) {
    const anchor = state.anchors[state.scope];
    restorePending = true;
    requestAnimationFrame(() => {
      const node = anchor && [...paperRoot.querySelectorAll("[data-paper-anchor]")].find(element => element.dataset.paperAnchor === anchor.id);
      if (anchor?.top) {
        window.scrollTo({ top:0,behavior:"instant" });
      } else if (node) {
        const offset = toolbar.getBoundingClientRect().height;
        window.scrollBy({ top:node.getBoundingClientRect().top - offset - anchor.offset, behavior:"instant" });
      } else if (allowTop) {
        window.scrollTo({ top:0,behavior:"instant" });
      }
      requestAnimationFrame(() => { restorePending = false; });
    });
  }

  function updateGlobal() {
    if (!paperView) return;
    const allShown = paperView.ids.length > 0 && paperView.ids.every(id => paperRevealed.has(id));
    globalButton.textContent = allShown ? "隱藏全部答案" : "顯示全部答案";
    globalButton.setAttribute("aria-pressed",String(allShown));
    globalButton.disabled = !paperView.ids.length;
  }

  function renderPaper() {
    const visible = state.scope === "quiz" ? rows.filter(row => row.section === "quiz") : rows;
    scopeButtons.forEach(button => button.setAttribute("aria-pressed",String(button.dataset.paperScope === state.scope)));
    count.textContent = `${visible.length} 題`;
    paperView = mountRows(paperRoot,visible,paperRevealed,updateGlobal);
    updateGlobal();
  }

  function maskedExample(card) {
    const item = groupById.get(card.groupId)?.items[card.itemIndex];
    if (!item) return "";
    let prompt = item.prompt.split("\n\n作答欄：")[0];
    for (const target of [card.word,card.reading]) {
      if (target) prompt = prompt.replaceAll(target,"＿＿＿");
    }
    return prompt.replace(/[【】]/g,"");
  }

  function renderCards() {
    direction.textContent = (state.reverse ? "ひらがな → 漢字" : "漢字 → ひらがな") + "　⇄";
    cardRoot.innerHTML = cards.map((card,index) => {
      const open = turned.has(index);
      const front = state.reverse ? card.reading : card.word;
      const back = state.reverse ? card.word : card.reading;
      return `<button type="button" class="mt-paper-card" data-paper-card="${index}" aria-pressed="${open}" aria-label="${esc(`${open ? "翻回題面" : "查看答案"} ${open ? back : front}`)}">
        <span class="mt-card-index">${String(index+1).padStart(2,"0")}</span>
        <span class="mt-card-content"><span class="mt-card-face" lang="ja">${esc(open ? back : front)}</span>
          <span class="mt-card-hint" lang="ja">${esc(maskedExample(card))}</span>
          ${open ? `<span class="mt-card-meaning">${esc(card.meaning)}</span>` : ""}</span>
        <span class="mt-card-flip-icon" aria-hidden="true">⇄</span>
      </button>`;
    }).join("");
  }

  function render(restore = false) {
    [...root.querySelectorAll("[data-review-mode]")].forEach(button => button.setAttribute("aria-pressed",String(button.dataset.reviewMode === mode)));
    const paper = mode === "paper";
    paperRoot.hidden = paperControls.hidden = count.hidden = !paper;
    focusRoot.hidden = mode !== "focus";
    cardRoot.hidden = cardControls.hidden = mode !== "cards";
    if (paper) { renderPaper(); if (restore) restoreAnchor(); }
    else if (mode === "focus") focus.render();
    else renderCards();
  }

  root.addEventListener("click",event => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.dataset.reviewMode && button.dataset.reviewMode !== mode) {
      captureAnchor();
      mode = button.dataset.reviewMode;
      render(mode === "paper");
      if (mode !== "paper") window.scrollTo({top:0,behavior:"instant"});
    } else if (button.dataset.paperScope && button.dataset.paperScope !== state.scope) {
      captureAnchor();
      state.scope = button.dataset.paperScope;
      save();
      renderPaper();
      restoreAnchor();
      button.focus({preventScroll:true});
    } else if (button.hasAttribute("data-paper-show")) {
      captureAnchor();
      const ids = paperView.ids;
      const allShown = ids.every(id => paperRevealed.has(id));
      ids.forEach(id => allShown ? paperRevealed.delete(id) : paperRevealed.add(id));
      paperView.refresh();
      restoreAnchor(false);
    } else if (button.hasAttribute("data-card-direction")) {
      state.reverse = !state.reverse;
      turned.clear();
      save();
      renderCards();
    } else if (button.hasAttribute("data-paper-card")) {
      const index = Number(button.dataset.paperCard);
      if (turned.has(index)) turned.delete(index);
      else turned.add(index);
      renderCards();
      cardRoot.querySelector(`[data-paper-card="${index}"]`)?.focus({preventScroll:true});
    }
  });
  window.addEventListener("scroll",() => {
    if (mode !== "paper" || restorePending || root.hidden) return;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(captureAnchor,140);
  },{passive:true});
  window.addEventListener("pagehide",captureAnchor);
  return { render: () => render(true) };
}
