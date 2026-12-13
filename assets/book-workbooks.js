(() => {
  const settings = document.getElementById('book-card-settings');
  const settingsButton = document.querySelector('[data-card-settings]');
  settingsButton.addEventListener('click', () => settings.showModal());
  settings.addEventListener('close', () => settingsButton.focus({ preventScroll: true }));

  const listButton = document.querySelector('[data-vocab-list-toggle]');
  if (!listButton) return;

  const cardsButton = document.querySelector('[data-vocab-cards]');
  const adverbButton = document.querySelector('[data-vocab-adverbs]');
  const layout = document.querySelector('.vocab-complete-layout');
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

  function showView(target) {
    const open = list.contains(target);
    const notes = adverbs.contains(target);
    layout.hidden = notes;
    adverbs.hidden = !notes;
    for (const link of document.querySelectorAll('[data-lesson-target]')) {
      const path = link.getAttribute('href').split('#')[0];
      link.setAttribute('href', notes ? path + '#teacher-adverbs' : path);
    }
    sources.hidden = !sources.contains(target);
    list.hidden = !open;
    page.classList.toggle('is-list-open', open);
    cardsButton.setAttribute('aria-pressed', String(!open && !notes));
    adverbButton.setAttribute('aria-pressed', String(notes));
    listButton.setAttribute('aria-pressed', String(open));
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
    showView(target);
    if (!list.contains(target) && !adverbs.contains(target) && !sources.contains(target)) return;
    // Vocabulary rows are rendered before this script. Reveal their enclosing
    // panel before scrolling, including links opened from another lesson.
    for (let disclosure = target.parentElement.closest('details'); disclosure; disclosure = disclosure.parentElement.closest('details')) {
      disclosure.open = true;
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }

  function selectView(view) {
    const target = hashTarget();
    if (list.contains(target) || adverbs.contains(target) || sources.contains(target)) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    showView(view);
    if (view === list) search.focus({ preventScroll: true });
  }
  cardsButton.addEventListener('click', () => selectView(null));
  listButton.addEventListener('click', () => selectView(list));
  adverbButton.addEventListener('click', () => selectView(adverbs));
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
