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

  /* A PDF with the answers in it that can still be typed in offline.
     pdf/workbook.pdf holds the same pages with an empty box for every field here. */
  const loadLib = () => window.PDFLib ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'pdf/pdf-lib.min.js'; s.onload = ok; s.onerror = no;
    document.head.append(s);
  });
  const SIZE = 9.5, SMALLEST = 5, PAD = 3, LEAD = 1.2;
  function wrap(text, width, measure) {
    return text.split('\n').flatMap(par => {
      const lines = [];
      let line = '';
      par.split(/(?<=\s)/).forEach(word => {
        if (line && measure((line + word).trimEnd()) > width) { lines.push(line.trimEnd()); line = ''; }
        while (measure(word.trimEnd()) > width) {
          let n = 1;
          while (measure(word.slice(0, n + 1)) <= width) n++;
          lines.push(word.slice(0, n)); word = word.slice(n);
        }
        line += word;
      });
      return [...lines, line.trimEnd()].map(t => ({ text: t, rtl: /^[^A-Za-z\u0590-\u08ff]*[\u0590-\u08ff]/.test(par) }));
    });
  }
  async function fillText(doc, field, text, font) {
    const { PDFName } = PDFLib;
    const widget = field.acroField.getWidgets()[0];
    const { width, height } = widget.getRectangle();
    const area = field.isMultiline();
    const pen = document.createElement('canvas').getContext('2d');
    let plain = true;
    try { font.encodeText(text.replace(/\n/g, ' ')); } catch (e) { plain = false; } // Arabic, emoji and the like
    const face = s => `${s}px Inter, Arial, sans-serif`;
    let size = SIZE, lines;
    for (; ; size -= .5) {
      pen.font = face(size);
      const measure = plain ? t => font.widthOfTextAtSize(t, size) : t => pen.measureText(t).width;
      lines = area ? wrap(text, width - 2 * PAD - 1, measure) : wrap(text, Infinity, measure);
      const fits = area ? lines.length * size * LEAD <= height - 2 * PAD : measure(text) <= width - 2 * PAD;
      if (fits || size <= SMALLEST) break;
    }
    field.setText(text);
    field.setFontSize(size);
    if (plain) {
      const top = area ? height - PAD - size : (height - size * .72) / 2;
      const ops = lines.map((l, i) => `1 0 0 1 ${PAD} ${(top - i * size * LEAD).toFixed(2)} Tm ${font.encodeText(l.text)} Tj`).join('\n');
      return draw({ Font: { F: font.ref } }, `BT 0.137 0.122 0.125 rg /F ${size} Tf\n${ops}\nET`);
    }
    // The browser draws scripts that the PDF fonts can't, joined and in the right order
    const tall = area ? Math.min(height, lines.length * size * LEAD + 2 * PAD) : height, k = 4;
    pen.canvas.width = Math.ceil(width * k); pen.canvas.height = Math.ceil(tall * k);
    pen.scale(k, k); pen.font = face(size); pen.fillStyle = '#231f20'; pen.textBaseline = area ? 'alphabetic' : 'middle';
    lines.forEach((l, i) => {
      pen.direction = l.rtl ? 'rtl' : 'ltr'; pen.textAlign = l.rtl ? 'right' : 'left';
      pen.fillText(l.text, l.rtl ? width - PAD : PAD, area ? PAD + size + i * size * LEAD : height / 2);
    });
    const image = await doc.embedPng(pen.canvas.toDataURL('image/png'));
    return draw({ XObject: { I: image.ref } }, `q ${width} 0 0 ${tall} 0 ${height - tall} cm /I Do Q`);

    function draw(Resources, ops) {
      const look = doc.context.stream(`/Tx BMC q 0 0 ${width} ${height} re W n\n${ops}\nQ EMC`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height], Resources });
      widget.dict.set(PDFName.of('AP'), doc.context.obj({ N: doc.context.register(look) }));
    }
  }
  async function makePdf() {
    const [res] = await Promise.all([fetch('pdf/workbook.pdf'), loadLib(), document.fonts && document.fonts.ready]);
    if (!res.ok) throw new Error('No workbook PDF');
    const doc = await PDFLib.PDFDocument.load(await res.arrayBuffer());
    const form = doc.getForm();
    const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    for (const f of fields) {
      if (f.type === 'radio') { if (f.checked) form.getRadioGroup(f.name).select(f.value); }
      else if (f.type === 'checkbox') { if (f.checked) form.getCheckBox(f.name).check(); }
      else if (f.value.trim()) await fillText(doc, form.getTextField(f.name), f.value.replace(/\r/g, '').replace(/\t/g, '  ').trimEnd(), font);
    }
    return new Blob([await doc.save({ updateFieldAppearances: false })], { type: 'application/pdf' });
  }
  $$('[data-pdf]').forEach(b => b.addEventListener('click', async () => {
    if (b.disabled) return;
    const label = b.textContent;
    b.disabled = true; b.textContent = 'Preparing…';
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await makePdf());
      a.download = 'AI Playbook workbook.pdf';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say('PDF saved to your downloads');
    } catch (e) { window.print(); } // still a copy to keep if the download can't be made
    b.disabled = false; b.textContent = label;
  }));

  /* Print */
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
