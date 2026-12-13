import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { chooseReadingActivity, openReadingTools, showReadingWorkspace } from './reading-reader-test-helpers.mjs';

const root = process.cwd();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg' };
const fullSelector = '.reading-audio-workspace audio[controls]';
const clipSelector = 'audio[data-reading-paragraph-audio]';
const server = createServer(async (request, response) => {
  try {
    const path = resolve(root, `.${decodeURIComponent(new URL(request.url, 'http://localhost').pathname)}`);
    const extension = extname(path);
    if (!path.startsWith(root + sep) || !types[extension]) return response.writeHead(404).end();
    const bytes = await readFile(path);
    const headers = { 'Content-Type': types[extension] };
    if (extension === '.mp3') {
      headers['Accept-Ranges'] = 'bytes';
      const range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
        headers['Content-Range'] = `bytes ${start}-${end}/${bytes.length}`;
        return response.writeHead(206, headers).end(bytes.subarray(start, end + 1));
      }
    }
    response.writeHead(200, headers).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/`;
let browser;

async function waitForMedia(page, selector, { min = 0, max = Infinity, paused = false } = {}) {
  await page.waitForFunction(({ selector, min, max, paused }) => {
    const audio = document.querySelector(selector);
    return audio?.readyState >= 2 && !audio.seeking && audio.paused === paused &&
      audio.currentTime >= min && audio.currentTime <= max;
  }, { selector, min, max, paused });
}

function simulateBackground(page, event) {
  return page.evaluate(event => {
    if (event === 'pagehide') {
      window.dispatchEvent(new PageTransitionEvent(event));
      return;
    }
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event(event));
    delete document.hidden;
  }, event);
}

try {
  browser = await chromium.launch({ headless: true, channel: process.env.JPY5_BROWSER_CHANNEL || 'msedge' });
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const dock = page.locator('[data-reading-dock]');
  const play = dock.locator('[data-dock-play]');
  const progress = dock.locator('[data-dock-progress]');
  const loop = dock.locator('[data-dock-loop]');
  const full = dock.locator('[data-dock-full]');
  const clip = page.locator(clipSelector);
  const track = page.locator(fullSelector);

  for (let lesson = 13; lesson <= 20; lesson++) {
    await page.goto(`${base}chapter-${lesson}-reading.html`, { waitUntil: 'domcontentloaded' });
    assert.equal(await dock.count(), 1);
    assert.equal(await full.isVisible(), false);
    assert.match(await dock.locator('[data-dock-label]').innerText(), /原聲.*全文/);
    assert.equal(await clip.getAttribute('src'), await track.getAttribute('src'));
    await play.focus();
    await play.press('Space');
    await waitForMedia(page, fullSelector, { min: 0.1 });
    assert.equal(await play.getAttribute('aria-label'), '暫停全文');
    if (lesson === 13) {
      for (const event of ['visibilitychange', 'pagehide']) {
        await simulateBackground(page, event);
        assert.equal(await track.evaluate(audio => audio.paused), false, `Full track continues after ${event}`);
      }
    }
    await play.click();
    await waitForMedia(page, fullSelector, { paused: true });
    const duration = await track.evaluate(audio => audio.duration);
    if (lesson === 13) {
      const bar = await progress.boundingBox();
      const middleY = bar.y + bar.height / 2;
      await page.mouse.move(bar.x + 10, middleY);
      await page.mouse.down();
      await page.mouse.move(bar.x + bar.width * 0.42, middleY, { steps: 8 });
      await page.mouse.up();
      await waitForMedia(page, fullSelector, { min: duration * 0.40, max: duration * 0.44, paused: true });
      assert.match(await progress.getAttribute('aria-valuetext'), /^1:\d\d \/ 4:12$/);
      await progress.press('Home');
      await waitForMedia(page, fullSelector, { max: 0.1, paused: true });
      await progress.press('ArrowRight');
      await waitForMedia(page, fullSelector, { min: 0.1, paused: true });
    }

    const first = await page.evaluate(() => window.JPY5_READING_SENTENCE_AUDIO.sentences[0]);
    const sentence = page.locator(`[data-reading-sentence="${first.id}"]`);
    await dock.locator('[data-reading-playback-speed]').selectOption(lesson % 2 ? '2' : '1.25');
    await loop.click();
    assert.equal(await loop.getAttribute('aria-pressed'), 'true');
    await sentence.click();
    await waitForMedia(page, clipSelector, { min: first.start, max: first.start + 1 });
    assert.equal(await track.evaluate(audio => audio.paused), true);
    assert.equal(await play.getAttribute('aria-label'), '暫停本句');
    assert.match(await dock.locator('[data-dock-label]').innerText(), /第 1 段第 1 句/);
    assert.equal(await sentence.getAttribute('aria-pressed'), 'true');
    assert(Math.abs(Number(await progress.getAttribute('max')) - (first.end - first.start)) < 0.01);
    for (let replay = 0; replay < 2; replay++) {
      await clip.evaluate((audio, end) => { audio.currentTime = end - 0.18; }, first.end);
      await waitForMedia(page, clipSelector, { min: first.start, max: first.start + 1 });
      assert.equal(await sentence.getAttribute('aria-pressed'), 'true');
    }
    await loop.click();
    await clip.evaluate((audio, end) => { audio.currentTime = end - 0.18; }, first.end);
    await waitForMedia(page, clipSelector, { min: first.end - 0.04, max: first.end + 0.04, paused: true });
    assert.equal(await sentence.getAttribute('aria-pressed'), 'false');
    await play.click();
    await waitForMedia(page, clipSelector, { min: first.start, max: first.start + 1 });
    await full.click();
    await waitForMedia(page, fullSelector);
    assert.equal(await clip.evaluate(audio => audio.paused), true);
    assert.match(await dock.locator('[data-dock-label]').innerText(), /原聲.*全文/);
    assert.equal(await sentence.getAttribute('aria-pressed'), 'false');
    assert.equal(await full.isVisible(), false);
    await play.click();
    console.log(`PASS lesson ${lesson}: full-track playback, original sentence timing, repeated loop and return to full track`);
  }

  await page.goto(`${base}chapter-13-reading.html`, { waitUntil: 'domcontentloaded' });
  await dock.locator('[data-reading-playback-speed]').selectOption('0.5');
  const paragraph = page.locator('[data-reading-play="1"]');
  await paragraph.click();
  await waitForMedia(page, clipSelector, { min: 79.94, max: 80.94 });
  const original = await page.locator('[data-reading-paragraph="1"] .translation-original').elementHandle();
  for (const selector of ['[data-peek-paragraph="1"]', '[data-peek-notes="1"]', '[data-reader-translation]']) {
    await page.locator(selector).click();
    assert.equal(await paragraph.getAttribute('aria-pressed'), 'true');
    assert.equal(await clip.evaluate(audio => audio.paused), false);
  }
  await chooseReadingActivity(page, "quiz");
  const quiz = page.locator('[data-reader-quiz-form]');
  await quiz.locator('input[type="radio"]').first().check();
  await quiz.locator('[type="submit"]').click();
  await page.locator('[data-reader-quiz-next]').click();
  assert.equal(await paragraph.getAttribute('aria-pressed'), 'true');
  assert.equal(await clip.evaluate(audio => audio.paused), false);
  assert(await original.evaluate(element => element.isConnected));
  await play.click();
  await waitForMedia(page, clipSelector, { paused: true });
  const fraction = 0.45;
  const bar = await progress.boundingBox();
  await page.mouse.click(bar.x + bar.width * fraction, bar.y + bar.height / 2);
  const seeked = await clip.evaluate(audio => audio.currentTime);
  assert(seeked > 97 && seeked < 99, `Clip seeks within its range: ${seeked}`);
  await play.click();
  await waitForMedia(page, clipSelector, { min: seeked, max: seeked + 1 });
  console.log('PASS playback continues through translation, notes and quiz; clip scrubs and resumes in range');

  const toggle = page.locator('[data-reader-sentences]');
  const sentence = page.locator('[data-reading-sentence="1-1"]');
  await toggle.click();
  assert.equal(await paragraph.getAttribute('aria-pressed'), 'true', 'Turning off sentences preserves paragraph audio');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(await sentence.getAttribute('role'), null);
  assert.equal(await sentence.getAttribute('tabindex'), null);
  assert.equal(await sentence.getAttribute('title'), null);
  assert.notEqual(await sentence.evaluate(element => getComputedStyle(element).cursor), 'pointer');
  await sentence.click();
  await sentence.dispatchEvent('keydown', { key: 'Enter', bubbles: true });
  assert.equal(await paragraph.getAttribute('aria-pressed'), 'true');
  await toggle.click();
  await sentence.focus();
  await sentence.press('Enter');
  await waitForMedia(page, clipSelector, { min: 79.94, max: 80.94 });
  assert.equal(await sentence.getAttribute('aria-pressed'), 'true');
  await toggle.click();
  assert.equal(await clip.evaluate(audio => audio.paused), true);
  assert.equal(await sentence.getAttribute('aria-pressed'), null);
  assert.equal(await loop.isDisabled(), true);
  assert.equal(await full.isVisible(), false);
  console.log('PASS sentence off removes pointer, keyboard and active cues without affecting paragraph audio');

  await openReadingTools(page);
  await page.locator('[data-theme-select]').selectOption('dark');
  await page.locator('[data-reader-tools]').click();
  assert.equal(await dock.evaluate(element => getComputedStyle(element).colorScheme), 'dark');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert(await dock.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && rect.height <= 70;
    }), `Dock fits at ${width}px`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  assert(await page.locator('body > footer').evaluate(footer =>
    footer.getBoundingClientRect().bottom < document.querySelector('[data-reading-dock]').getBoundingClientRect().top));
  assert.deepEqual(errors, []);
  await page.close();

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block'
  });
  await phone.goto(`${base}chapter-13-reading.html`, { waitUntil: 'domcontentloaded' });
  await phone.locator('[data-dock-play]').tap();
  await waitForMedia(phone, fullSelector, { min: 0.1 });
  await showReadingWorkspace(phone, 'practice');
  assert.equal(await phone.locator(fullSelector).evaluate(audio => audio.paused), false);
  const touchBar = await phone.locator('[data-dock-progress]').boundingBox();
  await phone.touchscreen.tap(touchBar.x + touchBar.width / 2, touchBar.y + touchBar.height / 2);
  await waitForMedia(phone, fullSelector, { min: 123, max: 131 });
  await phone.locator('[data-dock-play]').tap();
  await waitForMedia(phone, fullSelector, { paused: true });
  await showReadingWorkspace(phone, 'original');
  await phone.locator('[data-peek-paragraph="1"]').tap();
  assert.equal(await phone.locator('#reader-translation-1').isVisible(), true);
  await phone.locator('[data-reading-sentence="1-1"]').tap();
  await waitForMedia(phone, clipSelector, { min: 79.94, max: 80.94 });
  assert.equal(await phone.locator('#reader-translation-1').isVisible(), true);
  assert(await phone.getByRole('button', { name: '返回全文播放' }).isVisible());
  assert((await phone.locator('[data-reading-dock]').boundingBox()).height <= 70);
  assert.equal(await phone.locator('[data-reading-sentence="1-1"]').getAttribute('aria-pressed'), 'true');
  await phone.locator('[data-reading-sentence="1-2"]').tap();
  await waitForMedia(phone, clipSelector, { min: 86.79, max: 87.79 });
  assert.equal(await phone.locator('[data-reading-sentence="1-1"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await phone.locator('[data-reading-sentence="1-2"]').getAttribute('aria-pressed'), 'true');
  for (const event of ['visibilitychange', 'pagehide']) {
    await simulateBackground(phone, event);
    assert.equal(await phone.locator(clipSelector).evaluate(audio => audio.paused), true, `Clip pauses after ${event}`);
    assert.equal(await phone.locator('[data-reading-sentence="1-2"]').getAttribute('aria-pressed'), 'false');
    await phone.locator('[data-reading-sentence="1-2"]').tap();
    await waitForMedia(phone, clipSelector, { min: 86.79, max: 87.79 });
  }
  console.log('PASS full-track background playback and clip cancellation retain their original behavior');

  const unavailable = route => route.abort();
  await phone.route('**/*.mp3', unavailable);
  await phone.reload({ waitUntil: 'domcontentloaded' });
  await phone.locator('[data-dock-play]').tap();
  await phone.waitForFunction(() => document.querySelector('[data-dock-label]')?.textContent.includes('請重試'));
  await phone.unroute('**/*.mp3', unavailable);
  await phone.locator('[data-dock-play]').tap();
  await waitForMedia(phone, fullSelector, { min: 0.1 });
  await phone.close();
  console.log('PASS dark mode, 320–1440px layout, touch seeking and inline translation on mobile, and full-track retry');
} finally {
  await browser?.close();
  await new Promise(done => server.close(done));
}
