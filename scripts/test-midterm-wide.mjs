import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { buildWide, serializeWide } from './build-midterm-wide.mjs';

const file = new URL('../assets/midterm-wide.js', import.meta.url);
const root = new URL('../', import.meta.url);
const data = buildWide();
const chapters = [13, 14, 15, 16];
const sections = ['quiz', 'exercise', 'adverb', 'dialogue', 'grammar', 'vocabulary', 'reading', 'listening'];
const get = (chapter, section, variant) => data.groups.filter(g => g.chapter === chapter && g.section === section && g.variant === variant);
const count = (...filters) => get(...filters).reduce((sum, g) => sum + g.items.length, 0);

test('checked-in classic-script bank exactly matches deterministic generator', () => {
  const generated = serializeWide(data);
  assert.equal(readFileSync(file, 'utf8'), generated);
  assert.equal(serializeWide(), generated);
  const window = {};
  runInNewContext(generated, { window });
  assert.equal(JSON.stringify(window.MIDTERM_WIDE), JSON.stringify(data));
});

test('retains existing public grammar, reading and Section 2 listening question counts', () => {
  for (const [index, chapter] of chapters.entries()) {
    assert.equal(count(chapter, 'grammar', false), [40, 33, 24, 28][index]);
    assert.equal(count(chapter, 'reading', false), [13, 9, 7, 9][index]);
    assert.equal(count(chapter, 'listening', false), [7, 7, 8, 8][index]);
    assert.equal(get(chapter, 'vocabulary', false).filter(g => g.id.endsWith('-meaning')).length, [191, 227, 146, 185][index]);
    assert.ok(get(chapter, 'vocabulary', false).some(g => g.id.endsWith('-reading')));
    const [reading] = get(chapter, 'reading', false);
    assert.ok(reading.context.length > 400);
    assert.ok(reading.context.includes('（1）'));
    assert.ok(reading.context.includes('（5）'));
    const [listening] = get(chapter, 'listening', false);
    assert.ok(listening.audio);
    assert.ok(listening.items.every(item => !item.accept));
  }
});

test('every chapter and section has distinct newly authored variation questions', () => {
  for (const chapter of chapters) {
    for (const section of sections) {
      assert.ok(count(chapter, section, true) >= 3, `${chapter}/${section}`);
    }
    const originals = get(chapter, 'reading', false);
    const newPassages = get(chapter, 'reading', true);
    assert.ok(newPassages.every(g => g.context && !originals.some(original => original.context.includes(g.context))));
  }
  const newChoices = data.groups.filter(g => g.variant).flatMap(g => g.items).filter(i => i.choices);
  const answerPositions = new Set(newChoices.map(i => i.choices.indexOf(i.answer)));
  assert.equal(answerPositions.size, 4);
  assert.ok(newChoices.some((item, index) => item.choices.indexOf(item.answer) === newChoices[index + 1]?.choices.indexOf(newChoices[index + 1]?.answer)));
});

test('all groups and items use valid scoring contract and public local source references', () => {
  const ids = new Set();
  for (const group of data.groups) {
    assert.match(group.id, /^w\d+-/);
    assert.ok(!ids.has(group.id), group.id);
    ids.add(group.id);
    assert.ok(chapters.includes(group.chapter));
    assert.ok(sections.includes(group.section));
    assert.equal(typeof group.variant, 'boolean');
    assert.ok(group.title && group.items.length);
    for (const reference of [group.audio, group.source].filter(Boolean)) {
      assert.ok(!reference.includes('://'));
      assert.ok(existsSync(new URL(reference.split(/[?#]/)[0], root)), reference);
    }
    if (group.section === 'listening') assert.ok(group.audio?.startsWith('assets/audio/listening/'));
    for (const item of group.items) {
      assert.ok(item.prompt?.trim() && item.answer?.trim() && item.explanation?.trim(), group.id);
      if (item.accept) assert.ok(item.accept.includes(item.answer), group.id);
      if (item.choices) {
        assert.equal(new Set(item.choices).size, item.choices.length, group.id);
        assert.ok(item.choices.includes(item.answer), group.id);
        assert.deepEqual(item.accept, [item.answer], group.id);
      }
      assert.ok(!/<\/?(?:ruby|rt|span|div|p|br|script)\b/i.test(item.prompt + item.answer));
    }
  }
});
