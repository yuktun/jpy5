import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (request, response) => {
  const file = resolve(root, '.' + new URL(request.url, 'http://localhost').pathname);
  if (!file.startsWith(root + sep) || /(?:\.git|node_modules|private-migration)/.test(file)) return response.writeHead(403).end();
  try {
    const content = await readFile(file);
    response.setHeader('Content-Type', (types[extname(file)] || 'application/octet-stream') + '; charset=utf-8');
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ headless: true, channel: process.env.JPY5_BROWSER_CHANNEL || 'msedge' });
const capture = process.env.JPY5_SCREENSHOTS === '1';
const folder = 'tmp/year5-design';
if (capture) await mkdir(folder, { recursive: true });
const modules = ['vocabulary', 'notes', 'flashcards', 'quiz', 'history'];
const themes = ['light', 'dark'];
const errors = [];
const url = (lesson, module, hash = '') => `${base}chapter-${lesson}-${module}.html${hash}`;
const sameWidth = async (page, message) => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), message);
const theme = (page, name) => page.evaluate(name => window.JPY5.setTheme(name), name);
async function screenshots(page, label, name) {
  if (!capture) return;
  for (const color of themes) {
    await theme(page, color);
    await page.screenshot({ path: `${folder}/${name}-${label}-${color}.png` });
  }
}

try {
  for (const [label, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
    const mobile = label === 'mobile';
    const context = await browser.newContext({
      viewport: { width, height }, serviceWorkers: 'block', hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce',
    });
    await context.route('https://**/*', route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));

    for (let lesson = 13; lesson <= 20; lesson++) {
      for (const module of modules) {
        await page.goto(url(lesson, module));
        assert.equal(await page.locator('main h1').count(), 1, 'one heading per workbook');
        for (const color of themes) {
          await theme(page, color);
          await sameWidth(page, `lesson ${lesson}, ${module}, ${label}, ${color}`);
        }
        if (lesson === 15) await screenshots(page, label, module);
      }

      await page.goto(url(lesson, 'vocabulary'));
      const card = page.locator('#vocab-card'), list = page.locator('#book-vocab-list');
      const search = page.locator('#vocab-search'), toggle = page.locator('[data-vocab-list-toggle]');
      const cards = page.locator('[data-vocab-cards]');
      await card.waitFor();
      assert(await list.isHidden(), 'starts on one card');
      const bounds = await card.boundingBox();
      assert(mobile ? bounds.width > 330 : bounds.width >= 720 && bounds.width <= 800);
      const actions = await page.locator('.vocab-card-column .card-actions').boundingBox();
      assert(actions.y - (bounds.y + bounds.height) <= 16, 'actions directly follow the card');
      if (lesson === 15 && !mobile) {
        const word = page.locator('#vocab-card-front h2');
        assert(await word.evaluate(node => {
          const style = getComputedStyle(node);
          return node.getBoundingClientRect().height <= parseFloat(style.lineHeight) + 1;
        }), 'long first prompt fits on a desktop line');
      }

      const initialNumber = await page.locator('#vocab-card-number').textContent();
      await card.focus();
      await page.keyboard.press('ArrowRight');
      const cardNumber = await page.locator('#vocab-card-number').textContent();
      assert.notEqual(cardNumber, initialNumber);
      await page.keyboard.press('Space');
      assert(await page.locator('#vocab-card-back').isVisible(), 'keyboard flips vocabulary');
      await toggle.click();
      assert(await list.isVisible());
      assert.equal(await card.isVisible(), !mobile);
      assert(await search.evaluate(input => document.activeElement !== input), 'Opening the list must not focus search');
      await search.fill(lesson === 15 ? '落とす' : '生');
      const query = await search.inputValue();
      if (lesson === 15) await screenshots(page, label, 'vocabulary-list');
      await cards.click();
      assert(await page.locator('#vocab-card-back').isVisible());
      assert.equal(await page.locator('#vocab-card-number').textContent(), cardNumber);
      await toggle.click();
      assert.equal(await search.inputValue(), query);
      await toggle.click();
      assert(await list.isVisible());
      if (!mobile) {
        await page.locator('[data-card-settings]').click();
        await page.keyboard.press('Escape');
      }
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      assert.equal(await search.inputValue(), query);
      await page.locator('[data-vocab-adverbs]').click();
      assert(await card.isHidden() && await list.isHidden());
      assert(await page.locator('#teacher-adverbs').isVisible());
      await cards.click();
      assert(await page.locator('#teacher-adverbs').isHidden());
      assert.equal(await search.inputValue(), query);
      assert(await page.locator('#vocab-card-back').isVisible());
      assert(await list.isHidden());
      assert.equal(await cards.getAttribute('aria-pressed'), 'true');

      await page.locator('[data-card-settings]').click();
      assert(await page.locator('#book-card-settings').isVisible());
      await page.locator('[data-vocab-direction="reverse"]').press('Space');
      assert.equal(await page.locator('[data-vocab-direction="reverse"]').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Escape');
      assert(await page.locator('#book-card-settings').isHidden());
      assert(await page.locator('#vocab-card-front').isVisible());

      for (const hash of ['#vocab-list', '#vocab-1', '#teacher-adverbs', '#vocab-sources']) {
        await page.goto('about:blank');
        await page.goto(url(lesson, 'vocabulary', hash));
        await page.locator(hash).waitFor({ state: 'visible' });
        assert(await page.locator(hash).evaluate(node => node.getBoundingClientRect().top < innerHeight));
        if (hash === '#teacher-adverbs') assert(await page.locator('#teacher-adverbs > .teacher-adverb-grid:first-child').isVisible());
        await sameWidth(page, `lesson ${lesson}, ${hash}, ${label}`);
      }

      await page.goto(url(lesson, 'notes'));
      if (mobile) {
        await page.locator('.ch14-toc-trigger').tap();
        const sheet = page.locator('.ch14-toc-sheet');
        assert(await sheet.isVisible());
        await sheet.locator('a').nth(1).tap();
        assert(await sheet.isHidden());
        assert(await page.locator('.note-card h3:focus').count());
      } else {
        const link = page.locator('.book-notes-index-link').nth(1);
        const hash = await link.getAttribute('href');
        await link.click();
        await page.waitForURL(`**/*${hash}`);
        assert(await page.locator(hash).evaluate(node => node === document.activeElement));
        assert.equal(await page.locator(".book-notes-index").evaluate(el => Math.round(el.getBoundingClientRect().top)), 20);
        await page.locator(`.book-notes-index-link[href="${hash}"][aria-current="location"]`).waitFor();
      }

      await page.goto(url(lesson, 'history'));
      assert(await page.locator('#clear-history').isHidden());
      assert.equal(await page.locator('main a[href$="-quiz.html"]:visible').count(), 1);
      await page.locator('.empty-state a').click();
      await page.waitForURL(`**/chapter-${lesson}-quiz.html`);
      assert(await page.locator('#continue-quiz').isHidden());
      const match = await page.evaluate(() => window.JPY5_DATA.questions[0]);
      await page.locator('[data-pattern="all"]').click();
      await page.locator(`[data-pattern="${match.pattern}"]`).click();
      await page.locator('#start-quiz').click();
      const chooseWrong = (match.answer + 1) % match.options.length;
      await page.locator(`[data-answer="${chooseWrong}"]`).click();
      assert(await page.locator('#answer-explanation').isVisible());
      if (lesson === 15 && capture) await page.screenshot({ path: `${folder}/quiz-feedback-${label}.png` });
      await page.locator('#quit-quiz').click();
      const resume = page.locator('#continue-quiz');
      assert(await resume.isVisible());
      assert((await resume.boundingBox()).y < (await page.locator('#start-quiz').boundingBox()).y);
      if (lesson === 15 && capture) await page.screenshot({ path: `${folder}/quiz-resume-${label}.png` });
      await resume.click();
      const next = page.locator('#next-question');
      while (await next.isVisible()) {
        if (await next.isDisabled()) await page.locator('[data-answer]').first().click();
        const last = (await next.textContent()).includes('完成');
        await next.click();
        if (last) break;
      }
      await page.locator('#quiz-result').waitFor();
      assert(await page.locator('#retry-wrong').isVisible(), 'incorrect answers can be retried');
      await page.locator('#quiz-result a[href$="-history.html"]').click();
      await page.locator('.history-card summary').click();
      assert(await page.locator('.history-answer').first().isVisible());
      if (lesson === 15) await screenshots(page, label, 'history-filled');

      await page.goto(url(lesson, 'quiz'));
      await page.locator('[data-mode="exam"]').click();
      await page.locator('#start-quiz').click();
      await page.locator('[data-answer]').first().click();
      assert.equal(await page.locator('#answer-explanation').textContent(), '', 'exam feedback is delayed');
      assert.equal(await page.locator('#quiz-runner .exercise-question-help').count(), 0, 'exam help stays outside the runner');
      await sameWidth(page, `lesson ${lesson}, exam, ${label}`);
      if (lesson >= 18) {
        await page.locator('#quit-quiz').click();
        await page.locator('[data-mode="challenge"]').click();
        await page.locator('#start-quiz').click();
        assert.equal(await page.locator('#quiz-runner .exercise-question-help').count(), 0, 'challenge help waits for an answer');
        await page.locator('[data-answer]').first().click();
        assert(await page.locator('#quiz-runner .exercise-question-help').isVisible());
      }
      console.log(`Lesson ${lesson}: ${label} workbook, keyboard, links, attempt and feedback passed.`);
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
