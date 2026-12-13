// Adapt the two listening transcript formats to the reading annotation engine.
window.JPY5ListeningGrammar = function (stage, showFocusDetail) {
  const data = window.JPY5_LISTENING_GRAMMAR;
  if (!data || !window.JPY5GrammarAnnotations) return;
  const dialog = document.createElement("dialog");
  dialog.id = "listening-grammar-dialog";
  dialog.className = "reading-grammar-dialog";
  dialog.dataset.grammarDialog = "";
  dialog.setAttribute("aria-labelledby", "reading-grammar-title");
  dialog.innerHTML = `
    <div class="reading-grammar-body" data-grammar-content>
      <button type="button" data-grammar-close aria-label="關閉文法註釋" autofocus>×</button>
      <div data-grammar-analyses></div>
    </div>`;
  document.body.append(dialog);

  const grammar = window.JPY5GrammarAnnotations(stage, data, {
    supplement: "會話補充",
    onOpen(hit, analyses) {
      const id = hit.dataset.grammarFocus;
      if (!id || !showFocusDetail) return;
      const title = analyses.querySelector("h2");
      const header = document.createElement("div");
      header.className = "listening-grammar-heading";
      const detail = document.createElement("button");
      detail.type = "button";
      detail.dataset.grammarFocusDetail = "";
      detail.textContent = "底線句詳解";
      detail.setAttribute("aria-haspopup", "dialog");
      detail.setAttribute("aria-controls", "focus-detail-dialog");
      detail.onclick = () => {
        grammar.closeGrammar(true);
        showFocusDetail(id);
      };
      title.replaceWith(header);
      header.append(title, detail);
    },
  });
  if (!grammar) return;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.dataset.listeningGrammar = "";
  toggle.textContent = "文法註釋";
  toggle.setAttribute("aria-pressed", "false");
  const originals = new Map();

  function baseLength(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.length;
    const copy = node.cloneNode(true);
    copy.querySelectorAll("rt, rp").forEach(rt => rt.remove());
    return copy.textContent.length;
  }

  // Match the spoken words, without the printed answer numbers. Preserve the
  // original ruby boundaries, including the fixed name between two blanks in 14.
  function annotate(original, entries) {
    if (!entries?.length || original.querySelector(".focus-line:disabled")) return;
    const line = original.cloneNode(true);
    const ranges = [];
    let offset = 0;
    for (const node of [...line.childNodes]) {
      const size = baseLength(node);
      if (node.matches?.("[data-focus-line], .focus-fixed, mark[data-answer-span]")) {
        const number = node.dataset.answerSpan && node.previousSibling;
        let label = "";
        if (number?.nodeType === Node.TEXT_NODE && /[①-⑳]$/.test(number.data)) {
          label = number.data.slice(-1);
          number.deleteData(number.length - 1, 1);
          offset--;
        }
        ranges.push({ start: offset, end: offset + size, node, label });
        node.replaceWith(...node.childNodes);
      }
      offset += size;
    }
    grammar.annotate(line, entries, (hit, start, end) => {
      const range = ranges.find(r => start >= r.start && end <= r.end);
      if (range?.node.dataset.focusLine) hit.dataset.grammarFocus = range.node.dataset.focusLine;
    }, ranges.flatMap(r => [r.start, r.end]));

    // Restore printed marks, never nesting the new interactive hits in a button.
    if (ranges.some(r => !r.node.dataset.focusLine)) {
      offset = 0;
      for (const part of [...line.childNodes]) {
        const range = ranges.find(r => offset >= r.start && offset < r.end);
        if (range && !range.node.dataset.focusLine) {
          if (offset === range.start) part.before(range.label, range.node);
          range.node.append(part);
        }
        offset += baseLength(part);
      }
    }
    originals.set(line, original);
    original.replaceWith(line);
  }

  function restore() {
    grammar.closeGrammar();
    for (const [line, original] of originals) line.replaceWith(original);
    originals.clear();
  }

  function paint() {
    if (toggle.getAttribute("aria-pressed") !== "true") return;
    annotate(stage.querySelector(".stage-heading h2"), data.sentences.title);
    const hiddenPrompt = stage.querySelector(".shadowing-line.is-hidden")?.dataset.shadowIndex;
    stage.querySelectorAll(".dialogue-list > .dialogue-row").forEach((row, i) => {
      // The separate shadowing prompt, translations and teacher notes stay untouched.
      if (String(i) !== hiddenPrompt) {
        annotate(row.querySelector(":scope > p"), data.sentences[i + 1]);
      }
    });
    grammar.alternate();
  }

  toggle.onclick = () => {
    restore();
    toggle.setAttribute("aria-pressed", String(toggle.getAttribute("aria-pressed") !== "true"));
    paint();
  };
  return {
    toggle, restore, paint,
    reset() {
      restore();
      toggle.setAttribute("aria-pressed", "false");
    },
  };
};
