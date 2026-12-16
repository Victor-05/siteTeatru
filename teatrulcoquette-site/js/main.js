// Teatrul Coquette — interacțiuni (meniu, filtre, program actualizat, galerie, video)
import { upcoming, eventList, dateList } from './program.mjs';

const root = document.documentElement.dataset.root || '';

/* ---------- Meniu mobil ---------- */
const toggle = document.querySelector('.nav-toggle');
const nav = document.getElementById('site-nav');
if (toggle && nav) {
  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    document.body.classList.toggle('nav-open', open);
  };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { setOpen(false); toggle.focus(); } });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  matchMedia('(min-width: 1024px)').addEventListener('change', () => setOpen(false));
}

/* ---------- Filtre (catalog și program) ---------- */
document.querySelectorAll('[data-filter-scope]').forEach((scope) => {
  const items = () => scope.querySelectorAll('[data-status], [data-cat]');
  const state = {};
  const groups = scope.querySelectorAll('[data-filter-group]');
  const apply = () => {
    let shown = 0;
    scope.querySelectorAll(scope.dataset.filterItems || '.card').forEach((el) => {
      const ok = Object.entries(state).every(([k, v]) => v === 'toate' || (el.dataset[k] || '').split(' ').includes(v));
      el.hidden = !ok;
      if (ok) shown++;
    });
    // ascunde titlurile de lună rămase fără reprezentații
    scope.querySelectorAll('.month-title').forEach((h) => {
      const list = h.nextElementSibling;
      const any = list && [...list.children].some((li) => !li.hidden);
      h.hidden = !any; if (list) list.hidden = !any;
    });
    const empty = scope.querySelector('[data-filter-empty]');
    if (empty) empty.hidden = shown > 0;
    const count = scope.querySelector('[data-filter-count]');
    if (count) count.textContent = shown === 1 ? '1 spectacol' : `${shown} spectacole`;
  };
  groups.forEach((g) => {
    const key = g.dataset.filterGroup;
    const pressed = g.querySelector('[aria-pressed="true"]');
    state[key] = pressed ? pressed.dataset.value : 'toate';
    g.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b) return;
      g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      state[key] = b.dataset.value;
      if (key === 'status') history.replaceState(null, '', b.dataset.value === 'stagiune' ? location.pathname : '#' + b.dataset.value);
      apply();
    });
  });
  // permite linkuri de tipul spectacole/#arhiva
  const hash = location.hash.slice(1);
  if (hash) {
    const b = scope.querySelector(`[data-filter-group="status"] button[data-value="${CSS.escape(hash)}"]`);
    if (b) b.click();
  }
  scope._applyFilters = apply;
  apply();
});

/* ---------- Program actualizat din data/program.json ---------- */
const programTargets = document.querySelectorAll('[data-program]');
if (programTargets.length) {
  let shows = {};
  try { shows = JSON.parse(document.getElementById('shows-map')?.textContent || '{}'); } catch { /* nimic */ }
  fetch(root + 'data/program.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((data) => {
      const all = upcoming(data.evenimente || [], new Date());
      programTargets.forEach((el) => {
        let list = all;
        if (el.dataset.show) list = list.filter((e) => e.spectacol === el.dataset.show);
        if (el.dataset.cat) list = list.filter((e) => ((shows[e.spectacol] || {}).categorie || e.categorie || 'adulti') === el.dataset.cat);
        if (el.dataset.limit) list = list.slice(0, Number(el.dataset.limit));
        const box = el.closest('[data-program-box]');
        if (!list.length) {
          el.innerHTML = '';
          if (box) box.querySelector('[data-program-empty]')?.removeAttribute('hidden');
          return;
        }
        box?.querySelector('[data-program-empty]')?.setAttribute('hidden', '');
        el.innerHTML = el.dataset.program === 'dates'
          ? dateList(list, root)
          : eventList(list, shows, root, { months: 'months' in el.dataset, thumbs: 'thumbs' in el.dataset });
        el.closest('[data-filter-scope]')?._applyFilters?.();
      });
    })
    .catch(() => { /* rămâne lista generată la construire */ });
}

/* ---------- Video YouTube, încărcat doar la click ---------- */
document.querySelectorAll('.yt button[data-yt]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.yt;
    const start = btn.dataset.start ? `&start=${btn.dataset.start}` : '';
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0${start}`;
    f.title = btn.getAttribute('aria-label') || 'Video YouTube';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    f.allowFullscreen = true;
    btn.replaceWith(f);
    f.focus();
  });
});

/* ---------- Galerie foto (lightbox) ---------- */
const galleries = document.querySelectorAll('[data-gallery]');
if (galleries.length && 'HTMLDialogElement' in window) {
  const dlg = document.createElement('dialog');
  dlg.className = 'lightbox';
  dlg.setAttribute('aria-label', 'Galerie foto');
  dlg.innerHTML = `<button class="lb-btn lb-close" type="button" aria-label="Închide galeria">×</button>
    <button class="lb-btn lb-prev" type="button" aria-label="Fotografia anterioară">‹</button>
    <button class="lb-btn lb-next" type="button" aria-label="Fotografia următoare">›</button>
    <figure><img alt=""><figcaption></figcaption></figure>`;
  document.body.append(dlg);
  const img = dlg.querySelector('img');
  const cap = dlg.querySelector('figcaption');
  let links = [];
  let i = 0;
  const show = (n) => {
    i = (n + links.length) % links.length;
    const a = links[i];
    img.src = a.href;
    img.alt = a.querySelector('img')?.alt || '';
    cap.textContent = `${img.alt} (${i + 1}/${links.length})`;
  };
  galleries.forEach((g) => g.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    links = [...g.querySelectorAll('a')];
    show(links.indexOf(a));
    dlg.showModal();
  }));
  dlg.querySelector('.lb-close').addEventListener('click', () => dlg.close());
  dlg.querySelector('.lb-prev').addEventListener('click', () => show(i - 1));
  dlg.querySelector('.lb-next').addEventListener('click', () => show(i + 1));
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.tagName === 'FIGURE') dlg.close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(i - 1);
    if (e.key === 'ArrowRight') show(i + 1);
  });
  let x0 = null;
  dlg.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  dlg.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1));
    x0 = null;
  });
}

/* ---------- Anul curent în subsol ---------- */
document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
