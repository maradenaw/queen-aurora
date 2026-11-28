// Queen Aurora — komponen tampilan bersama
import { t } from './i18n.js';
export const A = {}; // diisi app.js: player, engine, settings, vis, go(), save()

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function fmtTime(s) {
  if (!isFinite(s) || s == null || s < 0) return '–:––';
  s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}
export const fmtLong = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60); return h ? t('{h} jam {m} mnt', { h, m }) : t('{m} mnt', { m }); };
export const fmtBytes = (b) => !b ? '0 B' : b < 1e6 ? (b / 1e3).toFixed(0) + ' KB' : b < 1e9 ? (b / 1e6).toFixed(1) + ' MB' : (b / 1e9).toFixed(2) + ' GB';

const P = {
  home: 'M12 3 3 10v11h6v-6h6v6h6V10z',
  library: 'M4 4h2v16H4zm4 0h2v16H8zm4.5.3 1.9-.6 5.1 15.9-1.9.6z',
  album: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 14.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-5.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  artist: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4 0-8 2-8 5v2h16v-2c0-3-4-5-8-5z',
  song: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z',
  playlist: 'M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14-4v6.2a3 3 0 1 0 2 2.8V12h3v-2z',
  heart: 'M12 21s-7.5-4.6-9.6-9.3C1 8.4 3.2 5 6.6 5c2 0 3.4 1.1 4.4 2.5C12 6.1 13.4 5 15.4 5 18.8 5 21 8.4 19.6 11.7 17.5 16.4 12 21 12 21z',
  heartO: 'M16.5 5c-1.7 0-3.3.9-4.5 2.3C10.8 5.9 9.2 5 7.5 5 4.4 5 2 7.4 2 10.5c0 4.3 4.5 7.8 10 12.5 5.5-4.7 10-8.2 10-12.5C22 7.4 19.6 5 16.5 5zm-4.4 15.4-.1.1-.1-.1C7.1 16.2 4 13.4 4 10.5 4 8.5 5.5 7 7.5 7c1.5 0 3 1 3.6 2.4h1.9C13.5 8 15 7 16.5 7c2 0 3.5 1.5 3.5 3.5 0 2.9-3.1 5.7-7.9 9.9z',
  history: 'M13 3a9 9 0 0 0-9 9H1l3.9 3.9L9 12H6a7 7 0 1 1 2.1 5l-1.4 1.4A9 9 0 1 0 13 3zm-1 5v5l4.3 2.5.7-1.2-3.5-2.1V8z',
  radio: 'M3.2 6.3 17.9 1l.7 1.9L7.8 6.8H20a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7.2zM7.5 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm9.5-6v-2h-2v2h-2v2h6v-2z',
  cloud: 'M19.4 10a7 7 0 0 0-13-2A5.5 5.5 0 0 0 6.5 19h12.7a4.5 4.5 0 0 0 .2-9z',
  settings: 'M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z',
  search: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z',
  play: 'M8 5.1v13.8a1 1 0 0 0 1.5.9l10.8-6.9a1 1 0 0 0 0-1.7L9.5 4.2A1 1 0 0 0 8 5.1z',
  pause: 'M7 5h3.5v14H7zm6.5 0H17v14h-3.5z',
  next: 'M6 18.1V5.9a.9.9 0 0 1 1.4-.8l8.6 6.1a1 1 0 0 1 0 1.6l-8.6 6.1a.9.9 0 0 1-1.4-.8zM17 5h2v14h-2z',
  prev: 'M18 5.9v12.2a.9.9 0 0 1-1.4.8L8 12.8a1 1 0 0 1 0-1.6l8.6-6.1a.9.9 0 0 1 1.4.8zM5 5h2v14H5z',
  shuffle: 'M10.6 9.2 5.4 4 4 5.4l5.2 5.2zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4zm.3 9.4-1.4 1.4 3.1 3.1-2 2.1H20v-5.5l-2 2z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z',
  queue: 'M3 5h13v2H3zm0 4h13v2H3zm0 4h9v2H3zm12 0v8l6-4z',
  volume: 'M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z',
  mute: 'M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.5 2.4v-.6zm2.5 0c0 .9-.2 1.8-.5 2.6l1.5 1.5A9 9 0 0 0 14 3.2v2.1a7 7 0 0 1 5 6.7zM4.3 3 3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.2a7 7 0 0 1-2.3 1.2v2.1a9 9 0 0 0 3.7-1.8l2 2 1.3-1.3zM12 4 9.9 6.1 12 8.2z',
  eq: 'M4 20h2v-7H4zm0-9h2V4H4zm5 9h2v-3H9zm0-5h2V4H9zm5 5h2v-9h-2zm0-11h2V4h-2zm5 11h2v-5h-2zm0-7h2V4h-2zM3 12h4v-1H3zm5 4h4v-1H8zm5-6h4V9h-4zm5 4h4v-1h-4z',
  mini: 'M19 7h-8v6h8zm2-4H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18z',
  expand: 'M7 14H5v5h5v-2H7zm-2-4h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z',
  down: 'M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z',
  back: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  more: 'M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
  folder: 'M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm-1 7V3.5L18.5 9zM12 18a2 2 0 1 1 1-3.7V10h3v2h-2v4a2 2 0 0 1-2 2z',
  close: 'M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  star: 'M12 17.3 18.2 21l-1.6-7 5.4-4.7-7.2-.6L12 2 9.2 8.7 2 9.3l5.5 4.7L5.8 21z',
  starO: 'M22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2l5.5 4.7L5.8 21 12 17.3 18.2 21l-1.6-7.1zM12 15.4l-3.8 2.3 1-4.3-3.3-2.9 4.4-.4L12 6.1l1.7 4 4.4.4-3.3 2.9 1 4.3z',
  drag: 'M9 4h2v2H9zm4 0h2v2h-2zM9 9h2v2H9zm4 0h2v2h-2zm-4 5h2v2H9zm4 0h2v2h-2zm-4 5h2v2H9zm4 0h2v2h-2z',
  lyrics: 'M4 4h16v2H4zm0 4h10v2H4zm0 4h16v2H4zm0 4h10v2H4zm14-1v-3h2v5a2 2 0 1 1-2-2z',
  info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z',
  timer: 'M15 1H9v2h6zm-4 13h2V8h-2zm8-6.6 1.4-1.4-1.4-1.4L17.6 6A9 9 0 1 0 19 7.4zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
  visual: 'M3 17h2v4H3zm4-5h2v9H7zm4-4h2v13h-2zm4 3h2v10h-2zm4-7h2v17h-2z',
  crown: 'M3 8.5 7.5 12 12 5l4.5 7L21 8.5 19 18H5zM5 20h14v2H5z',
  download: 'M19 9h-4V3H9v6H5l7 7zM5 18v2h14v-2z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
  trash: 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z',
  refresh: 'M17.6 6.4A8 8 0 1 0 19.7 14h-2.1a6 6 0 1 1-1.4-6.2L13 11h7V4z',
  speaker: 'M17 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm-5 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm0 16a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  warning: 'M1 21h22L12 2zm12-3h-2v-2h2zm0-4h-2v-4h2z',
  image: 'M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM8.5 13.5l2.5 3 3.5-4.5 4.5 6H5z',
  stop: 'M6 6h12v12H6z',
  install: 'M5 20h14v-2H5zm7-3 5-5h-3V4h-4v8H7z',
  up: 'M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z',
  external: 'M14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3zm5 16H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z',
  link: 'M3.9 12A3.1 3.1 0 0 1 7 8.9h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12zM8 13h8v-2H8zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10z',
};
export const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n] || ''}"/></svg>`;

// ---------------------------------------------------------------- toast
let toastT;
export function toast(msg, ms = 3200) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------------------------------------------------------------- sheet (dialog) — bawah di HP, tengah di desktop
export function sheet(html, { title = '', wide = false, onClose } = {}) {
  const root = $('#sheet');
  root.innerHTML = `<div class="sheet-back" data-close></div><div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="${t('Tutup')}">${icon('close')}</button></div>
    <div class="sheet-body">${html}</div></div>`;
  root.classList.add('open');
  const close = () => { root.classList.remove('open'); root.innerHTML = ''; document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  const body = root.querySelector('.sheet-body');
  setTimeout(() => (body.querySelector('input:not([type=range]):not([type=checkbox]),select,button.primary') || root.querySelector('.sheet')).focus?.(), 30);
  return { body, close };
}

/** Kotak isian sederhana (pengganti prompt bawaan). */
export function ask(title, { value = '', placeholder = '', ok = t('Simpan') } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(`<form class="ask"><input class="field" value="${esc(value)}" placeholder="${esc(placeholder)}" required><div class="row-end"><button type="button" class="btn" data-x>${t('Batal')}</button><button class="btn primary">${esc(ok)}</button></div></form>`, { title, onClose: () => { if (!done) resolve(null); } });
    const f = s.body.querySelector('form'); const inp = f.querySelector('input'); inp.focus(); inp.select();
    f.addEventListener('submit', (e) => { e.preventDefault(); done = true; s.close(); resolve(inp.value.trim()); });
    f.querySelector('[data-x]').onclick = () => s.close();
  });
}
export function confirmBox(title, text, { ok = t('Ya'), danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(`<p class="muted">${esc(text)}</p><div class="row-end"><button class="btn" data-x>${t('Batal')}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button></div>`, { title, onClose: () => { if (!done) resolve(false); } });
    s.body.querySelector('[data-x]').onclick = () => s.close();
    s.body.querySelector('[data-ok]').onclick = () => { done = true; s.close(); resolve(true); };
  });
}

// ---------------------------------------------------------------- menu konteks
export function menu(anchor, items) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.filter(Boolean).map((it, i) => it === '-' ? '<hr>' : `<button role="menuitem" data-i="${i}" ${it.disabled ? 'disabled' : ''} class="${it.danger ? 'danger' : ''}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span></button>`).join('');
  document.body.appendChild(m);
  const list = items.filter(Boolean);
  m.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; closeMenu(); list[+b.dataset.i].action(); });
  const r = anchor.getBoundingClientRect(); const mw = m.offsetWidth, mh = m.offsetHeight;
  let x = r.right - mw, y = r.bottom + 4;
  if (x < 8) x = Math.min(r.left, innerWidth - mw - 8); if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 4);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escK); }, 0);
  m.querySelector('button')?.focus();
}
function outside(e) { if (!e.target.closest('.menu')) closeMenu(); }
function escK(e) { if (e.key === 'Escape') closeMenu(); }
export function closeMenu() { $$('.menu').forEach(m => m.remove()); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escK); }

// ---------------------------------------------------------------- daftar virtual (ringan untuk ribuan lagu)
export function virtualList(container, items, renderRow, { rowH = 60 } = {}) {
  container.classList.add('vlist');
  container.innerHTML = `<div class="vl-space" style="height:${items.length * rowH}px"></div>`;
  const space = container.firstChild; let last = '';
  const scroller = container.closest('.scroll') || container;
  const draw = () => {
    const off = scroller === container ? 0 : container.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const top = Math.max(0, scroller.scrollTop - off);
    const vh = scroller.clientHeight || innerHeight;
    const a = Math.max(0, Math.floor(top / rowH) - 8), b = Math.min(items.length, Math.ceil((top + vh) / rowH) + 8);
    const key = a + ':' + b; if (key === last) return; last = key;
    space.innerHTML = items.slice(a, b).map((it, k) => `<div class="vl-row" style="transform:translateY(${(a + k) * rowH}px);height:${rowH}px" data-idx="${a + k}">${renderRow(it, a + k)}</div>`).join('');
    container.dispatchEvent(new Event('rendered'));
  };
  scroller.addEventListener('scroll', draw, { passive: true });
  const ro = new ResizeObserver(draw); ro.observe(scroller);
  draw();
  return { redraw: () => { last = ''; draw(); }, destroy: () => { scroller.removeEventListener('scroll', draw); ro.disconnect(); } };
}

// ---------------------------------------------------------------- sampul (dimuat malas)
export async function fillArt(root) {
  const { library } = await import('./library.js');
  for (const el of root.querySelectorAll('[data-art]:not([data-loaded])')) {
    el.dataset.loaded = '1';
    const t = library.get(el.dataset.art); if (!t) continue;
    library.artUrl(t).then(u => { if (u) { el.style.backgroundImage = `url("${u}")`; el.classList.add('has-art'); } });
  }
}

// ---------------------------------------------------------------- geser untuk mengurutkan (mouse & sentuh)
export function sortable(list, onMove) {
  let drag = null;
  list.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.drag'); if (!h) return;
    const row = h.closest('[data-index]'); if (!row) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId);
    const rows = [...list.querySelectorAll('[data-index]')];
    drag = { row, from: +row.dataset.index, y0: e.clientY, rows, h: row.offsetHeight, to: +row.dataset.index };
    row.classList.add('dragging');
    const move = (ev) => {
      const dy = ev.clientY - drag.y0; row.style.transform = `translateY(${dy}px)`;
      drag.to = Math.max(0, Math.min(rows.length - 1, drag.from + Math.round(dy / drag.h)));
      rows.forEach((r, i) => { if (r === row) return; let s = 0; if (drag.from < drag.to && i > drag.from && i <= drag.to) s = -drag.h; if (drag.from > drag.to && i < drag.from && i >= drag.to) s = drag.h; r.style.transform = s ? `translateY(${s}px)` : ''; });
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      rows.forEach(r => (r.style.transform = '')); row.classList.remove('dragging');
      if (drag.to !== drag.from) onMove(drag.from, drag.to); drag = null;
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
}

export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function pickFile(accept, multiple = false) {
  return new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => res([...i.files]); i.click(); });
}
