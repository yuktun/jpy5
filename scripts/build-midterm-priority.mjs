// Rebuild the mid-term original practice bank from the checked-in public sources.
// Only DOMParser is used from Chromium: no page scripts, network or credentials.
import { readFile, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright';
import { lessons as adverbs } from './adverb-notes-data.mjs';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const chapters = [13, 14, 15, 16];
const groups = [];
const conversionRefs = [];
const join = values => values.flat().filter(Boolean).join('\n\n');
const chapterAsset = (ch, name) => 'assets/' + (ch === 13 ? '' : 'ch' + ch + '-') + name;

function add(chapter, section, id, title, context, source, items, extra = {}) {
  const group = {id: 'p-' + chapter + '-' + section + '-' + id, chapter, section,
    variant: false, title, context, source, items, ...extra};
  groups.push(group);
  return group;
}

function item(prompt, answer, originalId, explanation = '', accept, choices) {
  return {prompt, answer, originalId, explanation, ...(accept ? {accept} : {}),
    ...(choices?.length ? {choices} : {})};
}

function fixed(prompt, answer, id, explanation, alternatives = [answer], choices) {
  return item(prompt, answer, id, explanation, alternatives, choices);
}

// Split labelled blanks into independently scored fields. Keep every blank in
// the original prompt and identify the one being answered.
const circled = '①②③④⑤⑥⑦⑧⑨⑩';
const numbered = value => value.match(/^([①-⑩]|[a-zA-Z]\s*[）).：:]|\d+[）).])\s*(.*)$/s);
const unlabel = value => numbered(value)?.[2] ?? value;
function splitFields(prompt, id, explanation, fields, answers, alternateAnswers = {}) {
  return fields.map((label, index) => {
    const answer = answers[index];
    return fixed(prompt + '\n\n作答欄：' + label, answer, id, explanation,
      alternateAnswers[index] || [answer]);
  });
}

function embeddedChoices(prompt) {
  // Only accept the explicitly separated parenthesised pair, not dialogue setup.
  return [...prompt.matchAll(/[（(]([^（）()]*[・][^（）()]*)[）)]/g)]
    .map(match => match[1].split('・').map(s => s.trim()));
}

function optionAnswer(options, labels, answer) {
  if (options.includes(answer)) return answer;
  const index = labels.indexOf(answer);
  if (index !== -1) return options[index];
  const labelled = numbered(answer);
  if (labelled) {
    const label = labelled[1].replace(/[）).：:]/g, '');
    const i = labels.indexOf(label);
    if (i !== -1) return options[i];
    if (options.includes(labelled[2])) return labelled[2];
  }
  throw new Error('Cannot match choice answer: ' + answer + ' to ' + options.join(' / '));
}

function addWordQuestion(group, start, target, answer) {
  const kanji = /\p{Script=Han}/u.test(target);
  conversionRefs.push({
    front: target, back: answer,
    word: kanji ? target : answer, reading: kanji ? answer : target,
    chapter: group.chapter, groupId: group.id, itemIndex: start
  });
}

async function quiz(ch) {
  let captured;
  const host = {dataset: {}};
  runInNewContext(await read('assets/ch' + ch + '-quiz' + (ch - 12) + '.js'), {
    document: {getElementById: () => host},
    window: {JPY5TeacherQuiz: (_host, data) => {captured = data;}}
  });
  const source = 'chapter-' + ch + '-review.html#lesson' + ch + '-quiz' + (ch - 12);
  const data = captured;
  const convert = prompt => prompt.replace(/<u>(.*?)<\/u>/g, '【$1】').replace(/<br\s*\/?\s*>/gi, '\n');
  const title = 'Quiz ' + (ch === 13 ? '①' : '②');
  for (const section of data.sections) {
    const context = join([section.title, section.instruction,
      section.bank?.length ? '詞庫：' + section.bank.join('　／　') : '',
      section.context, section.passages]);
    const heading = title + ' · ' + section.id + '（原紙第' + section.pages + '頁）';
    const shared = Boolean(section.bank || section.context || section.passages || section.id === 'I');
    let group;
    for (const [index, q] of section.items.entries()) {
      const id = section.id + '-' + (index + 1);
      const prompt = convert(q.prompt);
      const explanation = join([q.explanation, q.lessonContext?.note, q.note,
        q.reading ? '讀音：' + q.reading : '', q.provenance, section.note]);
      let parts;
      if (section.id === 'I' || q.open) parts = [item(prompt, q.answer, id, explanation)];
      else if (q.options) {
        const labels = q.optionLabels || q.options.map((_, i) => String.fromCharCode(97 + i));
        const answer = optionAnswer(q.options, labels, q.answer);
        parts = [fixed(prompt, answer, id, explanation, [answer], [...q.options])];
      } else if (ch === 13 && section.id === 'II' && q.fields) {
        parts = splitFields(prompt, id, explanation, ['a', 'b'], q.answer.split('　').map(unlabel));
      } else if (ch === 13 && section.id === 'VII' && q.fields) {
        parts = splitFields(prompt, id, explanation, ['母', '子'], ['もう', 'とっくに']);
        parts.forEach((part, i) => {part.choices = embeddedChoices(prompt)[i];});
      } else if (section.id === 'III' && q.answer.includes('／')) {
        const answers = q.answer.split('／');
        const variants = ch === 13 && index === 0 ? {0: ['を', 'が']} :
          ch === 13 && index === 1 ? {0: ['が', 'を']} : {};
        parts = splitFields(prompt, id, explanation, ['助詞', '動詞形式'], answers, variants);
      } else {
        // Quiz ① IX prefixes each proverb with its question label. In the
        // reading-order question, the leading circled number is an answer.
        const answer = ch === 13 && section.id === 'IX' ? q.answer.replace(/^[①-⑩]\s*/, '') : q.answer;
        const accepted = answer === 'たしかに（確かに）' ? ['たしかに', '確かに'] : [answer];
        if (ch === 13 && section.id === 'VIII' && index === 0) accepted.push('②③①⑤④', '23154');
        parts = [fixed(prompt, answer, id, explanation, accepted)];
      }

      if (!shared || !group) group = add(ch, 'quiz', shared ? section.id : id, heading,
        context, source, [], section.id === 'I' ? {dictation: true} : {});
      const start = group.items.length;
      group.items.push(...parts);
      if (section.id === 'II') {
        const targets = [...q.prompt.matchAll(/<u>(.*?)<\/u>/g)].map(m => m[1]);
        if (targets.length !== parts.length) throw new Error('Section II answer/underline count mismatch: ' + ch + '-' + id);
        targets.forEach((target, i) => addWordQuestion(group, start + i, target, parts[i].answer));
      }
    }
  }
}

// Turn the HTML worksheet into a structured representation through the
// browser's HTML parser. Retain underlines and visible blank positions in text.
function extractWorksheet(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const shell = doc.querySelector('#teacher-exercise');
  const plain = node => {
    const clone = node.cloneNode(true);
    clone.querySelectorAll('.exercise-source-page,.exercise-question-help,.teacher-answer,.teacher-answer-toggle,.teacher-word-help-hint,.suggested-note,.teacher-source-note,[data-exercise-help],rp').forEach(n => n.remove());
    clone.querySelectorAll('rt').forEach(n => n.replaceWith('（' + n.textContent + '）'));
    clone.querySelectorAll('u').forEach(n => n.replaceWith('【' + n.textContent + '】'));
    clone.querySelectorAll('.teacher-fixed-space').forEach(n => n.replaceWith('＿＿＿＿'));
    clone.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
    clone.querySelectorAll('.worksheet-dialogue > span').forEach(n => n.after('\n'));
    if (clone.matches('.worksheet-dialogue')) {
      for (const n of clone.children) if (!n.nextSibling?.textContent.startsWith('\n')) n.after('\n');
    }
    clone.querySelectorAll('p,li,div.teacher-dialogue,div.worksheet-dialogue').forEach(n => n.after('\n'));
    return clone.textContent.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  };
  const explain = q => [...q.querySelectorAll('.exercise-question-help p')].map(n => n.textContent.trim()).join('\n');
  const reading = a => {
    const list = [...a.querySelectorAll(':scope > ol > li')];
    const pairs = [...a.querySelectorAll('.answer-pair-grid > span')];
    return {answers: (pairs.length ? pairs : list).map(plain), text: plain(a),
      open: !!a.querySelector('.suggested-note'),
      note: [...a.querySelectorAll('.teacher-source-note,.suggested-note')].map(n => n.textContent.trim()).join('\n')};
  };
  const choices = list => [...list.children].filter(n => n.tagName === 'LI').map(plain);
  return [...shell.querySelectorAll('.worksheet-part')].flatMap(article => {
    const sections = [];
    let section;
    for (const node of article.children) {
      if (node.tagName === 'H4') {
        section = {heading: plain(node), context: [], qs: [], bank: [], pages: '', commonExplanation: ''};
        sections.push(section);
        continue;
      }
      if (!section) continue;
      if (node.matches('.exercise-source-page')) {
        section.pages ||= node.textContent.trim();
      } else if (node.matches('.teacher-word-bank')) {
        section.bank = [...node.querySelectorAll('button')].map(n => plain(n));
      } else if (node.matches('.teacher-question-list')) {
        const questions = [...node.children].filter(n => n.dataset.exerciseQuestion);
        if (!questions.length) {
          section.options = choices(node);
          section.optionType = node.getAttribute('type');
          continue;
        }
        for (const q of questions) {
          const options = q.querySelector(':scope > ol,:scope > ul');
          const copy = q.cloneNode(true);
          copy.querySelector(':scope > ol,:scope > ul')?.remove();
          section.qs.push({id: q.dataset.exerciseQuestion, prompt: plain(copy),
            options: options ? choices(options) : [], optionType: options?.getAttribute('type'),
            pages: q.dataset.questionPages, explanation: explain(q),
            inlineAnswer: q.querySelector('.teacher-answer') ? reading(q.querySelector('.teacher-answer')) : null});
        }
      } else if (node.matches('.teacher-answer')) {
        section.answer = reading(node);
      } else if (node.matches('.exercise-question-help')) {
        section.commonExplanation = [...node.querySelectorAll('p')].map(n => n.textContent.trim()).join('\n');
        section.id = node.dataset.questionHelp;
      } else if (node.matches('.teacher-source-note,.teacher-answer-toggle,.teacher-word-help-hint,[data-exercise-help]')) {
        continue;
      } else if (node.matches('.worksheet-dialogue')) {
        section.dialogue = plain(node);
      } else section.context.push(plain(node));
    }
    return sections;
  });
}

function answerReading(text) {
  const match = text.match(/^(.+?)（([\p{Script=Hiragana}\p{Script=Katakana}ー]+)）$/u);
  return match ? {word: match[1], reading: match[2]} : {word: text};
}

function keyWithExplanation(text) {
  const match = numbered(text);
  return match ? [match[1].replace(/[）).：:]/g, ''), match[2]] : [text, ''];
}

async function teacher(ch, page) {
  const sections = await page.evaluate(extractWorksheet, await read('chapter-' + ch + '-review.html'));
  const source = 'chapter-' + ch + '-review.html#teacher-exercise';
  for (const [number, s] of sections.entries()) {
    const id = s.qs[0]?.id.replace(/-\d+$/, '') || s.id || String(number + 1);
    const title = '老師練習 · ' + (id.includes('-r-') ? '閱讀' : id.includes('-s-') ? '會話' : id.includes('-g-') ? '文法' : '') +
      ' ' + s.heading + '（' + s.pages + '）';
    const labels = s.optionType === 'A' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : s.optionType === 'a' ? 'abcdefghijklmnopqrstuvwxyz' : '123456789';
    const optionText = s.options?.map((option, i) => labels[i] + '. ' + option).join('\n');
    const bank = s.bank.length ? s.bank : (ch === 16 && id === 'l16-r-ii' ? ['及ぶ','身に覚えのない','ないし','とりあえず','おわび','講ずる'] : []);
    let sharedDialogue = s.dialogue;
    if (ch === 13 && id === 'l13-s-iii-1') {
      let blank = 0;
      sharedDialogue = sharedDialogue.replace(/＿＿＿＿/g, () => circled[blank++] + '＿＿＿＿');
    }
    const context = join([...s.context, bank.length ? '詞庫：' + bank.join('　／　') : '', optionText, sharedDialogue]);
    const shared = Boolean(bank.length || s.dialogue || s.options || (ch === 14 && id === 'l14-s-iii') || (ch === 13 && id === 'l13-s-ii'));
    const qs = s.qs.length ? s.qs : [{id, prompt: s.dialogue ? '按編號完成上方會話。' :
      s.options ? '從上方選項中選出答案。' : '按上方要求作答。', explanation: s.commonExplanation}];
    let group;
    for (const [index, q] of qs.entries()) {
      const a = q.inlineAnswer || s.answer;
      if (!a) throw new Error('Missing answer: ' + q.id);
      const explanation = join([q.explanation, a.note, s.commonExplanation === q.explanation ? '' : s.commonExplanation]);
      const originalId = q.id;
      const prompt = q.prompt;
      let answer = q.inlineAnswer ? a.text : a.answers[index] || a.text;
      let choicesForQuestion = q.options || [];
      let parts;
      if (ch === 13 && id === 'l13-r-i') {
        const keys = a.answers.filter(v => v.startsWith(String(index + 1)));
        const answers = keys.map(v => v.replace(/^\d+[a-z]\s+/, ''));
        parts = splitFields(prompt, originalId, explanation, keys.map(v => v.match(/^\d+([a-z])/)[1]), answers);
        if (index === 4) parts[0].accept.push('名字');
      } else if (!s.qs.length && s.dialogue && !a.open) {
        const answers = a.answers.map(unlabel);
        parts = splitFields(prompt, originalId, explanation, answers.map((_, i) => circled[i]), answers);
      } else if (!s.qs.length && s.dialogue && a.open) {
        parts = [item(prompt, a.answers.join('\n'), originalId, explanation)];
      } else if (a.open) {
        // Numbered reading blanks in Lesson 15 are direct factual extraction for
        // the first five entries; the last two permit paraphrases.
        if (originalId === 'l15-r-iv-1') {
          parts = a.answers.map((value, i) => i < 5
            ? fixed(prompt + '\n作答欄：' + circled[i], unlabel(value), originalId, explanation)
            : item(prompt + '\n作答欄：' + circled[i], unlabel(value), originalId, explanation));
        } else {
          if (ch === 14 && id === 'l14-s-iii') answer = a.answers[index] || a.text;
          parts = [item(prompt, answer, originalId, explanation)];
        }
      } else if (ch === 16 && ['l16-s-ii-1', 'l16-g-i-1'].includes(originalId)) {
        const answers = answer.split('／').map(unlabel);
        if (originalId === 'l16-s-ii-1') {
          parts = answers.flatMap((value, i) => {
            const parsed = answerReading(value);
            return splitFields(prompt, originalId, explanation, [circled[i] + ' 詞語', circled[i] + ' 讀音'], [parsed.word, parsed.reading]);
          });
        } else parts = splitFields(prompt, originalId, explanation, ['①', '②'], answers);
      } else if (choicesForQuestion.length) {
        if (ch === 16 && ['l16-r-iii-4','l16-r-iii-5'].includes(originalId)) {
          const combinations = ['A、B','A、C','A、D','B、C','B、D','C、D'];
          const key = answer.match(/^[A-D]、[A-D]/)[0];
          parts = [fixed(prompt + '\n' + choicesForQuestion.map((v, i) => 'ABCD'[i] + '. ' + v).join('\n'),
            key, originalId, join([explanation, answer]), [key], combinations)];
        } else {
          const optLabels = choicesForQuestion.map((_, i) => q.optionType === 'a' ? 'abc'[i] : String(i + 1));
          const [key, why] = keyWithExplanation(answer);
          const correct = optionAnswer(choicesForQuestion, optLabels, key);
          parts = [fixed(prompt, correct, originalId, join([explanation, why]), [correct], choicesForQuestion)];
        }
      } else if (s.options) {
        const [key, why] = keyWithExplanation(answer);
        const correct = optionAnswer(s.options, s.options.map((_, i) => labels[i]), key);
        parts = [fixed(prompt, correct, originalId, join([explanation, why]), [correct], s.options)];
      } else {
        if (ch === 16 && id === 'l16-r-i') answer = unlabel(answer);
        if (originalId === 'l14-r-i-6') answer = answer.replace('（原紙已提供）', '');
        let acceptable = [answer];
        const alternatives = {
          'l15-s-ii-4': ['結び（むすび）','結んで（むすんで）','結び','結んで'],
          'l15-g-ii-1': ['分かる','話せる','わかる','はなせる'],
          'l15-g-ii-3': ['分からなかった','分からない','わからなかった','わからない']
        };
        const parsed = answerReading(answer);
        if (parsed.reading) acceptable.push(parsed.word + parsed.reading, parsed.word + '(' + parsed.reading + ')');
        if (alternatives[originalId]) {
          acceptable = alternatives[originalId];
          answer = acceptable[0];
        }
        let choice = embeddedChoices(prompt)[0];
        // A word bank containing numbered entries is still retained verbatim in
        // context; the exercise calls for a number, so accept both word and number.
        if (ch === 16 && id === 'l16-r-i') acceptable.push(a.answers[index][0]);
        if (originalId === 'l15-s-ii-4') {
          // Either form is allowed, but reading must correspond to the written form.
          parts = [fixed(prompt + '\n\n作答欄：詞語＋讀音', '結び（むすび）／結んで（むすんで）', originalId,
            explanation, ['結び（むすび）','結んで（むすんで）','結び(むすび)','結んで(むすんで)','結びむすび','結んでむすんで'])];
        } else if (['l14-r-iii', 'l14-s-ii', 'l15-s-ii', 'l16-s-ii'].includes(id) && parsed.reading) {
          // The worksheet explicitly requires the reading for kanji vocabulary
          // (L14 speaking: preserve both the keyed form and its reading as help).
          if (id === 'l14-s-ii') parts = [fixed(prompt, answer, originalId, explanation, [parsed.word, ...acceptable])];
          else parts = splitFields(prompt, originalId, explanation, ['詞語','讀音'], [parsed.word, parsed.reading]);
        } else if (originalId === 'l14-r-i-6') {
          parts = [item(prompt, answer, originalId, join([explanation, '原紙已提供答案。']))];
        } else parts = [fixed(prompt, answer, originalId, explanation, acceptable,
          choice?.includes(answer) ? choice : undefined)];
      }
      if (!shared || !group) group = add(ch, 'exercise', shared ? id : originalId, title,
        context, source, []);
      parts.forEach(part => {part.pages = q.pages || s.pages;});
      group.items.push(...parts);
    }
  }
}

async function addAdverbs(ch) {
  const lesson = adverbs[ch];
  for (const [p, practice] of lesson.practices.entries()) {
    for (const [index, prompt] of practice.questions.entries()) {
      const [answer, why] = practice.answers[index].split(' — ');
      const options = embeddedChoices(prompt)[0];
      const explanation = join([why, practice.note]);
      const id = (p + 1) + '-' + (index + 1);
      add(ch, 'adverb', id, '老師副詞 · ' + lesson.title + '（原講義第' + (ch - 12) + '頁）', practice.instruction,
        'chapter-' + ch + '-vocabulary.html#teacher-adverbs', [practice.open ? item(prompt, answer, id, explanation) :
          fixed(prompt, answer, id, explanation, [answer], options)]);
    }
  }
}

async function dialogue(ch) {
  const window = {};
  runInNewContext(await read(chapterAsset(ch, 'conversation-data.js')), {window});
  const data = window.JPY5_CONVERSATION;
  const practices = ch === 13 ? data.textbook.activities.find(a => a.id === 'practice').groups :
    data.textbookActivities.filter(a => a.section === '5. 練習しよう');
  for (const [i, practice] of practices.entries()) {
    for (const q of practice.tasks) {
      const title = '課本原題 5. 練習しよう · ' + (practice.title || practice.exercise || i + 1);
      const context = join([practice.instruction, practice.example ? '例：\n' + practice.example : '', practice.framework]);
      add(ch, 'dialogue', q.id, title, context, 'chapter-' + ch + '-textbook.html?mode=activities',
        [item(q.prompt, q.model, q.id, join([q.modelLabel, q.explanation, q.sourceNote]))]);
    }
  }
}

const browser = await chromium.launch({headless: true});
try {
  const page = await browser.newPage();
  // Only DOMParser is used; prevent accidental network access by the generator.
  await page.route('**/*', route => route.abort());
  for (const ch of chapters) {
    if (ch <= 14) await quiz(ch);
    await teacher(ch, page);
    await addAdverbs(ch);
    await dialogue(ch);
  }
} finally {
  await browser.close();
}

// Section II only: preserve the exact printed side and keyed conversion.
// Chapter vocabulary supplies the Chinese meaning, never the cards' contents.
const vocabulary = new Map();
for (const ch of [13, 14]) {
  const window = {};
  runInNewContext(await read(chapterAsset(ch, 'vocabulary-data.js')), {window});
  const headword = text => text.split('／')[0].replace(/\s*\[[^\]]*\]/g, '').trim();
  vocabulary.set(ch, window.JPY5_VOCABULARY.items.map(v => ({
    word: headword(v.written), reading: headword(v.kana), meaning: v.meaning
  })));
}
// 企業 does not have a standalone entry in the chapter 13 vocabulary list.
const cards = conversionRefs.map(ref => {
  const entries = vocabulary.get(ref.chapter);
  const entry = entries.find(v => v.word === ref.word && v.reading === ref.reading) ||
    entries.find(v => v.word === ref.word + 'する' && v.reading === ref.reading + 'する');
  const meaning = entry?.meaning || (ref.word === '企業' && ref.reading === 'きぎょう' ? '企業、公司' : '');
  if (!meaning) throw new Error('Missing Section II vocabulary meaning: ' + ref.word);
  const {front, back, word, reading, groupId, itemIndex} = ref;
  return {front, back, word, reading, meaning, groupId, itemIndex, refs: [{groupId, itemIndex}]};
});
const data = {groups, cards};
await writeFile(new URL('assets/midterm-priority.js', root), '// Generated by scripts/build-midterm-priority.mjs.\nwindow.MIDTERM_PRIORITY = ' + JSON.stringify(data, null, 2) + ';\n', 'utf8');
console.log('Created', groups.length, 'groups,', groups.reduce((n, g) => n + g.items.length, 0), 'items,', cards.length, 'cards');
