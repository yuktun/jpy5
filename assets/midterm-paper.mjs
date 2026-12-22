// Adapt the original-question bank to the continuous exam paper. The scoring
// bank keeps independent item indexes; here they are reunited in source order.
export const paperTypes = [
  '漢字與假名', '詞語及助詞填充', '片假名', '副詞', '文法選擇',
  '完成會話', '完成句子', '造句', '諺語', '閱讀理解', '聽寫'
];

const quizTypes = {
  13: ['聽寫', '漢字與假名', '詞語及助詞填充', '文法選擇', '完成會話',
    '完成句子', '副詞', '閱讀理解', '諺語'],
  14: ['聽寫', '漢字與假名', '詞語及助詞填充', '副詞', '片假名',
    '完成會話', '文法選擇', '造句', '完成句子', '副詞', '閱讀理解']
};
const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const exerciseTypes = {
  13: {r: ['漢字與假名', '詞語及助詞填充', '閱讀理解'],
    s: ['諺語', '諺語', '完成會話'], g: ['文法選擇', '完成句子', '文法選擇']},
  14: {r: ['片假名', '文法選擇', '詞語及助詞填充', '閱讀理解'],
    s: ['完成會話', '詞語及助詞填充', '造句'],
    g: ['文法選擇', '完成句子', '完成會話', '副詞']},
  15: {r: ['詞語及助詞填充', '詞語及助詞填充', '文法選擇', '閱讀理解'],
    s: ['完成會話', '詞語及助詞填充', '造句'],
    g: ['副詞', '詞語及助詞填充', '文法選擇', '完成句子']},
  16: {r: ['詞語及助詞填充', '詞語及助詞填充', '閱讀理解'],
    s: ['完成會話', '詞語及助詞填充', '完成會話'],
    g: ['文法選擇', '完成句子']}
};

function questionType(group, originalId) {
  if (group.section === 'quiz') {
    return quizTypes[group.chapter][roman.indexOf(originalId.split('-')[0])];
  }
  if (group.section === 'adverb') return '副詞';
  if (group.section === 'dialogue') return '完成會話';
  // Worksheet IDs have the form l13-r-ii-1.
  const [, category, numeral] = originalId.split('-');
  return exerciseTypes[group.chapter][category][roman.indexOf(numeral.toUpperCase())];
}

const blankPattern = /＿+|（[\s　]*）|「[\s　]*[①-⑩][\s　]*」|（[\p{Script=Katakana}][\s　]+）/gu;
const numbered = '①②③④⑤⑥⑦⑧⑨⑩';
const barePrompt = value => value.replace(/\n+作答欄：[^\n]+$/, '');
const field = value => value.match(/\n作答欄：([^\n]+)$/)?.[1] || '';
const unique = values => [...new Set(values.filter(Boolean))];

function makeRow(group, originalId, items, itemIndexes) {
  const type = questionType(group, originalId);
  if (!type) throw new Error('Unknown paper question type: ' + group.id + ':' + originalId);
  return {
    id: [group.chapter, group.section, originalId].join(':'),
    chapter: group.chapter,
    section: group.section,
    originalId,
    type,
    groupId: group.id,
    title: group.title,
    source: group.source,
    context: group.context ? [group.context] : [],
    parts: [],
    explanation: unique(items.map(i => i.explanation)).join('\n\n'),
    dictation: Boolean(group.dictation),
    reference: items.some(i => !i.accept),
    itemIndexes,
    slotIds: []
  };
}

function slot(row, answer, prompt = '', kind) {
  const id = row.id + ':' + (row.slotIds.length + 1);
  row.slotIds.push(id);
  return {id, prompt, answer, ...(kind ? {kind} : {})};
}

function replaceParts(original, pattern, transform) {
  let start = 0;
  const parts = [];
  for (const match of original.matchAll(pattern)) {
    if (match.index > start) parts.push(original.slice(start, match.index));
    const replacement = transform(match);
    parts.push(...(Array.isArray(replacement) ? replacement : [replacement]));
    start = match.index + match[0].length;
  }
  if (start < original.length) parts.push(original.slice(start));
  return parts;
}

function blankParts(row, prompt, answers, pattern = blankPattern) {
  let index = 0;
  return replaceParts(prompt, pattern, match => {
    const value = answers[index++];
    const entries = Array.isArray(value) ? value : [value];
    if (!value) return match[0];
    const result = [slot(row, entries[0], match[0].match(/^[（]([ァ-ヶ])/u)?.[1] || '')];
    if (entries.length > 1) result.push('（', slot(row, entries[1]), '）');
    if (match[0].startsWith('（')) return ['（', ...result, '）'];
    if (match[0].startsWith('「')) return ['「' + match[0].match(/[①-⑩]/)[0], ...result, '」'];
    return result;
  });
}

function choiceParts(row, prompt, items, context) {
  const embedded = [...prompt.matchAll(/[（(]([^（）()]*・[^（）()]*)[）)]/g)]
    .filter(match => items.some(item => item.choices?.every(choice => match[1].includes(choice))));
  if (embedded.length === items.length) {
    let index = 0;
    return replaceParts(prompt, /[（(]([^（）()]*・[^（）()]*)[）)]/g, match => {
      if (!embedded.some(e => e.index === match.index)) return match[0];
      const answer = items[index++].answer;
      return ['（', slot(row, answer, match[1].trim(), 'choice'), '）'];
    });
  }

  const [item] = items;
  // Shared numbered choices are already printed in the context; the original
  // multi-select questions also carry their options directly in the prompt.
  if (!item.choices.every(choice => context.includes(choice)) &&
    !/\nA\. .+\nB\. /s.test(prompt)) {
    row.choices = [...item.choices];
  }
  if (row.id.startsWith('13:exercise:l13-s-i-')) {
    const label = 'ABCDEF'[item.choices.indexOf(item.answer)];
    return blankParts(row, prompt, [label + '（' + item.answer + '）']);
  }
  if (row.id === '15:exercise:l15-r-iii-1') {
    return [slot(row, (item.choices.indexOf(item.answer) + 1) + '（' + item.answer + '）')];
  }
  if (row.type === '閱讀理解') {
    const number = item.choices.indexOf(item.answer);
    const label = /\nA\. .+\nB\. /s.test(prompt) ? '' : numbered[number] + '（';
    return [prompt, '\n', slot(row, label ? label + item.answer + '）' : item.answer)];
  }
  const blanks = [...prompt.matchAll(blankPattern)];
  if (blanks.length === 1) return blankParts(row, prompt, [item.answer]);
  return [prompt, '\n', slot(row, item.answer)];
}

// Open responses may contain several keyed fragments or a complete model
// sentence. These exceptional models do not align mechanically with the
// literal scaffolding, so preserve the intended fragment boundaries explicitly.
const openFragments = {
  '13:quiz:VI-3': ['まじめな', '約束を破っ'],
  '14:quiz:VI-1': ['主人公', 'という'],
  '14:quiz:VI-2': ['いつ、どこで', 'それで、どうなったの'],
  '13:exercise:l13-g-ii-1': ['立っていられない'],
  '13:exercise:l13-g-ii-2': ['僕も全然わからないんですよ'],
  '13:exercise:l13-g-ii-3': ['大切な日です'],
  '13:exercise:l13-g-ii-4': ['昨日から熱がある'],
  '14:exercise:l14-g-ii-1': ['10年', '日本語の勉強', '日本語能力試験のN1に合格した'],
  '14:exercise:l14-g-ii-2': ['どうりで、ほとんどわからなかった'],
  '14:exercise:l14-g-ii-3': ['日本への旅行客が増える'],
  '14:exercise:l14-s-iii-1': ['桃太郎', '男の子'],
  '14:exercise:l14-s-iii-2': ['桃太郎', '犬と猿とキジを仲間にして鬼を退治する'],
  '14:exercise:l14-r-iv-2': [
    '実際には1秒にも満たない動作の間に、主人公の頭に浮かんだ光景を10分間にもわたって描くような、過剰な感情表現の手法',
    '毎回放映が終わる直前に、まるで大事件が起こったかのように見せておき、次週への期待を持たせる手法'
  ],
  '16:exercise:l16-g-ii-1': ['遅れる'],
  '16:exercise:l16-g-ii-2': ['雨が降る'],
  '16:exercise:l16-g-ii-3': ['水をたくさん飲んでしまう'],
  '16:exercise:l16-r-iii-2': ['MNK社と警察など'],
  '16:exercise:l16-r-iii-3': ['MNK社が情報管理を厳しくしていたにもかかわらず、MNカード会員の氏名、カード番号、暗証番号などの個人情報が流出した']
};

function extractModelFragments(prompt, answer, matches) {
  const literal = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let pattern = '';
  let start = 0;
  for (const match of matches) {
    pattern += literal(prompt.slice(start, match.index)) + '(.+?)';
    start = match.index + match[0].length;
  }
  pattern += literal(prompt.slice(start));
  const aligned = answer.match(new RegExp('^' + pattern + '$', 's'));
  return aligned?.slice(1);
}

function ordinaryParts(row, items, context) {
  let prompt = barePrompt(items[0].prompt);
  const [first] = items;
  if (row.type === '漢字與假名') {
    let index = 0;
    return replaceParts(prompt, /【([^】]+)】/g, match => {
      const item = items[index++];
      return slot(row, (item.accept || [item.answer]).join('／'), match[1], 'term');
    });
  }
  if (items.every(item => item.choices)) return choiceParts(row, prompt, items, context);
  if (row.id === '13:quiz:VIII-1') {
    return blankParts(row, prompt, first.answer.match(/[①-⑩]/g));
  }
  if (row.id === '14:exercise:l14-r-i-6') {
    prompt = prompt.replace('（　プロ　）', '（　）');
  }
  if (row.id === '15:exercise:l15-r-iv-1') {
    // The first empty parentheses are part of the instructions. The seven
    // labelled fields start with ① in the summary of the article.
    const start = prompt.indexOf('①');
    return [prompt.slice(0, start), ...blankParts(row, prompt.slice(start), items.map(item => item.answer))];
  }
  if (row.id === '15:exercise:l15-s-iii-1') {
    row.context = [context.replace(/\n\n(?:＿＿＿＿\n?)+$/, '')];
    return [slot(row, first.answer)];
  }
  if (row.id === '14:exercise:l14-g-ii-3') {
    // One model choice and one model sentence; either choice is possible.
    const marker = '（円高（えんだか）／円安（えんやす））';
    const [before, after] = prompt.split(marker);
    return [before, '（', slot(row, '円安', marker.slice(1, -1), 'choice'), '）',
      ...blankParts(row, after, openFragments[row.id])];
  }
  const matches = [...prompt.matchAll(blankPattern)];
  const answers = [];
  for (const item of items) {
    if (field(item.prompt).endsWith('讀音') && !field(item.prompt).includes('＋')) {
      answers[answers.length - 1] = [answers.at(-1), item.answer];
    } else {
      const alternatives = item.accept || [];
      const answer = /^(?:13:quiz:III-[12]|15:exercise:l15-g-ii-[13])$/.test(row.id)
        ? alternatives.slice(0, 2).join('／')
        : row.id.startsWith('16:exercise:l16-r-i-') && alternatives.length > 1
          ? alternatives[1] + '（' + item.answer + '）'
          : item.answer;
      answers.push(answer);
    }
  }
  if (row.id === '15:exercise:l15-s-ii-4') {
    return blankParts(row, prompt, [['結び／結んで', 'むすび／むすんで']]);
  }
  if (!row.reference && matches.length === answers.length && matches.length > 0) {
    return blankParts(row, prompt, answers);
  }
  if (row.reference && matches.length) {
    const fragments = openFragments[row.id] ||
      (items.length === matches.length && items.length > 1 ? answers : null) ||
      extractModelFragments(prompt, first.answer, matches) ||
      (first.answer.split('／').length === matches.length ? first.answer.split('／') : null);
    if (fragments?.length === matches.length) return blankParts(row, prompt, fragments);
    if (matches.length === 1 && !first.answer.includes('全文：')) {
      return blankParts(row, prompt, [first.answer]);
    }
  }
  // Some tasks ask for an entire conversation or a paragraph. Keep their
  // printed prompt and provide one clearly marked reference-answer field.
  return [prompt, '\n', slot(row, answers.flat().join('\n'))];
}

function sharedDialogue(group, rows, itemGroups) {
  const quiz = group.chapter === 13 && group.section === 'quiz' && rows[0].originalId.startsWith('V-');
  const contextual = quiz || barePrompt(itemGroups[0][0].prompt) === '按編號完成上方會話。';
  if (!contextual) return false;
  const answers = new Map();
  if (quiz) {
    rows.forEach((row, i) => answers.set(numbered[i], [row, itemGroups[i][0].answer]));
  } else {
    const [row] = rows;
    const items = itemGroups[0];
    const fragments = items.length > 1 ? items.map(item => item.answer) :
      items[0].answer.split('\n').map(line => line.replace(/^[①-⑩]\s*/, '').replace(/（全文：[^）]*）$/, ''));
    fragments.forEach((answer, i) => answers.set(numbered[i], [row, answer]));
  }
  const context = replaceParts(group.context, /([①-⑩])(?:【([^】]*)】)?(＿+|（[\s　]+）)/g, match => {
    const entry = answers.get(match[1]);
    if (!entry) return match[0];
    const [row, answer] = entry;
    const answerSlot = slot(row, answer, match[2] || '');
    return match[3].startsWith('（') ? [match[1] + '（', answerSlot, '）'] : [match[1], answerSlot];
  });
  for (const row of rows) row.context = context;
  return true;
}

function readingContext(row, wideGroups) {
  if (row.section !== 'exercise' || row.type !== '閱讀理解') return;
  const reading = wideGroups.find(g => g.section === 'reading' && !g.variant && g.chapter === row.chapter);
  if (reading) row.context = [row.context.join(''), '\n\n' + reading.title + '\n\n' + reading.context];
  else row.readingSource = 'chapter-' + row.chapter + '-reading.html';
}

export function buildPaper(groups, wideGroups = []) {
  const paper = [];
  for (const group of groups) {
    const originals = new Map();
    group.items.forEach((item, index) => {
      if (!originals.has(item.originalId)) originals.set(item.originalId, {items: [], indexes: []});
      const original = originals.get(item.originalId);
      original.items.push(item);
      original.indexes.push(index);
    });
    const rows = [...originals].map(([id, {items, indexes}]) => makeRow(group, id, items, indexes));
    const itemGroups = [...originals.values()].map(original => original.items);
    if (!sharedDialogue(group, rows, itemGroups)) {
      rows.forEach((row, index) => {
        row.parts = ordinaryParts(row, itemGroups[index], group.context || '');
        readingContext(row, wideGroups);
      });
    }
    paper.push(...rows);
  }
  return paper.sort((a, b) => paperTypes.indexOf(a.type) - paperTypes.indexOf(b.type) ||
    Number(b.section === 'quiz') - Number(a.section === 'quiz') || a.chapter - b.chapter);
}
