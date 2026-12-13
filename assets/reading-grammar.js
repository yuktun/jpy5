// Shared phrase matching, furigana preservation and anchored grammar popover.
window.JPY5GrammarAnnotations = function (stage, data, { supplement = "本文補充", onOpen } = {}) {
  const dialog = document.querySelector("[data-grammar-dialog]");
  if (!data?.sentences || !data.sources || !stage || !dialog || !dialog.show) return;

  const content = dialog.querySelector("[data-grammar-content]");
  const analyses = dialog.querySelector("[data-grammar-analyses]");
  const closeButton = dialog.querySelector("[data-grammar-close]");
  const mobileTabs = document.querySelector(".reader-mobile-tabs");
  const matchesByHit = new WeakMap();
  const books = { "初級 I": "beginner-1", "初級 II": "beginner-2", "中級 I": "intermediate-1" };
  const circledNumbers = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  let activeHit = null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function findOccurrence(text, phrase, occurrence = 1) {
    if (!phrase || !Number.isInteger(occurrence) || occurrence < 1) return -1;
    let index = -phrase.length;
    for (let count = 0; count < occurrence; count++) {
      index = text.indexOf(phrase, index + phrase.length);
      if (index === -1) break;
    }
    return index;
  }

  function indexBaseText(scope) {
    const parts = [];
    let text = "";
    for (const node of scope.childNodes) {
      let base;
      const protectedNote = node.nodeType === Node.ELEMENT_NODE && node.matches("button[data-teacher-note]");
      if (node.nodeType === Node.TEXT_NODE) base = node.data;
      else if (node.nodeName === "RUBY" || protectedNote) {
        const copy = node.cloneNode(true);
        copy.querySelectorAll("rt, rp").forEach(reading => reading.remove());
        base = copy.textContent;
      } else return null;
      if (base.length) parts.push({ node, start: text.length, end: text.length + base.length, protectedNote });
      text += base;
    }
    return { text, parts };
  }

  function annotate(scope, entries, prepareHit, boundaries = []) {
    if (!entries?.length || scope.querySelector("[data-grammar-hit]")) return;
    const index = indexBaseText(scope);
    if (!index) return;
    const { text, parts } = index;
    const ranges = [];
    for (const entry of entries) {
      if (!Object.hasOwn(data.sources, entry.key)) continue;
      let start = findOccurrence(text, entry.text, entry.occurrence);
      if (start === -1) continue;
      let end = start + entry.text.length;
      // The original teacher-note button owns its own words and interaction.
      if (parts.some(part => part.protectedNote && start < part.end && part.start < end)) continue;
      // Preserve each ruby and keep both analyses when an annotation overlaps it.
      for (const part of parts) {
        if (part.node.nodeName !== "RUBY") continue;
        if (part.start < start && start < part.end) start = part.start;
        if (part.start < end && end < part.end) end = part.end;
      }
      ranges.push({ start, end, entry });
    }
    if (!ranges.length) return;

    // Listening can also split a phrase at the original textbook answer edges.
    const cuts = [...new Set([0, text.length, ...boundaries, ...ranges.flatMap(({ start, end }) => [start, end])])];
    cuts.sort((a, b) => a - b);
    const fragment = document.createDocumentFragment();
    let partIndex = 0;
    for (let run = 1; run < cuts.length; run++) {
      const start = cuts[run - 1];
      const end = cuts[run];
      const matches = ranges.filter(range => range.start <= start && end <= range.end).map(range => range.entry);
      const tappedText = text.slice(start, end);
      let parent = fragment;
      if (matches.length && (/[\p{L}\p{N}]/u.test(tappedText) || /^…{2,}$/.test(text))) {
        parent = element("span", "reading-grammar-hit");
        parent.dataset.grammarHit = [...new Set(matches.map(match => match.key))].join(" ");
        parent.setAttribute("role", "button");
        parent.setAttribute("aria-haspopup", "dialog");
        parent.setAttribute("aria-controls", dialog.id);
        parent.setAttribute("aria-expanded", "false");
        parent.setAttribute("aria-label", tappedText);
        parent.tabIndex = 0;
        prepareHit?.(parent, start, end);
        matchesByHit.set(parent, matches);
        fragment.append(parent);
      }
      while (partIndex < parts.length && parts[partIndex].start < end) {
        const part = parts[partIndex];
        if (end < part.end) {
          const remainder = part.node.splitText(end - part.start);
          parent.append(part.node);
          part.node = remainder;
          part.start = end;
        } else {
          parent.append(part.node);
          partIndex++;
        }
      }
    }
    scope.replaceChildren(fragment);
  }

  function referenceLink(ref, badge = false) {
    let href;
    if (ref.schoolYear === 5) {
      href = `chapter-${ref.lesson}-notes.html#ch${ref.lesson}-grammar-${encodeURIComponent(ref.id)}`;
    } else {
      const book = books[ref.book];
      if (!book) return null;
      const lessonKey = `y${ref.schoolYear}-${book}-l${String(ref.lesson).padStart(2, "0")}`;
      href = `https://yuktun.github.io/japanese-study/#/lesson/${lessonKey}/grammar?item=${encodeURIComponent(ref.id)}`;
    }
    const link = element("a", badge ? "reading-grammar-reference reading-grammar-badge" : "reading-grammar-reference");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    link.dataset.grammarReference = ref.id;
    link.dataset.grammarReferencePattern = ref.pattern;
    const order = circledNumbers[ref.sourceOrder - 1] || ref.sourceOrder;
    const bookLabel = ref.book.replace(/ II$/, "Ⅱ").replace(/ I$/, "Ⅰ");
    const reference = `第${ref.schoolYear}學年 · ${bookLabel} · 第${ref.lesson}課 · ${order}`;
    const label = element("span", "reading-grammar-reference-label", reference);
    const arrow = element("span", null, " ↗");
    arrow.setAttribute("aria-hidden", "true");
    link.append(label, arrow);
    if (badge) link.title = `重溫原課 · ${ref.pattern}`;
    else {
      const pattern = element("span", "reading-grammar-reference-pattern", ref.pattern);
      pattern.lang = "ja";
      link.append(pattern);
    }
    return link;
  }

  function analysis({ text, key, note }, index) {
    const source = data.sources[key];
    const section = element("section", "reading-grammar-analysis");
    section.dataset.grammarAnalysis = key;
    const primary = source.refs.find(ref => !ref.related);
    const badge = primary && referenceLink(primary, true);
    section.append(badge || element("span", "reading-grammar-badge", supplement));

    // A standalone plain-form ending can be shown by itself (e.g. らしい).
    const ending = source.pattern.match(/^普通形＋([ぁ-ゖ]{2,})$/)?.[1];
    const term = ending && text.endsWith(ending) ? ending : text;
    const heading = element(index === 0 ? "h2" : "h3", null, term);
    if (index === 0) heading.id = "reading-grammar-title";
    heading.lang = "ja";
    section.append(heading, element("p", "reading-grammar-meaning", source.gloss || note));
    if (source.gloss) section.append(element("p", "reading-grammar-note", note));
    const usage = element("p", "reading-grammar-usage");
    if (source.pattern !== term) {
      const pattern = element("span", "reading-grammar-pattern", source.pattern);
      pattern.lang = "ja";
      usage.append(pattern, " ");
    }
    usage.append(source.explanation);
    section.append(usage);

    const extra = source.refs.filter(ref => ref !== primary).map(ref => referenceLink(ref)).filter(Boolean);
    if (extra.length) {
      const extension = element("details", "reading-grammar-related");
      extension.append(element("summary", null, "延伸重溫"), ...extra);
      section.append(extension);
    }
    return section;
  }

  function viewportBounds() {
    const margin = 12;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const left = (viewport?.offsetLeft ?? 0) + margin;
    const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? root.clientWidth), root.clientWidth) - margin;
    let top = (viewport?.offsetTop ?? 0) + margin;
    let bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? root.clientHeight) - margin;
    const tabs = mobileTabs?.getBoundingClientRect();
    const dock = document.querySelector(".reading-audio-dock")?.getBoundingClientRect();
    if (tabs?.height && tabs.bottom > top && tabs.top < bottom) top = tabs.bottom + margin;
    if (dock?.height && dock.top < bottom && dock.bottom > top) bottom = dock.top - margin;
    return { left, right, top, bottom };
  }

  function anchorLine(hit, bounds, point) {
    const lines = Array.from(hit.getClientRects()).filter(rect =>
      rect.width > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom);
    if (!point || lines.length < 2) return lines[0];
    const distance = rect => Math.hypot(
      Math.max(rect.left - point.clientX, point.clientX - rect.right, 0),
      Math.max(rect.top - point.clientY, point.clientY - rect.bottom, 0));
    return lines.reduce((nearest, rect) => distance(rect) < distance(nearest) ? rect : nearest);
  }

  function setActiveHit(hit) {
    activeHit?.removeAttribute("data-grammar-open");
    activeHit?.setAttribute("aria-expanded", "false");
    activeHit = hit;
    hit?.setAttribute("data-grammar-open", "");
    hit?.setAttribute("aria-expanded", "true");
  }

  function closeGrammar(restoreFocus = false) {
    const hit = activeHit;
    setActiveHit(null);
    if (dialog.open) dialog.close();
    if (restoreFocus && hit?.isConnected) hit.focus({ preventScroll: true });
  }

  function openGrammar(hit, point) {
    const matches = matchesByHit.get(hit);
    if (!matches) return;
    if (activeHit === hit && dialog.open) {
      closeGrammar(true);
      return;
    }

    const bounds = viewportBounds();
    const anchor = anchorLine(hit, bounds, point);
    if (!anchor) return;
    const gap = 8;
    const width = Math.min(360, bounds.right - bounds.left);
    const below = Math.max(bounds.top, anchor.bottom + gap);
    const above = Math.min(bounds.bottom, anchor.top - gap);
    const belowRoom = bounds.bottom - below;
    const aboveRoom = above - bounds.top;
    if (Math.max(belowRoom, aboveRoom) <= 0) return;

    analyses.replaceChildren(...matches.map(analysis));
    onOpen?.(hit, analyses);
    setActiveHit(hit);
    content.scrollTop = 0;
    dialog.style.width = `${width}px`;
    dialog.style.left = `${Math.max(bounds.left, Math.min(anchor.left, bounds.right - width))}px`;
    dialog.style.maxHeight = `${bounds.bottom - bounds.top}px`;
    dialog.style.top = `${bounds.top}px`;
    dialog.style.bottom = "auto";
    if (!dialog.open) dialog.show();

    const fitBelow = belowRoom >= dialog.getBoundingClientRect().height || belowRoom >= aboveRoom;
    dialog.style.maxHeight = `${fitBelow ? belowRoom : aboveRoom}px`;
    dialog.style.top = fitBelow ? `${below}px` : "auto";
    // Pin the bottom edge above the same line when a reference expands.
    dialog.style.bottom = fitBelow ? "auto" : `${document.documentElement.clientHeight - above}px`;
    closeButton.focus({ preventScroll: true });
  }

  stage.addEventListener("click", event => {
    const hit = event.target.closest("[data-grammar-hit]");
    if (!hit) return;
    event.stopPropagation();
    openGrammar(hit, event.detail ? event : null);
  }, true);

  stage.addEventListener("keydown", event => {
    const hit = event.target.closest("[data-grammar-hit]");
    if (!hit) return;
    event.stopPropagation();
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) openGrammar(hit);
    }
  });

  closeButton.addEventListener("click", () => closeGrammar(true));
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeGrammar(true);
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) setActiveHit(null);
  });
  document.addEventListener("keydown", event => {
    if (!dialog.open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeGrammar(true);
  }, true);
  document.addEventListener("click", event => {
    if (dialog.open && !dialog.contains(event.target) && !event.target.closest("[data-grammar-hit]")) closeGrammar();
  }, true);
  window.addEventListener("scroll", event => {
    if (event.target instanceof Node && dialog.contains(event.target)) return;
    closeGrammar();
  }, true);
  window.addEventListener("resize", () => closeGrammar());
  window.visualViewport?.addEventListener("resize", () => closeGrammar());
  window.visualViewport?.addEventListener("scroll", () => closeGrammar());

  function alternate() {
    for (const [index, hit] of stage.querySelectorAll("[data-grammar-hit]").entries()) {
      hit.classList.toggle("reading-grammar-hit-alternate", index % 2 === 1);
    }
  }

  function closeIfDetached() {
    if (activeHit && !stage.contains(activeHit)) closeGrammar();
  }

  return { annotate, alternate, closeGrammar, closeIfDetached };
};

document.addEventListener("DOMContentLoaded", () => {
  const data = window.JPY5_READING_GRAMMAR;
  const stage = document.querySelector("#reading-stage");
  const annotations = window.JPY5GrammarAnnotations(stage, data);
  if (!annotations) return;
  const { annotate, alternate, closeGrammar, closeIfDetached } = annotations;
  const sentenceToggle = () => stage.querySelector("[data-reader-sentences]");
  let grammarEnabled = false;
  let restoreSentences = false;
  let syncingSentenceToggle = false;

  function setSentenceMode(toggle, enabled) {
    if (!toggle || (toggle.getAttribute("aria-pressed") === "true") === enabled) return;
    syncingSentenceToggle = true;
    try { toggle.click(); } finally { syncingSentenceToggle = false; }
  }

  function refresh() {
    const sentences = sentenceToggle();
    if (!sentences) return;
    let grammar = stage.querySelector("[data-reader-grammar]");
    if (!grammar) {
      grammar = document.createElement("button");
      grammar.textContent = "文法註釋";
      grammar.type = "button";
      grammar.dataset.readerGrammar = "";
      sentences.after(grammar);
      sentences.parentElement.classList.add("reader-grammar-aids");
    }
    grammar.setAttribute("aria-pressed", String(grammarEnabled));
    if (!grammarEnabled) return;

    setSentenceMode(sentences, false);
    const heading = stage.querySelector(".reader-article-heading h1");
    if (heading) annotate(heading, data.sentences.title);
    for (const sentence of stage.querySelectorAll(".translation-original [data-reading-sentence]")) {
      annotate(sentence, data.sentences[sentence.dataset.readingSentence]);
    }
    alternate();
  }

  function exitGrammar() {
    grammarEnabled = false;
    closeGrammar();
    const parents = new Set();
    for (const hit of stage.querySelectorAll("[data-grammar-hit]")) {
      parents.add(hit.parentElement);
      hit.replaceWith(...hit.childNodes);
    }
    parents.forEach(parent => parent.normalize());
    refresh();
  }

  stage.addEventListener("click", event => {
    if (event.target.closest("[data-reader-grammar]")) {
      if (grammarEnabled) {
        exitGrammar();
        setSentenceMode(sentenceToggle(), restoreSentences);
      } else {
        restoreSentences = sentenceToggle()?.getAttribute("aria-pressed") === "true";
        grammarEnabled = true;
        refresh();
      }
    } else if (grammarEnabled && !syncingSentenceToggle && event.target.closest("[data-reader-sentences]")) {
      // Unwrap before the audio handler reapplies the interactive sentence role.
      exitGrammar();
    }
  }, true);

  new MutationObserver(() => closeGrammar()).observe(document.body, {
    attributeFilter: ["data-reader-view-state"]
  });
  new MutationObserver(() => {
    closeIfDetached();
    refresh();
  }).observe(stage, { childList: true, subtree: true });
  refresh();
});
