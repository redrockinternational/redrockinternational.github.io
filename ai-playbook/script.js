(function () {
  'use strict';
  const KEY = 'redrock-ai-playbook-v1';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const status = $('#status');
  const say = (text, warn) => { status.textContent = text; status.classList.toggle('warn', !!warn); };
  $('#workbook').addEventListener('submit', e => e.preventDefault());

  /* Copy buttons */
  async function copy(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const t = document.createElement('textarea');
      t.value = text; t.style.cssText = 'position:fixed;opacity:0';
      document.body.append(t); t.select();
      try { ok = document.execCommand('copy'); } catch (e2) { /* reported on the button */ }
      t.remove(); btn.focus();
    }
    btn.textContent = ok ? 'Copied' : 'Select the text to copy';
    setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
  }
  function addCopy(parent, getText) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'copy'; b.textContent = 'Copy';
    b.addEventListener('click', () => copy(getText().trim(), b));
    parent.append(b);
  }
  $$('.prompt:not(.risky)').forEach(p => addCopy($('figcaption', p), () => $('blockquote', p).textContent));
  $$('.copyfield').forEach(p => addCopy(p, () => $('textarea', p).value));

  /* Text boxes grow with the answer */
  const areas = $$('textarea');
  function grow(t) {
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 1 + 'px';
  }
  const growAll = () => areas.forEach(t => { if (t.value) grow(t); else t.style.height = ''; });

  /* Save on this device */
  const fields = $$('#workbook [name]');
  const tick = f => f.type === 'radio' || f.type === 'checkbox';
  function save() {
    const data = {};
    fields.forEach(f => {
      if (tick(f)) { if (f.checked) data[f.name] = f.value; } else if (f.value.trim()) data[f.name] = f.value;
    });
    try { localStorage.setItem(KEY, JSON.stringify(data)); say('Saved on this device'); } catch (e) { say('Not saving: keep a PDF', true); }
  }
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || '{}');
    fields.forEach(f => {
      if (!(f.name in data)) return;
      if (tick(f)) f.checked = f.value === data[f.name]; else f.value = data[f.name];
    });
    if (Object.keys(data).length) say('Your answers are back');
  } catch (e) { say('Not saving: keep a PDF', true); }

  /* Page 12: the full prompt writes itself until it is edited by hand */
  const parts = ['c', 'l', 'e', 'a', 'r'].map(x => $(`[name="p12-${x}"]`));
  const full = $('[name="p12-full"]');
  const compose = () => parts.map(p => p.value.trim()).filter(Boolean).join('\n');
  let last = compose();

  let timer;
  document.addEventListener('input', e => {
    const f = e.target;
    if (!f.name) return;
    if (f.tagName === 'TEXTAREA') grow(f);
    if (parts.includes(f)) {
      const now = compose();
      if (!full.value.trim() || full.value === last) { full.value = now; grow(full); }
      last = now;
    }
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; save(); }, 300);
  });
  window.addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); timer = null; save(); } });

  let width = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; growAll(); } });
  growAll();
  if (document.fonts) document.fonts.ready.then(growAll);

  /* Page picker */
  const pages = $$('.page[id]');
  const go = $('#go');
  let current = 1;
  function open(n) {
    n = Math.max(1, Math.min(pages.length, n));
    history.replaceState(null, '', '#p' + n);
    pages[n - 1].scrollIntoView();
  }
  go.addEventListener('change', () => open(+go.value));
  $('#prev').addEventListener('click', () => open(current - 1));
  $('#next').addEventListener('click', () => open(current + 1));
  const watch = new IntersectionObserver(list => list.forEach(e => {
    if (e.isIntersecting) { current = +e.target.id.slice(1); go.value = current; }
  }), { rootMargin: '-20% 0px -79% 0px' });
  pages.forEach(p => watch.observe(p));

  /* A link such as #p17 stays on its page while fonts and images arrive */
  let moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => window.addEventListener(t, () => { moved = true; }, { once: true, passive: true }));
  const settle = () => {
    const target = /^#p\d+$/.test(location.hash) && $(location.hash);
    if (target && !moved) target.scrollIntoView();
  };
  settle();
  window.addEventListener('load', settle);
  if (document.fonts) document.fonts.ready.then(settle);

  /* PDF */
  $$('[data-print]').forEach(b => b.addEventListener('click', () => window.print()));
  window.addEventListener('load', () => $$('img[loading]').forEach(i => { i.loading = 'eager'; })); // ready before anyone prints
  window.addEventListener('beforeprint', growAll);
  window.addEventListener('afterprint', growAll);

  /* Clear needs a second tap */
  const wipe = $('#wipe');
  let armed;
  wipe.addEventListener('click', () => {
    if (!armed) {
      wipe.textContent = 'Tap again to erase everything';
      armed = setTimeout(() => { armed = null; wipe.textContent = 'Clear my answers'; }, 4000);
      return;
    }
    clearTimeout(timer); timer = null;
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ }
    $('#workbook').reset();
    history.replaceState(null, '', location.pathname);
    location.reload();
  });
})();
