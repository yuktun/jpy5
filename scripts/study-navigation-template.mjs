export const lessons = {
  13: "ゲッキョク株式会社",
  14: "海外で日本のテレビアニメが受けるわけ",
  15: "働かない「働きアリ」",
  16: "2万5千人の個人情報が流出 ― MNK社のカード会員",
  17: "暦",
  18: "鉛筆削り（あるいは幸運としての渡辺昇①）",
  19: "ロボットコンテスト―ものづくりは人づくり―",
  20: "尺八で日本文化を理解"
};

const sections = [
  ["vocabulary", "生字"], ["notes", "文法"], ["reading", "閱讀"], ["textbook", "聽力"], ["review", "練習"]
];
const groups = [
  { label: "文法工具", entries: [["notes", "文法筆記"], ["flashcards", "記憶卡"]] },
  { label: "練習工具", entries: [["review", "本課練習"], ["quiz", "文法測驗"], ["history", "測驗紀錄"]] }
];

export function buildSiteNav(page, indent = "") {
  const entries = [
    ["index.html", "首頁"], ["index.html#lessons", "課程"], ["articles.html", "文章"], ["midterm.html", "期中溫習"]
  ];
  const section = page.startsWith("chapter-") ? "index.html#lessons"
    : page.startsWith("article-") ? "articles.html" : page;
  const links = entries.map(([href, label]) => {
    const current = href === section ? (href === page ? ' aria-current="page"' : ' class="site-section-active" aria-current="location"') : "";
    return `<a href="${href}"${current}>${label}</a>`;
  });
  const separator = indent ? `\n${indent}  ` : "";
  const end = indent ? `\n${indent}` : "";
  return `<nav class="site-nav" aria-label="網站導覽">${separator}${links.join(separator)}${end}</nav>`;
}

export function buildHomeLink(layout) {
  return `<a class="${layout}-course-link" href="index.html" aria-label="返回首頁" title="返回首頁"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 10.5 12 2.5l9.5 8M5 8.5V20a1 1 0 0 0 1 1h3.5v-7h5v7H18a1 1 0 0 0 1-1V8.5"/></svg></a>`;
}

export function readingNav(lesson) {
  const activity = lesson >= 19 ? "source" : "questions";
  return `<nav class="book-secondary-nav reader-mobile-tabs" aria-label="閱讀工作區">
      <button type="button" data-reader-view="original" data-reading-mode="original" aria-controls="reading-stage" aria-pressed="true">課文</button>
      <button type="button" data-reader-view="practice" data-reading-mode="${activity}" aria-controls="reader-practice" aria-pressed="false">課本活動</button>
      <details class="reader-more">
        <summary data-reader-more>更多練習</summary>
        <div class="reader-popover reader-more-menu" data-reader-more-menu></div>
      </details>
    </nav>`;
}

function listeningNav(lesson) {
  const dialogue = [["dialogue", "完整會話"], ["activities", "課本活動"]];
  const exercises = [
    ["focus", "重點句子"],
    ...(lesson >= 17
      ? [["blanks", "3. もう一度聞こう"], ["guide", "聆聽指南"]]
      : [["supplement", "自訂理解練習"], ["cards", "記憶卡"], ["choice", "句子選擇"], ["order", "句子重組"],
         ["cloze", "會話填寫"], ["dictation", "精確默寫"], ["mistakes", "錯題重溫"]])
  ];
  const button = ([mode, label, title]) =>
    `<button type="button" aria-controls="conversation-stage" aria-pressed="false" data-mode="${mode}"${title ? ` title="${title}"` : ""}>${label}</button>`;
  return `
  <nav class="book-secondary-nav listening-modes" aria-label="聆聽模式">
    ${dialogue.map(button).join("\n    ")}
    <details class="listening-more">
      <summary>更多練習</summary>
      <div class="listening-more-panel">
        ${exercises.map(button).join("\n        ")}
      </div>
    </details>
  </nav>`;
}

function secondaryNav(navigation, lesson, route, group) {
  if (route === "vocabulary") return `
  <nav class="book-secondary-nav" aria-label="生字工具">
    <button type="button" data-vocab-cards aria-pressed="true" aria-controls="vocab-card">生字卡</button>
    <button type="button" data-vocab-list-toggle aria-pressed="false" aria-controls="book-vocab-list">詞表與搜尋</button>
    <button type="button" class="adverb-jump" data-vocab-adverbs aria-pressed="false" aria-controls="teacher-adverbs">老師副詞</button>
  </nav>`;
  if (route === "textbook") return listeningNav(lesson);
  if (!group) return "";
  return `
  <nav class="book-secondary-nav" aria-label="${group.label}">${group.entries.map(([module, label]) => {
    const current = module === route ? ' class="active" aria-current="page"' : "";
    return `<a href="${navigation.routes[lesson][module]}"${current}>${label}</a>`;
  }).join("")}</nav>`;
}

export function buildStudyHeader(navigation, lesson, route) {
  const { hubs, routes } = navigation;
  const group = groups.find(({ entries }) => entries.some(([module]) => module === route));
  const section = group?.entries[0][0] ?? route;
  const sectionLink = ([module, label]) => {
    const href = routes[lesson]?.[module];
    if (!href) return "";
    const active = module === section ? ' class="active"' : "";
    const current = module === route ? ' aria-current="page"' : "";
    return `<a href="${href}"${active}${current}>${label}</a>`;
  };
  const lessonLink = target => {
    const href = routes[target]?.[route] ?? hubs[target];
    const current = target === lesson ? ' aria-current="page"' : "";
    return `<a href="${href}" data-lesson-target="${target}"${current}>第 ${target} 課<span lang="ja">${lessons[target]}</span></a>`;
  };
  const groupNav = secondaryNav(navigation, lesson, route, group);
  return `<header class="site-header book-study-header">
  <div class="book-study-top">
    ${buildHomeLink("book")}
    <details class="book-lesson-picker">
      <summary><span>第 ${lesson} 課</span><span class="book-current-title" lang="ja">${lessons[lesson]}</span></summary>
      <nav class="book-lesson-menu" aria-label="切換課次">
        <a class="book-hub-link" href="${hubs[lesson]}">本課總覽</a>
        ${navigation.lessons.map(lessonLink).join("\n        ")}
      </nav>
    </details>
    <details class="book-display" hidden>
      <summary aria-label="字體大小">Aa</summary>
      <div class="book-display-panel" role="group" aria-label="學習頁文字大小">
        <p>文字大小</p>
        <div>
          <button type="button" data-study-size="small" aria-pressed="false">較小</button>
          <button type="button" data-study-size="normal" aria-pressed="true">標準</button>
          <button type="button" data-study-size="large" aria-pressed="false">較大</button>
        </div>
      </div>
    </details>
    <details class="site-utilities">
      <summary>工具</summary>
      <div class="site-utility-panel">
        ${buildSiteNav(`chapter-${lesson}.html`)}
        <label class="theme-control">主題<select data-theme-select aria-label="頁面主題"><option value="auto">自動</option><option value="light">光亮</option><option value="dark">深色</option></select></label>
        <div data-offline-slot></div>
        <a class="site-account-link" href="index.html#account">進度同步</a>
      </div>
    </details>
  </div>
  <nav class="lesson-quick-switcher" aria-label="第 ${lesson} 課學習導覽">
    <div class="lesson-quick-sections">${sections.map(sectionLink).join("")}</div>
  </nav>
</header>${groupNav}`;
}
