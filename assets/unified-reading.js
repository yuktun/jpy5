window.JPY5UnifiedReading = (() => {
  const lessonTitles = [
    "ゲッキョク株式会社",
    "海外で日本のテレビアニメが受けるわけ",
    "働かない「働きアリ」",
    "2万5千人の個人情報が流出 ― MNK社のカード会員",
    "暦",
    "鉛筆削り（あるいは幸運としての渡辺昇①）",
    "ロボットコンテスト―ものづくりは人づくり―",
    "尺八で日本文化を理解"
  ];
  const extraModes = {
    quiz: "課後練習",
    mistakes: "錯題重溫",
    practice: "App 閱讀練習",
    find: "原文找答案",
    vocab: "單字練習",
    exam: "模擬考試"
  };
  const paragraphNumbers = "①②③④⑤⑥⑦⑧⑨⑩";
  const fontSizes = [1, 1.24, 1.43];
  const press = (button, pressed) => button?.setAttribute("aria-pressed", String(pressed));
  const number = id => paragraphNumbers[Number(id) - 1] || String(id);

  function parse(html) {
    const template = document.createElement("template");
    template.innerHTML = html;
    return template.content;
  }

  function expandTeacherNotes(parent) {
    for (const details of parent.querySelectorAll("details.teacher-addition")) {
      const section = document.createElement("section");
      section.className = details.className;
      const heading = document.createElement("h4");
      const summary = details.querySelector(":scope > summary");
      if (summary) {
        heading.append(...summary.childNodes);
        summary.remove();
      }
      section.append(heading, ...details.childNodes);
      details.replaceWith(section);
    }
  }

  function appendTeacherOverview(paper, teacher, guidance) {
    if (!teacher) return;
    const overview = document.createElement("section");
    overview.className = "reader-teacher-overview";
    overview.id = "reader-teacher-supplements";
    overview.hidden = true;
    overview.innerHTML = '<h2 tabindex="-1">老師補充</h2>';
    if (guidance) overview.append(guidance);
    const earlierOverview = teacher.parentNode.querySelector(".teacher-overview");
    if (earlierOverview) {
      earlierOverview.querySelector(".reading-badge")?.remove();
      overview.append(earlierOverview);
    }
    for (const child of Array.from(teacher.children)) {
      if (child.matches("footer,h3,[data-teacher-paragraph]")) continue;
      overview.append(child);
    }
    if (overview.children.length === 1) return;
    expandTeacherNotes(overview);
    paper.append(overview);
  }

  function render({ passage, teacher, data, lesson, sourceParagraphs }) {
    const root = parse(passage);
    const paper = root.querySelector(".reading-paper");
    const originalHeading = root.querySelector(".reading-stage-head");
    const notes = parse(teacher);
    const teacherPaper = notes.querySelector(".reading-paper");
    const teacherSections = Array.from(notes.querySelectorAll("[data-teacher-paragraph]"));
    paper.classList.add("unified-reading-paper");
    paper.querySelector(".reading-badge")?.remove();
    const heading = document.createElement("header");
    heading.className = "reader-article-heading";
    heading.innerHTML = `<h1 lang="ja" tabindex="-1"></h1>
      <div class="reader-aids" role="group" aria-label="閱讀輔助">
        <button type="button" id="furigana-toggle" data-reader-furigana aria-pressed="true">假名</button>
        <button type="button" data-reader-translation data-reading-mode="translation" aria-pressed="false">全文翻譯</button>
        <button type="button" data-reader-sentences aria-pressed="true">逐句點讀</button>
      </div>`;
    const annotatedTitle = lesson === 13 && teacherPaper?.querySelector(":scope > h3");
    const titleContent = annotatedTitle || originalHeading.querySelector("h2");
    heading.querySelector("h1").append(...titleContent.childNodes);
    originalHeading.replaceWith(heading);
    for (const original of paper.querySelectorAll("[data-paragraph]")) {
      const id = original.dataset.paragraph;
      const paragraph = data.paragraphs.find(item => String(item.id) === id);
      if (!paragraph) continue;
      const section = document.createElement("section");
      section.className = "unified-reading-paragraph";
      section.id = `paragraph-${id}`;
      section.tabIndex = -1;
      section.dataset.readingParagraph = id;
      section.dataset.paragraph = id;
      section.setAttribute("aria-label", `第 ${id} 段`);

      const paragraphHead = document.createElement("div");
      paragraphHead.className = "reader-paragraph-head";
      paragraphHead.innerHTML = `<span class="reader-paragraph-number" aria-hidden="true">${number(id)}</span>
        <div data-reader-audio-slot></div>
        <button type="button" data-peek-paragraph="${id}" aria-controls="reader-translation-${id}" aria-pressed="false" aria-label="第 ${id} 段中文翻譯">譯</button>`;
      original.before(section);
      original.removeAttribute("data-paragraph");
      original.classList.add("translation-original");
      original.lang = "ja";
      section.append(paragraphHead, original);
      const translation = document.createElement("p");
      translation.className = "reader-translation";
      translation.id = `reader-translation-${id}`;
      translation.lang = "zh-Hant";
      translation.textContent = paragraph.zh || "";
      translation.hidden = true;
      section.append(translation);

      const matchingNotes = teacherSections.filter(note =>
        String(sourceParagraphs?.[note.dataset.teacherParagraph]?.sourceParagraph ?? note.dataset.teacherParagraph) === id);
      const noteGroup = document.createElement("div");
      noteGroup.className = "reader-teacher-notes";
      noteGroup.id = `reader-teacher-${id}`;
      noteGroup.hidden = true;
      for (const note of matchingNotes) {
        const duplicate = note.querySelector(":scope > p");
        if (lesson === 13) {
          const chips = document.createElement("div");
          chips.className = "reader-annotation-chips";
          if (duplicate) chips.append(...duplicate.querySelectorAll("[data-teacher-note]"));
          note.querySelector("[data-paragraph-focus]")?.remove();
          const focusNote = note.querySelector(".teacher-focus-note");
          if (focusNote) focusNote.hidden = false;
          note.append(chips);
        } else {
          const label = note.querySelector(":scope > h3, .teacher-paragraph-meta");
          label?.remove();
        }
        duplicate?.remove();
        if (note.children.length) noteGroup.append(note);
      }
      if (noteGroup.children.length) {
        paragraphHead.insertAdjacentHTML("beforeend",
          `<button type="button" data-peek-notes="${id}" aria-controls="${noteGroup.id}" aria-pressed="false" aria-label="第 ${id} 段老師筆記">筆</button>`);
        expandTeacherNotes(noteGroup);
        section.append(noteGroup);
      }
    }
    paper.querySelector("footer")?.setAttribute("lang", "ja");
    const guidance = lesson === 15 ? notes.querySelector(".reading-stage-head > div > p:last-child") : null;
    appendTeacherOverview(paper, teacherPaper, guidance);
    const holder = document.createElement("div");
    holder.append(root);
    return holder.innerHTML;
  }

  function setup({ data, state, save, original, renderers, bindPractice, setMode, prompt, option, recordAnswer }) {
    const body = document.body;
    const stage = document.querySelector("#reading-stage");
    const practice = document.querySelector("#reading-practice-stage");
    const lesson = Number(location.pathname.match(/chapter-(\d+)-reading\.html$/)?.[1]);
    const isSplit = window.matchMedia("(min-width: 960px)");
    const tabs = document.querySelector(".reader-mobile-tabs");
    const activity = tabs.querySelector('[data-reader-view="practice"]');
    const activityMode = activity.dataset.readingMode;
    const more = tabs.querySelector("[data-reader-more]");
    let practiceMode;
    let originalScroll = 0;
    let queue = data.questions.map((question, index) => index).filter(index => state.answered[data.questions[index].id] === undefined);
    let quizPosition = 0;
    let chosen = null;
    let submitted = false;

    // Create all ruby once. The display preference controls only its visibility.
    function withRuby(build) {
      const display = state.furigana;
      state.furigana = true;
      try { return build(); } finally { state.furigana = display; }
    }

    function showOriginal(id) {
      setView("original", { restoreOriginal: false });
      const target = stage.querySelector(`[data-reading-paragraph="${id}"]`) || stage.querySelector("h1");
      target.scrollIntoView({ behavior: "instant", block: "start" });
      target.focus({ preventScroll: true });
    }

    // Snapshot the plain Japanese paragraphs before audio and grammar add interactive markup.
    function createPreview() {
      const dialog = document.createElement("dialog");
      dialog.className = "reader-preview";
      dialog.setAttribute("aria-labelledby", "reader-preview-title");
      dialog.innerHTML = `<form method="dialog">
        <h2 id="reader-preview-title">原文</h2>
        <button type="submit" autofocus aria-label="關閉原文">✕</button>
      </form><div class="reader-preview-text" lang="ja" tabindex="0"></div>`;
      const text = dialog.querySelector(".reader-preview-text");
      for (const section of stage.querySelectorAll("[data-reading-paragraph]")) {
        const paragraph = section.querySelector(".translation-original").cloneNode(true);
        paragraph.dataset.previewParagraph = section.dataset.readingParagraph;
        paragraph.prepend(section.querySelector(".reader-paragraph-number").cloneNode(true), " ");
        text.append(paragraph);
      }
      dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) dialog.close();
      });
      dialog.addEventListener("close", () => {
        dialog.remove();
        practice.querySelector("[data-reader-jump]")?.focus({ preventScroll: true });
      });
      return id => {
        body.append(dialog);
        dialog.showModal();
        const target = text.querySelector(`[data-preview-paragraph="${id}"]`);
        text.scrollTop = target ? target.offsetTop - 16 : 0;
      };
    }

    let openPreview;
    function syncTabs() {
      const original = body.dataset.readerViewState === "original";
      press(tabs.querySelector('[data-reader-view="original"]'), original);
      press(activity, !original && state.mode === activityMode);
      more.classList.toggle("active", !original && state.mode !== activityMode);
      tabs.querySelectorAll(".reader-more-menu button").forEach(button =>
        press(button, !original && button.dataset.readingMode === state.mode));
      const selected = tabs.querySelector('.reader-more-menu [aria-pressed="true"]');
      more.setAttribute("aria-label", selected ? `更多練習，目前為${selected.textContent}` : "更多練習");
    }

    function setView(view, { restoreOriginal = true } = {}) {
      const previous = body.dataset.readerViewState;
      if (!isSplit.matches && previous === "original" && view !== "original") originalScroll = window.scrollY;
      body.dataset.readerViewState = view;
      syncTabs();
      if (isSplit.matches || previous === view) return;
      if (view === "original") {
        if (restoreOriginal) window.scrollTo({ top: originalScroll, behavior: "instant" });
      } else {
        const header = document.querySelector(".reader-header");
        const headerBottom = header.getBoundingClientRect().bottom + window.scrollY;
        window.scrollTo({ top: Math.min(window.scrollY, headerBottom), behavior: "instant" });
      }
    }

    function quizContent() {
      const index = queue[quizPosition];
      const question = data.questions[index];
      if (!question) {
        const correct = data.questions.filter(item => state.answered[item.id] === item.answer).length;
        return `<section class="reader-quiz" data-reader-quiz aria-labelledby="reader-quiz-heading">
          <h2 id="reader-quiz-heading" tabindex="-1">閱讀問題</h2>
          <p>已完成 ${data.questions.length} 題，答對 ${correct} 題。</p>
          <div class="reader-quiz-actions"><button type="button" data-reader-quiz-restart>再做一次</button>
            <button type="button" data-reader-quiz-mistakes>錯題重溫</button></div>
        </section>`;
      }
      const correct = chosen === question.answer;
      return `<section class="reader-quiz" data-reader-quiz aria-labelledby="reader-quiz-heading">
        <div class="reader-quiz-header"><h2 id="reader-quiz-heading" tabindex="-1">閱讀問題</h2>
          <button type="button" aria-haspopup="dialog" data-reader-jump="${question.paragraph}">查看原文</button></div>
        <p class="reader-quiz-count">第 ${index + 1} 題，共 ${data.questions.length} 題</p>
        <form data-reader-quiz-form>
          <fieldset${submitted ? " disabled" : ""}>
            <legend tabindex="-1">${prompt(question)}</legend>
            ${question.options.map((label, answer) => {
              const correctClass = submitted && answer === question.answer ? ' class="is-correct"' : "";
              const wrongClass = submitted && answer === chosen && !correct ? ' class="is-wrong"' : "";
              return `<label${correctClass || wrongClass}>
                <input type="radio" name="reader-answer" value="${answer}" required${answer === chosen ? " checked" : ""}>
                <span>${option(question, label)}</span></label>`;
            }).join("")}
          </fieldset>
          <div class="reader-quiz-actions">
            ${submitted ? '<button type="button" data-reader-quiz-next>下一題</button>' : '<button type="submit">確定答案</button>'}
          </div>
        </form>
        <p class="reader-quiz-feedback${correct ? " is-correct" : " is-wrong"}" tabindex="-1" hidden></p>
      </section>`;
    }

    function bindQuiz() {
      const question = data.questions[queue[quizPosition]];
      practice.querySelector("[data-reader-quiz-mistakes]")?.addEventListener("click", () => changeMode("mistakes"));
      practice.querySelector("[data-reader-quiz-restart]")?.addEventListener("click", () => {
        queue = data.questions.map((item, index) => index);
        quizPosition = 0;
        chosen = null;
        submitted = false;
        renderPractice();
        practice.querySelector("legend")?.focus();
      });
      if (!question) return;
      practice.querySelector("[data-reader-jump]").onclick = () => openPreview(question.paragraph);
      const form = practice.querySelector("[data-reader-quiz-form]");
      form.addEventListener("change", event => { chosen = Number(event.target.value); });
      form.onsubmit = event => {
        event.preventDefault();
        chosen = Number(new FormData(form).get("reader-answer"));
        if (recordAnswer) recordAnswer(question, chosen);
        else {
          state.answered[question.id] = chosen;
          state.wrong = state.wrong.filter(id => id !== question.id);
          if (chosen !== question.answer) state.wrong.push(question.id);
        }
        save();
        submitted = true;
        renderPractice();
        practice.querySelector(".reader-quiz-feedback")?.focus({ preventScroll: true });
      };
      practice.querySelector("[data-reader-quiz-next]")?.addEventListener("click", () => {
        quizPosition++;
        chosen = null;
        submitted = false;
        renderPractice();
        (practice.querySelector("legend") || practice.querySelector("#reader-quiz-heading"))?.focus({ preventScroll: true });
      });
      if (submitted) {
        const feedback = practice.querySelector(".reader-quiz-feedback");
        feedback.textContent = (chosen === question.answer ? "答對。" : "未正確。") + question.why;
        feedback.hidden = false;
        form.querySelector(".reader-quiz-actions").before(feedback);
      }
    }

    function renderPractice() {
      const mode = state.mode;
      syncTabs();
      practice.innerHTML = withRuby(mode === "quiz" ? quizContent : renderers[mode]);
      practiceMode = mode;
      if (mode === "quiz") bindQuiz();
      else bindPractice();
    }

    function changeMode(mode) {
      if (mode !== practiceMode) {
        setMode(mode);
        practice.scrollTop = 0;
      }
      setView("practice");
    }

    function bindPassage(route, hash) {
      let fullTranslation = route === "translation";
      const localTranslations = new Map();
      const noteButtons = Array.from(stage.querySelectorAll("[data-peek-notes]"));
      const supplements = document.querySelector("#reader-teacher-supplements");
      const fullTranslationButton = stage.querySelector("[data-reader-translation]");
      const translationButtons = Array.from(stage.querySelectorAll("[data-peek-paragraph]"));
      const setPanel = (button, shown) => {
        press(button, shown);
        document.getElementById(button.getAttribute("aria-controls")).hidden = !shown;
      };
      function syncTranslations() {
        press(fullTranslationButton, fullTranslation);
        translationButtons.forEach(button =>
          setPanel(button, localTranslations.get(button.dataset.peekParagraph) ?? fullTranslation));
      }
      fullTranslationButton.onclick = () => {
        fullTranslation = !fullTranslation;
        localTranslations.clear();
        syncTranslations();
      };
      translationButtons.forEach(button => {
        button.onclick = () => {
          localTranslations.set(button.dataset.peekParagraph, button.getAttribute("aria-pressed") !== "true");
          syncTranslations();
        };
      });
      noteButtons.forEach(button => {
        button.onclick = () => setPanel(button, button.getAttribute("aria-pressed") !== "true");
      });
      syncTranslations();
      if (route === "teacher") {
        noteButtons.forEach(button => setPanel(button, true));
        if (supplements) supplements.hidden = false;
      }

      const teacherShortcut = document.querySelector("[data-reader-supplements]");
      if (supplements || noteButtons.length) {
        teacherShortcut.hidden = false;
        teacherShortcut.dataset.readingMode = "teacher";
        teacherShortcut.onclick = () => {
          teacherShortcut.closest("details").open = false;
          setView("original");
          if (supplements) {
            supplements.hidden = false;
            supplements.querySelector("h2").focus({ preventScroll: true });
            supplements.scrollIntoView({ behavior: "instant", block: "start" });
          } else {
            const notesButton = noteButtons[0];
            setPanel(notesButton, true);
            showOriginal(notesButton.dataset.peekNotes);
          }
        };
      }
      if (hash === "teacher-culture" && supplements) supplements.hidden = false;

      function syncDisplay() {
        body.dataset.readerFurigana = state.furigana ? "show" : "hide";
        press(document.querySelector("#furigana-toggle"), state.furigana);
        const size = Number.isInteger(state.font) && fontSizes[state.font] ? state.font : 1;
        body.style.setProperty("--reader-font-size", `${fontSizes[size]}rem`);
        document.querySelector("#font-down").disabled = size === 0;
        document.querySelector("#font-up").disabled = size === fontSizes.length - 1;
      }
      document.querySelector("#furigana-toggle").onclick = () => {
        state.furigana = !state.furigana;
        syncDisplay();
        save();
      };
      for (const [id, step] of [["font-down", -1], ["font-up", 1]]) {
        document.getElementById(id).onclick = () => {
          const size = Number.isInteger(state.font) && fontSizes[state.font] ? state.font : 1;
          state.font = Math.max(0, Math.min(fontSizes.length - 1, size + step));
          syncDisplay();
          save();
        };
      }
      syncDisplay();
    }

    function bindHeader() {
      const current = document.querySelector("[data-reader-lesson-label]");
      const title = document.createElement("span");
      title.className = "reader-lesson-title";
      title.textContent = data.title;
      title.lang = "ja";
      current.textContent = `第 ${lesson} 課`;
      current.append(title);
      const overview = document.createElement("a");
      overview.className = "reader-lesson-overview";
      overview.href = `chapter-${lesson}.html`;
      overview.textContent = "本課總覽";
      document.querySelector("[data-reader-lesson-menu]").replaceChildren(overview, ...lessonTitles.map((title, index) => {
        const link = document.createElement("a");
        const entry = index + 13;
        link.href = `chapter-${entry}-reading.html`;
        if (entry === lesson) link.setAttribute("aria-current", "page");
        link.textContent = `第 ${entry} 課 · ${title}`;
        return link;
      }));
      const sources = document.querySelector(".reader-source-dialog");
      const sourceButton = document.querySelector("[data-reader-sources]");
      sourceButton.onclick = () => sources.showModal();
      sources.addEventListener("close", () => sourceButton.focus({ preventScroll: true }));

      const disclosures = Array.from(document.querySelectorAll(".reader-header details, .reader-more"));
      for (const disclosure of disclosures) {
        disclosure.addEventListener("toggle", () => {
          if (!disclosure.open) return;
          disclosures.forEach(other => { if (other !== disclosure) other.open = false; });
        });
      }
      document.addEventListener("pointerdown", event => {
        if (event.target.closest("dialog")) return;
        disclosures.forEach(disclosure => { if (!disclosure.contains(event.target)) disclosure.open = false; });
      });
      document.addEventListener("keydown", event => {
        if (event.defaultPrevented || event.key !== "Escape" || document.querySelector("dialog[open]")) return;
        const disclosure = disclosures.find(item => item.open);
        if (!disclosure) return;
        disclosure.open = false;
        disclosure.querySelector("summary").focus();
      });
    }

    function start() {
      const params = new URLSearchParams(location.search);
      const hash = location.hash.slice(1);
      let route = params.get("mode");
      if (lesson === 18 && route === "source") route = "questions";
      if (!route && ["teacher-writing", "teacher-main-idea"].includes(hash)) route = "questions";
      if (!route && hash === "teacher-culture") route = "teacher";
      const explicitPractice = route === "quiz" || Object.hasOwn(renderers, route);
      state.mode = explicitPractice ? route : activityMode;

      stage.innerHTML = withRuby(original);
      openPreview = createPreview();
      bindPassage(route, hash);
      bindHeader();
      const menu = document.querySelector("[data-reader-more-menu]");
      menu.replaceChildren(...Object.entries(extraModes).filter(([mode]) => mode === "quiz" || Object.hasOwn(renderers, mode)).map(([mode, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.readingMode = mode;
        button.setAttribute("aria-controls", "reader-practice");
        button.textContent = label;
        return button;
      }));
      if (lesson === 18) activity.dataset.mode = "source";
      menu.querySelectorAll("button").forEach(button => {
        button.onclick = () => {
          const more = button.closest("details");
          if (more) {
            more.open = false;
            more.querySelector("summary").focus({ preventScroll: true });
          }
          changeMode(button.dataset.readingMode);
        };
      });
      document.querySelectorAll("[data-reader-view]").forEach(button => {
        button.onclick = () => {
          const view = button.dataset.readerView;
          if (view === "practice") changeMode(activityMode);
          else setView(view);
          if (isSplit.matches) {
            const target = view === "original" ? stage.querySelector("h1") : document.getElementById("reader-practice");
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: "nearest" });
          }
        };
      });

      renderPractice();
      setView(explicitPractice ? "practice" : "original");
      const target = document.getElementById(hash);
      if (target) target.scrollIntoView({ behavior: "instant", block: "start" });
      stage.dispatchEvent(new CustomEvent("reading:paragraphs-rendered", { bubbles: true }));
    }

    return { start, renderPractice };
  }

  return { render, setup };
})();
