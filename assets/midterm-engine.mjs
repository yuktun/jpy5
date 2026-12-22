export const sections = {
  quiz: "Quiz 原題",
  exercise: "老師練習",
  adverb: "老師副詞",
  dialogue: "聽力課本原題",
  grammar: "文法",
  vocabulary: "詞彙・漢字",
  reading: "閱讀",
  listening: "聽力"
};

export const normalizeAnswer = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/gu, "");
export const itemPoints = item => item.points ?? 1;
export const groupPoints = group => group.items.reduce((sum, item) => sum + itemPoints(item), 0);
export const isFixed = item => Array.isArray(item.accept) && item.accept.length > 0;
export const matchesAnswer = (item, value) => !!normalizeAnswer(value) &&
  isFixed(item) && item.accept.some(answer => normalizeAnswer(answer) === normalizeAnswer(value));
export const itemKey = (group, index) => `${group.id}:${index}`;

export function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function selectGroups(groups, { chapters, section, variant }) {
  return groups.filter(group => chapters.includes(group.chapter) &&
    (!section || group.section === section) &&
    (variant === undefined || group.variant === variant));
}

// Exact subset sums over complete groups. Different shuffles produce different
// valid papers while keeping the required marks and all shared context intact.
function balancedShuffle(groups, random) {
  const sections = new Map();
  for (const group of shuffle(groups, random)) {
    if (!sections.has(group.section)) sections.set(group.section, new Map());
    const chapters = sections.get(group.section);
    if (!chapters.has(group.chapter)) chapters.set(group.chapter, []);
    chapters.get(group.chapter).push(group);
  }
  const result = [];
  while (sections.size) {
    for (const section of shuffle([...sections.keys()], random)) {
      const chapters = sections.get(section);
      const chapter = shuffle([...chapters.keys()], random)[0];
      const queue = chapters.get(chapter);
      result.push(queue.pop());
      if (!queue.length) chapters.delete(chapter);
      if (!chapters.size) sections.delete(section);
    }
  }
  return result;
}

function exactSubset(groups, target, random) {
  if (target === 0) return [];
  const paths = new Map([[0, []]]);
  for (const group of balancedShuffle(groups, random)) {
    const points = groupPoints(group);
    if (!Number.isInteger(points) || points <= 0 || points > target) continue;
    for (const [subtotal, picked] of [...paths]) {
      const next = subtotal + points;
      if (next > target || paths.has(next)) continue;
      paths.set(next, [...picked, group]);
    }
    if (paths.has(target)) return paths.get(target);
  }
  return null;
}

export function createMock(groups, { chapters, points, percentage }, random = Math.random) {
  const pool = selectGroups(groups, { chapters }).filter(group => !group.dictation);
  const priority = pool.filter(group => group.priority && !group.variant);
  const other = pool.filter(group => !group.priority || group.variant);
  const priorityTarget = points * percentage / 100;
  const otherTarget = points - priorityTarget;
  if (!Number.isInteger(priorityTarget) || !Number.isInteger(otherTarget)) return null;
  // Try independent samples and prefer greater coverage of chapters and sections.
  // This remains exact for every eligible combination of chapter filters.
  let best = null;
  let bestCoverage = -1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const first = exactSubset(priority, priorityTarget, random);
    const second = exactSubset(other, otherTarget, random);
    if (first === null || second === null) return null;
    const picked = [...first, ...second];
    const prompts = picked.flatMap(group => group.items.map(item =>
      `${group.chapter}:${group.context ?? ""}:${item.prompt}`));
    const coverage = new Set(picked.map(group => group.chapter)).size * 6 +
      new Set(picked.map(group => group.section)).size * 3 +
      Number(picked.some(group => group.variant)) * 3 -
      (prompts.length - new Set(prompts).size) * 6;
    if (coverage > bestCoverage) {
      best = picked;
      bestCoverage = coverage;
    }
  }
  return shuffle(best, random);
}

export function score(groups, answers = {}, selfMarks = {}) {
  const result = { auto: 0, autoTotal: 0, manual: 0, manualTotal: 0, pending: 0,
    answered: 0, count: 0, total: 0, wrong: [] };
  for (const group of groups) {
    group.items.forEach((item, index) => {
      const key = itemKey(group, index);
      const points = itemPoints(item);
      result.total += points;
      result.count++;
      if (normalizeAnswer(answers[key])) result.answered++;
      if (isFixed(item)) {
        result.autoTotal += points;
        if (matchesAnswer(item, answers[key])) result.auto += points;
        else result.wrong.push({ groupId: group.id, itemIndex: index });
      } else {
        result.manualTotal += points;
        const mark = selfMarks[key];
        if (!Number.isFinite(mark)) result.pending += points;
        else {
          const earned = Math.max(0, Math.min(points, mark));
          result.manual += earned;
          if (earned < points) result.wrong.push({ groupId: group.id, itemIndex: index });
        }
      }
    });
  }
  result.earned = result.auto + result.manual;
  return result;
}
