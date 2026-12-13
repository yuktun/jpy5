(() => {
  const settings = document.getElementById('book-card-settings');
  const settingsButton = document.querySelector('[data-card-settings]');
  settingsButton.addEventListener('click', () => settings.showModal());
  settings.addEventListener('close', () => settingsButton.focus({ preventScroll: true }));

  const listButton = document.querySelector('[data-vocab-list-toggle]');
  if (!listButton) return;

  const cardsButton = document.querySelector('[data-vocab-cards]');
  const page = document.querySelector('.book-vocabulary');
  const list = document.getElementById('book-vocab-list');
  const search = document.getElementById('vocab-search');
  const adverbs = document.getElementById('teacher-adverbs');
  const sources = document.getElementById('vocab-sources');
  const desktop = matchMedia('(min-width: 960px)');
  const cardFront = document.getElementById('vocab-card-front');
  const measurement = document.createElement('canvas').getContext('2d');

  function fitWord() {
    const word = cardFront.querySelector('h2[lang="ja"]');
    const available = cardFront.clientWidth;
    if (!word || !available || !measurement) return;
    word.style.removeProperty('font-size');
    const style = getComputedStyle(word);
    const base = parseFloat(style.fontSize);
    measurement.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const width = measurement.measureText(word.textContent).width;
    if (width <= available) return;
    const minimum = desktop.matches ? 40 : 32;
    word.style.fontSize = `${Math.max(minimum, Math.floor(base * (available - 2) / width))}px`;
  }

  function showList(open) {
    list.hidden = !open;
    page.classList.toggle('is-list-open', open);
    cardsButton.setAttribute('aria-pressed', String(!open));
    listButton.setAttribute('aria-pressed', String(open));
  }

  function showSupplement(target) {
    adverbs.hidden = !adverbs.contains(target);
    sources.hidden = !sources.contains(target);
    if (target === adverbs && adverbs instanceof HTMLDetailsElement) adverbs.open = true;
  }

  function hashTarget() {
    return document.getElementById(location.hash.slice(1));
  }

  function followHash() {
    let target = hashTarget();
    const wordId = location.hash.match(/^#vocab-(\d+)$/)?.[1];
    if (!target && wordId && window.JPY5_VOCABULARY.items.some(item => String(item.id) === wordId)) {
      // An explicit word link takes precedence over filters that hide that row.
      search.value = '';
      document.getElementById('list-section').value = 'all';
      search.dispatchEvent(new Event('input'));
      target = hashTarget();
    }
    showSupplement(target);
    showList(list.contains(target));
    if (!list.contains(target) && !adverbs.contains(target) && !sources.contains(target)) return;
    // Vocabulary rows are rendered before this script. Reveal their enclosing
    // panel before scrolling, including links opened from another lesson.
    for (let disclosure = target.parentElement.closest('details'); disclosure; disclosure = disclosure.parentElement.closest('details')) {
      disclosure.open = true;
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }

  function selectView(open) {
    const target = hashTarget();
    if (list.contains(target) || adverbs.contains(target) || sources.contains(target)) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    showSupplement(null);
    showList(open);
    if (open) search.focus({ preventScroll: true });
  }
  cardsButton.addEventListener('click', () => selectView(false));
  listButton.addEventListener('click', () => selectView(true));
  page.querySelectorAll('.book-card-foot a[href^="#"]').forEach(link => {
    link.addEventListener('click', () => {
      if (location.hash === link.hash) followHash();
    });
  });
  desktop.addEventListener('change', () => {
    const focusWasInCard = page.querySelector('.vocab-card-column').contains(document.activeElement);
    if (focusWasInCard && !desktop.matches && !list.hidden) listButton.focus({ preventScroll: true });
  });
  addEventListener('hashchange', followHash);
  followHash();
  new MutationObserver(fitWord).observe(cardFront, { childList: true });
  if ('ResizeObserver' in window) new ResizeObserver(fitWord).observe(cardFront);
  document.fonts?.ready.then(fitWord);
  fitWord();
})();
