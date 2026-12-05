document.addEventListener("DOMContentLoaded", () => {
  const teacher=window.JPY5_L15_TEACHER;
  const data=window.JPY5_READING, stage=document.querySelector("#reading-stage");
  const defaults=()=>({mode:"original",font:1,furigana:true,answered:{},wrong:[],vocabIndex:0,vocabFlipped:false,attempts:[],examAnswers:{},textbookDrafts:{},textbookChecks:{}});
  let state={...defaults(),...JPY5.read("reading",{})}, findIndex=0;
  const esc=v=>String(v).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
  const save=()=>JPY5.write("reading",state);
  const kanjiRun=/[\u3400-\u9fff々〆ヶ]/;
  function segmentedRuby(word,reading){
    const explicit=data.furiganaSegments?.[word];
    if(explicit)return explicit.map(([base,kana])=>kana===undefined?esc(base):`<ruby>${esc(base)}<rt>${esc(kana)}</rt></ruby>`).join("");
    if(!kanjiRun.test(word))return esc(word);
    const parts=word.match(/[\u3400-\u9fff々〆ヶ]+|[^\u3400-\u9fff々〆ヶ]+/g)||[word];
    if(parts.length===1)return `<ruby>${esc(word)}<rt>${esc(reading)}</rt></ruby>`;
    let remaining=reading;
    return parts.map((part,index)=>{
      if(!kanjiRun.test(part)){if(remaining.startsWith(part))remaining=remaining.slice(part.length);return esc(part)}
      const next=parts.slice(index+1).find(piece=>!kanjiRun.test(piece));
      const length=next?Math.max(0,remaining.indexOf(next)):remaining.length;
      const kana=remaining.slice(0,length);remaining=remaining.slice(length);
      return `<ruby>${esc(part)}<rt>${esc(kana)}</rt></ruby>`;
    }).join("");
  }
  function ruby(text){
    if(!state.furigana)return esc(text);
    const readings=new Map(Object.entries(data.furigana));
    const words=[...readings.keys()].sort((a,b)=>b.length-a.length);
    const pattern=new RegExp(words.map(word=>word.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"g");
    let out="",last=0;
    for(const match of String(text).matchAll(pattern)){
      out+=esc(String(text).slice(last,match.index));
      out+=segmentedRuby(match[0],readings.get(match[0]));
      last=match.index+match[0].length;
    }
    return out+esc(String(text).slice(last));
  }
  function shell(title,subtitle,body){return `<div class="reading-stage-head"><div><p class="kicker">第 15 課</p><h2>${title}</h2>${subtitle?`<p>${subtitle}</p>`:""}</div></div>${body}`}
  const questionText=q=>esc(q.q);
  const optionText=(q,option)=>esc(option);
  const lines=text=>ruby(text).replace(/\n/g,"<br>");
  function original(){
    return shell(ruby(data.title),"先掌握論述：螞蟻的 2：6：2 分工 → 組織觀察 → 商業／體育類比 → 配角的重要性。",`<article class="reading-paper" style="--reading-size:${[.98,1.1,1.24][state.font]}rem"><div class="reading-badge">第15課</div>${data.paragraphs.map(p=>`<p data-paragraph="${p.id}">${ruby(p.jp)}</p>`).join("")}<footer>（${ruby(data.author)}）</footer></article>`);
  }
  function translation(){
    return shell("繁體中文翻譯","每段中文下方附有完整日文原文。 點按日文句子，只播放該句原聲；再按可重播。",`<div class="translation-list" style="--reading-size:${[.98,1.1,1.24][state.font]}rem">${data.paragraphs.map(p=>`<article data-reading-paragraph="${p.id}"><span>0${p.id}</span><p>${esc(p.zh)}<span class="translation-original" lang="ja">${ruby(p.jp)}</span></p></article>`).join("")}</div>`);
  }
  function teacherNotes(){
    return shell("老師筆記 · 28 NOV", "條件與結果 → 2：6：2觀察 → 類比 → 作者推論。PDF投影片頁碼與課本29–32頁分開標示。", `<article class="reading-paper l15-teacher-paper" style="--reading-size:${[.98,1.1,1.24][state.font]}rem"><p><a href="${teacher.pdf}" download>下載老師原講義 PDF（40頁；須連線）</a></p>${teacher.blocks(teacher.overview,state.furigana)}${teacher.conditionMap(state.furigana)}${data.paragraphs.map(p=>`<section class="teacher-paragraph" data-teacher-paragraph="${p.id}"><h3>App原文第${p.id}段 · 講義第${p.id<=2?1:p.id-1}段</h3><p lang="ja">${ruby(p.jp)}</p>${teacher.paragraph(p.id,state.furigana)}</section>`).join("")}<section id="teacher-culture"><h3>作品與文化補充</h3>${teacher.blocks(teacher.culture,state.furigana)}</section><p><a href="chapter-15-reading.html?mode=questions#teacher-main-idea">去課本活動與老師主旨自我檢查</a> · <a href="chapter-15-vocabulary.html#vocab-list">詞彙老師補充</a> · <a href="chapter-15-notes.html">對應文法筆記</a></p></article>`);
  }
  function modelAnswer(item,label="參考回答例（非課本官方答案）"){
    return `<button class="secondary-button" type="button" data-model-toggle="${item.id}" aria-expanded="false">參考回答例を見る</button><div class="ch14-model-answer" data-model-answer="${item.id}" hidden><b>${label}</b><p>${lines(item.model)}</p></div>`;
  }
  function openTask(item,extra="",rows=6,label,taskLabel="課題"){
    return `<article class="ch14-textbook-task"><span>${taskLabel}</span><p>${ruby(item.prompt)}</p>${window.JPY5ExerciseHelp?.render(`reading-textbook:${item.id}`)||""}${extra}<label for="draft-${item.id}">自己的答案（不會自動評分）</label><textarea id="draft-${item.id}" rows="${rows}" data-textbook-draft="${item.id}">${esc(state.textbookDrafts[item.id]||"")}</textarea>${modelAnswer(item,label)}</article>`;
  }
  function sectionHeader(section){return `<header><span>${esc(section.label)}</span><h2>${section.number}. ${ruby(section.title)}</h2></header>`}
  function questionCards(){
    const sections=data.textbookActivities.sections,think=sections[0],confirm=sections[1],discuss=sections[2],challenge=sections[3];
    const thinkBody=think.items.map((item,index)=>openTask(item,`<div class="ch15-followups">${item.followups.map(text=>`<p>${ruby(text)}</p>`).join("")}</div>`,6,undefined,`${index+1}）`)).join("");
    const truth=`<section class="ch14-subsection"><h3>1. 本文の内容と合っていれば○、違っていれば×を書いてください。</h3><div class="ch14-truth-list">${confirm.truth.map((item,index)=>`<article data-truth-item="${item.id}"><span>${index+1}</span><p>${ruby(item.text)}</p>${window.JPY5ExerciseHelp?.render(`reading-textbook:${item.id}`)||""}<div><button type="button" data-truth="${item.id}" data-value="true" class="${state.textbookChecks[item.id]===true?'selected':''}" aria-label="${index+1} ○">○</button><button type="button" data-truth="${item.id}" data-value="false" class="${state.textbookChecks[item.id]===false?'selected':''}" aria-label="${index+1} ×">×</button></div></article>`).join("")}</div><button class="secondary-button" type="button" data-truth-reveal>答案を見る / 顯示答案</button><div class="ch14-official-answer" data-truth-official hidden><b>官方答案 / 課本解答</b><p>${confirm.truth.map((item,index)=>`${index+1} ${item.answer?'○':'×'}`).join("　")}</p>${teacher?.block(teacher.answers.truth,state.furigana)||""}</div></section>`;
    const completion=`<section class="ch14-subsection"><h3>2. 文を完成させてください。</h3><ol class="ch15-completion-list">${confirm.completion.map((item,index)=>`<li>${item.parts.map((part,partIndex)=>`${ruby(part)}${partIndex<item.answers.length?`<input class="ch15-inline-input" data-textbook-draft="${item.id}-${partIndex}" value="${esc(state.textbookDrafts[`${item.id}-${partIndex}`]||"")}" aria-label="${index+1} の空欄 ${partIndex+1}">`:""}`).join("")}${window.JPY5ExerciseHelp?.render(`reading-textbook:${item.id}`)||""}</li>`).join("")}</ol><p class="ch15-no-grade">自由作答欄不會自動評分。</p><button class="secondary-button" type="button" data-confirm-reveal>答案を見る / 顯示答案</button><div class="ch14-official-answer" data-confirm-answer hidden><b>官方答案 / 課本解答</b>${confirm.completion.map((item,index)=>`<p>${index+1} ${item.answers.map(answer=>ruby(answer)).join(" ／ ")}</p>`).join("")}${teacher?.block(teacher.answers.completion,state.furigana)||""}</div></section>`;
    const comparison=`<section class="ch14-subsection"><h3>3. 表を完成させてください。</h3><div class="ch15-table-wrap"><table class="ch15-story-table"><thead><tr><th>アリ</th><th>よく働くアリ</th><th>働いているふりをしているアリ</th></tr></thead><tbody>${confirm.table.rows.map(row=>`<tr><th>${ruby(row.work)}</th><td>${row.workers==="①"?`<input data-textbook-draft="${row.id}" value="${esc(state.textbookDrafts[row.id]||"")}" aria-label="①">`:ruby(row.workers)}</td><td>${row.support==="②"?`<input data-textbook-draft="${row.id}" value="${esc(state.textbookDrafts[row.id]||"")}" aria-label="②">`:ruby(row.support)}</td></tr>`).join("")}</tbody></table></div>${window.JPY5ExerciseHelp?.render(`reading-textbook:comparison-table`)||""}<button class="secondary-button" type="button" data-table-reveal>答案を見る / 顯示答案</button><div class="ch14-official-answer" data-table-answer hidden><b>官方答案 / 課本解答</b><p>① ${ruby(confirm.table.rows[0].answer)}</p><p>② ${ruby(confirm.table.rows[1].answer)}</p>${teacher?.block(teacher.answers.table,state.furigana)||""}</div></section>`;
    const discussBody=discuss.items.map((item,index)=>openTask(item,`<p class="ch15-open-note">${ruby(discuss.note)}</p>${item.id==="discuss-2"?`<p class="l15-teacher-followup" lang="ja">老師追加：${ruby(teacher.followup)}</p>${teacher.source({pages:[38]})}${teacher.block(teacher.answers.discussion,state.furigana)}`:""}`,7,undefined,`${index+1}）`)).join("");
    const writing=challenge.writing, research=challenge.research;
    const challengeBody=`<article class="ch14-textbook-task"><span>5-1 作文</span><p>${ruby(writing.prompt)}</p>${window.JPY5ExerciseHelp?.render(`reading-textbook:${writing.id}`)||""}${teacher?.block(teacher.answers.writing,state.furigana)||""}<div class="ch14-writing-guide"><b>文章の流れ</b>${writing.guide.map(step=>`<span>${ruby(step)}</span>`).join("")}</div><label for="draft-${writing.id}">自己的文章（不會自動評分）</label><textarea id="draft-${writing.id}" rows="14" data-textbook-draft="${writing.id}" data-char-source="${writing.id}">${esc(state.textbookDrafts[writing.id]||"")}</textarea><small class="ch14-character-count">目前 <span data-char-count="${writing.id}">${[...(state.textbookDrafts[writing.id]||"")].length}</span> 字 · 目標 400字程度</small>${modelAnswer(writing)}</article>${openTask(research,`${teacher?.block(teacher.answers.research,state.furigana)||""}<p><a href="chapter-15-reading.html?mode=teacher#teacher-culture">作品與文化補充</a></p><div class="ch14-writing-guide"><b>參考資料建議欄位</b>${research.fields.map(field=>`<span>${ruby(field)}</span>`).join("")}</div>`,10,"參考資料例（非課本官方答案）","5-2 調査")}`;
    return shell("課本「読む・書く」原題","依課本順序完成 1・3・4・5；自由作答不會自動評分，官方答案及參考回答例預設隱藏。",`<div class="ch14-textbook-sections"><section class="ch14-textbook-section">${sectionHeader(think)}<div class="ch14-section-body">${thinkBody}</div></section><section class="ch14-textbook-section">${sectionHeader(confirm)}<div class="ch14-section-body">${truth}${completion}${comparison}${teacher?.exercise(state.furigana)||""}</div></section><section class="ch14-textbook-section">${sectionHeader(discuss)}<div class="ch14-section-body">${discussBody}</div></section><section class="ch14-textbook-section">${sectionHeader(challenge)}<div class="ch14-section-body">${challengeBody}</div></section></div>`);
  }
  function findAnswers(){
    const task=data.find[findIndex%data.find.length];
    return shell("原文找答案",`問題 ${findIndex+1}/${data.find.length} · 點選包含答案的段落。`,`<article class="find-prompt"><h3>${esc(task.q)}</h3><p>${esc(task.hint)}</p>${window.JPY5ExerciseHelp?.render(`reading-find:${findIndex+1}`)||""}</article><div class="find-passages">${data.paragraphs.map(p=>`<button data-find="${p.id}"><span>段落 0${p.id}</span>${ruby(p.jp)}</button>`).join("")}</div><p class="find-feedback"></p><button class="primary-button find-next" hidden>下一題 →</button>`);
  }
  function vocab(){
    const [jp,zh]=data.vocab[state.vocabIndex%data.vocab.length];
    return shell("單字練習","點卡翻面；鍵盤可用 Space、←、→。",`<button class="reading-vocab-card ${state.vocabFlipped?'flipped':''}" id="reading-vocab-card"><span>${state.vocabIndex+1} / ${data.vocab.length}</span><strong>${ruby(jp)}</strong>${state.vocabFlipped?`<b class="reading-card-answer">${esc(zh)}</b><small>點擊或按 Space 返回題目</small>`:`<small>點擊查看中文意思</small>`}</button>${window.JPY5ExerciseHelp?.renderMemory({key:`reading-vocab:${state.vocabIndex}`,kind:"詞語",direction:"jp",prompt:jp})||""}<div class="card-actions"><button data-vocab-nav="prev">← 上一個</button><button data-vocab-star>${state.wrong.includes(`v${state.vocabIndex}`)?"★ 重溫中":"☆ 加入重溫"}</button><button data-vocab-nav="next">下一個 →</button></div><div class="vocab-overview">${data.vocab.map((v,i)=>`<button data-vocab-jump="${i}" class="${i===state.vocabIndex?'active':''}">${ruby(v[0])}</button>`).join("")}</div>`);
  }
  const readingExam = window.JPY5ReadingExam({
    state, questions: data.questions, save, render,
    prompt: questionText, option: optionText, thresholds: [data.questions.length, 5], shuffle: true
  });
  function exam() {
    return shell("模擬考試", `${data.questions.length} 題一次完成，草稿會自動保存。提交後可核對答案及分數。`, readingExam.content());
  }
  function mistakes(){
    const qs=data.questions.filter(q=>state.wrong.includes(q.id));
    const words=data.vocab.filter((_,i)=>state.wrong.includes(`v${i}`));
    return shell("錯題重溫","閱讀題答錯或標記的單字會集中在這裡。",`${!qs.length&&!words.length?'<div class="empty-state"><h2>暫時冇錯題</h2><p>完成閱讀問題或模擬考試後，錯題會自動出現在這裡。</p></div>':`<div class="mistake-list">${qs.map(q=>`<article><span>閱讀理解</span><h3>${questionText(q)}</h3><p>答案：${optionText(q,q.options[q.answer])}</p><p>${esc(q.why)}</p><button class="chip" data-clear-wrong="${q.id}">標記已掌握</button></article>`).join("")}${words.map(([jp,zh])=>`<article><span>單字</span><h3>${ruby(jp)}</h3><p>${esc(zh)}</p></article>`).join("")}</div>`}`);
  }
  const renderers={original,teacher:teacherNotes,translation,questions:questionCards,find:findAnswers,vocab,exam,mistakes};
  function setMode(mode){if(!Object.hasOwn(renderers,mode))return;state.mode=mode;state.vocabFlipped=false;findIndex=0;save();render()}
  function scoreQuestion(button){
    const q=data.questions.find(x=>x.id===button.dataset.q), chosen=Number(button.dataset.option), card=button.closest(".reading-question"), ok=chosen===q.answer;
    state.answered[q.id]=chosen;
    if(!ok&&!state.wrong.includes(q.id))state.wrong.push(q.id);
    if(ok)state.wrong=state.wrong.filter(x=>x!==q.id);
    save(); card.querySelectorAll("button").forEach((b,n)=>{b.disabled=true;if(n===q.answer)b.classList.add("correct")});
    if(!ok)button.classList.add("wrong");
    card.querySelector(".reading-feedback").textContent=(ok?"答對。":"未正確。")+q.why;
  }
  function bind(){
    stage.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>scoreQuestion(b));
    stage.querySelectorAll("[data-textbook-draft]").forEach(field=>field.addEventListener("input",()=>{state.textbookDrafts[field.dataset.textbookDraft]=field.value;const count=stage.querySelector(`[data-char-count="${field.dataset.charSource}"]`);if(count)count.textContent=[...field.value].length;save()}));
    stage.querySelectorAll("[data-truth]").forEach(button=>button.onclick=()=>{const value=button.dataset.value==="true";state.textbookChecks[button.dataset.truth]=value;button.closest("article").querySelectorAll("[data-truth]").forEach(choice=>choice.classList.toggle("selected",choice===button));save()});
    stage.querySelector("[data-truth-reveal]")?.addEventListener("click",event=>{const panel=stage.querySelector("[data-truth-official]");panel.hidden=!panel.hidden;event.currentTarget.textContent=panel.hidden?"答案を見る / 顯示答案":"答案を隠す / 隱藏答案"});
    stage.querySelector("[data-confirm-reveal]")?.addEventListener("click",event=>{const panel=stage.querySelector("[data-confirm-answer]");panel.hidden=!panel.hidden;event.currentTarget.textContent=panel.hidden?"答案を見る / 顯示答案":"答案を隠す / 隱藏答案"});
    stage.querySelector("[data-table-reveal]")?.addEventListener("click",event=>{const panel=stage.querySelector("[data-table-answer]");panel.hidden=!panel.hidden;event.currentTarget.textContent=panel.hidden?"答案を見る / 顯示答案":"答案を隠す / 隱藏答案"});
    stage.querySelectorAll("[data-model-toggle]").forEach(button=>button.onclick=()=>{const panel=stage.querySelector(`[data-model-answer="${button.dataset.modelToggle}"]`);panel.hidden=!panel.hidden;button.setAttribute("aria-expanded",String(!panel.hidden));button.textContent=panel.hidden?"參考回答例を見る":"參考回答例を隠す"});
    stage.querySelectorAll("[data-find]").forEach(b=>b.onclick=()=>{const task=data.find[findIndex%data.find.length],ok=Number(b.dataset.find)===task.answer;stage.querySelectorAll("[data-find]").forEach(x=>x.disabled=true);b.classList.add(ok?"correct":"wrong");stage.querySelector(`[data-find="${task.answer}"]`).classList.add("correct");stage.querySelector(".find-feedback").textContent=ok?"搵啱了，呢段包含完整答案。":"答案在綠色段落；再對照問題讀一次。";stage.querySelector(".find-next").hidden=false;});
    stage.querySelector(".find-next")?.addEventListener("click",()=>{findIndex=(findIndex+1)%data.find.length;render()});
    stage.querySelector("#reading-vocab-card")?.addEventListener("click",()=>{state.vocabFlipped=!state.vocabFlipped;save();render()});
    stage.querySelectorAll("[data-vocab-nav]").forEach(b=>b.onclick=()=>{state.vocabIndex=(state.vocabIndex+(b.dataset.vocabNav==="next"?1:data.vocab.length-1))%data.vocab.length;state.vocabFlipped=false;save();render()});
    JPY5.bindSwipe(stage.querySelector("#reading-vocab-card"),{next:()=>stage.querySelector('[data-vocab-nav="next"]')?.click(),previous:()=>stage.querySelector('[data-vocab-nav="prev"]')?.click()});
    stage.querySelectorAll("[data-vocab-jump]").forEach(b=>b.onclick=()=>{state.vocabIndex=Number(b.dataset.vocabJump);state.vocabFlipped=false;save();render()});
    stage.querySelector("[data-vocab-star]")?.addEventListener("click",()=>{const id=`v${state.vocabIndex}`;state.wrong=state.wrong.includes(id)?state.wrong.filter(x=>x!==id):[...state.wrong,id];save();render()});
    readingExam.bind(stage);
    stage.querySelectorAll("[data-clear-wrong]").forEach(b=>b.onclick=()=>{state.wrong=state.wrong.filter(x=>x!==b.dataset.clearWrong);save();render()});
  }
  function render(){document.querySelectorAll("[data-reading-mode]").forEach(b=>b.classList.toggle("active",b.dataset.readingMode===state.mode));stage.innerHTML=(renderers[state.mode]||original)();bind()}
  document.querySelectorAll("[data-reading-mode]").forEach(b=>b.onclick=()=>setMode(b.dataset.readingMode));
  document.querySelector("#font-down").onclick=()=>{state.font=Math.max(0,state.font-1);save();render()};
  document.querySelector("#font-up").onclick=()=>{state.font=Math.min(2,state.font+1);save();render()};
  document.querySelector("#furigana-toggle").onclick=e=>{state.furigana=!state.furigana;e.currentTarget.textContent=`假名 ${state.furigana?'ON':'OFF'}`;save();render()};
  document.querySelector("#furigana-toggle").textContent=`假名 ${state.furigana?'ON':'OFF'}`;
  document.addEventListener("keydown",e=>{if(e.target.closest("input,textarea,select,button,summary,a,.exercise-question-help"))return;if(state.mode==="vocab"&&e.code==="Space"){e.preventDefault();state.vocabFlipped=!state.vocabFlipped;save();render()}if(state.mode==="vocab"&&["ArrowLeft","ArrowRight"].includes(e.key)){state.vocabIndex=(state.vocabIndex+(e.key==="ArrowRight"?1:data.vocab.length-1))%data.vocab.length;state.vocabFlipped=false;save();render()}});
  const initialMode=new URLSearchParams(location.search).get("mode");
  if(Object.hasOwn(renderers,initialMode))state.mode=initialMode;
  render();
  const deepTargets=["teacher-main-idea","teacher-culture"];
  if(deepTargets.includes(location.hash.slice(1)))document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
