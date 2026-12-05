// Independent question guidance. Opening this native disclosure never writes progress.
window.JPY5ExerciseHelp = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pages = list => [...new Set((list || []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  function sourceMarkup(source = {}) {
    const pdf = pages(source.pdfPages), printed = pages(source.printedPages);
    const kind = source.kind || 'authored';
    let label = kind === 'authored' ? '應用程式自編練習（非課本原題）' : kind === 'teacher' ? (source.label || '老師工作紙') : '課本';
    if (printed.length) label = `${kind === 'authored' ? label + ' · 參考課本' : label}第${printed.join('、')}頁`;
    if (pdf.length) label += ` · ${kind === 'authored' && !printed.length ? '參考資料 ' : ''}PDF第${pdf.join('、')}頁`;
    if (source.label && kind === 'textbook') label += ` · ${source.label}`;
    const url = String(source.url || '');
    const safe = /^(?:https?:\/\/|(?:\.\/)?assets\/)/i.test(url) && !/[\u0000-\u0020]/u.test(url);
    const text = safe ? `<a href="${esc(url.split('#')[0])}${pdf.length ? '#page=' + pdf[0] : ''}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label);
    return `<span class="exercise-source-page">${text}</span>`;
  }
  function markup(key, entry) {
    if (!entry || !entry.meaning || !entry.task) return '';
    const body = [['題目意思', entry.meaning], ['要做甚麼', entry.task], ['思考方向', entry.direction]].filter(([,value]) => value).map(([label,value]) => `<p><strong>${label}：</strong>${esc(value).replace(/\n/g,'<br>')}</p>`).join('');
    return `<div class="exercise-question-guidance" data-exercise-guidance="${esc(key)}">${sourceMarkup(entry.source)}<details class="exercise-question-help" data-question-help="${esc(key)}"><summary>中文解釋</summary><div lang="zh-Hant">${body}<small class="exercise-help-provenance">中文解說由應用程式編寫。</small></div></details></div>`;
  }
  function render(key, options = {}) {
    const entry = window.JPY5_EXERCISE_HELP?.entries?.[key];
    return markup(key, entry ? {...entry, ...options, source:options.source || entry.source} : null);
  }
  function renderMemory({key,kind='詞語',direction='jp',prompt='',source} = {}) {
    kind = ({reading:'詞語',listening:'聆聽句子',vocabulary:'詞彙表記','reading-vocabulary':'詞語'})[kind] || kind;
    const visible = String(prompt).replace(/<[^>]*>/g,'').replace(/\{([^{}|]+)\|[^{}]+\}/g,'$1');
    const jp = ['jp','normal','reading','listen'].includes(direction);
    return markup(key, {source:source || {kind:'authored'},meaning:`目前卡面是「${visible}」。這是${kind}回想練習；先看題面，再自行回想另一面的內容。`,task:kind === '詞彙表記' ? (direction === 'normal' ? '按目前假名寫出相應漢字或原來外語表記；先自行回想，再翻面核對。' : '按目前漢字或外語原寫，說出或寫出完整日語讀音，再翻面核對。') : jp ? '根據目前日文，回想中文意思及在本課的用途，再翻面核對。' : '根據目前中文題面，試着說出符合意思的日文，再翻面核對。',direction:'解釋掣只說明任務。翻面、收藏及答對／答錯各有獨立控制；回想後再自行標記。'});
  }
  function mountAfter(element, html) {
    if (!element) return;
    const next = element.nextElementSibling;
    if (next?.matches('[data-mounted-question-help]')) next.remove();
    if (!html) return;
    const host = document.createElement('div'); host.dataset.mountedQuestionHelp = ''; host.innerHTML = html;
    element.insertAdjacentElement('afterend', host);
  }
  function renderInline(key, prompt) {
    const meanings = {
      '先月入社したばかりです 表示？':'判斷這句談「上個月入職」時，所表達的時間與說話者對這段時間的觀感。',
      '死ぬほど忙しい？':'判斷這句怎樣描述忙碌程度，以及是否把「死」作字面敘述。',
      'つまり、今日は休みです 是否正確？':'判斷「換句話說，今天休息」這句，能否由所給前文合理歸納出來。',
      '医者に行くほどのけがではない 是？':'判斷這句如何比較傷勢與看醫生的程度；不要只翻譯單一詞。',
      '田中さんという人 的 ～という 是？':'題目引用含人名的短語，問其中「という」在這個結構中的功能。',
      '今、調べているところです 是？':'題句把「現在、調查」連起來，問當時所處階段；要分清進行、完成與險些發生。',
      'あまり疲れていません 的意思？':'題句談疲倦狀態；留意「あまり」及句尾否定如何配合，選與原意相符的解讀。',
      '問題を見逃すところでした 的實際結果？':'題句談有否漏看問題，問實際結果；分清所擔心的結果與最後事實。',
      '彼に限って…するはずがない 表示？':'題句以特定人物為話題，否定某行為會成立；要判斷說話者持有的態度。'
    };
    const negative = /不能|不自然|不正確|不適合|錯誤|不可以|不恰當/.test(prompt);
    const task = negative ? '按題目要求找出不合適的一項，逐句核對形式、文意及情境，再提交。' : /接續|形式|接 |接～|接 ～/.test(prompt) ? '比較詞形與接續位置，選出能按題目要求連接的一項，再提交。' : /場合|正式|書面|語氣|確認|回應|謙虛|稱讚/.test(prompt) ? '分清人物關係、交談目的及正式程度，再比較選項，選符合指定場合的一項。' : '依題面指定的意思或情境，比較全部選項後選一項，再按提交核對。';
    return markup(key,{source:{kind:'authored'},meaning:meanings[prompt] || `這題問「${prompt}」；要核對目前附加資訊中的用法。`,task,direction:'保留題目已給的內容與空格。先作自己的判斷，提交後才核對原有答案及詳解。'});
  }
  // These static worksheet lists have a fixed group/item order in the existing
  // adverb renderer. This explicit mount does not inspect or guess prompt text.
  function mountAdverbs() {
    document.querySelectorAll('#teacher-adverbs .teacher-practice').forEach((group, i) => {
      group.querySelectorAll(':scope > ol.teacher-question-list > li').forEach((item, j) => {
        if (item.querySelector(':scope > .exercise-question-guidance')) return;
        item.insertAdjacentHTML('beforeend',render(`adverb:${i+1}:${j+1}`));
      });
    });
  }
  if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded',mountAdverbs,{once:true});
  else queueMicrotask(mountAdverbs);
  return {render, renderEntry:markup, renderInline, renderMemory, sourceMarkup, mountAfter};
})();
