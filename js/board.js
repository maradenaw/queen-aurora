// Queen Aurora — papan kampanye: banner bergantian di Beranda, Pustaka, Cari, Radio, dan Setelan.
// Isi diatur dari campaigns.json (bisa diganti tanpa rilis versi baru); daftar bawaan dipakai bila file belum termuat.
// Siap untuk iklan: label "Sponsor", gambar latar, tautan luar, dan tombol tutup, tanpa suara dan tanpa pop-up.
import { A, esc } from './ui.js';
import { caps } from './library.js';
import { t as T, LANG } from './i18n.js';

const ROTATE_MS = 7000;
const DEFAULTS = [
  { id: 'brand', page: 'home', art: 'crown', when: 'notInstalled', eyebrow: 'QUEEN AURORA MUSIC PLAYER', title: 'Your Music. Your World. Your Sound.', text: 'Satu aplikasi untuk musik pribadi Anda di HP dan laptop.', cta: 'Instal aplikasi', action: 'install',
    en: { title: 'Your Music. Your World. Your Sound.', text: 'One app for your personal music on phone and laptop.', cta: 'Install app' } },
  { id: 'quality', page: 'library', art: 'disc', eyebrow: 'KUALITAS SUARA', title: 'Dengar musik dalam kualitas aslinya', chips: ['FLAC', 'ALAC', 'WAV', 'Hi-Res'], cta: 'Tambah musik', action: 'add-music',
    en: { eyebrow: 'SOUND QUALITY', title: 'Hear your music in its original quality', cta: 'Add music' } },
  { id: 'search', page: 'search', art: 'search', eyebrow: 'TIPS', title: 'Temukan lagu dalam sekejap', text: 'Cari judul, artis, album, genre, bahkan tahun sekaligus.', cta: 'Mulai mencari', action: 'go:search',
    en: { eyebrow: 'TIP', title: 'Find any song in a moment', text: 'Search titles, artists, albums, genres, even years at once.', cta: 'Start searching' } },
  { id: 'radio', page: 'radio', art: 'radio', eyebrow: 'RADIO INTERNET', title: 'Radio Indonesia dan dunia, langsung', text: 'Gen FM, Prambors, RRI, hingga BBC dalam satu tempat.', cta: 'Jelajahi radio', action: 'go:radio',
    en: { eyebrow: 'INTERNET RADIO', title: 'Live radio from Indonesia and the world', text: 'Gen FM, Prambors, RRI, and the BBC in one place.', cta: 'Browse radio' } },
  { id: 'eq', page: 'settings', art: 'eq', eyebrow: 'EQUALIZER 10 BAND', title: 'Atur suara sesuai selera Anda', text: 'Preset siap pakai dan profil Audiophile untuk telinga yang teliti.', cta: 'Buka equalizer', action: 'eq',
    en: { eyebrow: '10-BAND EQUALIZER', title: 'Tune the sound to your taste', text: 'Ready-made presets and an Audiophile profile for careful ears.', cta: 'Open equalizer' } },
];
let list = DEFAULTS;
let timer = null, idx = 0, slides = [], closed = new Set();
const memo = {}; let lastPage = null, lastHost = null;

const MARK = '<svg viewBox="8 14 84 68" class="bd-mark" aria-hidden="true"><path d="M20 60 L26 30 L39 45 L50 20 L61 45 L74 30 L80 60" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><path d="M14 74 C26 64 38 84 50 74 S74 64 86 74" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>';
const ART = {
  crown: '<svg viewBox="8 14 84 68"><path d="M20 60 L26 30 L39 45 L50 20 L61 45 L74 30 L80 60" fill="none" stroke="#F2F1EC" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><path d="M14 74 C26 64 38 84 50 74 S74 64 86 74" fill="none" stroke="#d9b56a" stroke-width="4" stroke-linecap="round"/></svg>',
  disc: '<svg viewBox="0 0 110 96"><circle cx="55" cy="48" r="44" fill="none" stroke="rgba(242,241,236,.5)" stroke-width="2"/><circle cx="55" cy="48" r="30" fill="none" stroke="rgba(242,241,236,.25)" stroke-width="2"/><circle cx="55" cy="48" r="9" fill="#d9b56a"/></svg>',
  search: '<svg viewBox="0 0 100 96"><circle cx="42" cy="42" r="26" fill="none" stroke="#F2F1EC" stroke-width="6"/><path d="M62 62 L84 84" stroke="#d9b56a" stroke-width="8" stroke-linecap="round"/></svg>',
  radio: '<svg viewBox="0 0 110 96"><circle cx="55" cy="52" r="7" fill="#d9b56a"/><path d="M38 35 A24 24 0 0 0 38 69 M72 35 A24 24 0 0 1 72 69" fill="none" stroke="#F2F1EC" stroke-width="4" stroke-linecap="round"/><path d="M26 23 A40 40 0 0 0 26 81 M84 23 A40 40 0 0 1 84 81" fill="none" stroke="rgba(242,241,236,.45)" stroke-width="4" stroke-linecap="round"/></svg>',
  eq: '<svg viewBox="0 0 110 96">' + [[15, 60], [35, 34], [55, 24], [75, 44], [95, 66]].map(([x, y], i) => `<line x1="${x}" y1="14" x2="${x}" y2="84" stroke="rgba(242,241,236,.3)" stroke-width="3" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="7" fill="${i === 2 ? '#d9b56a' : '#F2F1EC'}"/>`).join('') + '</svg>',
};

/** Muat daftar kampanye terbaru dari campaigns.json; daftar bawaan tetap dipakai bila gagal. */
export async function loadCampaigns() {
  try {
    const r = await fetch('campaigns.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (!Array.isArray(j.campaigns) || !j.campaigns.length) return;
    const fresh = j.campaigns.filter(c => c && c.id && c.title);
    if (JSON.stringify(fresh) === JSON.stringify(list)) return;
    list = fresh;
    // perbarui papan yang sedang tampil tanpa memuat ulang halaman
    if (lastHost && lastHost.isConnected && current && current.isConnected) { current.remove(); mountBoard(lastPage, lastHost); }
  } catch (e) {}
}

const txt = (c) => (LANG === 'en' && c.en) ? { ...c, ...c.en } : c;
function allowed(c) {
  if (closed.has(c.id)) return false;
  if (c.when === 'notInstalled' && A.installed) return false;
  if (c.until && Date.now() > Date.parse(c.until)) return false;
  if (c.from && Date.now() < Date.parse(c.from)) return false;
  return true;
}
/** Kampanye milik halaman ini tampil pertama, lalu kampanye lain bergantian. */
function forPage(page) {
  const ok = list.filter(allowed);
  return [...ok.filter(c => c.page === page), ...ok.filter(c => c.page !== page && c.page !== 'none')];
}

function slideHTML(c, i) {
  const x = txt(c);
  const bg = c.image && /^https:\/\//i.test(c.image) ? ` style="background-image:linear-gradient(90deg,rgba(18,17,21,.92) 30%,rgba(18,17,21,.35)),url('${esc(c.image)}')"` : '';
  return `<article class="bd-slide${c.image ? ' has-img' : ''}" data-i="${i}" aria-roledescription="${esc(T('banner'))}" aria-label="${esc(x.title)}"${bg}>
    ${c.image ? '' : `<div class="bd-art" aria-hidden="true">${ART[c.art] || ART.crown}</div>`}
    <div class="bd-body">
      <div class="bd-top">${MARK}<span class="bd-eyebrow">${esc(x.eyebrow || '')}</span>${c.sponsor ? `<span class="bd-sponsor">${esc(T('Sponsor'))}</span>` : ''}</div>
      <h2 class="bd-title">${esc(x.title)}</h2>
      ${x.text ? `<p class="bd-text">${esc(x.text)}</p>` : ''}
      ${c.chips ? `<div class="bd-chips">${c.chips.map(ch => `<span>${esc(ch)}</span>`).join('')}</div>` : ''}
    </div>
    ${x.cta ? `<button class="bd-cta" data-act="${esc(c.action || '')}" data-url="${esc(c.url || '')}">${esc(x.cta)}</button>` : ''}
    ${c.sponsor ? `<button class="bd-close icon-btn sm" data-close="${esc(c.id)}" aria-label="${esc(T('Tutup iklan'))}">×</button>` : ''}
  </article>`;
}

function run(c) {
  const act = c.action || '';
  if (c.url && /^https:\/\//i.test(c.url)) { window.open(c.url, '_blank', 'noopener'); return; }
  if (act.startsWith('go:')) { A.go(act.slice(3)); if (act === 'go:search') setTimeout(() => (innerWidth > 820 ? document.getElementById('search') : document.querySelector('#view .search input'))?.focus(), 80); return; }
  if (act === 'add-music') { A.action(caps.folderAccess ? 'folder' : 'import'); return; }
  if (act) A.action(act);
}

/** Pasang papan kampanye di bagian atas tampilan halaman. */
export function mountBoard(page, host) {
  stop();
  if (page === 'streaming') return; // halaman Streaming bebas banner
  lastPage = page; lastHost = host;
  slides = forPage(page);
  if (!slides.length || !host) return;
  idx = 0;
  const el = document.createElement('section');
  el.className = 'board'; el.setAttribute('aria-label', T('Papan kampanye'));
  el.innerHTML = `<div class="bd-track">${slides.map(slideHTML).join('')}</div>
    ${slides.length > 1 ? `<div class="bd-dots" role="tablist">${slides.map((c, i) => `<button role="tab" data-dot="${i}" aria-label="${esc(T('Banner {n}', { n: i + 1 }))}"></button>`).join('')}</div>` : ''}`;
  // di Beranda banner diletakkan setelah pintasan koleksi; di halaman lain paling atas
  const after = host.querySelector(':scope > .home-tiles');
  if (after) after.after(el); else host.prepend(el);
  const show = (i, user = false) => {
    idx = (i + slides.length) % slides.length; memo[page] = idx;
    el.querySelector('.bd-track').style.transform = `translateX(${-idx * 100}%)`;
    el.querySelectorAll('.bd-slide').forEach((s, k) => s.setAttribute('aria-hidden', k === idx ? 'false' : 'true'));
    el.querySelectorAll('[data-dot]').forEach((d, k) => d.classList.toggle('on', k === idx));
    if (user) start();
  };
  el.addEventListener('click', (e) => {
    const d = e.target.closest('[data-dot]'); if (d) { show(+d.dataset.dot, true); return; }
    const x = e.target.closest('[data-close]'); if (x) { closed.add(x.dataset.close); el.remove(); mountBoard(page, host); return; }
    const b = e.target.closest('.bd-cta'); if (b) run(slides[idx]);
  });
  // geser dengan jari
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) x0 = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1), true); });
  el.addEventListener('pointercancel', () => (x0 = null));
  // di laptop, banner berhenti saat ditunjuk kursor; di HP (layar sentuh) tetap bergantian
  if (matchMedia('(hover: hover)').matches) { el.addEventListener('mouseenter', stop); el.addEventListener('mouseleave', start); }
  el.__show = show; current = el;
  // halaman yang dimuat ulang melanjutkan banner terakhir, tanpa animasi
  el.classList.add('no-anim'); show(memo[page] || 0); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('no-anim')));
  start();
}
let current = null;
function start() {
  stop();
  if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  timer = setInterval(() => { if (!current || !current.isConnected) return stop(); if (!document.hidden) current.__show(idx + 1); }, ROTATE_MS);
}
export function stop() { clearInterval(timer); timer = null; }
