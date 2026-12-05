// Shared worksheet renderer; native answers and local-only drafts.
window.JPY5TeacherQuiz = (host, data, wordHelp, config) => {
  "use strict";
  const esc = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  // Only the source's underlines are markup. No readings on the kanji-answer targets.
  const jp = value => esc(value).replace(/&lt;u&gt;/g,"<u>").replace(/&lt;\/u&gt;/g,"</u>");
  const {prefix, key, eyebrow, heading, sourceNote, navLabel} = config;
  let drafts = {}, canSave = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) drafts = saved;
  } catch { canSave = false; }
  host.innerHTML = `<div class="teacher-supplement-header"><div><span class="teacher-label">${esc(eyebrow)}</span><h2 id="${prefix}-title">${esc(heading)}</h2><p lang="ja">${esc(data.title)}</p></div><button type="button" class="secondary-button quiz-all-answers-trigger" data-quiz-all-answers aria-haspopup="dialog" aria-controls="${prefix}-all-answers-dialog">全卷答案</button></div>
    <p class="teacher-source-note">${sourceNote}</p>
    <p>先作答，再按「顯示參考答案」核對。呢份練習不自動計分，亦不改動原有測驗成績。草稿只儲存在本機瀏覽器。</p>
    <nav class="quiz13-nav" aria-label="${esc(navLabel)}">${data.sections.map(s=>`<a href="#${prefix}-${s.id}">${s.id}</a>`).join("")}</nav>
    <p class="quiz13-save-status" role="status" aria-live="polite"></p>
    ${data.sections.map(section=>`<details class="quiz13-section teacher-exercise" id="${prefix}-${section.id}">
      <summary><span>${section.id}</span> <strong lang="ja">${esc(section.title)}</strong> <small>P.${section.pages} · ${esc(section.points)}</small></summary>
      <div class="teacher-exercise-body">
      ${section.instruction?`<p lang="ja" class="quiz13-source-text">${esc(section.instruction)}</p>`:""}
      ${section.note?`<p class="teacher-source-note">${esc(section.note)}</p>`:""}
      ${section.bank?`<p class="teacher-word-help-hint">滑鼠移到詞語或按一下，可查看中文意思及用法；亦可用鍵盤聚焦查看。</p><ul class="quiz13-bank teacher-word-bank" aria-label="${section.id} 詞語選項" lang="ja">${section.bank.map(word=>`<li><button type="button" data-word-meaning="${esc((wordHelp[word] || [word, "本題詞語選項"])[0])}" data-word-usage="${esc((wordHelp[word] || [word, "本題詞語選項"])[1])}">${esc(word)}</button></li>`).join("")}</ul>`:""}
      ${section.context?`<div class="quiz13-context" lang="ja">${esc(section.context)}</div>`:""}
      ${section.passages?`<div class="quiz13-passages" lang="ja">${section.passages.map(text=>`<p>${esc(text)}</p>`).join("")}</div>`:""}
      <ol class="quiz13-question-list">${section.items.map((item,index)=>{
        const id = `${prefix}-${section.id}-${index+1}`;
        const fields = item.fields || [""];
        return `<li data-${prefix}-question="${section.id}-${index+1}">
          <p id="${id}-prompt" lang="ja" class="quiz13-source-text">${jp(item.prompt)}</p>
          ${item.note?`<p class="teacher-source-note" lang="ja">${esc(item.note)}</p>`:""}
          ${item.options?`<fieldset class="quiz13-options" aria-describedby="${id}-prompt"><legend>${section.id}・${index+1} 選擇答案</legend>${item.options.map((option,i)=>`<label><input type="radio" name="${id}" data-draft="${id}" value="${i}"><span lang="ja">${esc(item.optionLabels?.[i] || String.fromCharCode(97+i)+")")} ${esc(option)}</span></label>`).join("")}</fieldset>`:
            fields.map((field,i)=>`<label class="quiz13-entry" for="${id}-${i}">${section.id}・${index+1}${field?" "+esc(field):""} 作答<textarea rows="${item.open?3:2}" id="${id}-${i}" data-draft="${id}-${i}" lang="ja" aria-describedby="${id}-prompt" spellcheck="false"></textarea></label>`).join("")}
          ${window.JPY5ExerciseHelp?.render(`teacher-quiz:${section.id}:${index+1}`)||""}
          ${item.unavailable?`<p class="teacher-source-note">答案未提供：需老師原來朗讀的句子或錄音，才能核對本題。</p>`:
            `<details class="quiz13-answer"><summary>${item.open?"顯示參考答案（示範；非唯一答案）":"顯示參考答案"}</summary><div><p class="suggested-note">參考答案 · 原 PDF 未附官方答案</p>${item.provenance?`<p class="teacher-source-note">${esc(item.provenance)}</p>`:""}<p lang="ja" class="quiz13-source-text">${esc(item.answer)}</p>${item.reading?`<p lang="ja" class="quiz13-source-text"><span>假名讀法：</span>${esc(item.reading)}</p>`:""}${item.explanation?`<p>${esc(item.explanation)}</p>`:""}${item.lessonContext?`<div class="quiz13-context-source"><p><a href="${esc(item.lessonContext.href)}">${esc(item.lessonContext.label)}</a></p>${item.lessonContext.note?`<p>${esc(item.lessonContext.note)}</p>`:""}</div>`:""}</div></details>`}
        </li>`;
      }).join("")}</ol></div></details>`).join("")}`;
  // One source-order answer sheet; it never reads personal drafts or changes disclosures.
  const answerTrigger = host.querySelector("[data-quiz-all-answers]");
  const answerDialog = document.createElement("dialog");
  answerDialog.id = `${prefix}-all-answers-dialog`;
  answerDialog.className = "quiz-answer-sheet";
  answerDialog.setAttribute("aria-labelledby", `${prefix}-all-answers-title`);
  answerDialog.innerHTML = `<header class="quiz-answer-sheet-head"><div><h2 id="${prefix}-all-answers-title">${esc(data.title)} · 全卷答案</h2><p>參考答案（非官方）；開放題為示例</p></div><button type="button" class="secondary-button" data-answer-sheet-close autofocus>關閉</button></header>
    <div class="quiz-answer-sheet-body">${data.sections.map(section=>`<section data-answer-sheet-section="${esc(section.id)}"><h3>${esc(section.id)}</h3>${section.id==="I"&&section.items.some(item=>item.provenance)?'<p class="quiz-answer-sheet-note">機器轉寫，未經真人聽校</p>':""}<ol>${section.items.map(item=>`<li><p class="quiz-answer-sheet-text" data-answer-sheet-answer lang="ja">${esc(item.unavailable?"答案未提供":item.answer)}</p>${item.reading&&!item.unavailable?`<p class="quiz-answer-sheet-text quiz-answer-sheet-reading" data-answer-sheet-reading lang="ja" aria-label="假名讀法">${esc(item.reading)}</p>`:""}</li>`).join("")}</ol></section>`).join("")}</div>`;
  host.append(answerDialog);
  answerTrigger.addEventListener("click", () => {
    if (answerDialog.open) return;
    answerDialog.showModal();
    answerDialog.querySelector(".quiz-answer-sheet-body").scrollTop = 0;
  });
  answerDialog.querySelector("[data-answer-sheet-close]").addEventListener("click", () => answerDialog.close());
  answerDialog.addEventListener("close", () => answerTrigger.focus({preventScroll:true}));
  const status = host.querySelector(".quiz13-save-status");
  const announce = () => { status.textContent = canSave ? "草稿會自動儲存在本機；參考答案預設隱藏。" : "本機儲存暫不可用；仍可作答及查看參考答案，重新載入後草稿可能不保留。"; };
  host.querySelectorAll("[data-draft]").forEach(input => {
    const value = drafts[input.dataset.draft];
    if (input.type === "radio") input.checked = typeof value === "string" && value === input.value;
    else if (typeof value === "string") input.value = value;
  });
  host.addEventListener("input", event => {
    const input = event.target;
    if (!input.matches("[data-draft]")) return;
    drafts[input.dataset.draft] = input.value;
    try { localStorage.setItem(key, JSON.stringify(drafts)); canSave = true; }
    catch { canSave = false; }
    announce();
  });
  // Section anchors also expand their destination; native details stays keyboard accessible.
  host.querySelectorAll(".quiz13-nav a").forEach(link=>link.addEventListener("click",()=>{
    document.getElementById(link.hash.slice(1)).open = true;
  }));
  const hash = location.hash;
  if (new RegExp(`^#${prefix}-[IVX]+$`).test(hash)) {
    const target = host.querySelector(hash);
    if (target) target.open = true;
  }
  announce();
  window.JPY5ReviewGroups?.init();
  window.JPY5WordHelp?.init(host);
};
