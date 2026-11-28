// Queen Aurora — tampilan halaman
import { A, $, $$, esc, icon, fmtTime, fmtLong, fmtBytes, toast, sheet, ask, confirmBox, menu, virtualList, fillArt, sortable, download, pickFile } from './ui.js';
import { library, caps, byDiscTrack } from './library.js';
import { playlists, SMART } from './playlists.js';
import { techLabel, isHiRes, canPlay, formatName } from './metadata.js';
import { db, kv, uid, storageEstimate } from './db.js';
import * as RD from './radiodir.js';
import * as U from './updates.js';
import { PROFILES, EQ_PRESETS, EQ_FREQS, env, fmtRate } from './audio.js';
import { t as T, LANG, LOCALE, LANGS, langPref, setLang, langLabel } from './i18n.js';
import { mountBoard } from './board.js';
import * as SX from './streaming.js';

let vlist = null;
const view = () => $('#view');
function setTitle(t, back = false, actions = '') {
  $('#viewTitle').textContent = t; $('#backBtn').hidden = !back; $('#topActions').innerHTML = actions;
  document.title = t === T('nav|Beranda') ? 'Queen Aurora Music Player' : `${t} · Queen Aurora`;
}
const artBox = (t, cls = '') => `<div class="art ${cls}" ${t ? `data-art="${esc(t.id)}"` : ''}>${icon('song')}</div>`;
const greet = () => { const h = new Date().getHours(); return T(h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam'); };
const playable = (list) => list.filter(t => !t.broken && !t.missing && !t.ghost);

// ---------------------------------------------------------------- baris lagu
export function trackRow(t, i) {
  const cur = A.player.track && A.player.track.id === t.id;
  const bad = t.broken || t.missing || t.ghost;
  const note = T(t.ghost ? 'tidak ada di pustaka' : t.missing ? 'file hilang/dipindah' : t.broken ? 'tidak dapat dibaca' : (t.tech?.codec === 'ALAC' && !canPlay(t.tech)) ? 'ALAC: putar di Safari/iPhone' : '');
  const on = SEL.on && SEL.ids.has(t.id);
  return `<div class="trow ${cur ? 'playing' : ''} ${bad ? 'bad' : ''} ${on ? 'sel' : ''}" data-id="${esc(t.id)}" data-i="${i}">
    <div class="num">${cur && A.player.playing ? icon('visual') : i + 1}</div>
    <div class="t-main"><span class="chk" aria-hidden="true">${on ? icon('check') : ''}</span>${artBox(t.ghost ? null : t)}<div class="t-text"><div class="t-title"><span>${esc(t.title)}</span>${isHiRes(t.tech) ? '<i class="hires">HI-RES</i>' : ''}${t.favorite ? `<span class="gold" aria-label="${T('favorit')}">${icon('heart', 'sm-ic')}</span>` : ''}</div>
    <div class="t-sub">${esc(t.artist)}${note ? ' · <span class="gold">' + note + '</span>' : ''}</div></div></div>
    <div class="t-album">${esc(t.album)}</div>
    <div class="t-fmt">${esc(formatName(t.tech))}</div>
    <div class="t-dur">${fmtTime(t.duration)}</div>
    <button class="icon-btn row-more" data-more aria-label="${T('Menu lagu')}">${icon('more')}</button></div>`;
}
const HEAD = `<div class="thead"><div>#</div><div>${T('Judul')}</div><div>${T('Album')}</div><div class="h-fmt" style="text-align:right">${T('Format')}</div><div style="text-align:right">${T('Durasi')}</div><div></div></div>`;

/** Daftar lagu: virtual untuk daftar panjang, biasa untuk daftar pendek/bisa diurutkan. */
function trackList(container, tracks, { sortableFor = null } = {}) {
  A.ctxIds = tracks.map(t => t.id);
  if (vlist) { vlist.destroy(); vlist = null; }
  if (!tracks.length) { container.innerHTML = ''; return; }
  if (tracks.length > 150 && !sortableFor) {
    const box = document.createElement('div'); container.innerHTML = HEAD; container.appendChild(box);
    vlist = virtualList(box, tracks, trackRow, { rowH: 60 });
    box.addEventListener('rendered', () => fillArt(box));
    fillArt(box);
  } else {
    container.innerHTML = HEAD + `<div class="list-plain">${tracks.map((t, i) => `<div data-index="${i}" style="height:58px">${trackRow(t, i).replace('class="row-more', 'class="row-more').replace('<div class="num">', sortableFor ? `<div class="num drag" aria-label="${T('Geser untuk mengurutkan')}">${icon('drag')}</div><div hidden>` : '<div class="num">')}</div>`).join('')}</div>`;
    fillArt(container);
    if (sortableFor) sortable(container.querySelector('.list-plain'), sortableFor);
  }
  SEL.tracks = tracks;
  // tombol "Pilih" di bagian atas daftar
  if (!$('#selBtn')) { $('#topActions').insertAdjacentHTML('afterbegin', `<button class="btn sm" id="selBtn">${SEL.on ? icon('close') + T('Selesai') : icon('check') + T('Pilih')}</button>`); }
  $('#selBtn').onclick = () => (SEL.on ? exitSelect() : enterSelect());
  // tekan-tahan (HP) / klik kanan (laptop) → mode pilih
  let lp = null, lpFired = false;
  const fire = (row) => { lpFired = true; if (!SEL.on) enterSelect(row.dataset.id); else toggleSel(row.dataset.id); };
  container.onpointerdown = (e) => {
    lpFired = false;
    if (e.button !== 0 || e.target.closest('.drag,[data-more]')) return;
    const row = e.target.closest('.trow'); if (!row) return;
    lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { lp = null; fire(row); }, 480) };
  };
  container.onpointermove = (e) => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) { clearTimeout(lp.t); lp = null; } };
  container.onpointerup = container.onpointercancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  container.oncontextmenu = (e) => {
    const row = e.target.closest('.trow'); if (!row) return;
    e.preventDefault();
    if (lp) { clearTimeout(lp.t); lp = null; fire(row); return; }
    if (!lpFired) fire(row);
  };
  container.onclick = (e) => {
    const row = e.target.closest('.trow'); if (!row) return;
    if (lpFired) { lpFired = false; return; }
    const id = row.dataset.id; const t = library.get(id) || tracks.find(x => x.id === id);
    if (SEL.on) { if (!e.target.closest('.drag')) toggleSel(id, e.shiftKey); return; }
    if (e.target.closest('[data-more]')) { trackMenu(e.target.closest('[data-more]'), t, tracks, +row.dataset.i); return; }
    if (e.target.closest('.drag')) return;
    if (!t || t.ghost) return;
    if (t.broken) { toast(T('Lagu ini tidak dapat dibaca. Coba pindai ulang pustaka.')); return; }
    const ids = playable(tracks).map(x => x.id);
    A.player.playId(id, ids);
  };
  if (SEL.on) { for (const id of [...SEL.ids]) if (!tracks.some(t => t.id === id)) SEL.ids.delete(id); paintSel(); }
}

// ---------------------------------------------------------------- mode pilih (satu, beberapa, atau semua lagu)
const SEL = { on: false, ids: new Set(), tracks: [], last: null };
export const isSelecting = () => SEL.on;
export function enterSelect(id) {
  SEL.on = true; if (id) { SEL.ids.add(id); SEL.last = id; }
  document.body.classList.add('selmode'); $('#selBtn') && ($('#selBtn').innerHTML = icon('close') + T('Selesai'));
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
  paintSel();
}
export function exitSelect() {
  if (!SEL.on) return;
  SEL.on = false; SEL.ids.clear(); SEL.last = null;
  document.body.classList.remove('selmode'); $('#selbar')?.remove();
  $('#selBtn') && ($('#selBtn').innerHTML = icon('check') + T('Pilih'));
  paintSel();
}
export function selectAll(on = true) { SEL.ids = on ? new Set(SEL.tracks.map(t => t.id)) : new Set(); paintSel(); }
function toggleSel(id, range = false) {
  if (range && SEL.last) {
    const ids = SEL.tracks.map(t => t.id); const a = ids.indexOf(SEL.last), b = ids.indexOf(id);
    if (a >= 0 && b >= 0) { for (let i = Math.min(a, b); i <= Math.max(a, b); i++) SEL.ids.add(ids[i]); SEL.last = id; paintSel(); return; }
  }
  SEL.ids.has(id) ? SEL.ids.delete(id) : SEL.ids.add(id); SEL.last = id; paintSel();
}
function paintSel() {
  if (vlist) vlist.redraw();
  $$('#view .trow[data-id]').forEach(r => { const on = SEL.on && SEL.ids.has(r.dataset.id); r.classList.toggle('sel', on); const c = r.querySelector('.chk'); if (c) c.innerHTML = on ? icon('check') : ''; });
  renderSelBar();
}
const selTracks = () => SEL.tracks.filter(t => SEL.ids.has(t.id));
function renderSelBar() {
  if (!SEL.on) { $('#selbar')?.remove(); return; }
  let bar = $('#selbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; bar.className = 'selbar'; bar.setAttribute('role', 'toolbar'); document.body.appendChild(bar); bar.onclick = selAction; }
  const n = SEL.ids.size, total = SEL.tracks.length, all = total > 0 && n === total;
  const favAll = n > 0 && selTracks().every(t => t.favorite);
  const b = (act, ic, label, cls = '') => `<button class="sel-btn ${cls}" data-sa="${act}" ${n ? '' : 'disabled'} title="${label}">${icon(ic)}<span>${label}</span></button>`;
  bar.innerHTML = `<button class="icon-btn" data-sa="close" aria-label="${T('Selesai memilih')}">${icon('close')}</button>
    <div class="sel-info"><b>${n}</b><span> ${T('dari {n} dipilih', { n: total })}</span></div>
    <button class="btn sm" data-sa="all">${T(all ? 'Batal semua' : 'Pilih semua')}</button>
    <div class="sel-acts">${b('play', 'play', T('Putar'))}${b('queue', 'queue', T('Antrean'))}${b('playlist', 'playlist', T('Playlist'))}${b('fav', favAll ? 'heart' : 'heartO', T(favAll ? 'Batal favorit' : 'Favorit'))}${b('delete', 'trash', T('Hapus'), 'danger')}${b('more', 'more', T('Lainnya'))}</div>`;
}
async function selAction(e) {
  const btn = e.target.closest('[data-sa]'); if (!btn) return;
  const act = btn.dataset.sa; const list = selTracks(); const ids = list.map(t => t.id); const real = list.filter(t => !t.ghost);
  const playIds = playable(list).map(t => t.id);
  const inPl = A.route.startsWith('playlist:') && !A.route.startsWith('playlist:smart');
  switch (act) {
    case 'close': exitSelect(); break;
    case 'all': selectAll(SEL.ids.size !== SEL.tracks.length); break;
    case 'play': if (playIds.length) { A.player.playTracks(playIds); exitSelect(); } else toast(T('Tidak ada lagu yang bisa diputar')); break;
    case 'queue': A.player.addToQueue(playIds); toast(T('{n} lagu ditambahkan ke antrean', { n: playIds.length })); exitSelect(); break;
    case 'playlist': await addToPlaylist(real.map(t => t.id)); exitSelect(); break;
    case 'fav': { const on = !real.every(t => t.favorite); for (const t of real) await library.update(t.id, { favorite: on }); toast(T(on ? '{n} lagu ditambahkan ke favorit' : '{n} lagu dihapus dari favorit', { n: real.length })); paintSel(); A.refresh(); break; }
    case 'delete':
      if (inPl) menu(btn, [
        { label: T('Hapus {n} lagu dari playlist ini', { n: ids.length }), icon: 'playlist', action: () => removeFromPlaylist(ids) },
        { label: T('Hapus {n} lagu dari pustaka…', { n: real.length }), icon: 'trash', danger: true, action: () => deleteFromLibrary(real) },
      ]);
      else deleteFromLibrary(real);
      break;
    case 'more': menu(btn, [
      { label: T('Putar berikutnya'), icon: 'next', action: () => { A.player.playNext(playIds); toast(T('Akan diputar berikutnya')); exitSelect(); } },
      { label: T('Putar acak'), icon: 'shuffle', action: () => { A.player.setShuffle(true); A.player.playTracks(playIds); exitSelect(); } },
      { label: T('Beri rating…'), icon: 'star', action: () => rateSheet(real) },
      { label: T('Ganti sampul album…'), icon: 'image', action: async () => { const [f] = await pickFile('image/*'); if (f) { await library.setCustomArt(real.map(t => t.id), f); toast(T('Sampul diperbarui (file asli tidak diubah)')); A.refresh(); } } },
      { label: T('Buat playlist dari pilihan…'), icon: 'plus', action: async () => { const nm = await ask(T('Nama playlist baru'), { placeholder: T('mis. Favorit Sore') }); if (nm) { await playlists.create(nm, real.map(t => t.id)); toast(T('Playlist "{x}" dibuat', { x: nm })); exitSelect(); } } },
      { label: T('Ekspor pilihan sebagai M3U'), icon: 'download', action: () => download(T('pilihan') + '-queen-aurora.m3u8', '#EXTM3U\n' + real.map(t => `#EXTINF:${Math.round(t.duration || -1)},${t.artist} - ${t.title}\n${t.path || t.name}`).join('\n') + '\n', 'audio/x-mpegurl') },
      '-',
      { label: T('Balik pilihan'), icon: 'refresh', action: () => { SEL.ids = new Set(SEL.tracks.filter(t => !SEL.ids.has(t.id)).map(t => t.id)); paintSel(); } },
      { label: T('Pilih yang bermasalah'), icon: 'warning', action: () => { SEL.ids = new Set(SEL.tracks.filter(t => t.broken || t.missing || t.ghost).map(t => t.id)); paintSel(); toast(T('{n} lagu bermasalah dipilih', { n: SEL.ids.size })); } },
    ]); break;
  }
}
async function removeFromPlaylist(ids) {
  const id = A.route.slice(9); const p = playlists.get(id); if (!p) return;
  const set = new Set(ids); p.trackIds = p.trackIds.filter(x => !set.has(x)); await playlists.save(p);
  toast(T('{n} lagu dihapus dari playlist', { n: ids.length })); exitSelect(); A.refresh();
}
async function deleteFromLibrary(list) {
  if (!list.length) return;
  const copies = list.filter(t => t.source === 'blob'), onDisk = list.length - copies.length;
  const freed = copies.reduce((s, t) => s + (t.size || 0), 0);
  const msg = [copies.length ? T('{n} salinan lagu di aplikasi akan dihapus dan {x} ruang penyimpanan dibebaskan.', { n: copies.length, x: fmtBytes(freed) }) : '',
    onDisk ? T('{n} lagu dari folder akan disembunyikan dari pustaka. File asli di komputer TIDAK dihapus dan bisa ditampilkan lagi dari menu Pustaka.', { n: onDisk }) : ''].filter(Boolean).join(' ');
  if (!(await confirmBox(T('Hapus {n} lagu dari pustaka?', { n: list.length }), msg, { ok: T('Hapus {n} lagu', { n: list.length }), danger: true }))) return;
  await library.removeTracks(list.map(t => t.id));
  toast(T('{n} lagu dihapus dari pustaka', { n: list.length })); exitSelect(); A.refresh();
}

export function trackMenu(anchor, t, ctxTracks, index) {
  if (!t) return;
  const inPl = A.route.startsWith('playlist:') && !A.route.startsWith('playlist:smart');
  menu(anchor, [
    !t.ghost && { label: T('Putar berikutnya'), icon: 'next', action: () => { A.player.playNext([t.id]); toast(T('Akan diputar berikutnya')); } },
    !t.ghost && { label: T('Tambah ke antrean'), icon: 'queue', action: () => { A.player.addToQueue([t.id]); toast(T('Ditambahkan ke antrean')); } },
    !t.ghost && { label: T('Tambah ke playlist…'), icon: 'playlist', action: () => addToPlaylist([t.id]) },
    !t.ghost && { label: T(t.favorite ? 'Hapus dari favorit' : 'Tambah ke favorit'), icon: t.favorite ? 'heart' : 'heartO', action: () => A.toggleFav(t) },
    !t.ghost && { label: T('Beri rating…'), icon: 'star', action: () => rateSheet(t) },
    '-',
    !t.ghost && { label: T('Lihat album'), icon: 'album', action: () => A.go('album:' + albumKey(t)) },
    !t.ghost && { label: T('Lihat artis'), icon: 'artist', action: () => A.go('artist:' + t.artist.toLowerCase()) },
    !t.ghost && { label: T('Info lagu & kualitas'), icon: 'info', action: () => infoSheet(t) },
    !t.ghost && { label: T('Ganti sampul album…'), icon: 'image', action: async () => { const [f] = await pickFile('image/*'); if (f) { const ids = library.list().filter(x => albumKey(x) === albumKey(t)).map(x => x.id); await library.setCustomArt(ids, f); toast(T('Sampul diperbarui (file musik asli tidak diubah)')); A.refresh(); } } },
    '-',
    inPl && { label: T('Hapus dari playlist'), icon: 'close', action: async () => { await playlists.removeAt(A.route.slice(9), index); A.refresh(); } },
    !t.ghost && { label: T('Hapus dari pustaka'), icon: 'trash', danger: true, action: async () => {
      const msg = T(t.source === 'blob' ? 'Salinan lagu di aplikasi ini akan dihapus.' : 'Lagu hanya dihapus dari pustaka. File musik asli Anda tidak dihapus.');
      if (await confirmBox(T('Hapus dari pustaka?'), msg, { ok: T('Hapus'), danger: true })) { await library.removeTracks([t.id]); toast(T('Dihapus dari pustaka')); A.refresh(); }
    } },
  ]);
}
export const albumKey = (t) => (t.album + '\u0001' + (t.albumArtist || t.artist)).toLowerCase();

export async function addToPlaylist(ids) {
  const list = playlists.list();
  const s = sheet(`<div class="pl-tiles">
    <button class="pl-tile" data-new><span class="pi">${icon('plus')}</span><b>${T('Playlist baru…')}</b></button>
    ${list.map(p => `<button class="pl-tile" data-pl="${esc(p.id)}"><span class="pi">${icon('playlist')}</span><span><b>${esc(p.name)}</b><br><small class="muted">${T('{n} lagu', { n: p.trackIds.length })}</small></span></button>`).join('')}</div>`, { title: T('Tambah ke playlist') });
  s.body.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.new !== undefined) { s.close(); const name = await ask(T('Nama playlist baru'), { placeholder: T('mis. Santai Sore') }); if (name) { await playlists.create(name, ids); toast(T('Playlist "{x}" dibuat', { x: name })); } return; }
    const n = await playlists.add(b.dataset.pl, ids); s.close(); toast(n ? T('{n} lagu ditambahkan', { n }) : T('Lagu sudah ada di playlist'));
  };
}
function rateSheet(t) {
  if (Array.isArray(t)) {
    const list = t;
    const sh = sheet(`<p class="muted">${T('{n} lagu dipilih', { n: list.length })}</p><div style="display:flex;gap:6px;justify-content:center;padding:10px 0">${[1, 2, 3, 4, 5].map(n => `<button class="icon-btn lg" data-r="${n}" aria-label="${T('{n} bintang', { n })}">${icon('starO')}</button>`).join('')}</div><div class="row-end"><button class="btn" data-r="0">${T('Hapus rating')}</button></div>`, { title: T('Rating lagu terpilih') });
    sh.body.onclick = async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; for (const x of list) await library.update(x.id, { rating: +b.dataset.r }); sh.close(); toast(T('Rating diterapkan ke {n} lagu', { n: list.length })); };
    return;
  }
  const s = sheet(`<div style="display:flex;gap:6px;justify-content:center;padding:10px 0">${[1, 2, 3, 4, 5].map(n => `<button class="icon-btn lg ${n <= (t.rating || 0) ? 'on' : ''}" data-r="${n}" aria-label="${T('{n} bintang', { n })}">${icon(n <= (t.rating || 0) ? 'star' : 'starO')}</button>`).join('')}</div><div class="row-end"><button class="btn" data-r="0">${T('Hapus rating')}</button></div>`, { title: `Rating: ${t.title}` });
  s.body.onclick = async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; await library.update(t.id, { rating: +b.dataset.r }); s.close(); toast(+b.dataset.r ? T('Rating {n} bintang', { n: +b.dataset.r }) : T('Rating dihapus')); };
}
export function infoSheet(t) {
  const x = t.tech || {};
  const row = (k, v) => v != null && v !== '' ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  sheet(`<dl class="kv">
    ${row(T('Judul'), t.title)}${row(T('Artis'), t.artist)}${row(T('Album'), t.album)}${row(T('Artis album'), t.albumArtist)}${row('Genre', t.genre)}${row(T('Tahun'), t.year)}${row(T('Trek'), t.trackNo)}${row(T('Disk'), t.discNo)}
    ${row(T('Kontainer'), x.container)}${row('Codec', x.codec)}${row('Lossless', x.lossless == null ? null : x.lossless ? T('Ya') : T('Tidak'))}
    ${row('Sample rate', x.sampleRate ? fmtRate(x.sampleRate) : null)}${row('Bit depth', x.bitDepth ? x.bitDepth + '-bit' : null)}${row(T('Channel'), x.channels)}${row('Bitrate', x.bitrate ? x.bitrate + ' kbps' + (x.lossless ? ' ' + T('(rata-rata file)') : '') : null)}
    ${row(T('Durasi'), fmtTime(t.duration))}${row('Hi-Res', isHiRes(x) ? T('Ya') : T('Tidak'))}${row('ReplayGain', t.replayGain != null ? t.replayGain + ' dB' : null)}
    ${row(T('Diputar'), T('{n} kali', { n: t.playCount || 0 }))}${row(T('Terakhir diputar'), t.lastPlayed ? new Date(t.lastPlayed).toLocaleString(LOCALE) : null)}
    ${row('File', t.path || t.name)}${row(T('Ukuran'), fmtBytes(t.size))}${row(T('Sumber'), T(t.source === 'folder' ? 'Folder di perangkat' : t.source === 'handle' ? 'File di perangkat' : 'Disalin ke aplikasi'))}
  </dl><p class="faint" style="font-size:12px;margin-top:14px">${T('Nilai teknis dibaca langsung dari file. Nilai yang tidak tersedia tidak ditampilkan.')}</p>`, { title: T('Info lagu') });
}

// ---------------------------------------------------------------- Beranda
function emptyHero() {
  const desk = caps.folderAccess;
  return `<div class="hero"><div class="greet">${greet()}</div><h2>${T('Selamat datang di Queen Aurora')}</h2>
    <p>${T(desk ? 'Pilih folder musik di komputer Anda. Lagu tetap berada di tempatnya — aplikasi hanya membaca dan mengingat foldernya.' : 'Pilih lagu dari perangkat Anda. Lagu akan disalin ke dalam aplikasi agar bisa diputar kapan saja, juga tanpa internet.')}</p>
    <div class="acts">${desk ? `<button class="btn primary" data-act="folder">${icon('folder')}${T('Pilih folder musik')}</button><button class="btn" data-act="files">${icon('file')}${T('Tambah file')}</button>` : `<button class="btn primary" data-act="import">${icon('plus')}${T('Impor lagu')}</button>`}
    <button class="btn ghost" data-act="radio">${icon('radio')}${T('Dengarkan radio')}</button></div></div>`;
}
export function renderHome() {
  setTitle(T('nav|Beranda'));
  const all = library.list();
  if (!all.length) { view().innerHTML = emptyHero(); bindActs(); return; }
  const recent = A.player.history.map(id => library.get(id)).filter(Boolean).slice(0, 12);
  const albums = library.albums().sort((a, b) => b.addedAt - a.addedAt).slice(0, 14);
  const most = all.filter(t => t.playCount).sort((a, b) => b.playCount - a.playCount).slice(0, 12);
  const total = all.reduce((s, t) => s + (t.duration || 0), 0);
  const card = (t) => `<button class="card" data-play="${esc(t.id)}">${artBox(t)}<b>${esc(t.title)}</b><span>${esc(t.artist)}</span><span class="hover-play">${icon('play')}</span></button>`;
  const acard = (a) => `<button class="card" data-album="${esc(a.key)}">${artBox(a.tracks.find(t => t.artKey) || a.tracks[0])}<b>${esc(a.title)}</b><span>${esc(a.artist)}</span></button>`;
  view().innerHTML = `<div class="home-acts"><button class="btn primary" data-act="shuffle">${icon('shuffle')}${T('Putar acak semua')}</button>${A.player.track ? `<button class="btn" data-act="resume">${icon('play')}<span class="ell">${T('Lanjutkan "{x}"', { x: esc(A.player.track.title) })}</span></button>` : ''}</div>
    ${recent.length ? `<div class="section"><h2>${T('Terakhir Diputar')}</h2><button class="more" data-go="recent">${T('Lihat semua')}</button></div><div class="shelf">${recent.map(card).join('')}</div>` : ''}
    <div class="section"><h2>${T('Baru Ditambahkan')}</h2><button class="more" data-go="albums">${T('Semua album')}</button></div><div class="shelf">${albums.map(acard).join('')}</div>
    ${most.length ? `<div class="section"><h2>${T('Paling Sering Diputar')}</h2><button class="more" data-go="playlist:smart:most-played">${T('Lihat semua')}</button></div><div class="shelf">${most.map(card).join('')}</div>` : ''}
    ${playlists.list().length ? `<div class="section"><h2>${T('Playlist Anda')}</h2></div><div class="pl-tiles">${playlists.list().slice(0, 6).map(p => `<button class="pl-tile" data-go="playlist:${esc(p.id)}"><span class="pi">${icon('playlist')}</span><span><b>${esc(p.name)}</b><br><small class="muted">${T('{n} lagu', { n: p.trackIds.length })}</small></span></button>`).join('')}</div>` : ''}`;
  fillArt(view()); bindActs(); mountBoard('home', view());
  view().onclick = (e) => {
    const p = e.target.closest('[data-play]'); if (p) { const ids = [...view().querySelectorAll('[data-play]')].filter(x => x.parentElement === p.parentElement).map(x => x.dataset.play); A.player.playId(p.dataset.play, ids); return; }
    const a = e.target.closest('[data-album]'); if (a) A.go('album:' + a.dataset.album);
  };
}
function bindActs(root = view()) {
  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => A.action(b.dataset.act)));
  root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => A.go(b.dataset.go)));
}

// ---------------------------------------------------------------- Lagu (dengan filter)
const F = { q: '', genre: '', format: '', fav: false, hires: false, sort: 'title' };
export function renderSongs(title = 'Lagu', preset = {}) {
  Object.assign(F, preset);
  setTitle(T('nav|' + title), false, `<button class="btn sm" data-act="shuffle">${icon('shuffle')}${T('Acak')}</button>`);
  const genres = library.genres(), formats = library.formats();
  view().innerHTML = `<div class="filters">
    <select class="field" id="fGenre" aria-label="Genre"><option value="">${T('Semua genre')}</option>${genres.map(g => `<option ${F.genre === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
    <select class="field" id="fFormat" aria-label="Format"><option value="">${T('Semua format')}</option>${formats.map(g => `<option ${F.format === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
    <button class="chip ${F.hires ? 'on' : ''}" id="fHires">Hi-Res</button>
    <button class="chip ${F.fav ? 'on' : ''}" id="fFav">${icon('heart')} ${T('nav|Favorit')}</button>
    <select class="field" id="fSort" aria-label="${T('Urutkan')}"><option value="title">${T('Judul A–Z')}</option><option value="artist">${T('Artis')}</option><option value="album">${T('Album')}</option><option value="added">${T('Terbaru ditambahkan')}</option><option value="plays">${T('Paling sering diputar')}</option><option value="rating">Rating</option><option value="duration">${T('Durasi')}</option></select>
    <span class="muted" id="fCount" style="font-size:13px;margin-left:auto"></span></div><div id="tl"></div>`;
  $('#fSort').value = F.sort;
  const apply = () => {
    let list = library.list();
    const q = (A.searchQ || '').toLowerCase().trim();
    if (q) list = list.filter(t => (t.title + ' ' + t.artist + ' ' + t.album + ' ' + (t.genre || '') + ' ' + (t.year || '')).toLowerCase().includes(q));
    if (F.genre) list = list.filter(t => t.genre === F.genre);
    if (F.format) list = list.filter(t => formatName(t.tech) === F.format);
    if (F.fav) list = list.filter(t => t.favorite);
    if (F.hires) list = list.filter(t => isHiRes(t.tech));
    const s = F.sort, c = (a, b) => a.localeCompare(b, 'id');
    list.sort(s === 'artist' ? (a, b) => c(a.artist, b.artist) || c(a.album, b.album) || byDiscTrack(a, b) : s === 'album' ? (a, b) => c(a.album, b.album) || byDiscTrack(a, b) : s === 'added' ? (a, b) => b.addedAt - a.addedAt : s === 'plays' ? (a, b) => (b.playCount || 0) - (a.playCount || 0) : s === 'rating' ? (a, b) => (b.rating || 0) - (a.rating || 0) : s === 'duration' ? (a, b) => (b.duration || 0) - (a.duration || 0) : (a, b) => c(a.title, b.title));
    $('#fCount').textContent = T('{n} lagu', { n: list.length });
    if (!list.length) $('#tl').innerHTML = `<div class="empty">${icon('search')}<b>${T(library.list().length ? 'Tidak ada lagu yang cocok' : 'Pustaka masih kosong')}</b>${T(library.list().length ? 'Coba ubah pencarian atau filter.' : 'Tambahkan musik dari menu Pustaka.')}</div>`;
    else trackList($('#tl'), list);
  };
  $('#fGenre').onchange = (e) => { F.genre = e.target.value; apply(); };
  $('#fFormat').onchange = (e) => { F.format = e.target.value; apply(); };
  $('#fSort').onchange = (e) => { F.sort = e.target.value; apply(); };
  $('#fHires').onclick = (e) => { F.hires = !F.hires; e.currentTarget.classList.toggle('on', F.hires); apply(); };
  $('#fFav').onclick = (e) => { F.fav = !F.fav; e.currentTarget.classList.toggle('on', F.fav); apply(); };
  A.applySearch = apply; bindActs($('#topActions'));
  apply();
  if (title === 'Cari') mountBoard('search', view());
}

// ---------------------------------------------------------------- Album & Artis
export function renderAlbums() {
  setTitle(T('nav|Album'));
  const albums = library.albums();
  if (!albums.length) return emptyLib();
  view().innerHTML = `<div class="grid">${albums.map(a => `<button class="card" data-album="${esc(a.key)}">${artBox(a.tracks.find(t => t.artKey) || a.tracks[0])}<b>${esc(a.title)}</b><span>${esc(a.artist)}${a.year ? ' · ' + a.year : ''}</span><span class="hover-play" data-playalbum="${esc(a.key)}">${icon('play')}</span></button>`).join('')}</div>`;
  fillArt(view());
  view().onclick = (e) => {
    const p = e.target.closest('[data-playalbum]'); if (p) { e.stopPropagation(); const a = albums.find(x => x.key === p.dataset.playalbum); A.player.playTracks(playable(a.tracks).map(t => t.id)); return; }
    const c = e.target.closest('[data-album]'); if (c) A.go('album:' + c.dataset.album);
  };
}
export function renderAlbum(key) {
  const a = library.albums().find(x => x.key === key);
  if (!a) { A.go('albums'); return; }
  setTitle(a.title, true);
  const total = a.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const fmt = [...new Set(a.tracks.map(t => techLabel(t.tech)).filter(Boolean))];
  view().innerHTML = `<div class="detail-head">${artBox(a.tracks.find(t => t.artKey) || a.tracks[0])}<div><div class="kind">${T('Album')}</div><h2>${esc(a.title)}</h2>
    <div class="muted"><button class="gold" data-go="artist:${esc(a.artist.toLowerCase())}">${esc(a.artist)}</button>${a.year ? ' · ' + a.year : ''} · ${T('{n} lagu', { n: a.tracks.length })} · ${fmtLong(total)}</div>
    ${fmt.length === 1 ? `<div class="chip" style="margin-top:8px">${esc(fmt[0])}</div>` : ''}
    <div class="acts"><button class="btn primary" id="pAll">${icon('play')}${T('Putar')}</button><button class="btn" id="pShuf">${icon('shuffle')}${T('Acak')}</button><button class="btn" id="pAdd">${icon('playlist')}${T('Tambah ke playlist')}</button></div></div></div><div id="tl"></div>`;
  fillArt(view()); bindActs();
  trackList($('#tl'), a.tracks);
  $('#pAll').onclick = () => A.player.playTracks(playable(a.tracks).map(t => t.id));
  $('#pShuf').onclick = () => { A.player.setShuffle(true); A.player.playTracks(playable(a.tracks).map(t => t.id), Math.floor(Math.random() * a.tracks.length)); };
  $('#pAdd').onclick = () => addToPlaylist(a.tracks.map(t => t.id));
}
export function renderArtists() {
  setTitle(T('nav|Artis'));
  const ar = library.artists();
  if (!ar.length) return emptyLib();
  view().innerHTML = `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:4px 16px">${ar.map(a => `<button class="artist-row" data-artist="${esc(a.key)}"><div class="avatar">${esc(a.name.slice(0, 1).toUpperCase())}</div><span class="t-text"><b class="t-title">${esc(a.name)}</b><span class="t-sub">${T('{n} album', { n: a.albums.size })} · ${T('{n} lagu', { n: a.tracks.length })}</span></span></button>`).join('')}</div>`;
  view().onclick = (e) => { const c = e.target.closest('[data-artist]'); if (c) A.go('artist:' + c.dataset.artist); };
}
export function renderArtist(key) {
  const a = library.artists().find(x => x.key === key);
  if (!a) { A.go('artists'); return; }
  setTitle(a.name, true);
  const albums = library.albums().filter(al => al.tracks.some(t => t.artist.toLowerCase() === key));
  const tracks = [...a.tracks].sort((x, y) => (y.playCount || 0) - (x.playCount || 0) || x.album.localeCompare(y.album) || byDiscTrack(x, y));
  view().innerHTML = `<div class="detail-head"><div class="avatar" style="width:140px;height:140px;font-size:54px">${esc(a.name.slice(0, 1).toUpperCase())}</div><div><div class="kind">${T('Artis')}</div><h2>${esc(a.name)}</h2><div class="muted">${T('{n} album', { n: albums.length })} · ${T('{n} lagu', { n: a.tracks.length })}</div>
    <div class="acts"><button class="btn primary" id="pAll">${icon('play')}${T('Putar')}</button><button class="btn" id="pShuf">${icon('shuffle')}${T('Acak')}</button></div></div></div>
    <div class="section"><h2>${T('nav|Album')}</h2></div><div class="shelf">${albums.map(al => `<button class="card" data-album="${esc(al.key)}">${artBox(al.tracks.find(t => t.artKey) || al.tracks[0])}<b>${esc(al.title)}</b><span>${al.year || ''}</span></button>`).join('')}</div>
    <div class="section"><h2>${T('nav|Lagu')}</h2></div><div id="tl"></div>`;
  fillArt(view());
  view().querySelectorAll('[data-album]').forEach(b => b.onclick = () => A.go('album:' + b.dataset.album));
  trackList($('#tl'), tracks);
  $('#pAll').onclick = () => A.player.playTracks(playable(tracks).map(t => t.id));
  $('#pShuf').onclick = () => { A.player.setShuffle(true); A.player.playTracks(playable(tracks).map(t => t.id)); };
}

// ---------------------------------------------------------------- Playlist
export function renderPlaylists() {
  setTitle(T('nav|Playlist'), false, `<button class="btn sm" data-act="import-m3u">${icon('upload')}${T('Impor M3U')}</button><button class="btn sm primary" data-act="new-playlist">${icon('plus')}${T('Playlist baru')}</button>`);
  bindActs($('#topActions'));
  const own = playlists.list();
  view().innerHTML = `<div class="section" style="margin-top:4px"><h2>${T('Playlist Pintar')}</h2><span class="muted" style="font-size:13px">${T('diperbarui otomatis')}</span></div>
    <div class="pl-tiles">${SMART.map(s => `<button class="pl-tile" data-go="playlist:${s.id}"><span class="pi">${icon(s.icon === 'flame' ? 'visual' : s.icon === 'sparkle' ? 'plus' : s.icon === 'wave' ? 'eq' : s.icon === 'circle' ? 'song' : 'star')}</span><span><b>${esc(T(s.name))}</b><br><small class="muted">${T('{n} lagu', { n: s.fn(library.list()).length })}</small></span></button>`).join('')}</div>
    <div class="section"><h2>${T('Playlist Saya')}</h2></div>
    ${own.length ? `<div class="pl-tiles">${own.map(p => `<button class="pl-tile" data-go="playlist:${esc(p.id)}"><span class="pi">${icon('playlist')}</span><span><b>${esc(p.name)}</b><br><small class="muted">${T('{n} lagu', { n: p.trackIds.length })}</small></span></button>`).join('')}</div>` : `<div class="empty" style="padding:30px">${icon('playlist')}<b>${T('Belum ada playlist')}</b>${T('Buat playlist, lalu tambahkan lagu dari menu ⋯ di setiap lagu.')}</div>`}`;
  bindActs();
}
export function renderPlaylist(id) {
  const smart = SMART.find(s => s.id === id); const p = playlists.get(id);
  if (!smart && !p) { A.go('playlists'); return; }
  const tracks = playlists.tracksOf(id);
  setTitle(smart ? T(smart.name) : p.name, true, `<button class="btn sm" id="plMenu">${icon('more')}</button>`);
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
  view().innerHTML = `<div class="detail-head"><div class="art" style="background:linear-gradient(135deg,rgba(143,107,255,.6),rgba(217,181,106,.5))">${icon('playlist')}</div><div><div class="kind">${T(smart ? 'Playlist pintar' : 'Playlist')}</div><h2>${esc(smart ? T(smart.name) : p.name)}</h2><div class="muted">${T('{n} lagu', { n: tracks.length })} · ${fmtLong(total)}</div>
    <div class="acts"><button class="btn primary" id="pAll" ${tracks.length ? '' : 'disabled'}>${icon('play')}${T('Putar')}</button><button class="btn" id="pShuf" ${tracks.length ? '' : 'disabled'}>${icon('shuffle')}${T('Acak')}</button></div></div></div>
    <div id="tl">${tracks.length ? '' : `<div class="empty">${icon('song')}<b>${T('Playlist kosong')}</b>${T(smart ? 'Lagu akan muncul otomatis sesuai kriteria.' : 'Tambahkan lagu dari menu ⋯ pada lagu mana pun.')}</div>`}</div>`;
  if (tracks.length) trackList($('#tl'), tracks, { sortableFor: smart ? null : async (from, to) => { await playlists.move(id, from, to); A.refresh(); } });
  $('#pAll').onclick = () => A.player.playTracks(playable(tracks).map(t => t.id));
  $('#pShuf').onclick = () => { A.player.setShuffle(true); A.player.playTracks(playable(tracks).map(t => t.id)); };
  $('#plMenu').onclick = (e) => menu(e.currentTarget, [
    !smart && { label: T('Ganti nama…'), icon: 'settings', action: async () => { const n = await ask(T('Ganti nama playlist'), { value: p.name }); if (n) { await playlists.rename(id, n); A.refresh(); } } },
    { label: T('Tambahkan semua ke antrean'), icon: 'queue', action: () => { A.player.addToQueue(playable(tracks).map(t => t.id)); toast(T('Ditambahkan ke antrean')); } },
    { label: T('Ekspor sebagai M3U'), icon: 'download', action: () => { const m = playlists.toM3U(id); download(m.name.replace(/[\\/:*?"<>|]/g, '_') + '.m3u8', m.text, 'audio/x-mpegurl'); } },
    !smart && '-',
    !smart && { label: T('Hapus playlist'), icon: 'trash', danger: true, action: async () => { if (await confirmBox(T('Hapus playlist?'), T('Playlist "{x}" akan dihapus. Lagu di pustaka tidak terpengaruh.', { x: p.name }), { ok: T('Hapus'), danger: true })) { await playlists.remove(id); A.go('playlists'); } } },
  ]);
}

export function renderFavorites() { renderSimple(T('nav|Favorit'), library.list().filter(t => t.favorite).sort((a, b) => a.title.localeCompare(b.title, 'id')), 'heart', T('Belum ada favorit'), T('Ketuk ikon hati pada lagu untuk menyimpannya di sini.')); }
export function renderRecent() { renderSimple(T('nav|Terakhir Diputar'), A.player.history.map(id => library.get(id)).filter(Boolean), 'history', T('Belum ada riwayat'), T('Lagu yang Anda putar akan muncul di sini.')); }
function renderSimple(title, tracks, ic, et, ed) {
  setTitle(title, false, tracks.length ? `<button class="btn sm primary" id="pAll">${icon('play')}${T('Putar')}</button>` : '');
  view().innerHTML = tracks.length ? '<div id="tl"></div>' : `<div class="empty">${icon(ic)}<b>${et}</b>${ed}</div>`;
  if (tracks.length) { trackList($('#tl'), tracks); $('#pAll').onclick = () => A.player.playTracks(playable(tracks).map(t => t.id)); }
}
function emptyLib() { view().innerHTML = emptyHero(); bindActs(); }

// ---------------------------------------------------------------- Pustaka (ringkasan & alat)
export async function renderLibrary() {
  setTitle(T('nav|Pustaka Musik'));
  const all = library.list(); const est = await storageEstimate();
  const folders = [...library.folders.values()];
  const imported = all.filter(t => t.source === 'blob');
  const dups = library.duplicates(), broken = library.broken();
  const mobileNav = `<div class="pl-tiles" style="margin-bottom:6px">${[['songs', 'song', 'Lagu', all.length], ['albums', 'album', 'Album', library.albums().length], ['artists', 'artist', 'Artis', library.artists().length], ['playlists', 'playlist', 'Playlist', playlists.list().length], ['favorites', 'heart', 'Favorit', all.filter(t => t.favorite).length], ['recent', 'history', 'Terakhir Diputar', A.player.history.length]].map(([r, ic, n, c]) => `<button class="pl-tile" data-go="${r}"><span class="pi">${icon(ic)}</span><span><b>${T('nav|' + n)}</b><br><small class="muted">${c}</small></span></button>`).join('')}</div>`;
  const total = all.reduce((s, t) => s + (t.duration || 0), 0);
  const stats = all.length ? `<div class="stats lib-stats"><div><b>${all.length}</b>${T('stat|lagu')}</div><div><b>${library.albums().length}</b>${T('stat|album')}</div><div><b>${library.artists().length}</b>${T('stat|artis')}</div><div><b>${fmtLong(total)}</b>${T('total durasi')}</div><div><b>${library.hiRes().length}</b>Hi-Res</div></div>` : '';
  view().innerHTML = `${stats}${mobileNav}
    <div class="set-grid" style="max-width:none;margin-top:16px">
    <div class="set-card"><h3>${icon('folder')}${T('Sumber musik')}</h3>
      <p>${T(caps.folderAccess ? 'Folder dibaca langsung dari komputer; file asli tidak pernah diubah atau dihapus. Pustaka dipindai ulang otomatis setiap aplikasi dibuka.' : 'Di perangkat ini, lagu diimpor (disalin) ke penyimpanan aplikasi agar tetap bisa diputar kapan saja.')}</p>
      ${folders.map(f => `<div class="set-row"><div class="lbl"><b>${icon('folder')} ${esc(f.name)}</b><small>${T('{n} lagu', { n: all.filter(t => t.folderId === f.id).length })} · ${T('dipindai {x}', { x: f.lastScan ? new Date(f.lastScan).toLocaleString(LOCALE) : '—' })}</small></div>${(f.excluded || []).length ? `<button class="btn sm" data-unhide="${f.id}" title="${T('Tampilkan lagi lagu yang pernah dihapus dari pustaka')}">${T('{n} tersembunyi', { n: f.excluded.length })}</button>` : ''}<button class="btn sm" data-rescan="${f.id}">${icon('refresh')}${T('Pindai ulang')}</button><button class="icon-btn sm" data-rmfolder="${f.id}" aria-label="${T('Lepas folder')}">${icon('close')}</button></div>`).join('')}
      ${library.handleTracks().length ? `<div class="set-row"><div class="lbl"><b>${T('Lagu ditambahkan per file')}</b><small>${T('{n} lagu', { n: library.handleTracks().length })} · ${T('Chrome meminta izin untuk setiap lagu. Pindahkan ke folder agar izin cukup sekali.')}</small></div><button class="btn sm primary" data-act="migrate">${icon('folder')}${T('Pilih folder')}</button></div>` : ''}
      ${imported.length ? `<div class="set-row"><div class="lbl"><b>${T('Lagu impor')}</b><small>${T('{n} lagu', { n: imported.length })} · ${T('{x} di penyimpanan aplikasi', { x: fmtBytes(imported.reduce((s, t) => s + (t.size || 0), 0)) })}</small></div></div>` : ''}
      <div class="row-end" style="justify-content:flex-start">${caps.folderAccess ? `<button class="btn primary" data-act="folder">${icon('folder')}${T('Tambah folder')}</button><button class="btn" data-act="files">${icon('file')}${T('Tambah file')}</button>` : `<button class="btn primary" data-act="import">${icon('plus')}${T('Impor lagu')}</button>`}${folders.length ? `<button class="btn" data-act="rescan-all">${icon('refresh')}${T('Pindai ulang semua')}</button>` : ''}</div>
      ${library.scanning ? `<div class="progress"><i style="width:${library.scanning.total ? library.scanning.done / library.scanning.total * 100 : 5}%"></i></div><small class="muted">${esc(library.scanning.label)}</small>` : ''}
    </div>
    <div class="set-card"><h3>${icon('eq')}${T('Jelajahi berdasarkan kualitas')}</h3>
      <div class="filters">${library.formats().map(f => `<button class="chip" data-fmt="${esc(f)}">${esc(f)} · ${all.filter(t => formatName(t.tech) === f).length}</button>`).join('') || '<span class="muted">—</span>'}<button class="chip gold" data-go="playlist:smart:hires">Hi-Res · ${library.hiRes().length}</button></div>
      <h3 style="margin-top:12px">${icon('song')}Genre</h3><div class="filters">${library.genres().map(g => `<button class="chip" data-genre="${esc(g)}">${esc(g)}</button>`).join('') || `<span class="muted">${T('Belum ada data genre')}</span>`}</div></div>
    <div class="set-card"><h3>${icon('warning')}${T('Perawatan pustaka')}</h3>
      <div class="set-row"><div class="lbl"><b>${T('Lagu ganda')}</b><small>${T('Judul, artis, dan durasi sama')}</small></div><button class="btn sm" data-go="duplicates">${T('{n} kelompok', { n: dups.length })}</button></div>
      <div class="set-row"><div class="lbl"><b>${T('File bermasalah')}</b><small>${T('Hilang, dipindah, atau tidak dapat dibaca')}</small></div><button class="btn sm" data-go="broken">${T('{n} file', { n: broken.length })}</button></div>
      <div class="set-row"><div class="lbl"><b>${T('Penyimpanan aplikasi')}</b><small>${est ? T('{a} dipakai dari {b} tersedia', { a: fmtBytes(est.usage), b: fmtBytes(est.quota) }) : T('Tidak dapat dihitung di perangkat ini')}</small></div></div>
    </div></div>`;
  bindActs(); mountBoard('library', view());
  view().querySelectorAll('[data-rescan]').forEach(b => b.onclick = () => A.action('rescan', b.dataset.rescan));
  view().querySelectorAll('[data-unhide]').forEach(b => b.onclick = async () => { const f = library.folders.get(b.dataset.unhide); if (await confirmBox(T('Tampilkan lagi?'), T('{n} lagu yang pernah dihapus dari pustaka akan ditampilkan lagi dari folder "{f}".', { n: f.excluded.length, f: f.name }), { ok: T('Tampilkan') })) { const n = await library.unhideFolder(f.id); toast(T('{n} lagu ditampilkan lagi', { n })); A.refresh(); } });
  view().querySelectorAll('[data-rmfolder]').forEach(b => b.onclick = async () => { const f = library.folders.get(b.dataset.rmfolder); if (await confirmBox(T('Lepas folder?'), T('Lagu dari "{f}" dihapus dari pustaka. File asli di komputer tetap aman.', { f: f.name }), { ok: T('Lepas'), danger: true })) { await library.removeFolder(f.id); A.refresh(); } });
  view().querySelectorAll('[data-fmt]').forEach(b => b.onclick = () => { A.go('songs'); renderSongs('Lagu', { format: b.dataset.fmt, genre: '', hires: false, fav: false }); });
  view().querySelectorAll('[data-genre]').forEach(b => b.onclick = () => { A.go('songs'); renderSongs('Lagu', { genre: b.dataset.genre, format: '', hires: false, fav: false }); });
}
export function renderDuplicates() {
  setTitle(T('Lagu Ganda'), true);
  const groups = library.duplicates();
  if (!groups.length) { view().innerHTML = `<div class="empty">${icon('check')}<b>${T('Tidak ada lagu ganda')}</b>${T('Pustaka Anda rapi.')}</div>`; return; }
  view().innerHTML = `<p class="muted">${T('Pilih salinan yang ingin dihapus dari pustaka. File musik asli di komputer tidak ikut terhapus.')}</p>` + groups.map((g, gi) => `<div class="set-card" style="margin-bottom:12px">${g.map(t => `<div class="set-row"><div class="lbl"><b>${esc(t.title)} — ${esc(t.artist)}</b><small>${esc(t.path || t.name)} · ${esc(techLabel(t.tech))} · ${fmtBytes(t.size)}</small></div><button class="btn sm danger" data-rm="${esc(t.id)}">${icon('trash')}${T('Hapus dari pustaka')}</button></div>`).join('')}</div>`).join('');
  view().onclick = async (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; await library.removeTracks([b.dataset.rm]); toast(T('Dihapus dari pustaka')); renderDuplicates(); };
}
export function renderBroken() {
  setTitle(T('File Bermasalah'), true, library.broken().length ? `<button class="btn sm danger" id="rmAll">${icon('trash')}${T('Hapus semua dari pustaka')}</button>` : '');
  const list = library.broken();
  if (!list.length) { view().innerHTML = `<div class="empty">${icon('check')}<b>${T('Semua file sehat')}</b>${T('Tidak ada file yang hilang atau rusak.')}</div>`; return; }
  view().innerHTML = `<p class="muted">${T('File yang dipindah bisa dipulihkan dengan "Pindai ulang" di menu Pustaka setelah file dikembalikan. Menghapus dari pustaka tidak menghapus file asli.')}</p>` + list.map(t => `<div class="set-row"><div class="lbl"><b>${esc(t.title)}</b><small>${T(t.missing ? 'Hilang/dipindah' : 'Tidak dapat dibaca')} · ${esc(t.path || t.name)}</small></div><button class="btn sm" data-rm="${esc(t.id)}">${T('Hapus dari pustaka')}</button></div>`).join('');
  view().onclick = async (e) => { const b = e.target.closest('[data-rm]'); if (b) { await library.removeTracks([b.dataset.rm]); renderBroken(); } };
  $('#rmAll').onclick = async () => { if (await confirmBox(T('Hapus semua dari pustaka?'), T('{n} entri akan dihapus dari pustaka. File asli tidak dihapus.', { n: list.length }), { ok: T('Hapus'), danger: true })) { await library.removeTracks(list.map(t => t.id)); renderBroken(); } };
}

// ---------------------------------------------------------------- Radio
let radioTab = 'id', radioResults = null, radioQuery = '', radioCountry = 'ID';
async function seedStations() {
  if (await kv.get('radioSeeded', false)) return;
  const now = Date.now();
  await db.putMany('stations', RD.PRESETS.map((p, i) => ({ id: uid(), name: p.name, url: p.url, art: '', country: p.country, codec: p.codec || '', fav: false, addedAt: now - i })));
  await kv.set('radioSeeded', true);
}
const stMeta = (s) => [RD.flag(s.country), s.country, s.codec, s.bitrate ? s.bitrate + ' kbps' : ''].filter(Boolean).join(' · ');
function stRow(s, { saved = false, inLib = false } = {}) {
  const cur = A.player.station && (A.player.station.id === s.id || A.player.station.url === s.url);
  const live = cur && A.player.playing;
  return `<div class="st-row ${cur ? 'on' : ''}" data-st="${esc(s.id)}" data-url="${esc(s.url)}">
    <span class="st-art art" ${s.art ? `style="background-image:url('${esc(s.art)}')"` : ''}>${s.art ? '' : icon('radio')}</span>
    <span class="st-text"><b>${esc(s.name)}</b><small>${live ? '<i class="live">● LIVE</i> ' : ''}${esc(stMeta(s) || s.url.replace(/^https?:\/\//, ''))}</small></span>
    <button class="icon-btn ${cur ? 'on' : ''}" data-play aria-label="${T(cur ? 'Hentikan' : 'Putar')}">${icon(cur ? 'stop' : 'play')}</button>
    ${saved ? `<button class="icon-btn ${s.fav ? 'fav on' : ''}" data-fav aria-label="${T('Tandai favorit')}">${icon(s.fav ? 'heart' : 'heartO')}</button><button class="icon-btn" data-more aria-label="${T('Menu')}">${icon('more')}</button>`
      : `<button class="icon-btn ${inLib ? 'on' : ''}" data-save aria-label="${T(inLib ? 'Sudah disimpan' : 'Simpan ke Stasiun Saya')}" ${inLib ? 'disabled' : ''}>${icon(inLib ? 'check' : 'plus')}</button>`}
  </div>`;
}
export async function renderRadio() {
  await seedStations();
  setTitle(T('nav|Radio Internet'), false, `<button class="btn sm" id="addSt">${icon('plus')}${T('Tambah manual')}</button>`);
  const stations = (await db.all('stations')).sort((a, b) => (b.fav - a.fav) || (b.addedAt || 0) - (a.addedAt || 0));
  const savedUrls = new Set(stations.map(s => s.url));
  view().innerHTML = `
    <div class="section" style="margin-top:0"><h2>${T('Stasiun Saya')}</h2><span class="muted" style="font-size:13px">${T('{n} stasiun', { n: stations.length })}</span></div>
    <div class="st-list" id="myStations">${stations.length ? stations.map(s => stRow(s, { saved: true })).join('') : `<div class="empty" style="padding:24px">${icon('radio')}<b>${T('Belum ada stasiun')}</b>${T('Simpan dari "Jelajahi" di bawah, atau tambah manual.')}</div>`}</div>
    <div class="section"><h2>${T('Jelajahi')}</h2></div>
    <div class="seg" id="rTabs" style="margin-bottom:12px">${[['id', 'Populer Indonesia'], ['world', 'Populer Dunia'], ['search', 'Cari']].map(([k, n]) => `<button data-t="${k}" class="${radioTab === k ? 'on' : ''}">${T(n)}</button>`).join('')}</div>
    <form id="rSearch" class="r-search" ${radioTab === 'search' ? '' : 'hidden'}><input class="field" name="q" placeholder="${T('Nama stasiun, mis. Gen FM')}" value="${esc(radioQuery)}" autocomplete="off"><select class="field" name="cc"><option value="ID" ${radioCountry === 'ID' ? 'selected' : ''}>Indonesia</option><option value="" ${radioCountry === '' ? 'selected' : ''}>${T('Semua negara')}</option></select><button class="btn primary">${icon('search')}${T('Cari')}</button></form>
    <div class="st-list" id="rResults"><div class="muted" style="padding:14px">${T('Memuat…')}</div></div>
    <p class="faint" style="font-size:12px;margin-top:12px">${T('Daftar stasiun dari direktori terbuka Radio Browser. Siaran diputar langsung dari server stasiun; ketersediaan bisa berubah sewaktu-waktu.')}</p>`;
  const loadTab = async () => {
    const box = $('#rResults'); if (!box) return;
    if (radioTab === 'search' && !radioQuery) { box.innerHTML = `<div class="muted" style="padding:14px">${T('Ketik nama stasiun lalu tekan Cari.')}</div>`; return; }
    box.innerHTML = `<div class="muted" style="padding:14px">${T('Memuat…')}</div>`;
    try {
      radioResults = radioTab === 'id' ? await RD.popular('ID', 40) : radioTab === 'world' ? await RD.popular('', 40) : await RD.search(radioQuery, radioCountry);
      if (!$('#rResults')) return;
      box.innerHTML = radioResults.length ? radioResults.map(s => stRow(s, { inLib: savedUrls.has(s.url) })).join('') : `<div class="muted" style="padding:14px">${T('Tidak ada stasiun yang cocok dengan "{x}".', { x: esc(radioQuery) })}</div>`;
      box.querySelectorAll('.st-art[style]').forEach(el => { const img = new Image(); img.onerror = () => { el.removeAttribute('style'); el.innerHTML = icon('radio'); }; img.src = el.style.backgroundImage.slice(5, -2); });
    } catch (e) { box.innerHTML = `<div class="note">${icon('warning')}<span>${T('Direktori radio tidak dapat dihubungi. Periksa koneksi internet, lalu coba lagi. Stasiun Saya tetap bisa diputar.')}</span></div>`; }
  };
  mountBoard('radio', view());
  $('#rTabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; radioTab = b.dataset.t; $$('#rTabs button').forEach(x => x.classList.toggle('on', x === b)); $('#rSearch').hidden = radioTab !== 'search'; if (radioTab === 'search') $('#rSearch input').focus(); loadTab(); };
  $('#rSearch').onsubmit = (e) => { e.preventDefault(); radioQuery = e.target.q.value.trim(); radioCountry = e.target.cc.value; loadTab(); };
  $('#addSt').onclick = () => stationForm();
  const playOrStop = (s) => {
    const cur = A.player.station && (A.player.station.id === s.id || A.player.station.url === s.url);
    if (cur) { A.player.stopRadio(); } else { A.player.playStation(s); RD.click(s.rbId); toast(T('Menyambungkan ke {x}…', { x: s.name })); }
    paintStations();
  };
  $('#myStations').onclick = async (e) => {
    const row = e.target.closest('[data-st]'); if (!row) return;
    const s = stations.find(x => x.id === row.dataset.st); if (!s) return;
    if (e.target.closest('[data-fav]')) { s.fav = !s.fav; await db.put('stations', s); renderRadio(); return; }
    if (e.target.closest('[data-more]')) { menu(e.target.closest('[data-more]'), [{ label: T('Ubah'), icon: 'settings', action: () => stationForm(s) }, { label: T('Hapus'), icon: 'trash', danger: true, action: async () => { await db.del('stations', s.id); if (A.player.station?.id === s.id) A.player.stopRadio(); renderRadio(); } }]); return; }
    playOrStop(s);
  };
  $('#rResults').onclick = async (e) => {
    const row = e.target.closest('[data-st]'); if (!row || !radioResults) return;
    const s = radioResults.find(x => x.id === row.dataset.st); if (!s) return;
    if (e.target.closest('[data-save]')) { await db.put('stations', { id: uid(), name: s.name, url: s.url, art: s.art, country: s.country, codec: s.codec, bitrate: s.bitrate, rbId: s.rbId, fav: false, addedAt: Date.now() }); toast(T('{x} disimpan ke Stasiun Saya', { x: s.name })); renderRadio(); return; }
    playOrStop(s);
  };
  loadTab();
}
/** Perbarui tanda LIVE/tombol putar tanpa memuat ulang halaman radio. */
export function paintStations() {
  const st = A.player.station, playing = A.player.playing;
  $$('#view .st-row').forEach(r => {
    const cur = !!st && (st.id === r.dataset.st || st.url === r.dataset.url);
    r.classList.toggle('on', cur);
    const b = r.querySelector('[data-play]'); if (b) { b.classList.toggle('on', cur); b.innerHTML = icon(cur ? 'stop' : 'play'); }
    const sm = r.querySelector('.st-text small'); if (sm) { const lv = sm.querySelector('.live'); if (cur && playing && !lv) sm.insertAdjacentHTML('afterbegin', '<i class="live">● LIVE</i> '); if ((!cur || !playing) && lv) { lv.nextSibling && lv.nextSibling.nodeType === 3 && lv.nextSibling.textContent.startsWith(' ') && (lv.nextSibling.textContent = lv.nextSibling.textContent.slice(1)); lv.remove(); } }
  });
}
function stationForm(s = null) {
  const sh = sheet(`<form id="stf" style="display:grid;gap:10px">
    <div class="note">${icon('info')}<span>${T('Alamat stream adalah alamat siaran audio, biasanya berakhiran <b>.mp3</b>, <b>.aac</b>, <b>.m3u8</b>, <b>/stream</b>, atau <b>/live</b>. Alamat halaman web (mis. halaman aplikasi radio) tidak bisa diputar; gunakan <b>Jelajahi → Cari</b> untuk menemukan stasiun dengan mudah.')}</span></div>
    <label>${T('Nama stasiun')}<input class="field" name="name" required value="${esc(s?.name || '')}" placeholder="${T('mis. Gen FM')}"></label>
    <label>${T('Alamat stream')}<input class="field" name="url" required value="${esc(s?.url || '')}" placeholder="https://…" inputmode="url" autocomplete="off"></label>
    <label>${T('Gambar stasiun (opsional, https)')}<input class="field" name="art" value="${esc(s?.art || '')}" placeholder="https://…/logo.png" inputmode="url"></label>
    <div class="row-end"><button type="button" class="btn" id="stTest">${T('Uji siaran')}</button><button class="btn primary">${T('Simpan')}</button></div><small class="muted" id="stMsg"></small></form>`, { title: T(s ? 'Ubah stasiun' : 'Tambah stasiun') });
  const f = sh.body.querySelector('form');
  const norm = () => { let u = f.url.value.trim(); if (u && !/^[a-z]+:\/\//i.test(u)) u = 'https://' + u; u = RD.secureUrl(u); f.url.value = u; return u; };
  const test = () => new Promise((res) => {
    const u = norm(); if (!u) return res(false);
    const say = (m) => { const el = $('#stMsg'); if (el) el.textContent = m; };
    say(T('Menguji siaran…'));
    const a = new Audio(); a.muted = true; let done = false;
    const end = (ok, m) => { if (done) return; done = true; say(m); a.src = ''; res(ok); };
    a.oncanplay = () => end(true, T('Siaran dapat diputar ✓'));
    a.onerror = () => end(false, T('Tidak dapat diputar. Pastikan ini alamat stream audio, bukan alamat halaman web. Coba cari stasiunnya di Jelajahi → Cari.'));
    setTimeout(() => end(false, T('Tidak ada respons dalam 10 detik. Periksa alamat atau koneksi internet.')), 10000);
    a.src = u; a.load();
  });
  $('#stTest').onclick = () => test();
  f.onsubmit = async (e) => {
    e.preventDefault(); const u = norm(); if (!u) return;
    if (!(await test()) && !(await confirmBox(T('Simpan tetap?'), T('Siaran belum bisa diputar saat diuji. Tetap simpan stasiun ini?'), { ok: T('Simpan') }))) return;
    const art = f.art.value.trim();
    await db.put('stations', { ...(s || {}), id: s?.id || uid(), name: f.name.value.trim(), url: u, art: /^https:\/\//i.test(art) ? art : '', fav: s?.fav || false, addedAt: s?.addedAt || Date.now() });
    sh.close(); renderRadio();
  };
}

// ---------------------------------------------------------------- Streaming (tautan dengan pemutar resmi penyedia)
let sxOpen = null, sxFilter = '';
const sxKind = (it) => T('kind|' + (SX.KINDS[it.kind] || 'Tautan'));
function sxRow(it, open) {
  const pv = SX.PROVIDERS[it.provider] || { name: it.provider, color: 'var(--gold)' };
  const p = SX.parseLink(it.url);
  const frame = open && !p.error ? `<div class="sx-player"><iframe src="${esc(p.embed)}" title="${esc(T('Pemutar {x}', { x: pv.name }))}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" allowfullscreen style="${p.ratio ? `aspect-ratio:${p.ratio}` : `height:${p.height}px`}"></iframe></div>` : '';
  return `<article class="sx-item ${open ? 'open' : ''}" data-id="${esc(it.id)}">
    <div class="sx-head" role="button" tabindex="0" aria-expanded="${open}">
      <div class="sx-art" ${it.art ? `style="background-image:url('${esc(it.art)}')"` : ''}>${it.art ? '' : icon('cloud')}</div>
      <div class="sx-text"><b>${esc(it.title || pv.name)}</b><small><i class="sx-dot" style="--c:${pv.color}"></i>${esc(pv.name)} · ${esc(sxKind(it))}${it.author ? ' · ' + esc(it.author) : ''}</small></div>
      <a class="icon-btn" href="${esc(it.url)}" target="_blank" rel="noopener" aria-label="${esc(T('Buka di {x}', { x: pv.name }))}" title="${esc(T('Buka di {x}', { x: pv.name }))}">${icon('external')}</a>
      <button class="icon-btn" data-more aria-label="${T('Menu tautan')}">${icon('more')}</button>
    </div>${frame}</article>`;
}
function pauseLocalForStream() {
  const pl = A.player; if (!pl || !pl.playing) return;
  if (pl.mode === 'radio') pl.stopRadio(); else pl.toggle();
  toast(T('Pemutar Queen Aurora dijeda agar suara tidak bertumpuk.'));
}
let sxBlurBound = false;
export async function renderStreaming() {
  setTitle(T('nav|Streaming'));
  if (!sxBlurBound) {
    sxBlurBound = true;
    // klik di dalam pemutar penyedia membuat jendela kehilangan fokus → jeda pemutar lokal
    addEventListener('blur', () => setTimeout(() => { const a = document.activeElement; if (a && a.tagName === 'IFRAME' && a.closest('.sx-player')) pauseLocalForStream(); }, 0));
  }
  const items = await SX.links.all();
  const provs = [...new Set(items.map(i => i.provider))];
  if (sxFilter && !provs.includes(sxFilter)) sxFilter = '';
  const shown = sxFilter ? items.filter(i => i.provider === sxFilter) : items;
  if (sxOpen === null && shown.length) sxOpen = shown[0].id;
  const supported = ['spotify', 'youtube', 'ytmusic', 'soundcloud', 'deezer', 'apple'];
  view().innerHTML = `<div class="sx">
    <section class="set-card sx-add"><h3>${icon('cloud')}${T('Tautan streaming')}</h3>
      <p>${T('Tempel tautan lagu, album, atau playlist dari layanan streaming. Queen Aurora menampilkannya dengan pemutar resmi layanan tersebut.')}</p>
      <form id="sxForm" class="sx-form" novalidate><input class="field" name="u" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://open.spotify.com/…" aria-label="${T('Tautan streaming')}">
        ${navigator.clipboard?.readText ? `<button type="button" class="btn" id="sxPaste">${T('Tempel')}</button>` : ''}<button class="btn primary">${icon('plus')}${T('Tambah')}</button></form>
      <div class="sx-msg" id="sxMsg" role="status"></div>
      <div class="sx-provs">${supported.map(k => `<span class="chip"><i class="sx-dot" style="--c:${SX.PROVIDERS[k].color}"></i>${SX.PROVIDERS[k].name}</span>`).join('')}</div></section>
    ${items.length ? `<div class="section"><h2>${T('Koleksi Tautan')}</h2><span class="muted" style="font-size:13px">${T('{n} tautan', { n: items.length })}</span></div>
      ${provs.length > 1 ? `<div class="chips sx-filter" id="sxFilter"><button class="chip ${sxFilter ? '' : 'on'}" data-p="">${T('Semua')}</button>${provs.map(k => `<button class="chip ${sxFilter === k ? 'on' : ''}" data-p="${k}"><i class="sx-dot" style="--c:${SX.PROVIDERS[k]?.color}"></i>${esc(SX.PROVIDERS[k]?.name || k)}</button>`).join('')}</div>` : ''}
      <div class="sx-list" id="sxList">${shown.map(it => sxRow(it, it.id === sxOpen)).join('')}</div>`
    : `<div class="empty sx-empty">${icon('cloud')}<b>${T('Belum ada tautan')}</b>${T('Di aplikasi Spotify, buka lagu, album, atau playlist, pilih Bagikan → Salin tautan, lalu tempel di atas.')}</div>`}
    <div class="note sx-note">${icon('info')}<span>${T('Musik diputar oleh pemutar resmi penyedia, mengikuti akun dan aturan wilayah penyedia. Di Spotify, lagu penuh hanya untuk akun Premium yang sudah masuk di browser ini; selain itu hanya cuplikan. Equalizer, visualisasi, dan info kualitas tidak berlaku untuk musik streaming. Queen Aurora tidak mengunduh atau menyimpan musik dari layanan streaming.')}</span></div>
  </div>`;

  const f = $('#sxForm'), msg = (t, bad = false) => { const m = $('#sxMsg'); if (m) { m.textContent = t; m.classList.toggle('bad', bad); } };
  const add = async () => {
    const p = SX.parseLink(f.u.value);
    if (p.error === 'empty') { f.u.focus(); return; }
    if (p.error === 'short') return msg(T('Tautan pendek belum bisa dibaca. Buka tautan itu di browser, lalu salin alamat lengkapnya dari kolom alamat.'), true);
    if (p.error) return msg(T('Tautan belum dikenali. Gunakan tautan lagu, album, atau playlist dari Spotify, YouTube, SoundCloud, Deezer, atau Apple Music.'), true);
    const btn = f.querySelector('.primary'); btn.disabled = true; msg(T('Mengambil info…'));
    const meta = await SX.lookupMeta(p);
    const { item, dup } = await SX.links.add(p, meta);
    btn.disabled = false;
    sxOpen = item.id; sxFilter = '';
    await renderStreaming();
    msg(dup ? T('Tautan ini sudah ada di koleksi.') : T('Ditambahkan: {x}', { x: item.title || SX.PROVIDERS[item.provider].name }));
    document.querySelector(`.sx-item[data-id="${CSS.escape(item.id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  f.onsubmit = (e) => { e.preventDefault(); add(); };
  const pb = $('#sxPaste');
  if (pb) pb.onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) { f.u.value = t.trim(); add(); } } catch (e) { f.u.focus(); msg(T('Izin papan klip ditolak. Tempel manual dengan Ctrl/⌘+V.'), true); } };
  const fl = $('#sxFilter');
  if (fl) fl.onclick = (e) => { const b = e.target.closest('[data-p]'); if (!b) return; sxFilter = b.dataset.p; sxOpen = null; renderStreaming(); };
  const list = $('#sxList'); if (!list) return;
  const toggle = (id) => { sxOpen = sxOpen === id ? '' : id; renderStreaming(); };
  list.onclick = async (e) => {
    const art = e.target.closest('.sx-item'); if (!art) return;
    const id = art.dataset.id;
    const more = e.target.closest('[data-more]');
    if (more) {
      const it = items.find(i => i.id === id); if (!it) return;
      const pv = SX.PROVIDERS[it.provider]?.name || it.provider;
      return menu(more, [
        { icon: 'external', label: T('Buka di {x}', { x: pv }), action: () => open(it.url, '_blank', 'noopener') },
        { icon: 'link', label: T('Salin tautan'), action: async () => { try { await navigator.clipboard.writeText(it.url); toast(T('Tautan disalin')); } catch (e) { toast(it.url, 6000); } } },
        { icon: 'lyrics', label: T('Ganti nama'), action: async () => { const n = await ask(T('Ganti nama'), { value: it.title }); if (n) { await SX.links.update(id, { title: n.slice(0, 200) }); renderStreaming(); } } },
        items[0]?.id !== id && { icon: 'up', label: T('Pindah ke atas'), action: async () => { await SX.links.toTop(id); renderStreaming(); } },
        '-',
        { icon: 'trash', label: T('Hapus dari koleksi'), danger: true, action: async () => { if (await confirmBox(T('Hapus tautan?'), T('"{x}" akan dihapus dari koleksi. Musiknya tetap ada di {p}.', { x: it.title || pv, p: pv }), { ok: T('Hapus'), danger: true })) { await SX.links.remove(id); if (sxOpen === id) sxOpen = null; renderStreaming(); } } },
      ]);
    }
    if (e.target.closest('a')) return;
    if (e.target.closest('.sx-head')) toggle(id);
  };
  list.onkeydown = (e) => { const h = e.target.closest('.sx-head'); if (h && e.target === h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(h.closest('.sx-item').dataset.id); } };
}

// ---------------------------------------------------------------- Pengaturan
export async function renderSettings() {
  setTitle(T('nav|Pengaturan'));
  const s = A.settings, e = A.engine; const cap = e.capabilities('local');
  const devs = await e.devices();
  const hasNames = devs.some(d => d.label);
  const out = e.outputInfo();
  const sw = (id, on, dis = false) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><i></i></label>`;
  view().innerHTML = `<div class="set-grid">
  <div class="set-card"><h3>${icon('image')}${T('Tampilan')}</h3>
    <div class="set-row"><div class="lbl"><b>${T('Bahasa')}</b><small>${T('Bahasa yang belum didukung otomatis memakai bahasa Inggris.')}</small></div><select class="field" id="lang" aria-label="${T('Bahasa')}">${LANGS.map(([v]) => `<option value="${v}" ${langPref() === v ? 'selected' : ''}>${esc(langLabel(v))}</option>`).join('')}</select></div>
    <div class="set-row"><div class="lbl"><b>${T('Tema')}</b></div><div class="seg" id="theme">${[['dark', 'Gelap'], ['light', 'Terang'], ['system', 'Ikuti sistem']].map(([v, n]) => `<button data-v="${v}" class="${s.theme === v ? 'on' : ''}">${T(n)}</button>`).join('')}</div></div></div>

  <div class="set-card"><h3>${icon('speaker')}${T('Profil audio')}</h3><p>${T('Menentukan jalur pemrosesan suara. Status pemrosesan ditampilkan apa adanya.')}</p>
    <div class="profiles" id="profiles">${Object.entries(PROFILES).map(([k, p]) => `<button class="profile ${s.profile === k ? 'on' : ''}" data-p="${k}"><b>${p.name}</b><small>${T(p.desc)}</small></button>`).join('')}</div>
    ${s.profile === 'audiophile' ? `<div class="set-row"><div class="lbl"><b>${T('Jalur pemrosesan minimal')}</b><small>${T('Lewati EQ, normalisasi, balance, dan limiter — hanya volume.')}</small></div>${sw('minimal', s.minimalPath !== false)}</div>` : ''}
    ${env.iOS ? `<div class="note">${icon('info')}<span>${T('Di iPhone/iPad, profil Adaptive memakai jalur langsung agar musik tetap berjalan saat layar dikunci. Profil lain mengaktifkan EQ tetapi musik bisa berhenti di latar belakang.')}</span></div>` : ''}
    <div class="report" id="report"></div></div>

  <div class="set-card"><h3>${icon('eq')}${T('Suara')}</h3>
    <div class="set-row"><div class="lbl"><b>${T('Equalizer 10 band')}</b><small>${T(cap.eq ? 'Untuk lagu lokal' : 'Tidak tersedia di profil Standard')}</small></div><button class="btn sm" data-act="eq">${icon('eq')}${T('Buka EQ')}</button></div>
    <div class="set-row"><div class="lbl"><b>${T('Normalisasi volume')}</b><small>${T('Memakai tag ReplayGain bila ada di file. Lagu tanpa tag tidak diubah.')}</small></div>${sw('normalize', s.normalize, !cap.normalization)}</div>
    <div class="set-row"><div class="lbl"><b>${T('Pelindung clipping')}</b><small>${T('Menurunkan preamp otomatis + limiter agar EQ tidak membuat suara pecah.')}</small></div>${sw('clipGuard', s.clipGuard !== false, !cap.eq)}</div>
    <div class="set-row"><div class="lbl"><b>${T('Balance kiri/kanan')}</b><small id="balLbl">${balText(s.balance)}</small></div><input type="range" id="balance" min="-100" max="100" value="${Math.round((s.balance || 0) * 100)}" ${cap.balance ? '' : 'disabled'}></div>
    <div class="set-row"><div class="lbl"><b>Crossfade</b><small id="cfLbl">${s.crossfade ? T('{n} detik', { n: s.crossfade }) : T('Mati — lagu berikutnya disiapkan lebih awal agar jeda sesingkat mungkin')}</small></div><input type="range" id="crossfade" min="0" max="12" value="${s.crossfade || 0}" ${cap.crossfade ? '' : 'disabled'}></div>
    ${cap.crossfade ? '' : `<small class="muted">${T('Crossfade tidak tersedia di iPhone/iPad karena volume tidak dapat diatur oleh aplikasi web.')}</small>`}
    <div class="set-row"><div class="lbl"><b>Gapless</b><small>${T('Tidak sempurna di aplikasi web: transisi dipercepat dengan menyiapkan lagu berikutnya, tetapi jeda sangat singkat mungkin masih terdengar.')}</small></div></div></div>

  <div class="set-card"><h3>${icon('speaker')}${T('Perangkat keluaran')}</h3>
    ${cap.deviceSelect ? `<div class="set-row"><div class="lbl"><b>${T('Keluaran audio')}</b><small>${T('Speaker internal, headphone, atau DAC eksternal')}</small></div><select class="field" id="output"><option value="">${T('Default sistem')}</option>${devs.filter(d => d.deviceId && d.deviceId !== 'default').map(d => `<option value="${esc(d.deviceId)}" ${s.outputId === d.deviceId ? 'selected' : ''}>${esc(d.label || T('Perangkat audio'))}</option>`).join('')}</select></div>
      ${hasNames ? '' : `<div class="set-row"><div class="lbl"><b>${T('Nama perangkat belum terlihat')}</b><small>${T('Chrome hanya menampilkan nama perangkat setelah izin mikrofon diberikan sekali. Mikrofon langsung dimatikan lagi dan tidak dipakai.')}</small></div><button class="btn sm" id="unlock">${T('Tampilkan nama')}</button></div>`}`
    : `<p>${T('Pemilihan perangkat keluaran tidak didukung di browser ini. Atur keluaran dari pengaturan suara sistem.')}</p>`}
    <dl class="kv" style="margin-top:10px"><dt>${T('Jalur saat ini')}</dt><dd>${out.path === 'webaudio' ? 'Web Audio' : T(out.path === 'radio' ? 'Radio (langsung)' : 'Langsung ke sistem')}</dd>
    ${out.sampleRate ? `<dt>${T('Sample rate keluaran')}</dt><dd>${fmtRate(out.sampleRate)} ${T('(ditentukan sistem)')}</dd>` : ''}${out.channels ? `<dt>${T('Channel maks.')}</dt><dd>${out.channels}</dd>` : ''}${out.latency ? `<dt>${T('Latensi')}</dt><dd>${Math.round(out.latency * 1000)} ms</dd>` : ''}
    <dt>Bit-perfect</dt><dd>${T('Tidak tersedia di aplikasi web')}</dd></dl></div>

  <div class="set-card"><h3>${icon('visual')}${T('Visualisasi')}</h3>
    <div class="set-row"><div class="lbl"><b>${T('Mode')}</b></div><select class="field" id="visMode">${[['auto', 'Otomatis'], ['spectrum', 'Dynamic Spectrum'], ['waveform', 'Audio Waveform'], ['ambient', 'Ambient Aurora'], ['artwork', 'Album Art Reactive'], ['off', 'Mati']].map(([v, n]) => `<option value="${v}" ${s.visMode === v ? 'selected' : ''}>${T(n)}</option>`).join('')}</select></div>
    <div class="set-row"><div class="lbl"><b>${T('Warna')}</b></div><select class="field" id="visTheme">${[['aurora', 'Aurora'], ['gold', 'Emas'], ['purple', 'Ungu'], ['ice', 'Es'], ['art', 'Warna sampul album']].map(([v, n]) => `<option value="${v}" ${s.visTheme === v ? 'selected' : ''}>${T(n)}</option>`).join('')}</select></div>
    <div class="set-row"><div class="lbl"><b>${T('Intensitas animasi')}</b></div><input type="range" id="visIntensity" min="20" max="150" value="${Math.round((s.visIntensity ?? 1) * 100)}"></div>
    <div class="set-row"><div class="lbl"><b>${T('Sensitivitas')}</b></div><input type="range" id="visSensitivity" min="30" max="150" value="${Math.round((s.visSensitivity ?? 1) * 100)}"></div>
    <div class="set-row"><div class="lbl"><b>${T('Kualitas')}</b><small>${T('Rendah menghemat baterai')}</small></div><div class="seg" id="visQuality">${[['low', 'Rendah'], ['balanced', 'Seimbang'], ['high', 'Tinggi']].map(([v, n]) => `<button data-v="${v}" class="${s.visQuality === v ? 'on' : ''}">${T(n)}</button>`).join('')}</div></div>
    <div class="set-row"><div class="lbl"><b>${T('Garis waktu di mode gelombang')}</b></div>${sw('visTimeline', s.visTimeline !== false)}</div>
    <div class="set-row"><div class="lbl"><b>${T('Layar penuh saat Immersive')}</b></div>${sw('immFull', s.immFullscreen !== false)}</div></div>

  <div class="set-card"><h3>${icon('timer')}${T('Timer tidur')}</h3>
    <div class="set-row"><div class="lbl"><b>${T('Hentikan musik setelah')}</b><small id="sleepLbl">${sleepText()}</small></div><div class="seg" id="sleep">${[['0', 'Mati'], ['15', '15m'], ['30', '30m'], ['60', '60m'], ['end', 'Akhir lagu']].map(([v, n]) => `<button data-v="${v}">${T(n)}</button>`).join('')}</div></div></div>

  <div class="set-card"><h3>${icon('install')}${T('Aplikasi')}</h3>
    <div class="set-row"><div class="lbl"><b>${T('Instal Queen Aurora')}</b><small>${T(A.installed ? 'Aplikasi sudah terpasang di perangkat ini.' : env.iOS ? 'Di iPhone/iPad: buka di Safari → tombol Bagikan → "Tambah ke Layar Utama".' : 'Pasang sebagai aplikasi agar terbuka di jendela sendiri tanpa browser.')}</small></div>${A.installPrompt ? `<button class="btn sm primary" data-act="install">${icon('install')}${T('Instal')}</button>` : ''}</div>
    <div class="set-row"><div class="lbl"><b>${T('Tombol pintas keyboard')}</b></div><button class="btn sm" data-act="shortcuts">${T('Lihat')}</button></div>
    <div class="set-row"><div class="lbl"><b>${T('Kemampuan perangkat ini')}</b><small>${[T(caps.folderAccess ? 'akses folder ✓' : 'impor lagu'), cap.deviceSelect ? T('pilih keluaran ✓') : null, T('documentPictureInPicture' in window ? 'mini player mengambang ✓' : 'mini player di jendela'), env.iOS ? 'iOS' : env.android ? 'Android' : 'desktop'].filter(Boolean).join(' · ')}</small></div></div>
    <div class="set-row"><div class="lbl"><b>${T('Versi')}</b><small>Queen Aurora ${A.version}</small></div><button class="btn sm" id="chkUpd">${icon('refresh')}${T('Periksa pembaruan')}</button></div>
    <div class="set-row"><div class="lbl"><b>${T('Riwayat pembaruan')}</b><small>${T('Semua perubahan dari versi ke versi')}</small></div><button class="btn sm" id="histUpd">${T('Lihat')}</button></div>
    <div class="set-row"><div class="lbl"><b>${T('Notifikasi pembaruan')}</b><small id="notifTxt">${T('Memeriksa…')}</small></div><label class="switch"><input type="checkbox" id="notifOn" ${U.notifSupported() ? '' : 'disabled'}><i></i></label></div></div>
  </div>`;
  bindActs(); mountBoard('settings', view());
  const save = () => A.save();
  const seg = (id, key, after) => $('#' + id).onclick = (ev) => { const b = ev.target.closest('button[data-v]'); if (!b) return; s[key] = b.dataset.v; $$('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b)); save(); after && after(); };
  seg('theme', 'theme', () => A.applyTheme());
  $('#lang').onchange = (ev) => setLang(ev.target.value);
  seg('visQuality', 'visQuality', () => A.vis.forEach(v => v.resize()));
  $('#profiles').onclick = (ev) => { const b = ev.target.closest('[data-p]'); if (!b) return; e.setProfile(b.dataset.p); save(); renderSettings(); };
  const chk = (id, fn) => { const el = $('#' + id); if (el) el.onchange = () => { fn(el.checked); save(); e.applyAll(); updateReport(); }; };
  chk('minimal', v => (s.minimalPath = v)); chk('normalize', v => (s.normalize = v)); chk('clipGuard', v => (s.clipGuard = v));
  chk('visTimeline', v => (s.visTimeline = v)); chk('immFull', v => (s.immFullscreen = v));
  const rng = (id, fn) => { const el = $('#' + id); if (!el) return; const upd = () => el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); upd(); el.oninput = () => { fn(+el.value); upd(); }; el.onchange = () => { save(); updateReport(); }; };
  rng('balance', v => { s.balance = v / 100; $('#balLbl').textContent = balText(s.balance); e.applyBalance(); e.wire(); });
  rng('crossfade', v => { s.crossfade = v; $('#cfLbl').textContent = v ? T('{n} detik', { n: v }) : T('Mati'); });
  rng('visIntensity', v => (s.visIntensity = v / 100)); rng('visSensitivity', v => (s.visSensitivity = v / 100));
  $('#visMode').onchange = (ev) => { s.visMode = ev.target.value; save(); };
  $('#visTheme').onchange = (ev) => { s.visTheme = ev.target.value; save(); };
  const outSel = $('#output'); if (outSel) outSel.onchange = async () => { const ok = await e.setOutput(outSel.value); save(); toast(T(ok ? 'Keluaran audio diganti' : 'Perangkat tidak dapat dipilih')); };
  const un = $('#unlock'); if (un) un.onclick = async () => { try { await e.unlockDeviceNames(); renderSettings(); } catch (err) { toast(T('Izin tidak diberikan — nama perangkat tetap tersembunyi.')); } };
  $('#sleep').onclick = (ev) => { const b = ev.target.closest('button[data-v]'); if (!b) return; A.player.setSleep(b.dataset.v === 'end' ? 'end' : +b.dataset.v); $('#sleepLbl').textContent = sleepText(); };
  $('#chkUpd').onclick = () => U.checkNow();
  $('#histUpd').onclick = () => U.historySheet();
  const paintNotif = async () => { const st = await U.notifStatus(); if (!$('#notifOn')) return; $('#notifOn').checked = st.on; $('#notifTxt').textContent = st.text; };
  paintNotif();
  $('#notifOn').onchange = async (ev) => { if (ev.target.checked) { const r = await U.enableNotifications(); toast(r.message, 5000); } else { await U.disableNotifications(); toast(T('Notifikasi pembaruan dimatikan.')); } paintNotif(); };
  const updateReport = () => { const r = $('#report'); if (r) r.innerHTML = `<b style="color:var(--text)">${T('Pemrosesan saat ini')}</b><ul>${e.processingReport(A.player.track).map(l => `<li>${esc(l)}</li>`).join('')}</ul>`; };
  updateReport();
}
const balText = (b) => !b ? T('Tengah') : b < 0 ? T('Kiri {n}%', { n: Math.round(-b * 100) }) : T('Kanan {n}%', { n: Math.round(b * 100) });
export function sleepText() { const sl = A.player.sleep; if (!sl) return T('Mati'); if (sl.endOfTrack) return T('Setelah lagu ini selesai'); return T('Berhenti pukul {x}', { x: new Date(sl.at).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) }); }

// ---------------------------------------------------------------- Equalizer
export function eqSheet() {
  const s = A.settings, e = A.engine; const cap = e.capabilities();
  const custom = s.eqCustom || {};
  const presetNames = [...Object.keys(EQ_PRESETS), ...Object.keys(custom)];
  const cur = s.eqPreset || 'Flat';
  const lab = (f) => f >= 1000 ? (f / 1000) + 'k' : f;
  const sh = sheet(`${cap.eq ? '' : `<div class="note">${icon('info')}<span>${T(A.player.mode === 'radio' ? 'EQ tidak dapat diterapkan pada siaran radio karena data audionya tidak dapat diakses aplikasi web.' : 'EQ tidak aktif pada profil Standard (jalur langsung).')} ${A.player.mode === 'radio' ? '' : `<button class="btn sm" id="toAdaptive">${T('Ganti ke Adaptive')}</button>`}</span></div>`}
    ${s.profile === 'audiophile' && s.minimalPath !== false ? `<div class="note">${icon('info')}<span>${T('Profil Audiophile sedang memakai jalur minimal, jadi EQ dilewati. Matikan "Jalur pemrosesan minimal" di Pengaturan untuk memakai EQ.')}</span></div>` : ''}
    <div class="eq-top"><label class="switch" title="${T('EQ aktif')}"><input type="checkbox" id="eqOn" ${s.eqEnabled ? 'checked' : ''}><i></i></label><b>EQ</b>
      <select class="field" id="eqPreset">${presetNames.map(n => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('')}${presetNames.includes(cur) ? '' : `<option selected>Custom</option>`}</select>
      <button class="btn sm" id="eqReset">Reset</button><button class="btn sm" id="eqSave">${T('Simpan preset')}</button><button class="icon-btn sm" id="eqMore" aria-label="${T('Lainnya')}">${icon('more')}</button></div>
    <div class="eq ${s.eqEnabled && cap.eq ? '' : 'off'}" id="eqBands">
      <div class="band pre"><b id="vpre">${fmtDb(s.preamp || 0)}</b><input type="range" min="-12" max="12" step="0.5" value="${s.preamp || 0}" data-pre aria-label="Preamp"><span>Preamp</span></div>
      ${EQ_FREQS.map((f, i) => `<div class="band"><b id="v${i}">${fmtDb((s.eq || [])[i] || 0)}</b><input type="range" min="-12" max="12" step="0.5" value="${(s.eq || [])[i] || 0}" data-b="${i}" aria-label="${lab(f)} Hz"><span>${lab(f)}</span></div>`).join('')}
    </div>
    <p class="faint" style="font-size:12px;margin:10px 0 0">${T(s.clipGuard !== false ? 'Pelindung clipping aktif: preamp diturunkan otomatis sebesar penguatan band tertinggi, ditambah limiter.' : 'Pelindung clipping mati: penguatan besar bisa membuat suara pecah.')}</p>`, { title: 'Equalizer', wide: true });
  const paint = () => sh.body.querySelectorAll('input[type=range]').forEach(r => r.style.setProperty('--p', ((+r.value + 12) / 24 * 100) + '%'));
  paint();
  const apply = () => { e.applyAll(); A.save(); paint(); };
  sh.body.querySelector('#eqBands').oninput = (ev) => {
    const r = ev.target; if (r.dataset.pre !== undefined) { s.preamp = +r.value; $('#vpre').textContent = fmtDb(s.preamp); }
    else { const i = +r.dataset.b; s.eq = [...(s.eq || EQ_PRESETS.Flat)]; s.eq[i] = +r.value; $('#v' + i).textContent = fmtDb(s.eq[i]); s.eqPreset = 'Custom'; $('#eqPreset').value = 'Custom'; if (!$('#eqPreset').value) { $('#eqPreset').insertAdjacentHTML('beforeend', '<option selected>Custom</option>'); } }
    apply();
  };
  $('#eqOn').onchange = (ev) => { s.eqEnabled = ev.target.checked; $('#eqBands').classList.toggle('off', !(s.eqEnabled && cap.eq)); apply(); };
  $('#eqPreset').onchange = (ev) => { const n = ev.target.value; const v = EQ_PRESETS[n] || custom[n]?.bands; if (!v) return; s.eq = [...v]; s.preamp = custom[n]?.preamp ?? 0; s.eqPreset = n; s.eqEnabled = true; sh.close(); A.save(); e.applyAll(); eqSheet(); };
  $('#eqReset').onclick = () => { s.eq = [...EQ_PRESETS.Flat]; s.preamp = 0; s.eqPreset = 'Flat'; sh.close(); apply(); eqSheet(); };
  $('#eqSave').onclick = async () => { const n = await ask(T('Nama preset'), { placeholder: T('mis. Headphone Saya') }); if (!n) return; s.eqCustom = { ...(s.eqCustom || {}), [n]: { bands: [...(s.eq || EQ_PRESETS.Flat)], preamp: s.preamp || 0 } }; s.eqPreset = n; A.save(); toast(T('Preset "{x}" disimpan', { x: n })); eqSheet(); };
  $('#eqMore').onclick = (ev) => menu(ev.currentTarget, [
    { label: T('Ekspor preset (JSON)'), icon: 'download', action: () => download('queen-aurora-eq.json', JSON.stringify({ app: 'Queen Aurora', type: 'eq-presets', current: { bands: s.eq, preamp: s.preamp }, custom: s.eqCustom || {} }, null, 2), 'application/json') },
    { label: T('Impor preset (JSON)'), icon: 'upload', action: async () => { const [f] = await pickFile('.json,application/json'); if (!f) return; try { const j = JSON.parse(await f.text()); const c = j.custom || {}; for (const [k, v] of Object.entries(c)) if (!Array.isArray(v.bands) || v.bands.length !== 10) delete c[k]; s.eqCustom = { ...(s.eqCustom || {}), ...c }; A.save(); toast(T('{n} preset diimpor', { n: Object.keys(c).length })); eqSheet(); } catch (err) { toast(T('File preset tidak valid')); } } },
    Object.keys(custom).includes(cur) && { label: T('Hapus preset "{x}"', { x: cur }), icon: 'trash', danger: true, action: () => { delete s.eqCustom[cur]; s.eqPreset = 'Custom'; A.save(); eqSheet(); } },
  ]);
  const ta = $('#toAdaptive'); if (ta) ta.onclick = () => { e.setProfile('adaptive'); A.save(); sh.close(); eqSheet(); };
}
const fmtDb = (v) => (v > 0 ? '+' : '') + (+v).toFixed(v % 1 ? 1 : 0);

export function shortcutsSheet() {
  const rows = [['Spasi', 'Putar / jeda'], ['N / P', 'Lagu berikutnya / sebelumnya'], ['← / →', 'Mundur / maju 10 detik'], ['↑ / ↓', 'Volume naik / turun'], ['S', 'Acak'], ['R', 'Ulangi: mati → semua → satu'], ['M', 'Bisukan'], ['L', 'Favorit lagu ini'], ['Q', 'Antrean'], ['E', 'Equalizer'], ['F', 'Mode Immersive'], ['/', 'Cari'], ['Esc', 'Tutup panel']].map(([k, v]) => [T(k), T(v)]);
  sheet(`<dl class="kv">${rows.map(([k, v]) => `<dt><kbd>${k}</kbd></dt><dd>${v}</dd>`).join('')}</dl><p class="faint" style="font-size:12px;margin-top:12px">${T('Tombol media keyboard (⏯ ⏭ ⏮) dan kontrol Now Playing sistem juga berfungsi.')}</p>`, { title: T('Tombol pintas') });
}
