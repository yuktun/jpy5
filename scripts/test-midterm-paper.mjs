import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { buildPaper, paperTypes } from '../assets/midterm-paper.mjs';

const window = {};
const load = async file => runInNewContext(
  await readFile(new URL('../assets/' + file, import.meta.url), 'utf8'), {window});
await load('midterm-priority.js');
await load('midterm-wide.js');
const {groups} = window.MIDTERM_PRIORITY;
const wideGroups = window.MIDTERM_WIDE.groups;
const paper = buildPaper(groups, wideGroups);
const byId = new Map(paper.map(row => [row.id, row]));
const slots = parts => parts.filter(part => typeof part !== 'string');
const answers = row => {
  const fields = [...slots(row.context), ...slots(row.parts)];
  return row.slotIds.map(id => fields.find(field => field.id === id)?.answer);
};

test('one original row for every original and all 342 scoring indexes, in paper order', () => {
  assert.equal(paper.length, 282);
  assert.equal(byId.size, 282);
  assert.deepEqual(
    ['quiz', 'exercise', 'adverb', 'dialogue'].map(section => paper.filter(row => row.section === section).length),
    [81, 152, 28, 21]
  );
  const scoringIndexes = new Set(groups.flatMap(group => group.items.map((_, index) => group.id + ':' + index)));
  assert.equal(scoringIndexes.size, 342);
  for (const row of paper) {
    assert.equal(row.id, [row.chapter, row.section, row.originalId].join(':'));
    assert(paperTypes.includes(row.type));
    assert.ok(row.title && row.source);
    const group = groups.find(group => row.groupId === group.id);
    for (const index of row.itemIndexes) {
      assert.equal(group.items[index].originalId, row.originalId);
      assert.equal(scoringIndexes.delete(row.groupId + ':' + index), true, row.id);
    }
  }
  assert.equal(scoringIndexes.size, 0);
  assert.deepEqual([...new Set(paper.map(row => row.type))], paperTypes);
  for (const type of paperTypes) {
    const rows = paper.filter(row => row.type === type);
    const keys = rows.map(row => (row.section === 'quiz' ? 0 : 100) + row.chapter);
    assert.deepEqual(keys, [...keys].sort((a, b) => a - b), type);
  }
});

test('all originals have stable and independently revealable slots', () => {
  const globalFields = new Map();
  const ownedFields = new Set();
  for (const row of paper) {
    assert.ok(row.slotIds.length, row.id);
    assert.ok(row.parts.length || slots(row.context).length, row.id);
    assert.equal(typeof row.reference, 'boolean');
    assert.equal(typeof row.dictation, 'boolean');
    for (const id of row.slotIds) {
      assert.ok(!ownedFields.has(id), id);
      ownedFields.add(id);
      assert.ok(id.startsWith(row.id + ':'));
    }
    for (const part of [...row.context, ...row.parts]) {
      if (typeof part === 'string') {
        assert.doesNotMatch(part, /作答欄：/);
        continue;
      }
      assert.equal(typeof part.prompt, 'string', row.id);
      assert.ok(part.answer?.trim(), row.id);
      if (globalFields.has(part.id)) assert.deepEqual(globalFields.get(part.id), part);
      else globalFields.set(part.id, part);
    }
    assert.ok(answers(row).every(Boolean), row.id);
  }
  assert.deepEqual(new Set(globalFields.keys()), ownedFields);
  assert.deepEqual(buildPaper(groups, wideGroups), paper);
});

test('marked words, particles and vocabulary readings keep independent inline blanks', () => {
  const kanji = byId.get('13:quiz:II-1');
  assert.deepEqual(kanji.parts, [
    'わたしはどちらかというと', {id: kanji.id + ':1', prompt: '甘党', answer: 'あまとう', kind: 'term'}, 'です。'
  ]);
  const multiple = byId.get('13:exercise:l13-r-i-1');
  assert.deepEqual(slots(multiple.parts).map(field => field.prompt), ['佃煮', '材料', 'てきとう', '試行錯誤']);
  assert.deepEqual(answers(multiple), ['つくだに', 'ざいりょう', '適当', 'しこうさくご']);
  assert.deepEqual(answers(byId.get('13:exercise:l13-r-i-5')), ['苗字／名字', 'めずらしい']);
  assert.deepEqual(answers(byId.get('14:quiz:III-1')), ['を', '経て']);
  assert.deepEqual(answers(byId.get('13:quiz:III-1')), ['を／が', '使い分けられない']);
  assert.deepEqual(answers(byId.get('16:exercise:l16-s-ii-1')), ['目を離した', 'めをはなした', '危うく', 'あやうく']);
  assert.deepEqual(answers(byId.get('15:exercise:l15-s-ii-4')), ['結び／結んで', 'むすび／むすんで']);
  assert.deepEqual(slots(byId.get('14:quiz:V-1').parts).map(field => field.prompt), ['プ']);
});

test('the full shared dialogue is retained once as identical context for related originals', () => {
  const quizDialogue = [1, 2, 3, 4].map(i => byId.get('13:quiz:V-' + i));
  for (const row of quizDialogue) {
    assert.deepEqual(row.context, quizDialogue[0].context);
    assert.deepEqual(row.parts, []);
    assert.equal(row.slotIds.length, 1);
  }
  assert.deepEqual(quizDialogue.flatMap(answers), ['つまり', 'たしかに（確かに）', 'よくある', 'ところで']);
  const quizContext = quizDialogue[0].context;
  assert.equal(slots(quizContext).length, 4);
  assert.match(quizContext.filter(part => typeof part === 'string').join(''), /方向音痴/);
  const criminal = byId.get('13:exercise:l13-s-iii-1');
  assert.deepEqual(criminal.parts, []);
  assert.deepEqual(answers(criminal), ['つまり', 'ということ', '確かに', 'ところで', 'で思い出した']);
  const model = byId.get('16:exercise:l16-s-iii-1');
  assert.deepEqual(answers(model), ['言わなければよかった', '泣きたい気分', '思え', 'ものは考えよう']);
  assert.equal(model.reference, true);
});

test('embedded options, external choices, original reading order and multi-select remain available', () => {
  const choices = byId.get('13:quiz:VII-3');
  assert.deepEqual(answers(choices), ['もう', 'とっくに']);
  assert.deepEqual(slots(choices.parts).map(field => field.prompt), ['すでに ・ もう', 'とっくに ・ かつて']);
  assert.equal(choices.choices, undefined);
  const external = byId.get('14:quiz:VII-1');
  assert.deepEqual(external.choices, ['において', 'とは', 'にとって']);
  assert.deepEqual(answers(external), ['において']);
  const order = byId.get('13:quiz:VIII-1');
  assert.deepEqual(answers(order), ['②', '③', '①', '⑤', '④']);
  const original = groups.find(group => group.id === 'p-13-quiz-VIII').items[0];
  assert.equal(original.answer, '② → ③ → ① → ⑤ → ④');
  assert.equal(original.accept[0], original.answer);
  const readingChoice = byId.get('16:exercise:l16-r-iii-4');
  assert.match(readingChoice.parts.join(''), /A\. MNカード/);
  assert.deepEqual(answers(readingChoice), ['A、B']);
});

test('model sentences split at their actual blank boundaries, with safe whole-answer fallback', () => {
  const completed = byId.get('13:quiz:VI-1');
  assert.equal(completed.reference, true);
  assert.deepEqual(answers(completed), ['焼き', 'パン', '食べ']);
  assert.deepEqual(answers(byId.get('14:quiz:IX-1')), ['ビクトリア・ピーク', 'ビクトリア・ハーバー', '観光名所']);
  assert.deepEqual(answers(byId.get('16:exercise:l16-r-iii-2')), ['MNK社と警察など']);
  assert.deepEqual(answers(byId.get('15:exercise:l15-r-iv-1')), [
    '2割', '6割', '2割', '働かないアリ', 'ビジネス',
    '大企業で「できる」人材だけを集めてスタートした', 'プロスポーツの世界でスタープレイヤーを集めた'
  ]);
  const fallback = byId.get('14:adverb:2-2');
  assert.deepEqual(answers(fallback), ['遊んでばかりいると、今に試験に落ちてしまう。']);
  const paragraph = byId.get('15:exercise:l15-s-iii-1');
  assert.equal(paragraph.parts.length, 1);
  assert.match(answers(paragraph)[0], /右に出る人はいない/);
  const dictation = paper.filter(row => row.dictation);
  assert.equal(dictation.length, 3);
  for (const row of dictation) {
    assert.match(row.source, /review\.html#lesson\d+-quiz\d/);
    assert.match(row.explanation, /未經真人聽校/);
    assert.equal(row.reference, true);
    assert.equal(row.slotIds.length, 1);
  }
});

test('teacher reading comprehension includes the actual public chapter passage', () => {
  for (const row of paper.filter(row => row.type === '閱讀理解' && row.section === 'exercise')) {
    const reading = wideGroups.find(group => group.chapter === row.chapter && group.section === 'reading' && !group.variant);
    assert.ok(reading);
    assert.ok(row.context.join('').includes(reading.context), row.id);
  }
  const fallback = buildPaper(groups).find(row => row.id === '13:exercise:l13-r-iii-1');
  assert.equal(fallback.readingSource, 'chapter-13-reading.html');
});
