import { readFile, access } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const asset = new URL('assets/midterm-priority.js', root);
const generated = await readFile(asset, 'utf8');
const window = {};
runInNewContext(generated, {window});
const {groups, cards} = window.MIDTERM_PRIORITY;
const groupById = new Map(groups.map(g => [g.id, g]));

test('all original questions and source categories are retained', () => {
  const expected = {
    13: {quiz: 38, exercise: 39, adverb: 7, dialogue: 6},
    14: {quiz: 43, exercise: 45, adverb: 7, dialogue: 5},
    15: {quiz: 0, exercise: 37, adverb: 7, dialogue: 4},
    16: {quiz: 0, exercise: 31, adverb: 7, dialogue: 6}
  };
  assert.equal(groupById.size, groups.length);
  for (const [chapter, sections] of Object.entries(expected)) {
    for (const [section, count] of Object.entries(sections)) {
      const bank = groups.filter(g => g.chapter === Number(chapter) && g.section === section);
      const originalIds = new Set(bank.flatMap(g => g.items.map(q => q.originalId)));
      assert.equal(originalIds.size, count, chapter + ' / ' + section);
    }
  }
});

test('bank uses usable plain text questions, answers and page sources', async () => {
  for (const group of groups) {
    assert.match(group.id, /^p-/);
    assert.equal(group.variant, false);
    assert(group.title && group.source && group.items.length);
    assert(!/^https?:/.test(group.source));
    await access(new URL(group.source.split(/[?#]/)[0], root));
    for (const q of group.items) {
      assert(q.prompt && q.answer && q.originalId, group.id);
      assert.doesNotMatch(q.prompt, /<(?:u|br|p|div|span)\b/i);
      assert.doesNotMatch(group.context, /<(?:u|br|p|div|span)\b/i);
      if (q.choices) {
        assert(q.accept?.every(a => q.choices.includes(a)), group.id);
      }
      if (q.accept) assert(q.accept.length && q.accept.every(a => a.trim()), group.id);
      if (group.section === 'dialogue') assert.equal(q.accept, undefined);
    }
  }
});

test('dictation keeps the signed-in original quiz link and transcription caveat', () => {
  const dictation = groups.filter(g => g.dictation);
  assert.equal(dictation.length, 2);
  assert.equal(dictation.reduce((n, g) => n + g.items.length, 0), 3);
  for (const group of dictation) {
    assert.match(group.source, /review\.html#lesson\d+-quiz\d/);
    assert.equal(group.audio, undefined);
    for (const q of group.items) {
      assert.equal(q.accept, undefined);
      assert.match(q.explanation, /未經真人聽校/);
    }
  }
});

test('grouped passages, answers and subparts keep their original structure', () => {
  const comprehension = groupById.get('p-13-quiz-VIII');
  assert.match(comprehension.context, /①勉強して３年/);
  assert.match(comprehension.context, /⑤日本へ行ったあと/);
  assert.equal(comprehension.items.length, 2);
  const criminalDialogue = groupById.get('p-13-exercise-l13-s-iii-1');
  assert.match(criminalDialogue.context, /それは①＿＿＿＿/);
  assert.match(criminalDialogue.context, /指紋⑤＿＿＿＿/);
  assert.equal(criminalDialogue.items.length, 5);
  const verbBank = groupById.get('p-13-quiz-III');
  assert(verbBank.items[0].accept.includes('を'));
  assert(verbBank.items[0].accept.includes('が'));
  assert.equal(verbBank.items[1].answer, '使い分けられない');
  const chapter16Blanks = groupById.get('p-16-exercise-l16-s-ii').items;
  assert.deepEqual(Array.from(chapter16Blanks.slice(0, 4), q => q.answer),
    ['目を離した', 'めをはなした', '危うく', 'あやうく']);
  const chapter16Dialogue = groupById.get('p-16-exercise-l16-s-iii-1').items[0];
  assert.match(chapter16Dialogue.answer, /④ ものは考えよう/);
  assert.equal(chapter16Dialogue.accept, undefined);
  const simultaneous = groupById.get('p-15-exercise-l15-s-ii').items.find(q => q.originalId === 'l15-s-ii-4');
  assert(simultaneous.accept.includes('結び（むすび）'));
  assert(simultaneous.accept.includes('結んで（むすんで）'));
  assert(!simultaneous.accept.includes('結び（むすんで）'));
});

test('only the 20 Quiz I/II section II conversions appear as exact, traceable cards', () => {
  const expected = [
    ['甘党','あまとう'], ['恥','はじ'], ['一瞬','いっしゅん'], ['企業','きぎょう'],
    ['勘違い','かんちがい'], ['試行錯誤','しこうさくご'], ['範囲','はんい'],
    ['おうだん','横断'], ['ちょくやく','直訳'], ['かんばん','看板'],
    ['層','そう'], ['保証','ほしょう'], ['満たない','みたない'], ['直前','ちょくぜん'],
    ['神秘的','しんぴてき'], ['むちゅう','夢中'], ['ゆいごん','遺言'],
    ['かじょう','過剰'], ['なぞ','謎'], ['ぎせい','犠牲']
  ];
  assert.deepEqual(Array.from(cards, c => [c.front, c.back]), expected);
  const key = c => c.word + '|' + c.reading;
  assert.equal(new Set(cards.map(key)).size, cards.length);
  const directions = {13: {toKana: 0, toKanji: 0}, 14: {toKana: 0, toKanji: 0}};
  for (const card of cards) {
    assert(card.word && card.reading && card.meaning);
    assert.match(card.meaning, /\p{Script=Han}/u);
    assert.doesNotMatch(card.reading, /\p{Script=Han}/u);
    assert.equal(card.refs.length, 1);
    for (const ref of card.refs) {
      assert.equal(ref.groupId, card.groupId);
      assert.equal(ref.itemIndex, card.itemIndex);
      const group = groupById.get(ref.groupId);
      assert(group?.items[ref.itemIndex], card.word);
      assert.equal(group.section, 'quiz');
      assert.match(group.id, /^p-(13|14)-quiz-II-\d+$/);
      const question = group.items[ref.itemIndex];
      assert(question.prompt.includes('【' + card.front + '】'));
      assert.equal(question.answer, card.back);
      if (/\p{Script=Han}/u.test(card.front)) {
        assert.equal(card.word, card.front);
        assert.equal(card.reading, card.back);
        directions[group.chapter].toKana++;
      } else {
        assert.equal(card.reading, card.front);
        assert.equal(card.word, card.back);
        directions[group.chapter].toKanji++;
      }
    }
  }
  assert.deepEqual(directions, {13: {toKana: 7, toKanji: 3}, 14: {toKana: 5, toKanji: 5}});
  const instant = cards.find(c => c.word === '一瞬');
  const enterprise = cards.find(c => c.word === '企業');
  assert.equal(instant.groupId, enterprise.groupId);
  assert.equal(instant.itemIndex, 0);
  assert.equal(enterprise.itemIndex, 1);
  assert.equal(enterprise.reading, 'きぎょう');
});

test('regeneration is deterministic', async () => {
  execFileSync(process.execPath, ['scripts/build-midterm-priority.mjs'], {
    cwd: fileURLToPath(root), encoding: 'utf8'
  });
  assert.equal(await readFile(asset, 'utf8'), generated);
});
