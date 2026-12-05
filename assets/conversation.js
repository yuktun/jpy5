document.addEventListener("DOMContentLoaded", () => {
  const data = window.JPY5_CONVERSATION;
  const teacher = window.JPY5_TEACHER;
  const stage = document.querySelector("#conversation-stage");
  const audio = document.querySelector("#lesson-audio");
  const segmentPlayer = JPY5SegmentPlayer.attach(audio);
  const fresh = () => ({mode:"dialogue", card:0, flipped:false, furigana:true, attempts:0, marks:{}, mistakes:{}, stars:{}, comprehensionAnswers:{}, comprehensionMistakes:{}, textbookDrafts:{}, shadowIndex:0, shadowing:false, shadowHide:false});
  let state = {...fresh(), ...JPY5.read("conversation", {})};
  let current = 0;
  let built = [];
  let orderPool = [];
  let detailScrollY = 0, detailReturnFocus = null;
  const lockDetailBackground = () => { detailScrollY = window.scrollY; document.body.classList.add("grammar-extra-open"); document.body.style.top = "-" + detailScrollY + "px"; };
  const unlockDetailBackground = () => { const root=document.documentElement, previous=root.style.scrollBehavior; root.style.scrollBehavior="auto"; document.body.classList.remove("grammar-extra-open"); document.body.style.top=""; window.scrollTo({left:0,top:detailScrollY,behavior:"auto"}); requestAnimationFrame(()=>{root.style.scrollBehavior=previous;}); };

  const item = id => data.items.find(x => x.id === Number(id));
  const esc = value => String(value).replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
  const kanjiRun=/[\u3400-\u9fff々〆ヶ]/;
  function segmentedRuby(word,reading){
    const explicit=data.furiganaSegments?.[word];
    if(explicit)return explicit.map(([base,kana])=>kana===undefined?esc(base):`<ruby>${esc(base)}<rt>${esc(kana)}</rt></ruby>`).join("");
    if(!kanjiRun.test(word))return esc(word);
    const parts=word.match(/[\u3400-\u9fff々〆ヶ]+|[^\u3400-\u9fff々〆ヶ]+/g)||[word];
    if(parts.length===1)return `<ruby>${esc(word)}<rt>${esc(reading)}</rt></ruby>`;
    let remaining=reading;
    return parts.map((part,index)=>{
      if(!kanjiRun.test(part)){if(remaining.startsWith(part))remaining=remaining.slice(part.length);return esc(part);}
      const next=parts.slice(index+1).find(piece=>!kanjiRun.test(piece));
      const length=next?Math.max(0,remaining.indexOf(next)):remaining.length;
      const kana=remaining.slice(0,length); remaining=remaining.slice(length);
      return `<ruby>${esc(part)}<rt>${esc(kana)}</rt></ruby>`;
    }).join("");
  }
  function ruby(text){
    if(!state.furigana)return esc(text);
    const readings=new Map(Object.entries(data.furigana||{}));
    const words=[...readings.keys()].sort((a,b)=>b.length-a.length);
    if(!words.length)return esc(text);
    const pattern=new RegExp(words.map(word=>word.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"g");
    let out="",last=0;
    for(const match of String(text).matchAll(pattern)){out+=esc(String(text).slice(last,match.index));out+=segmentedRuby(match[0],readings.get(match[0]));last=match.index+match[0].length;}
    return out+esc(String(text).slice(last));
  }
  function embeddedRuby(text){
    let out=esc(text);
    for(const phrase of (data.embeddedJapanese||[]).sort((a,b)=>b.length-a.length))out=out.split(esc(phrase)).join(ruby(phrase));
    return out;
  }
  const rubyIfJapanese=text=>/[ぁ-ゖァ-ヺ]/.test(String(text))?ruby(text):esc(text);
  const clean = value => value.replace(/[\s、。！？?「」『』,.，．]/g, "").trim();
  const save = () => { JPY5.write("conversation", state); updateSummary(); };
  function updateSummary() {
    document.querySelector("#mastered-count").textContent = Object.values(state.marks).filter(x => x === "correct").length;
    document.querySelector("#attempt-count").textContent = state.attempts || 0;
  }
  function record(id, correct) {
    state.attempts += 1;
    if (correct) { state.marks[id] = "correct"; delete state.mistakes[id]; }
    else { state.marks[id] = "wrong"; state.mistakes[id] = (state.mistakes[id] || 0) + 1; }
    save();
  }
  function play(id) {
    segmentPlayer.play(item(id));
  }
  function setMode(mode) {
    state.mode = mode; state.flipped = false; current = 0; built = []; orderPool = []; save();
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    render();
  }
  const listenButton = (id, label="重聽原句") => `<button class="listen-button" data-listen="${id}" type="button">▶ ${label}</button>`;
  const dialogueText = row => {
    const [,before,id,after] = row;
    return `${before || ""}${id ? item(id).jp : ""}${after || ""}`;
  };

  function showFocusDetail(id) {
    const x=item(id), dialog=document.querySelector("#focus-detail-dialog"); if(!x||!dialog)return;
    dialog.querySelector("#focus-detail-number").textContent=`底線句 0${x.id}`;
    dialog.querySelector("#focus-detail-title").innerHTML=ruby(x.jp);
    dialog.querySelector("#focus-detail-kana").textContent=x.kana;
    dialog.querySelector("#focus-detail-meaning").textContent=x.zh;
    dialog.querySelector("#focus-detail-use").textContent=x.use;
    dialog.querySelector("#focus-detail-point").textContent=x.point;
    dialog.querySelector("[data-dialog-listen]").dataset.dialogListen=x.id;
    detailReturnFocus=document.activeElement; lockDetailBackground();
    dialog.showModal();
  }

  function renderDialogue() {
    const shadowRow=data.dialogue[state.shadowIndex % data.dialogue.length];
    const shadowFocusId=shadowRow.find(value=>typeof value==="number");
    const shadowPanel=state.shadowing?`<article class="shadowing-panel"><div class="shadowing-head"><div><span>SHADOWING · ${state.shadowIndex+1}/${data.dialogue.length}</span><b>${ruby(shadowRow[0])}</b></div><button class="text-button" data-shadow-close type="button">關閉</button></div><p class="shadowing-line ${state.shadowHide?'is-hidden':''}" lang="ja">${state.shadowHide?'文字已隱藏':ruby(dialogueText(shadowRow))}</p><div class="shadowing-actions"><button type="button" data-shadow-nav="prev">← 上一句</button>${shadowFocusId?listenButton(shadowFocusId,"播放這句"):`<button class="listen-button" data-shadow-full type="button">▶ 播放完整音訊</button>`}<button type="button" data-shadow-hide>${state.shadowHide?'顯示文字':'隱藏文字'}</button><button type="button" data-shadow-nav="next">下一句 →</button></div>${shadowFocusId?'':'<small>這一句沒有獨立時間標記，可播放完整音訊配合練習。</small>'}</article>`:"";
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">完整會話</p><h2>${ruby(data.title)}</h2></div><div class="heading-actions"><button class="chip" data-shadow-start type="button">🎧 シャドーイング</button><button class="chip" id="toggle-focus" type="button">隱藏底線句</button></div></div>${shadowPanel}<div class="dialogue-list">${data.dialogue.map(row => {
      const [speaker,before,id,after] = row;
      const focus = id ? `<button class="focus-line" data-focus-line="${id}" data-answer-text="${esc(item(id).jp)}" type="button" aria-haspopup="dialog" aria-label="查看底線句解釋：${esc(item(id).jp)}">${ruby(item(id).jp)}</button>` : "";
      return `<article class="dialogue-row"><b>${ruby(speaker)}</b><p>${ruby(before)}${focus}${ruby(after || "")}</p>${id ? listenButton(id,"播放這句") : ""}${teacher ? teacher.conversation.filter(note=>dialogueText(row).includes(note.match)).map(note=>teacher.block(note,state.furigana)).join("") : ""}</article>`;
    }).join("")}</div>`;
    let hidden = false;
    stage.querySelector("#toggle-focus").onclick = e => {
      hidden = !hidden;
      stage.querySelectorAll(".focus-line").forEach(x => { x.innerHTML = hidden ? "＿＿＿＿＿＿＿＿" : ruby(x.dataset.answerText); x.disabled=hidden; });
      e.currentTarget.textContent = hidden ? "顯示底線句" : "隱藏底線句";
      e.currentTarget.classList.toggle("active", hidden);
    };
    stage.querySelector("[data-shadow-start]").onclick=()=>{state.shadowing=true;save();render();};
    stage.querySelector("[data-shadow-close]")?.addEventListener("click",()=>{state.shadowing=false;save();render();});
    stage.querySelectorAll("[data-shadow-nav]").forEach(button=>button.onclick=()=>{state.shadowIndex=(state.shadowIndex+(button.dataset.shadowNav==="next"?1:data.dialogue.length-1))%data.dialogue.length;save();render();});
    stage.querySelector("[data-shadow-hide]")?.addEventListener("click",()=>{state.shadowHide=!state.shadowHide;save();render();});
    stage.querySelector("[data-shadow-full]")?.addEventListener("click",()=>{segmentPlayer.full();});
  }
  function renderTranslation() {
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">全文中文翻譯</p><h2>${esc(data.title)}</h2></div><span>${data.translation.length} 句雙語對照</span></div><div class="dialogue-list translation-list">${data.translation.map(([speaker,text],index) => `<article class="dialogue-row"><b>${esc(speaker)}</b><p lang="zh-Hant">${esc(text)}<span class="translation-original" lang="ja">${ruby(dialogueText(data.dialogue[index]))}</span></p></article>`).join("")}</div>`;
  }
  function renderFocus() {
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">重點句子</p><h2>五句底線表現</h2></div><span>星號會加入重溫</span></div><div class="focus-grid">${data.items.map(x => `<article class="focus-card"><div class="focus-number">0${x.id}</div><button class="star-button ${state.stars[x.id]?'active':''}" data-star="${x.id}" aria-label="收藏句子">${state.stars[x.id]?'★':'☆'}</button><h3>${ruby(x.jp)}</h3><p class="focus-meaning">${esc(x.zh)}</p><p>${esc(x.use)}</p>${listenButton(x.id)}</article>`).join("")}</div>`;
  }
  function renderCards() {
    const x = data.items[state.card % data.items.length];
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">記憶卡</p><h2>底線句子卡</h2></div><span>${state.card + 1} / ${data.items.length}</span></div><button class="conversation-card ${state.flipped?'is-flipped':''}" id="conversation-card" type="button"><span class="card-face front"><small>中文意思／用途</small><strong>${esc(x.zh)}</strong><em>點擊或按 Space 翻面</em></span><span class="card-face back"><small>題目 · 中文意思／用途</small><strong class="card-retained-prompt">${esc(x.zh)}</strong><span class="card-answer-label">答案 · 日本語</span><strong>${ruby(x.jp)}</strong><em>${esc(x.use)}</em></span></button>${window.JPY5ExerciseHelp?.renderMemory({key:`listening-card:${x.id}`,kind:"聆聽句子",direction:"reverse",prompt:x.zh})||""}<div class="card-actions"><button data-card-nav="prev">←</button><button class="danger" data-mark="wrong">×</button><button class="success" data-mark="correct">✓</button><button data-star="${x.id}" class="${state.stars[x.id]?'is-starred':''}">${state.stars[x.id]?'★':'☆'}</button><button data-card-nav="next">→</button></div><div class="card-listen">${listenButton(x.id)}</div>`;
    stage.querySelector("#conversation-card").onclick = () => { state.flipped = !state.flipped; save(); render(); };
  }
  function renderChoice() {
    const x = data.items[current % data.items.length];
    const options = JPY5.shuffle([x.jp, ...x.distractors]);
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">選擇題</p><h2>聽懂話語功能</h2></div><span>${current + 1} / ${data.items.length}</span></div><article class="practice-panel">${listenButton(x.id,"先聽原句")}<p class="question-label">「${esc(x.zh)}」日文點講？</p>${window.JPY5ExerciseHelp?.render(`listening:${x.id}`,{task:"按題面中文及錄音用途，從全部日語選項中選最合適的一句。"})||""}<div class="conversation-options">${options.map(o => `<button type="button" data-answer="${esc(o)}">${ruby(o)}</button>`).join("")}</div><p class="answer-message" aria-live="polite"></p><button class="primary-button next-practice" type="button" hidden>下一題 →</button></article>`;
    stage.querySelectorAll("[data-answer]").forEach(b => b.onclick = () => {
      const ok = b.dataset.answer === x.jp; record(x.id, ok);
      stage.querySelectorAll("[data-answer]").forEach(o => { o.disabled = true; if (o.dataset.answer === x.jp) o.classList.add("correct"); });
      if (!ok) b.classList.add("wrong");
      stage.querySelector(".answer-message").innerHTML = ok ? `答對了。${esc(x.use)}` : `正確答案：${ruby(x.jp)}`;
      stage.querySelector(".next-practice").hidden = false;
    });
    stage.querySelector(".next-practice").onclick = () => { current = (current + 1) % data.items.length; render(); };
  }
  function renderComprehension() {
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">理解練習</p><h2>內容與表現理解</h2></div><span>既有 7 題＋課本原題</span></div><div class="reading-question-list">${data.comprehension.map((q,index) => {
      const selected=state.comprehensionAnswers[q.id], answered=selected!==undefined;
      return `<article class="reading-question" data-comprehension="${q.id}"><span>${q.kind} · ${String(index+1).padStart(2,"0")}</span><h3>${embeddedRuby(q.q)}</h3>${window.JPY5ExerciseHelp?.render(`listening-app:${q.id}`)||""}<div>${q.options.map((option,i)=>`<button data-comprehension-answer="${i}" ${answered?"disabled":""} class="${answered&&i===q.answer?"correct":answered&&i===selected&&i!==q.answer?"wrong":""}">${rubyIfJapanese(option)}</button>`).join("")}</div><p class="reading-feedback">${answered?`${selected===q.answer?"答對。":"未正確。"}${embeddedRuby(q.why)}`:""}</p></article>`;
    }).join("")}</div><section class="textbook-listen-section"><div class="section-divider"><p class="kicker">課本原題 · 2. 聞いてみよう</p><h2>聽完後寫下答案</h2><p>可先寫自己的答案；這部分不自動評分。</p></div><div class="textbook-answer-grid">${data.textbook.listenQuestions.map(q=>`<article class="textbook-answer-card"><span>${q.group} · ${q.number}</span><h3>${ruby(q.prompt)}</h3>${window.JPY5ExerciseHelp?.render(`listening-source:${q.id}`)||""}<label>自己的答案<textarea rows="3" data-draft="${q.id}" lang="ja" placeholder="ここに入力してください">${esc(state.textbookDrafts[q.id]||"")}</textarea></label><button class="secondary-button" type="button" data-reveal="${q.id}">答案を見る / 顯示答案</button><div class="reference-answer" data-answer-panel="${q.id}" hidden><b>官方答案 / 課本解答</b><p lang="ja">${ruby(q.answer)}</p><small>${esc(q.explanation)}</small>${q.sourceNote?`<small>${esc(q.sourceNote)}</small>`:""}</div></article>`).join("")}</div></section>`;
    stage.querySelectorAll("[data-comprehension-answer]").forEach(button => button.onclick = () => {
      const card=button.closest("[data-comprehension]"), q=data.comprehension.find(entry=>entry.id===card.dataset.comprehension), selected=Number(button.dataset.comprehensionAnswer), ok=selected===q.answer;
      state.comprehensionAnswers[q.id]=selected; state.attempts+=1;
      if(ok) delete state.comprehensionMistakes[q.id]; else state.comprehensionMistakes[q.id]=(state.comprehensionMistakes[q.id]||0)+1;
      save(); render();
    });
  }

  function activityTask(task) {
    return `<article class="textbook-task-card"><p class="textbook-prompt" lang="ja">${ruby(task.prompt).replace(/\n/g,"<br>")}</p>${window.JPY5ExerciseHelp?.render(`listening-activity:${task.id}`)||""}${teacher?.block(teacher.practice[task.id],state.furigana)||""}<label>你的準備／回答<textarea rows="5" data-draft="${task.id}" lang="ja" placeholder="ここに入力してください">${esc(state.textbookDrafts[task.id]||"")}</textarea></label><button class="secondary-button" type="button" data-reveal="${task.id}">參考回答例を見る</button><div class="reference-answer" data-answer-panel="${task.id}" hidden><b>${esc(task.modelLabel)}</b><p lang="ja">${ruby(task.model).replace(/\n/g,"<br>")}</p></div></article>`;
  }
  function renderActivities() {
    stage.innerHTML=`<div class="stage-heading"><div><p class="kicker">課本活動</p><h2>話して、考えて、練習しよう</h2></div><span>不自動評分 · 草稿自動保存</span></div><div class="textbook-activity-list">${data.textbook.activities.map(section=>`<section class="textbook-activity-card"><header><span>${esc(section.label)}</span><h2>${ruby(section.title)}</h2></header>${section.groups?section.groups.map(group=>`<div class="activity-group"><h3>${ruby(group.title)}</h3><p lang="ja">${ruby(group.instruction)}</p><div class="textbook-example"><b>課本例</b><p lang="ja">${ruby(group.example).replace(/\n/g,"<br>")}</p></div>${group.tasks.map(activityTask).join("")}</div>`).join(""):section.tasks.map(activityTask).join("")}</section>`).join("")}</div>`;
  }
  function renderOrder() {
    const x = data.items[current % data.items.length];
    if (!orderPool.length && !built.length) orderPool = JPY5.shuffle(x.chunks);
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">句子重組</p><h2>砌出完整底線句</h2></div><span>${current + 1} / ${data.items.length}</span></div><article class="practice-panel">${listenButton(x.id,"聽一次提示")}<p class="focus-meaning">${esc(x.zh)}</p>${window.JPY5ExerciseHelp?.render(`listening:${x.id}`,{task:"用下面全部詞塊按正確次序重組句子；先聽，再逐塊排列。"})||""}<div class="sentence-build">${built.length ? built.map((c,i) => `<button data-remove="${i}">${ruby(c)}</button>`).join("") : '<span>點下面詞塊組成句子</span>'}</div><div class="word-bank">${orderPool.map((c,i) => `<button data-chunk="${i}">${ruby(c)}</button>`).join("")}</div><div class="practice-actions"><button class="text-button" id="clear-build">重新開始</button><button class="primary-button" id="check-build">檢查答案</button></div><p class="answer-message"></p></article>`;
    stage.querySelectorAll("[data-chunk]").forEach(b => b.onclick = () => { built.push(orderPool.splice(Number(b.dataset.chunk),1)[0]); render(); });
    stage.querySelectorAll("[data-remove]").forEach(b => b.onclick = () => { orderPool.push(built.splice(Number(b.dataset.remove),1)[0]); render(); });
    stage.querySelector("#clear-build").onclick = () => { built=[]; orderPool=JPY5.shuffle(x.chunks); render(); };
    stage.querySelector("#check-build").onclick = () => {
      const ok = built.join("") === x.chunks.join(""); record(x.id,ok);
      stage.querySelector(".answer-message").textContent = ok ? "正確！已經排好完整句子。" : "次序未啱，再聽一次慢慢試。";
      if (ok) setTimeout(() => { built=[]; orderPool=[]; current=(current+1)%data.items.length; render(); }, 900);
    };
  }
  function renderCloze() {
    let revealed=false;
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">會話填寫</p><span class="source-status-line">課本 3. もう一度聞こう</span><h2>一口氣填回五句</h2></div><span>5 個底線位置</span></div><article class="practice-panel"><div class="cloze-intro"><button class="listen-button" id="play-full" type="button">▶ 由開頭播放全段</button><p>先聽完整會話，再在底線位置輸入句子。標點及空格不影響評分。</p></div><div class="dialogue-list cloze-list">${data.dialogue.map(row => {
      const [speaker,before,id,after] = row;
      const blank = id ? `<label class="cloze-blank"><span>底線 ${id}</span><input data-cloze="${id}" lang="ja" autocomplete="off" placeholder="輸入聽到的句子"></label>` : "";
      return `<article class="dialogue-row"><b>${ruby(speaker)}</b><p>${ruby(before)}${blank}${ruby(after || "")}</p>${id?window.JPY5ExerciseHelp?.render(`listening:${id}`,{task:"聽錄音，在這個編號位置寫缺漏部分；保留已印的句子及姓名。"})||"":""}</article>`;
    }).join("")}</div><div class="practice-actions"><button class="text-button" id="reveal-cloze">顯示答案</button><button class="primary-button" id="check-cloze">檢查五句</button></div><p class="answer-message"></p></article>`;
    stage.querySelector("#play-full").onclick = () => { segmentPlayer.full(); };
    stage.querySelector("#reveal-cloze").onclick = () => { revealed=true; data.items.forEach(x => { const input=stage.querySelector(`[data-cloze="${x.id}"]`); input.value=x.jp; input.insertAdjacentHTML("afterend",`<output class="cloze-ruby-answer" lang="ja">${ruby(x.jp)}</output>`); }); stage.querySelector("#check-cloze").disabled=true; stage.querySelector(".answer-message").textContent="顯示答案後，本輪只供參考，不計入掌握進度。"; };
    stage.querySelector("#check-cloze").onclick = () => {
      if(revealed)return;
      let score=0;
      data.items.forEach(x => { const input=stage.querySelector(`[data-cloze="${x.id}"]`); const ok=clean(input.value)===clean(x.jp); input.classList.toggle("correct",ok); input.classList.toggle("wrong",!ok); record(x.id,ok); if(ok)score++; });
      stage.querySelector(".answer-message").textContent = score===5 ? "五句全部正確！" : `答對 ${score}/5。紅色位置可以去「重點句子」再聽。`;
    };
  }
  function renderDictation() {
    const x = data.items[current % data.items.length];
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">精確默寫</p><h2>聽完寫出整句</h2></div><span>${current + 1} / ${data.items.length}</span></div><article class="practice-panel dictation-panel">${listenButton(x.id,"播放考題")}<p>${esc(x.zh)}</p>${window.JPY5ExerciseHelp?.render(`listening:${x.id}`,{task:"聽錄音後寫完整目標句，再按檢查；不要只寫中文意思。"})||""}<label>輸入日文句子<textarea id="dictation-answer" rows="4" lang="ja" autocomplete="off" placeholder="ここに入力してください"></textarea></label><div class="practice-actions"><button class="text-button" id="show-answer">顯示答案</button><button class="primary-button" id="check-dictation">檢查答案</button></div><p class="answer-message"></p></article>`;
    stage.querySelector("#show-answer").onclick = () => stage.querySelector(".answer-message").innerHTML = ruby(x.jp);
    stage.querySelector("#check-dictation").onclick = () => {
      const ok = clean(stage.querySelector("#dictation-answer").value) === clean(x.jp); record(x.id,ok);
      stage.querySelector(".answer-message").innerHTML = ok ? "完全正確！" : `未完全一致。正確句子：${ruby(x.jp)}`;
      if (ok) setTimeout(() => { current=(current+1)%data.items.length; render(); }, 1000);
    };
  }
  function renderMistakes() {
    const wrong = data.items.filter(x => state.mistakes[x.id]);
    const comprehensionWrong=data.comprehension.filter(q=>state.comprehensionMistakes[q.id]);
    const total=wrong.length+comprehensionWrong.length;
    stage.innerHTML = `<div class="stage-heading"><div><p class="kicker">錯題重溫</p><h2>針對容易錯的內容</h2></div><span>${total} 項待重溫</span></div>${total ? `<div class="mistake-list">${wrong.map(x => `<article><span>句子練習 · 錯過 ${state.mistakes[x.id]} 次</span><h3>${ruby(x.jp)}</h3><p>${esc(x.zh)}</p>${listenButton(x.id)}<button class="chip" data-mastered="${x.id}">標記已掌握</button></article>`).join("")}${comprehensionWrong.map(q=>`<article><span>${q.kind} · 錯過 ${state.comprehensionMistakes[q.id]} 次</span><h3>${embeddedRuby(q.q)}</h3><p>答案：${rubyIfJapanese(q.options[q.answer])}</p><p>${embeddedRuby(q.why)}</p><button class="chip" data-mastered-comprehension="${q.id}">標記已掌握</button></article>`).join("")}</div>` : `<div class="empty-state"><h2>暫時沒有錯題</h2><p>完成教材問題、選擇題、重組或默寫後，錯題會自動來到這裡。</p><button class="primary-button" data-go-choice>開始選擇題 →</button></div>`}`;
    stage.querySelector("[data-go-choice]")?.addEventListener("click",()=>setMode("choice"));
    stage.querySelectorAll("[data-mastered]").forEach(b => b.onclick = () => { delete state.mistakes[b.dataset.mastered]; state.marks[b.dataset.mastered]="correct"; save(); render(); });
    stage.querySelectorAll("[data-mastered-comprehension]").forEach(b => b.onclick = () => { delete state.comprehensionMistakes[b.dataset.masteredComprehension]; save(); render(); });
  }
  function render() {
    const renderers = {dialogue:renderDialogue,translation:renderTranslation,comprehension:renderComprehension,activities:renderActivities,focus:renderFocus,cards:renderCards,choice:renderChoice,order:renderOrder,cloze:renderCloze,dictation:renderDictation,mistakes:renderMistakes};
    (renderers[state.mode] || renderDialogue)();
    if (state.mode === "comprehension") JPY5ListeningPartTwo.prepare(stage);
    stage.querySelectorAll("[data-focus-line]").forEach(b => b.onclick = () => showFocusDetail(b.dataset.focusLine));
    stage.querySelectorAll("[data-listen]").forEach(b => b.onclick = () => play(b.dataset.listen));
    stage.querySelectorAll("[data-star]").forEach(b => b.onclick = () => { const id=b.dataset.star; state.stars[id] = !state.stars[id]; save(); render(); });
    stage.querySelectorAll("[data-card-nav]").forEach(b => b.onclick = () => { state.card=(state.card+(b.dataset.cardNav==="next"?1:data.items.length-1))%data.items.length; state.flipped=false; save(); render(); });
    JPY5.bindSwipe(stage.querySelector("#conversation-card"),{next:()=>stage.querySelector('[data-card-nav="next"]')?.click(),previous:()=>stage.querySelector('[data-card-nav="prev"]')?.click()});
    stage.querySelectorAll("[data-mark]").forEach(b => b.onclick = () => { record(data.items[state.card].id,b.dataset.mark==="correct"); state.card=(state.card+1)%data.items.length; state.flipped=false; save(); render(); });
    stage.querySelectorAll("[data-draft]").forEach(field=>field.addEventListener("input",()=>{state.textbookDrafts[field.dataset.draft]=field.value;save();}));
    stage.querySelectorAll("[data-reveal]").forEach(button=>button.onclick=()=>{const panel=stage.querySelector(`[data-answer-panel="${button.dataset.reveal}"]`);const isAnswer=Boolean(button.closest(".textbook-answer-card"));const willShow=panel.hidden;panel.hidden=!willShow;button.textContent=willShow?(isAnswer?"答案を隠す / 隱藏答案":"參考回答例を隠す / 隱藏"):(isAnswer?"答案を見る / 顯示答案":"參考回答例を見る");button.setAttribute("aria-expanded",String(willShow));});
  }

  document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  document.querySelector("#furigana-toggle").onclick=e=>{state.furigana=!state.furigana;e.currentTarget.textContent=`假名 ${state.furigana?'ON':'OFF'}`;save();render();};
  document.querySelector("#furigana-toggle").textContent=`假名 ${state.furigana?'ON':'OFF'}`;
  const detailDialog=document.querySelector("#focus-detail-dialog");
  const closeDetail = () => { if (detailDialog.open) detailDialog.close(); };
  detailDialog.querySelectorAll("[data-dialog-close]").forEach(button => { button.onclick = closeDetail; });
  detailDialog.addEventListener("close", () => { detailReturnFocus?.focus({preventScroll:true}); unlockDetailBackground(); detailReturnFocus=null; });
  detailDialog.querySelector("[data-dialog-listen]").onclick=e=>play(e.currentTarget.dataset.dialogListen);
  detailDialog.addEventListener("click",e=>{if(e.target===detailDialog)closeDetail();});
  detailDialog.addEventListener("cancel",e=>{e.preventDefault();closeDetail();});
  document.querySelector("#reset-conversation").onclick = () => { if (confirm("清除本頁所有會話練習進度？")) { state=fresh(); save(); setMode("dialogue"); } };
  document.addEventListener("keydown", e => {
    if (e.target.closest("input,textarea,select,button,summary,a,.exercise-question-help")) return;
    if (state.mode === "cards" && e.code === "Space") { e.preventDefault(); state.flipped=!state.flipped; save(); render(); }
    if (state.mode === "cards" && ["ArrowLeft","ArrowRight"].includes(e.key)) { state.card=(state.card+(e.key==="ArrowRight"?1:data.items.length-1))%data.items.length; state.flipped=false; save(); render(); }
  });
  document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("active",b.dataset.mode===state.mode));
  const teacherMode=new URLSearchParams(location.search).get("mode");
  if(["dialogue","activities"].includes(teacherMode))state.mode=teacherMode;
  updateSummary(); render();
  if(teacherMode)document.querySelectorAll("[data-mode]").forEach(button=>button.classList.toggle("active",button.dataset.mode===state.mode));
});
