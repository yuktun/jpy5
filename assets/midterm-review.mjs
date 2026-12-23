import { buildPaper, paperTypes } from "./midterm-paper.mjs";
import { shuffle } from "./midterm-engine.mjs";
import { createMidtermFocus } from "./midterm-focus.mjs";
import { createMidtermQuick } from "./midterm-quick.mjs";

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
    onChange(changed);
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
  // This review restores its own paper anchor; browser restoration can otherwise
  // overwrite it with the scroll position of the flashcard tab on reload.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const rows = buildPaper(groups,wideGroups);
  const stored = readStorage();
  const scopeRows = { all: rows, quiz: rows.filter(row => row.section === "quiz") };
  const sectionRows = Object.fromEntries(Object.entries(scopeRows).map(([scope,set]) => [scope,
    new Map(paperTypes.map(type => [type,set.filter(row => row.type === type)]))]));
  const validIds = new Set(rows.flatMap(row => [...slotsIn(row.parts), ...slotsIn(row.context)].map(slot => slot.id)));
  const sequentialOrder = cards.map((_,index) => index);
  const cardIds = cards.map(card => `${card.groupId}:${card.itemIndex}`);
  const validCardIds = new Set(cardIds);
  const cardStarred = Array.isArray(stored.cardStarred) ? [...new Set(stored.cardStarred.filter(id => validCardIds.has(id)))] : [];
  const validOrder = Array.isArray(stored.cardOrder) && stored.cardOrder.length === cards.length &&
    new Set(stored.cardOrder).size === cards.length &&
    stored.cardOrder.every(index => Number.isInteger(index) && index >= 0 && index < cards.length);
  const storedRandomOrder = validOrder && stored.cardOrder.some((index,position) => index !== position);
  const cardRandom = stored.cardRandom === true && storedRandomOrder;
  const restoreCardPosition = (cardRandom || (stored.cardRandom === false && validOrder && !storedRandomOrder)) &&
    Number.isInteger(stored.cardPosition) && stored.cardPosition >= 0 && stored.cardPosition < cards.length;
  const state = { scope: stored.scope === "quiz" ? "quiz" : "all", section: paperTypes[0],
    anchors: { all: {}, quiz: {} }, reverse: stored.reverse === true,
    cardRandom, cardOrder: cardRandom ? stored.cardOrder : sequentialOrder,
    cardPosition: restoreCardPosition ? stored.cardPosition : 0,
    cardStarred, cardStarredOnly: cardStarred.length > 0 && stored.cardStarredOnly === true,
    cardStarredId: cardStarred.includes(stored.cardStarredId) ? stored.cardStarredId : null };
  state.cardStarredId ??= cardIds[starredCardOrder()[0]] ?? null;
  const anchorType = (scope, id) => scopeRows[scope].find(row => row.id === id || (row.context.length && `${row.id}:context` === id))?.type;
  // Restore both the per-type records and the original v1 single anchor per scope.
  function validAnchor(scope,type,anchor) {
    if (anchor?.top === true) return { top:true };
    if (typeof anchor?.id === "string" && anchorType(scope,anchor.id) === type && Number.isFinite(anchor.offset)) {
      return { id:anchor.id, offset:anchor.offset };
    }
  }
  for (const scope of Object.keys(scopeRows)) {
    for (const type of paperTypes) {
      const anchor = validAnchor(scope,type,stored.anchors?.[scope]?.[type]);
      if (anchor) state.anchors[scope][type] = anchor;
    }
    const legacy = stored.anchors?.[scope];
    const legacyType = anchorType(scope,legacy?.id) ?? paperTypes[0];
    const legacyAnchor = validAnchor(scope,legacyType,legacy);
    if (legacyAnchor && !state.anchors[scope][legacyType]) state.anchors[scope][legacyType] = legacyAnchor;
  }
  if (paperTypes.includes(stored.section)) state.section = stored.section;
  else if (anchorType(state.scope,stored.anchors?.[state.scope]?.id)) state.section = anchorType(state.scope,stored.anchors[state.scope].id);
  let mode = "paper";
  const paperRevealed = new Set(Array.isArray(stored.revealed) ? stored.revealed.filter(id => validIds.has(id)) : []);
  const focusRevealed = new Set();
  let cardFlipped = false;
  let paperView;
  let restorePending = false;
  let restoreVersion = 0;
  let scrollTimer = null;
  root.innerHTML = `<div class="mt-review-sticky">
      <nav class="mt-review-tabs" aria-label="溫習方式">
        <button type="button" data-review-mode="paper" aria-pressed="true">全卷溫習</button>
        <button type="button" data-review-mode="focus" aria-pressed="false">專項練習</button>
        <button type="button" data-review-mode="cards" aria-pressed="false">生字卡</button>
        <button type="button" data-review-mode="quick" aria-pressed="false">快速做卷</button>
      </nav>
      <div class="mt-paper-controls">
        <select class="mt-paper-select" data-paper-section-select aria-label="題型"></select>
        <div class="mt-paper-scope" role="group" aria-label="全卷溫習範圍">
          <button type="button" data-paper-scope="all">全部內容 <span>${scopeRows.all.length}</span></button>
          <button type="button" data-paper-scope="quiz">只睇 Quiz <span>${scopeRows.quiz.length}</span></button>
        </div>
        <div class="mt-paper-actions" role="group" aria-label="全卷答案">
          <button type="button" class="mt-paper-show" data-paper-show><span>顯示</span>本節答案</button>
          <button type="button" class="mt-paper-hide" data-paper-hide><span>隱藏</span>全部答案</button>
        </div>
      </div>
      <div class="mt-card-controls" role="group" aria-label="翻卡方向與次序" hidden>
        <button type="button" class="mt-button" data-card-direction></button>
        <button type="button" class="mt-button" data-card-shuffle aria-pressed="false"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h3c4 0 6 12 11 12h4m-4-4 4 4-4 4M3 18h3c1.6 0 3-2 4.4-4.6M14 9c1-1.7 2-3 3-3h4m-4-4 4 4-4 4"/></svg><span></span></button>
      </div>
    </div>
    <div class="mt-paper-rows" id="mt-paper-rows"></div>
    <div class="mt-paper-next"><button type="button" class="mt-button" data-paper-next></button></div>
    <div class="mt-focus-root" hidden></div>
    <div class="mt-paper-cards" hidden>
      <button type="button" class="mt-paper-card" data-paper-card aria-pressed="false">
        <span class="mt-card-index"></span>
        <span class="mt-card-content"></span>
        <small class="mt-card-flip-hint"></small>
      </button>
      <span class="mt-card-status" role="status" aria-atomic="true"></span>
      <div class="mt-card-actions" role="group" aria-label="生字卡導覽">
        <button type="button" data-card-prev aria-label="上一張"><span aria-hidden="true">←</span><small aria-hidden="true">上一張</small></button>
        <button type="button" data-card-star aria-label="收藏" aria-pressed="false"><span aria-hidden="true">☆</span><small aria-hidden="true">收藏</small></button>
        <button type="button" data-card-starred-only aria-label="只看收藏 (0)" aria-pressed="false" disabled><span aria-hidden="true">0</span><small aria-hidden="true">只看收藏</small></button>
        <button type="button" data-card-next aria-label="下一張"><span aria-hidden="true">→</span><small aria-hidden="true">下一張</small></button>
      </div>
    </div>
    <div class="mt-quick-root" hidden></div>`;
  const toolbar = root.querySelector(".mt-review-sticky");
  const paperRoot = root.querySelector("#mt-paper-rows");
  const paperControls = root.querySelector(".mt-paper-controls");
  const scopeButtons = [...root.querySelectorAll("[data-paper-scope]")];
  const sectionSelect = root.querySelector("[data-paper-section-select]");
  const showButton = root.querySelector("[data-paper-show]");
  const next = root.querySelector("[data-paper-next]");
  const nextRoot = root.querySelector(".mt-paper-next");
  const focusRoot = root.querySelector(".mt-focus-root");
  const cardRoot = root.querySelector(".mt-paper-cards");
  const cardControls = root.querySelector(".mt-card-controls");
  const quickRoot = root.querySelector(".mt-quick-root");
  const direction = root.querySelector("[data-card-direction]");
  const shuffleButton = root.querySelector("[data-card-shuffle]");
  const cardButton = cardRoot.querySelector("[data-paper-card]");
  const cardIndex = cardButton.querySelector(".mt-card-index");
  const cardContent = cardButton.querySelector(".mt-card-content");
  const cardHint = cardButton.querySelector(".mt-card-flip-hint");
  const cardStatus = cardRoot.querySelector(".mt-card-status");
  const starButton = cardRoot.querySelector("[data-card-star]");
  const starredOnlyButton = cardRoot.querySelector("[data-card-starred-only]");
  const cardNavigation = [...cardRoot.querySelectorAll("[data-card-prev], [data-card-next]")];
  const focus = createMidtermFocus(focusRoot, {
    rows, groups,
    renderRows: (container, filteredRows) => mountRows(container,filteredRows,focusRevealed),
    onAdvanced
  });
  const quick = createMidtermQuick(quickRoot, { rows, groups });

  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify({ ...state, revealed:[...paperRevealed] })); } catch {}
  }

  function captureAnchor() {
    if (mode !== "paper" || root.hidden || restorePending) return;
    if (window.scrollY <= 8) {
      state.anchors[state.scope][state.section] = { top:true };
      save();
      return;
    }
    const offset = Math.max(0,toolbar.getBoundingClientRect().bottom);
    const first = [...paperRoot.querySelectorAll("[data-paper-anchor]")].find(element => element.getBoundingClientRect().height && element.getBoundingClientRect().bottom > offset);
    if (!first) return;
    state.anchors[state.scope][state.section] = { id:first.dataset.paperAnchor, offset:first.getBoundingClientRect().top - offset };
    save();
  }

  function cancelScrollSave() {
    clearTimeout(scrollTimer);
    scrollTimer = null;
  }

  function restoreAnchor(allowTop = true) {
    const anchor = state.anchors[state.scope][state.section];
    cancelScrollSave();
    const version = ++restoreVersion;
    restorePending = true;
    requestAnimationFrame(() => {
      if (version !== restoreVersion || mode !== "paper" || root.hidden) return;
      const node = anchor && [...paperRoot.querySelectorAll("[data-paper-anchor]")].find(element => element.dataset.paperAnchor === anchor.id);
      if (anchor?.top) {
        window.scrollTo({ top:0,behavior:"instant" });
      } else if (node) {
        const offset = toolbar.getBoundingClientRect().height;
        window.scrollBy({ top:node.getBoundingClientRect().top - offset - anchor.offset, behavior:"instant" });
      } else if (allowTop) {
        window.scrollTo({ top:0,behavior:"instant" });
      }
      requestAnimationFrame(() => { if (version === restoreVersion) restorePending = false; });
    });
  }

  function updatePaperButtons() {
    if (!paperView) return;
    const allShown = paperView.ids.length > 0 && paperView.ids.every(id => paperRevealed.has(id));
    showButton.disabled = !paperView.ids.length || allShown;
  }

  function renderPaper() {
    const sections = sectionRows[state.scope];
    const visible = sections.get(state.section);
    scopeButtons.forEach(button => button.setAttribute("aria-pressed",String(button.dataset.paperScope === state.scope)));
    sectionSelect.innerHTML = paperTypes.map(type => `<option value="${esc(type)}">${esc(type)}（${sections.get(type).length} 題）</option>`).join("");
    sectionSelect.value = state.section;
    const following = paperTypes[paperTypes.indexOf(state.section)+1];
    nextRoot.hidden = !following;
    if (following) next.textContent = `下一節：${following} →`;
    paperView = mountRows(paperRoot,visible,paperRevealed,changed => {
      if (!changed) return;
      updatePaperButtons();
      save();
    });
    updatePaperButtons();
  }

  function changeSection(type) {
    if (!paperTypes.includes(type) || type === state.section) return;
    captureAnchor();
    state.section = type;
    save();
    renderPaper();
    restoreAnchor();
  }

  function starredCardOrder() {
    return state.cardOrder.filter(index => state.cardStarred.includes(cardIds[index]));
  }

  function activeCardOrder() {
    return state.cardStarredOnly ? starredCardOrder() : state.cardOrder;
  }

  function activeCardPosition(order) {
    return state.cardStarredOnly ? order.findIndex(index => cardIds[index] === state.cardStarredId) : state.cardPosition;
  }

  function renderCards() {
    direction.textContent = (state.reverse ? "ひらがな → 漢字" : "漢字 → ひらがな") + "　⇄";
    shuffleButton.setAttribute("aria-pressed",String(state.cardRandom));
    shuffleButton.querySelector("span").textContent = state.cardRandom ? "隨機次序" : "循序模式";
    const order = activeCardOrder();
    const position = activeCardPosition(order);
    const index = order[position];
    const card = cards[index];
    const progress = card ? `Quiz 第 II 部分 · ${position+1} / ${order.length}` : "暫時沒有生字卡";
    const starred = state.cardStarred.includes(cardIds[index]);
    const starLabel = starred ? "已收藏" : "收藏";
    starButton.disabled = !card;
    starButton.setAttribute("aria-pressed",String(starred));
    starButton.setAttribute("aria-label",starLabel);
    starButton.querySelector("span").textContent = starred ? "★" : "☆";
    starButton.querySelector("small").textContent = starLabel;
    const filterLabel = state.cardStarredOnly ? "全部生字" : "只看收藏";
    const filterCount = state.cardStarredOnly ? cards.length : state.cardStarred.length;
    starredOnlyButton.disabled = !state.cardStarred.length;
    starredOnlyButton.setAttribute("aria-pressed",String(state.cardStarredOnly));
    starredOnlyButton.setAttribute("aria-label",`${filterLabel} (${filterCount})`);
    starredOnlyButton.querySelector("span").textContent = filterCount;
    starredOnlyButton.querySelector("small").textContent = filterLabel;
    direction.disabled = !card;
    shuffleButton.disabled = cards.length < 2;
    cardNavigation.forEach(button => button.disabled = !card);
    cardButton.disabled = !card;
    cardButton.dataset.paperCard = card ? String(index) : "";
    cardButton.setAttribute("aria-pressed",String(cardFlipped));
    cardIndex.textContent = progress;
    if (cardStatus.textContent !== progress) cardStatus.textContent = progress;
    if (!card) {
      cardButton.setAttribute("aria-label",progress);
      cardContent.replaceChildren();
      cardHint.textContent = "";
      return;
    }
    const front = state.reverse ? card.reading : card.word;
    const back = state.reverse ? card.word : card.reading;
    const action = cardFlipped ? "返回題目" : "翻面";
    cardButton.setAttribute("aria-label",cardFlipped ? `${action} ${front} ${back} ${card.meaning}` : `${action} ${front}`);
    cardContent.innerHTML = `${cardFlipped ? `<span class="mt-card-prompt" lang="ja">${esc(front)}</span>` : ""}
      <span class="mt-card-face" lang="ja">${esc(cardFlipped ? back : front)}</span>
      ${cardFlipped ? `<span class="mt-card-meaning" lang="zh-Hant">${esc(card.meaning)}</span>` : ""}`;
    cardHint.textContent = `點擊或按 Space ${action}`;
  }

  function moveCard(step) {
    if (mode !== "cards" || root.hidden) return;
    const order = activeCardOrder();
    if (!order.length) return;
    const position = (activeCardPosition(order)+step+order.length)%order.length;
    if (state.cardStarredOnly) state.cardStarredId = cardIds[order[position]];
    else state.cardPosition = position;
    cardFlipped = false;
    save();
    renderCards();
  }

  function toggleCardStar() {
    const order = activeCardOrder();
    const position = activeCardPosition(order);
    const id = cardIds[order[position]];
    if (state.cardStarred.includes(id)) {
      state.cardStarred = state.cardStarred.filter(mark => mark !== id);
      const remaining = starredCardOrder();
      if (state.cardStarredOnly) {
        state.cardStarredId = remaining.length ? cardIds[remaining[position%remaining.length]] : null;
        if (!remaining.length) state.cardStarredOnly = false;
        cardFlipped = false;
      } else if (state.cardStarredId === id) {
        state.cardStarredId = cardIds[remaining[0]] ?? null;
      }
    } else {
      state.cardStarred.push(id);
      state.cardStarredId ??= id;
    }
    save();
    renderCards();
  }

  function toggleCardFilter() {
    state.cardStarredOnly = !state.cardStarredOnly;
    cardFlipped = false;
    save();
    renderCards();
  }

  function toggleCardOrder() {
    state.cardRandom = !state.cardRandom;
    state.cardOrder = state.cardRandom ? shuffle(sequentialOrder) : sequentialOrder;
    // Ensure activating random order changes the deck even if shuffle returns identity.
    if (state.cardRandom && state.cardOrder.every((index,position) => index === position)) {
      [state.cardOrder[0],state.cardOrder[1]] = [state.cardOrder[1],state.cardOrder[0]];
    }
    state.cardPosition = 0;
    state.cardStarredId = cardIds[starredCardOrder()[0]] ?? null;
    cardFlipped = false;
    save();
    renderCards();
  }

  function render(restore = false) {
    [...root.querySelectorAll("[data-review-mode]")].forEach(button => button.setAttribute("aria-pressed",String(button.dataset.reviewMode === mode)));
    const paper = mode === "paper";
    paperRoot.hidden = paperControls.hidden = !paper;
    nextRoot.hidden = !paper;
    focusRoot.hidden = mode !== "focus";
    cardRoot.hidden = cardControls.hidden = mode !== "cards";
    quickRoot.hidden = mode !== "quick";
    if (paper) { renderPaper(); if (restore) restoreAnchor(); }
    else if (mode === "focus") focus.render();
    else if (mode === "cards") renderCards();
    else quick.render();
  }

  sectionSelect.addEventListener("change",() => changeSection(sectionSelect.value));
  root.addEventListener("click",event => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.dataset.reviewMode && button.dataset.reviewMode !== mode) {
      captureAnchor();
      cancelScrollSave();
      ++restoreVersion;
      restorePending = false;
      mode = button.dataset.reviewMode;
      cardFlipped = false;
      render(mode === "paper");
      if (mode !== "paper") window.scrollTo({top:0,behavior:"instant"});
      if (mode === "cards") cardButton.focus({preventScroll:true});
    } else if (button.dataset.paperScope && button.dataset.paperScope !== state.scope) {
      captureAnchor();
      state.scope = button.dataset.paperScope;
      save();
      renderPaper();
      restoreAnchor();
      button.focus({preventScroll:true});
    } else if (button.hasAttribute("data-paper-next")) {
      changeSection(paperTypes[paperTypes.indexOf(state.section)+1]);
      sectionSelect.focus({preventScroll:true});
    } else if (button.hasAttribute("data-paper-show")) {
      captureAnchor();
      const ids = paperView.ids;
      ids.forEach(id => paperRevealed.add(id));
      paperView.refresh(new Set(ids));
      restoreAnchor(false);
    } else if (button.hasAttribute("data-paper-hide")) {
      captureAnchor();
      paperRevealed.clear();
      // Refresh every mounted explanation, including an open explanation whose
      // row has since been partially hidden. Other types will mount from the cleared set.
      paperView.refresh();
      updatePaperButtons();
      save();
      restoreAnchor(false);
    } else if (mode === "cards" && button.hasAttribute("data-card-direction")) {
      state.reverse = !state.reverse;
      cardFlipped = false;
      save();
      renderCards();
    } else if (mode === "cards" && button === shuffleButton) {
      toggleCardOrder();
    } else if (mode === "cards" && button === starButton) {
      toggleCardStar();
    } else if (mode === "cards" && button === starredOnlyButton) {
      toggleCardFilter();
    } else if (button.hasAttribute("data-card-prev")) {
      moveCard(-1);
    } else if (button.hasAttribute("data-card-next")) {
      moveCard(1);
    } else if (mode === "cards" && button === cardButton) {
      cardFlipped = !cardFlipped;
      renderCards();
    }
  });
  window.JPY5.bindSwipe(cardButton, { next:() => moveCard(1), previous:() => moveCard(-1) });
  document.addEventListener("keydown",event => {
    if (mode !== "cards" || root.hidden || cardButton.disabled || !cardButton.getClientRects().length ||
      event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      (event.target !== cardButton && event.target.closest?.("input,textarea,select,summary,a,dialog,[contenteditable],button"))) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      moveCard(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  window.addEventListener("scroll",() => {
    if (mode !== "paper" || restorePending || root.hidden) return;
    cancelScrollSave();
    const { scope, section } = state;
    scrollTimer = setTimeout(() => {
      if (scope === state.scope && section === state.section) captureAnchor();
      scrollTimer = null;
    },140);
  },{passive:true});
  window.addEventListener("pagehide",captureAnchor);
  save();
  return { render: () => render(true) };
}
