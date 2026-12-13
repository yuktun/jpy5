(() => {
  const visitKey = "jpy5-navigation-last-visit-v1";
  const sizeKey = "jpy5-navigation-text-size-v1";
  const classLesson = 15;
  const moduleNames = new Map([
    ["vocabulary", "生字"], ["notes", "文法筆記"], ["reading", "閱讀"], ["textbook", "聽力"],
    ["review", "本課練習"], ["flashcards", "記憶卡"], ["quiz", "文法測驗"], ["history", "測驗紀錄"]
  ]);
  const page = location.pathname.split("/").pop();
  const chapter = page.match(/^chapter-(\d+)(?:-([a-z]+))?\.html$/);
  const chooser = document.querySelector("[data-home-lesson-picker]");
  const header = document.querySelector(".book-study-header");

  function routeFor(navigation, lesson, module) {
    if (!Number.isInteger(lesson) || !navigation.lessons.includes(lesson)) return null;
    const hub = navigation.hubs?.[lesson];
    if (hub !== `chapter-${lesson}.html`) return null;
    if (module === null) return hub;
    if (!moduleNames.has(module)) return null;
    const route = navigation.routes?.[lesson]?.[module];
    return route === `chapter-${lesson}-${module}.html` ? route : null;
  }

  function readVisit(navigation) {
    try {
      const visit = JSON.parse(localStorage.getItem(visitKey));
      if (visit?.version !== 1 || typeof visit.visitedAt !== "string") return null;
      const date = new Date(visit.visitedAt);
      if (!Number.isFinite(date.getTime()) || date.toISOString() !== visit.visitedAt) return null;
      const route = routeFor(navigation, visit.lesson, visit.module);
      return route ? { ...visit, route } : null;
    } catch {
      return null;
    }
  }

  function recordVisit(lesson, module) {
    try {
      localStorage.setItem(visitKey, JSON.stringify({
        version: 1, lesson, module, visitedAt: new Date().toISOString()
      }));
    } catch {}
  }

  function renderHome(navigation) {
    if (!routeFor(navigation, classLesson, null)) return;
    const select = chooser.querySelector("select");
    const title = chooser.querySelector("[data-home-lesson-title]");
    const activityNav = chooser.querySelector(".home-module-nav");
    const hub = chooser.querySelector("[data-selected-hub]");
    const resume = document.querySelector("[data-home-resume]");
    const visitHeading = resume.querySelector("[data-last-visit-heading]");
    const visitLink = resume.querySelector("[data-last-visit-link]");
    const activityLinks = [...activityNav.querySelectorAll("[data-module]")];

    function selectLesson(lesson) {
      const destination = routeFor(navigation, lesson, null);
      if (!destination) return;
      title.textContent = select.selectedOptions[0].dataset.title;
      for (const link of activityLinks) {
        const href = routeFor(navigation, lesson, link.dataset.module);
        link.hidden = !href;
        if (href) link.href = href;
      }
      activityNav.setAttribute("aria-label", `第 ${lesson} 課學習活動`);
      hub.href = destination;
      hub.setAttribute("aria-label", `開啟第 ${lesson} 課學習中心`);
    }

    function restoreHome() {
      select.value = classLesson;
      selectLesson(classLesson);
      const visit = readVisit(navigation);
      resume.hidden = !visit;
      if (!visit) return;
      const name = moduleNames.get(visit.module) ?? "學習中心";
      visitHeading.textContent = `第 ${visit.lesson} 課・${name}`;
      visitLink.href = visit.route;
    }

    for (const option of select.options) {
      option.disabled = !routeFor(navigation, Number(option.value), null);
    }
    select.disabled = false;
    restoreHome();
    select.addEventListener("change", () => selectLesson(Number(select.value)));
    window.addEventListener("pageshow", event => { if (event.persisted) restoreHome(); });
  }

  if (header) {
    const lessonPicker = header.querySelector(".book-lesson-picker");
    const display = header.querySelector(".book-display");
    const menus = [lessonPicker, display, header.querySelector(".site-utilities")];
    const buttons = [...display.querySelectorAll("[data-study-size]")];
    const applySize = size => {
      if (!buttons.some(button => button.dataset.studySize === size)) size = "normal";
      document.documentElement.dataset.studySize = size;
      for (const button of buttons) button.setAttribute("aria-pressed", String(size === button.dataset.studySize));
    };
    try { applySize(localStorage.getItem(sizeKey)); } catch { applySize("normal"); }
    display.hidden = false;
    display.addEventListener("click", event => {
      const button = event.target.closest("[data-study-size]");
      if (!button) return;
      const size = button.dataset.studySize;
      applySize(size);
      try { localStorage.setItem(sizeKey, size); } catch {}
    });
    for (const menu of menus) {
      menu.addEventListener("toggle", () => {
        if (menu.open) menus.filter(other => other !== menu).forEach(other => { other.open = false; });
      });
    }
    function dismiss(event) {
      if (event.button !== 0) return;
      for (const menu of [lessonPicker, display]) if (!menu.contains(event.target)) menu.open = false;
    }
    document.addEventListener("click", dismiss, { capture: true });
    document.addEventListener("pointerup", event => {
      if (event.pointerType === "touch" && event.isPrimary) dismiss(event);
    }, { capture: true });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      const menu = [lessonPicker, display].find(candidate => candidate.open);
      if (!menu) return;
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary").focus();
    });
  }

  if (!chapter && !chooser) return;
  fetch("assets/lesson-navigation.json", { cache: "no-store" })
    .then(response => response.ok ? response.json() : null)
    .then(navigation => {
      if (!Array.isArray(navigation?.lessons)) return;
      if (chooser) {
        renderHome(navigation);
        return;
      }
      const lesson = Number(chapter[1]);
      const module = chapter[2] ?? null;
      if (routeFor(navigation, lesson, module) !== page) return;
      if (header) {
        for (const link of header.querySelectorAll("[data-lesson-target]")) {
          const target = Number(link.dataset.lessonTarget);
          const destination = routeFor(navigation, target, module) ?? routeFor(navigation, target, null);
          if (destination) link.href = destination + link.hash;
        }
      }
      recordVisit(lesson, module);
      window.addEventListener("pageshow", event => { if (event.persisted) recordVisit(lesson, module); });
    })
    .catch(() => {});
})();
