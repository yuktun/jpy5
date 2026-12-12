document.addEventListener("DOMContentLoaded", () => {
  const data = window.JPY5_READING_GRAMMAR;
  const stage = document.querySelector("#reading-stage");
  const dialog = document.querySelector("[data-grammar-dialog]");
  if (!data?.sentences || !data.sources || !stage || !dialog || !dialog.showModal) return;

  const title = dialog.querySelector("h2");
  const content = dialog.querySelector("[data-grammar-content]");
  const matchesByHit = new WeakMap();
  const books = { "初級 I": "beginner-1", "初級 II": "beginner-2", "中級 I": "intermediate-1" };
  const circledNumbers = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  const sentenceToggle = () => stage.querySelector("[data-reader-sentences]");
  let grammarEnabled = false;
  let restoreSentences = false;
  let syncingSentenceToggle = false;
  let returnFocus = null;
  let returnScroll = null;
  let backdropPressed = false;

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
      if (node.nodeType === Node.TEXT_NODE) base = node.data;
      else if (node.nodeName === "RUBY") {
        const copy = node.cloneNode(true);
        copy.querySelectorAll("rt, rp").forEach(reading => reading.remove());
        base = copy.textContent;
      } else return null;
      if (base.length) parts.push({ node, start: text.length, end: text.length + base.length });
      text += base;
    }
    return { text, parts };
  }

  function annotate(scope, entries) {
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
      // Preserve each ruby and keep both analyses when an annotation overlaps it.
      for (const part of parts) {
        if (part.node.nodeName !== "RUBY") continue;
        if (part.start < start && start < part.end) start = part.start;
        if (part.start < end && end < part.end) end = part.end;
      }
      ranges.push({ start, end, entry });
    }
    if (!ranges.length) return;

    const cuts = [...new Set([0, text.length, ...ranges.flatMap(({ start, end }) => [start, end])])];
    cuts.sort((a, b) => a - b);
    const fragment = document.createDocumentFragment();
    let partIndex = 0;
    for (let run = 1; run < cuts.length; run++) {
      const start = cuts[run - 1];
      const end = cuts[run];
      const matches = ranges.filter(range => range.start <= start && end <= range.end).map(range => range.entry);
      const tappedText = text.slice(start, end);
      let parent = fragment;
      if (matches.length) {
        parent = element("span", "reading-grammar-hit");
        parent.dataset.grammarHit = [...new Set(matches.map(match => match.key))].join(" ");
        parent.setAttribute("role", "button");
        parent.setAttribute("aria-haspopup", "dialog");
        parent.setAttribute("aria-label", tappedText);
        parent.tabIndex = 0;
        matchesByHit.set(parent, { matches, tappedText });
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
      grammar = element("button", null, "文法註釋");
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
  }

  function exitGrammar() {
    grammarEnabled = false;
    if (dialog.open) dialog.close();
    const parents = new Set();
    for (const hit of stage.querySelectorAll("[data-grammar-hit]")) {
      parents.add(hit.parentElement);
      hit.replaceWith(...hit.childNodes);
    }
    parents.forEach(parent => parent.normalize());
    refresh();
  }

  function referenceLink(ref, explanatoryPattern) {
    let href;
    if (ref.schoolYear === 5) {
      href = `chapter-${ref.lesson}-notes.html#ch${ref.lesson}-grammar-${encodeURIComponent(ref.id)}`;
    } else {
      const book = books[ref.book];
      if (!book) return null;
      const lessonKey = `y${ref.schoolYear}-${book}-l${String(ref.lesson).padStart(2, "0")}`;
      href = `https://yuktun.github.io/japanese-study/#/lesson/${lessonKey}/grammar?item=${encodeURIComponent(ref.id)}`;
    }
    const link = element("a", "reading-grammar-reference");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    link.dataset.grammarReference = ref.id;
    link.dataset.grammarReferencePattern = ref.pattern;
    const order = circledNumbers[ref.sourceOrder - 1] || ` ${ref.sourceOrder}`;
    const reference = `第 ${ref.schoolYear} 學年 · ${ref.book} · 第 ${ref.lesson} 課 · 文法${order}`;
    const label = element("span", "reading-grammar-reference-label", reference);
    const arrow = element("span", null, " ↗");
    arrow.setAttribute("aria-hidden", "true");
    const line = element("span");
    line.append(label, arrow);
    link.append(line);
    const normalizePattern = pattern => pattern.normalize("NFKC").replace(/\s/g, "").replace(/〜/g, "~");
    if (ref.related || normalizePattern(ref.pattern) !== normalizePattern(explanatoryPattern)) {
      const pattern = element("span", "reading-grammar-reference-pattern", ref.pattern);
      pattern.lang = "ja";
      link.append(pattern);
    }
    return link;
  }

  function analysis({ text, key, note }, headingText) {
    const source = data.sources[key];
    const section = element("section", "reading-grammar-analysis");
    section.dataset.grammarAnalysis = key;
    const primary = [];
    const related = [];
    for (const ref of source.refs) {
      const link = referenceLink(ref, source.pattern);
      if (link) (ref.related ? related : primary).push(link);
    }
    if (primary.length) section.append(...primary);
    else section.append(element("span", "reading-grammar-supplement", "本文補充"));

    const pattern = element("h3", null, source.pattern);
    pattern.lang = "ja";
    section.append(pattern);
    if (text !== headingText) {
      const match = element("p", "reading-grammar-match", text);
      match.lang = "ja";
      section.append(match);
    }
    const notes = element("dl");
    notes.append(element("dt", null, "本句意思"), element("dd", null, note),
      element("dt", null, "用法"), element("dd", null, source.explanation));
    section.append(notes);

    if (related.length) {
      const extension = element("details", "reading-grammar-related");
      extension.append(element("summary", null, "延伸重溫 · 相關句型"), ...related);
      section.append(extension);
    }
    return section;
  }

  function openGrammar(hit) {
    const annotation = matchesByHit.get(hit);
    if (!grammarEnabled || !annotation || dialog.open) return;
    const { matches, tappedText } = annotation;
    // A run between overlapping matches can be just a suffix of a familiar phrase.
    const shortest = matches.reduce((current, match) => match.text.length < current.text.length ? match : current);
    const headingText = matches.some(match => match.text === tappedText) ? tappedText : shortest.text;
    title.textContent = headingText;
    content.replaceChildren(...matches.map(match => analysis(match, headingText)));
    returnFocus?.removeAttribute("data-grammar-open");
    returnFocus = hit;
    hit.setAttribute("data-grammar-open", "");
    returnScroll = [window.scrollX, window.scrollY];
    const root = document.documentElement;
    root.classList.toggle("reading-grammar-scrollbar", window.innerWidth > root.clientWidth);
    dialog.showModal();
    content.scrollTop = 0;
    backdropPressed = false;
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
    } else {
      const hit = event.target.closest("[data-grammar-hit]");
      if (!hit) return;
      event.stopPropagation();
      openGrammar(hit);
    }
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

  function isBackdrop(event) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  }

  dialog.addEventListener("pointerdown", event => { backdropPressed = isBackdrop(event); });
  dialog.addEventListener("click", event => {
    if (event.target.closest("[data-grammar-close]") || (backdropPressed && isBackdrop(event))) dialog.close();
    backdropPressed = false;
  });
  // Do not pass modal keystrokes to the reading practice shortcuts.
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    document.documentElement.classList.remove("reading-grammar-scrollbar");
    returnFocus?.removeAttribute("data-grammar-open");
    const focus = returnFocus?.isConnected ? returnFocus : stage.querySelector("[data-reader-grammar]");
    focus?.focus({ preventScroll: true });
    if (returnScroll && (window.scrollX !== returnScroll[0] || window.scrollY !== returnScroll[1])) {
      window.scrollTo({ left: returnScroll[0], top: returnScroll[1], behavior: "instant" });
    }
    returnFocus = null;
    returnScroll = null;
  });

  new MutationObserver(refresh).observe(stage, { childList: true, subtree: true });
  refresh();
});
