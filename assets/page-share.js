// A page link only: learning answers and account state never enter the payload.
function pageLink() {
  const url = new URL(location.href);
  const mode = url.searchParams.get('mode');
  url.search = '';
  if (mode && [...document.querySelectorAll('[data-reading-mode], [data-mode]')].some(control =>
    control.dataset.readingMode === mode || control.dataset.mode === mode)) url.searchParams.set('mode', mode);
  try {
    if (!url.hash || !document.getElementById(decodeURIComponent(url.hash.slice(1)))) url.hash = '';
  } catch { url.hash = ''; }
  return url.href;
}

function start() {
  const footer = document.querySelector('body > footer');
  if (!footer || footer.querySelector('[data-page-share]')) return;
  const container = document.createElement('div');
  container.className = 'page-share';
  container.dataset.pageShare = '';
  container.innerHTML = '<button type="button" class="page-share-button">分享此頁</button><p class="page-share-status" role="status" aria-live="polite"></p><label class="page-share-manual" hidden>此頁連結<input type="text" readonly aria-label="此頁連結"></label>';
  footer.append(container);
  const button = container.querySelector('button');
  const status = container.querySelector('[role="status"]');
  const manual = container.querySelector('label');
  const input = container.querySelector('input');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '';
    manual.hidden = true;
    const url = pageLink();
    try {
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: document.title, url });
          status.textContent = '已開啟分享';
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = '已複製連結';
      } catch {
        input.value = url;
        manual.hidden = false;
        status.textContent = '請複製以下連結';
        input.focus();
        input.select();
      }
    } finally { button.disabled = false; }
  });
}

// Existing lesson setup appends source credits at DOMContentLoaded. Place the
// action after that setup, including when this imported module arrives early.
if (document.readyState === 'complete') start();
else {
  document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0), { once: true });
  window.addEventListener('load', start, { once: true });
}
