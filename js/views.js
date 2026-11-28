// Queen Aurora — tampilan halaman
import { A, $, $$, esc, icon, fmtTime, fmtLong, fmtBytes, toast, sheet, ask, confirmBox, menu, virtualList, fillArt, sortable, download, pickFile } from './ui.js';
import { library, caps, byDiscTrack } from './library.js';
import { playlists, SMART } from './playlists.js';
import { techLabel, isHiRes, canPlay, formatName } from './metadata.js';
import { db, kv, uid, storageEstimate } from './db.js';
import * as RD from './radiodir.js';
import * as U from './updates.js';
import { PROFILES, EQ_PRESETS, EQ_FREQS, env, fmtRate } from './audio.js';

let vlist = null;
const view = () => $('#view');
function setTitle(t, back = false, actions = '') {
  $('#viewTitle').textContent = t; $('#backBtn').hidden = !back; $('#topActions').innerHTML = actions;
  document.title = t === 'Beranda' ? 'Queen Aurora Music Player' : `${t} · Queen Aurora`;
}
const artBox = (t, cls = '') => `<div class="art ${cls}" ${t ? `data-art="${esc(t.id)}"` : ''}>${icon('song')}</div>`;
const greet = () => { const h = new Date().getHours(); return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam'; };
const playable = (list) => list.filter(t => !t.broken && !t.missing && !t.ghost);

// ---------------------------------------------------------------- baris lagu
export function trackRow(t, i) {
  const cur = A.player.track && A.player.track.id === t.id;
  const bad = t.broken || t.missing || t.ghost;
  const note = t.ghost ? 'tidak ada di pustaka' : t.missing ? 'file hilang/dipindah' : t.broken ? 'tidak dapat dibaca' : (t.tech?.codec === 'ALAC' && !canPlay(t.tech)) ? 'ALAC: putar di Safari/iPhone' : '';
  const on = SEL.on && SEL.ids.has(t.id);
  return `<div class="trow ${cur ? 'playing' : ''} ${bad ? 'bad' : ''} ${on ? 'sel' : ''}" data-id="${esc(t.id)}" data-i="${i}">
    <div class="num">${cur && A.player.playing ? icon('visual') : i + 1}</div>
    <div class="t-main"><span class="chk" aria-hidden="true">${on ? icon('check') : ''}</span>${artBox(t.ghost ? null : t)}<div class="t-text"><div class="t-title"><span>${esc(t.title)}</span>${isHiRes(t.tech) ? '<i class="hires">HI-RES</i>' : ''}${t.favorite ? `<span class="gold" aria-label="favorit">${icon('heart', 'sm-ic')}</span>` : ''}</div>
    <div class="t-sub">${esc(t.artist)}${note ? ' · <span class="gold">' + note + '</span>' : ''}</div></div></div>
    <div class="t-album">${esc(t.album)}</div>
    <div class="t-fmt">${esc(formatName(t.tech))}</div>
    <div class="t-dur">${fmtTime(t.duration)}</div>
    <button class="icon-btn row-more" data-more aria-label="Menu lagu">${icon('more')}</button></div>`;
}
const HEAD = `<div class="thead"><div>#</div><div>Judul</div><div>Album</div><div class="h-fmt" style="text-align:right">Format</div><div style="text-align:right">Durasi</div><div></div></div>`;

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
    container.innerHTML = HEAD + `<div class="list-plain">${tracks.map((t, i) => `<div data-index="${i}" style="height:58px">${trackRow(t, i).replace('class="row-more', 'class="row-more').replace('<div class="num">', sortableFor ? `<div class="num drag" aria-label="Geser untuk mengurutkan">${icon('drag')}</div><div hidden>` : '<div class="num">')}</div>`).join('')}</div>`;
    fillArt(container);
    if (sortableFor) sortable(container.querySelector('.list-plain'), sortableFor);
  }
  SEL.tracks = tracks;
  // tombol "Pilih" di bagian atas daftar
  if (!$('#selBtn')) { $('#topActions').insertAdjacentHTML('afterbegin', `<button class="btn sm" id="selBtn">${SEL.on ? icon('close') + 'Selesai' : icon('check') + 'Pilih'}</button>`); }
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
    if (t.broken) { toast('Lagu ini tidak dapat dibaca. Coba pindai ulang pustaka.'); return; }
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
  document.body.classList.add('selmode'); $('#selBtn') && ($('#selBtn').innerHTML = icon('close') + 'Selesai');
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
  paintSel();
}
export function exitSelect() {
  if (!SEL.on) return;
  SEL.on = false; SEL.ids.clear(); SEL.last = null;
  document.body.classList.remove('selmode'); $('#selbar')?.remove();
  $('#selBtn') && ($('#selBtn').innerHTML = icon('check') + 'Pilih');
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
  bar.innerHTML = `<button class="icon-btn" data-sa="close" aria-label="Selesai memilih">${icon('close')}</button>
    <div class="sel-info"><b>${n}</b><span> dari ${total} dipilih</span></div>
    <button class="btn sm" data-sa="all">${all ? 'Batal semua' : 'Pilih semua'}</button>
    <div class="sel-acts">${b('play', 'play', 'Putar')}${b('queue', 'queue', 'Antrean')}${b('playlist', 'playlist', 'Playlist')}${b('fav', favAll ? 'heart' : 'heartO', favAll ? 'Batal favorit' : 'Favorit')}${b('delete', 'trash', 'Hapus', 'danger')}${b('more', 'more', 'Lainnya')}</div>`;
}
async function selAction(e) {
  const btn = e.target.closest('[data-sa]'); if (!btn) return;
  const act = btn.dataset.sa; const list = selTracks(); const ids = list.map(t => t.id); const real = list.filter(t => !t.ghost);
  const playIds = playable(list).map(t => t.id);
  const inPl = A.route.startsWith('playlist:') && !A.route.startsWith('playlist:smart');
  switch (act) {
    case 'close': exitSelect(); break;
    case 'all': selectAll(SEL.ids.size !== SEL.tracks.length); break;
    case 'play': if (playIds.length) { A.player.playTracks(playIds); exitSelect(); } else toast('Tidak ada lagu yang bisa diputar'); break;
    case 'queue': A.player.addToQueue(playIds); toast(`${playIds.length} lagu ditambahkan ke antrean`); exitSelect(); break;
    case 'playlist': await addToPlaylist(real.map(t => t.id)); exitSelect(); break;
    case 'fav': { const on = !real.every(t => t.favorite); for (const t of real) await library.update(t.id, { favorite: on }); toast(on ? `${real.length} lagu ditambahkan ke favorit` : `${real.length} lagu dihapus dari favorit`); paintSel(); A.refresh(); break; }
    case 'delete':
      if (inPl) menu(btn, [
        { label: `Hapus ${ids.length} lagu dari playlist ini`, icon: 'playlist', action: () => removeFromPlaylist(ids) },
        { label: `Hapus ${real.length} lagu dari pustaka…`, icon: 'trash', danger: true, action: () => deleteFromLibrary(real) },
      ]);
      else deleteFromLibrary(real);
      break;
    case 'more': menu(btn, [
      { label: 'Putar berikutnya', icon: 'next', action: () => { A.player.playNext(playIds); toast('Akan diputar berikutnya'); exitSelect(); } },
      { label: 'Putar acak', icon: 'shuffle', action: () => { A.player.setShuffle(true); A.player.playTracks(playIds); exitSelect(); } },
      { label: 'Beri rating…', icon: 'star', action: () => rateSheet(real) },
      { label: 'Ganti sampul album…', icon: 'image', action: async () => { const [f] = await pickFile('image/*'); if (f) { await library.setCustomArt(real.map(t => t.id), f); toast('Sampul diperbarui (file asli tidak diubah)'); A.refresh(); } } },
      { label: 'Buat playlist dari pilihan…', icon: 'plus', action: async () => { const nm = await ask('Nama playlist baru', { placeholder: 'mis. Favorit Sore' }); if (nm) { await playlists.create(nm, real.map(t => t.id)); toast(`Playlist "${nm}" dibuat`); exitSelect(); } } },
      { label: 'Ekspor pilihan sebagai M3U', icon: 'download', action: () => download('pilihan-queen-aurora.m3u8', '#EXTM3U\n' + real.map(t => `#EXTINF:${Math.round(t.duration || -1)},${t.artist} - ${t.title}\n${t.path || t.name}`).join('\n') + '\n', 'audio/x-mpegurl') },
      '-',
      { label: 'Balik pilihan', icon: 'refresh', action: () => { SEL.ids = new Set(SEL.tracks.filter(t => !SEL.ids.has(t.id)).map(t => t.id)); paintSel(); } },
      { label: 'Pilih yang bermasalah', icon: 'warning', action: () => { SEL.ids = new Set(SEL.tracks.filter(t => t.broken || t.missing || t.ghost).map(t => t.id)); paintSel(); toast(`${SEL.ids.size} lagu bermasalah dipilih`); } },
    ]); break;
  }
}
async function removeFromPlaylist(ids) {
  const id = A.route.slice(9); const p = playlists.get(id); if (!p) return;
  const set = new Set(ids); p.trackIds = p.trackIds.filter(x => !set.has(x)); await playlists.save(p);
  toast(`${ids.length} lagu dihapus dari playlist`); exitSelect(); A.refresh();
}
async function deleteFromLibrary(list) {
  if (!list.length) return;
  const copies = list.filter(t => t.source === 'blob'), onDisk = list.length - copies.length;
  const freed = copies.reduce((s, t) => s + (t.size || 0), 0);
  const msg = [copies.length ? `${copies.length} salinan lagu di aplikasi akan dihapus dan ${fmtBytes(freed)} ruang penyimpanan dibebaskan.` : '',
    onDisk ? `${onDisk} lagu dari folder akan disembunyikan dari pustaka. File asli di komputer TIDAK dihapus dan bisa ditampilkan lagi dari menu Pustaka.` : ''].filter(Boolean).join(' ');
  if (!(await confirmBox(`Hapus ${list.length} lagu dari pustaka?`, msg, { ok: `Hapus ${list.length} lagu`, danger: true }))) return;
  await library.removeTracks(list.map(t => t.id));
  toast(`${list.length} lagu dihapus dari pustaka`); exitSelect(); A.refresh();
}

export function trackMenu(anchor, t, ctxTracks, index) {
  if (!t) return;
  const inPl = A.route.startsWith('playlist:') && !A.route.startsWith('playlist:smart');
  menu(anchor, [
    !t.ghost && { label: 'Putar berikutnya', icon: 'next', action: () => { A.player.playNext([t.id]); toast('Akan diputar berikutnya'); } },
    !t.ghost && { label: 'Tambah ke antrean', icon: 'queue', action: () => { A.player.addToQueue([t.id]); toast('Ditambahkan ke antrean'); } },
    !t.ghost && { label: 'Tambah ke playlist…', icon: 'playlist', action: () => addToPlaylist([t.id]) },
    !t.ghost && { label: t.favorite ? 'Hapus dari favorit' : 'Tambah ke favorit', icon: t.favorite ? 'heart' : 'heartO', action: () => A.toggleFav(t) },
    !t.ghost && { label: 'Beri rating…', icon: 'star', action: () => rateSheet(t) },
    '-',
    !t.ghost && { label: 'Lihat album', icon: 'album', action: () => A.go('album:' + albumKey(t)) },
    !t.ghost && { label: 'Lihat artis', icon: 'artist', action: () => A.go('artist:' + t.artist.toLowerCase()) },
    !t.ghost && { label: 'Info lagu & kualitas', icon: 'info', action: () => infoSheet(t) },
    !t.ghost && { label: 'Ganti sampul album…', icon: 'image', action: async () => { const [f] = await pickFile('image/*'); if (f) { const ids = library.list().filter(x => albumKey(x) === albumKey(t)).map(x => x.id); await library.setCustomArt(ids, f); toast('Sampul diperbarui (file musik asli tidak diubah)'); A.refresh(); } } },
    '-',
    inPl && { label: 'Hapus dari playlist', icon: 'close', action: async () => { await playlists.removeAt(A.route.slice(9), index); A.refresh(); } },
    !t.ghost && { label: 'Hapus dari pustaka', icon: 'trash', danger: true, action: async () => {
      const msg = t.source === 'blob' ? 'Salinan lagu di aplikasi ini akan dihapus.' : 'Lagu hanya dihapus dari pustaka. File musik asli Anda tidak dihapus.';
      if (await confirmBox('Hapus dari pustaka?', msg, { ok: 'Hapus', danger: true })) { await library.removeTracks([t.id]); toast('Dihapus dari pustaka'); A.refresh(); }
    } },
  ]);
}
export const albumKey = (t) => (t.album + '\u0001' + (t.albumArtist || t.artist)).toLowerCase();

export async function addToPlaylist(ids) {
  const list = playlists.list();
  const s = sheet(`<div class="pl-tiles">
    <button class="pl-tile" data-new><span class="pi">${icon('plus')}</span><b>Playlist baru…</b></button>
    ${list.map(p => `<button class="pl-tile" data-pl="${esc(p.id)}"><span class="pi">${icon('playlist')}</span><span><b>${esc(p.name)}</b><br><small class="muted">${p.trackIds.length} lagu</small></span></button>`).join('')}</div>`, { title: 'Tambah ke playlist' });
  s.body.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.new !== undefined) { s.close(); const name = await ask('Nama playlist baru', { placeholder: 'mis. Santai Sore' }); if (name) { await playlists.create(name, ids); toast(`Playlist "${name}" dibuat`); } return; }
    const n = await playlists.add(b.dataset.pl, ids); s.close(); toast(n ? `${n} lagu ditambahkan` : 'Lagu sudah ada di playlist');
  };
}
function rateSheet(t) {
  if (Array.isArray(t)) {
    const list = t;
    const sh = sheet(`<p class="muted">${list.length} lagu dipilih</p><div style="display:flex;gap:6px;justify-content:center;padding:10px 0">${[1, 2, 3, 4, 5].map(n => `<button class="icon-btn lg" data-r="${n}" aria-label="${n} bintang">${icon('starO')}</button>`).join('')}</div><div class="row-end"><button class="btn" data-r="0">Hapus rating</button></div>`, { title: 'Rating lagu terpilih' });
    sh.body.onclick = async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; for (const x of list) await library.update(x.id, { rating: +b.dataset.r }); sh.close(); toast(`Rating diterapkan ke ${list.length} lagu`); };
    return;
  }
  const s = sheet(`<div style="display:flex;gap:6px;justify-content:center;padding:10px 0">${[1, 2, 3, 4, 5].map(n => `<button class="icon-btn lg ${n <= (t.rating || 0) ? 'on' : ''}" data-r="${n}" aria-label="${n} bintang">${icon(n <= (t.rating || 0) ? 'star' : 'starO')}</button>`).join('')}</div><div class="row-end"><button class="btn" data-r="0">Hapus rating</button></div>`, { title: `Rating: ${t.title}` });
  s.body.onclick = async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; await library.update(t.id, { rating: +b.dataset.r }); s.close(); toast(+b.dataset.r ? `Rating ${b.dataset.r} bintang` : 'Rating dihapus'); };
}
export function infoSheet(t) {
  const x = t.tech || {};
  const row = (k, v) => v != null && v !== '' ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  sheet(`<dl class="kv">
    ${row('Judul', t.title)}${row('Artis', t.artist)}${row('Album', t.album)}${row('Artis album', t.albumArtist)}${row('Genre', t.genre)}${row('Tahun', t.year)}${row('Trek', t.trackNo)}${row('Disk', t.discNo)}
    ${row('Kontainer', x.container)}${row('Codec', x.codec)}${row('Lossless', x.lossless == null ? null : x.lossless ? 'Ya' : 'Tidak')}
    ${row('Sample rate', x.sampleRate ? fmtRate(x.sampleRate) : null)}${row('Bit depth', x.bitDepth ? x.bitDepth + '-bit' : null)}${row('Channel', x.channels)}${row('Bitrate', x.bitrate ? x.bitrate + ' kbps' + (x.lossless ? ' (rata-rata file)' : '') : null)}
    ${row('Durasi', fmtTime(t.duration))}${row('Hi-Res', isHiRes(x) ? 'Ya' : 'Tidak')}${row('ReplayGain', t.replayGain != null ? t.replayGain + ' dB' : null)}
    ${row('Diputar', (t.playCount || 0) + ' kali')}${row('Terakhir diputar', t.lastPlayed ? new Date(t.lastPlayed).toLocaleString('id-ID') : null)}
    ${row('File', t.path || t.name)}${row('Ukuran', fmtBytes(t.size))}${row('Sumber', t.source === 'folder' ? 'Folder di perangkat' : t.source === 'handle' ? 'File di perangkat' : 'Disalin ke aplikasi')}
  </dl><p class="faint" style="font-size:12px;margin-top:14px">Nilai teknis dibaca langsung dari file. Nilai yang tidak tersedia tidak ditampilkan.</p>`, { title: 'Info lagu' });
}

// ---------------------------------------------------------------- Beranda
function emptyHero() {
  const desk = caps.folderAccess;
  return `<div class="hero"><div class="greet">${greet()}</div><h2>Selamat datang di Queen Aurora</h2>
    <p>${desk ? 'Pilih folder musik di komputer Anda. Lagu tetap berada di tempatnya — aplikasi hanya membaca dan mengingat foldernya.' : 'Pilih lagu dari perangkat Anda. Lagu akan disalin ke dalam aplikasi agar bisa diputar kapan saja, juga tanpa internet.'}</p>
    <div class="acts">${desk ? `<button class="btn primary" data-act="folder">${icon('folder')}Pilih folder musik</button><button class="btn" data-act="files">${icon('file')}Tambah file</button>` : `<button class="btn primary" data-act="import">${icon('plus')}Impor lagu</button>`}
    <button class="btn ghost" data-act="radio">${icon('radio')}Dengarkan radio</button></div></div>`;
}
export function renderHome() {
  setTitle('Beranda');
  const all = library.list();
  if (!all.length) { view().innerHTML = emptyHero(); bindActs(); return; }
  const recent = A.player.history.map(id => library.get(id)).filter(Boolean).slice(0, 12);
  const albums = library.albums().sort((a, b) => b.addedAt - a.addedAt).slice(0, 14);
  const most = all.filter(t => t.playCount).sort((a, b) => b.playCount - a.playCount).slice(0, 12);
  const total = all.reduce((s, t) => s + (t.duration || 0), 0);
  const card = (t) => `<button class="card" data-play="${esc(t.id)}">${artBox(t)}<b>${esc(t.title)}</b><span>${esc(t.artist)}</span><span class="hover-play">${icon('play')}</span></button>`;
  const acard = (a) => `<button class="card" data-album="${esc(a.key)}">${artBox(a.tracks.find(t => t.artKey) || a.tracks[0])}<b>${esc(a.title)}</b><span>${esc(a.artist)}</span></button>`;
  view().innerHTML = `<div class="hero"><div class="greet">${greet()}</div><h2>Musik Anda, dunia Anda.</h2>
      <div class="acts"><button class="btn primary" data-act="shuffle">${icon('shuffle')}Putar acak semua</button>${A.player.track ? `<button class="btn" data-act="resume">${icon('play')}Lanjutkan "${esc(A.player.track.title)}"</button>` : ''}</div>
      <div class="stats"><div><b>${all.length}</b>lagu</div><div><b>${library.albums().length}</b>album</div><div><b>${library.artists().length}</b>artis</div><div><b>${fmtLong(total)}</b>total durasi</div><div><b>${library.hiRes().length}</b>Hi-Res</div></div></div>
    ${recent.length ? `<div class="section"><h2>Terakhir Diputar</h2><button class="more" data-go="recent">Lihat semua</button></div><div class="shelf">${recent.map(card).join('')}</div>` : ''}
    <div class="section"><h2>Baru Ditambahkan</h2><button class="more" data-go="albums">Semua album</button></div><div class="shelf">${albums.map(acard).join('')}</div>
    ${most.length ? `<div class="section"><h2>Paling Sering Diputar</h2><button class="more" data-go="playlist:smart:most-played">Lihat semua</button></div><div class="shelf">${most.map(card).join('')}</div>` : ''}
    ${playlists.list().length ? `<div class="section"><h2>Playlist Anda</h2></div><div class="pl-tiles">${playlists.list().slice(0, 6).map(p => `<button class="pl-tile" data-go="playlist:${esc(p.id)}"><span class="pi">${icon('playlist')}</span><span><b>${esc(p.name)}</b><br><small class="muted">${p.trackIds.length} lagu</small></span></button>`).join('')}</div>` : ''}`;
  fillArt(view()); bindActs();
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
  setTitle(title, false, `<button class="btn sm" data-act="shuffle">${icon('shuffle')}Acak</button>`);
  const genres = library.genres(), formats = library.formats();
  view().innerHTML = `<div class="filters">
    <select class="field" id="fGenre" aria-label="Genre"><option value="">Semua genre</option>${genres.map(g => `<option ${F.genre === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
    <select class="field" id="fFormat" aria-label="Format"><option value="">Semua format</option>${formats.map(g => `<option ${F.format === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
    <button class="chip ${F.hires ? 'on' : ''}" id="fHires">Hi-Res</button>
    <button class="chip ${F.fav ? 'on' : ''}" id="fFav">${icon('heart')} Favorit</button>
    <select class="field" id="fSort" aria-label="Urutkan"><option value="title">Judul A–Z</option><option value="artist">Artis</option><option value="album">Album</option><option value="added">Terbaru ditambahkan</option><option value="plays">Paling sering diputar</option><option value="rating">Rating</option><option value="duration">Durasi</option></select>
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
    $('#fCount').textContent = `${list.length} lagu`;
    if (!list.length) $('#tl').innerHTML = `<div class="empty">${icon('search')}<b>${library.list().length ? 'Tidak ada lagu yang cocok' : 'Pustaka masih kosong'}</b>${library.list().length ? 'Coba ubah pencarian atau filter.' : 'Tambahkan musik dari menu Pustaka.'}</div>`;
    else trackList($('#tl'), list);
  };
  $('#fGenre').onchange = (e) => { F.genre = e.target.value; apply(); };
  $('#fFormat').onchange = (e) => { F.format = e.target.value; apply(); };
  $('#fSort').onchange = (e) => { F.sort = e.target.value; apply(); };
  $('#fHires').onclick = (e) => { F.hires = !F.hires; e.currentTarget.classList.toggle('on', F.hires); apply(); };
  $('#fFav').onclick = (e) => { F.fav = !F.fav; e.currentTarget.classList.toggle('on', F.fav); apply(); };
  A.applySearch = apply; bindActs($('#topActions'));
  apply();
}

// ---------------------------------------------------------------- Album & Artis
export function renderAlbums() {
  setTitle('Album');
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
  view().innerHTML = `<div class="detail-head">${artBox(a.tracks.find(t => t.artKey) || a.tracks[0])}<div><div class="kind">Album</div><h2>${esc(a.title)}</h2>
    <div class="muted"><button class="gold" data-go="artist:${esc(a.artist.toLowerCase())}">${esc(a.artist)}</button>${a.year ? ' · ' + a.year : ''} · ${a.tracks.length} lagu · ${fmtLong(total)}</div>
    ${fmt.length === 1 ? `<div class="chip" style="margin-top:8px">${esc(fmt[0])}</div>` : ''}
    <div class="acts"><button class="btn primary" id="pAll">${icon('play')}Putar</button><button class="btn" id="pShuf">${icon('shuffle')}Acak</button><button class="btn" id="pAdd">${icon('playlist')}Tambah ke playlist</button></div></div></div><div id="tl"></div>`;
  fillArt(view()); bindActs();
  trackList($('#tl'), a.tracks);
  $('#pAll').onclick = () => A.player.playTracks(playable(a.tracks).map(t => t.id));
  $('#pShuf').onclick = () => { A.player.setShuffle(true); A.player.playTracks(playable(a.tracks).map(t => t.id), Math.floor(Math.random() * a.tracks.length)); };
  $('#pAdd').onclick = () => addToPlaylist(a.tracks.map(t => t.id));
}
export function renderArtists() {
  setTitle('Artis');
  const ar = library.artists();
  if (!ar.length) return emptyLib();
  view().innerHTML = `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:4px 16px">${ar.map(a => `<button class="artist-row" data-artist="${esc(a.key)}"><div class="avatar">${esc(a.name.slice(0, 1).toUpperCase())}</div><span class="t-text"><b class="t-title">${esc(a.name)}</b><span class="t-sub">${a.albums.size} album · ${a.tracks.length} lagu</span></span></button>`).join('')}</div>`;
  view().onclick = (e) => { const c = e.target.closest('[data-artist]'); if (c) A.go('artist:' + c.dataset.artist); };
}
export function renderArtist(key) {
  const a = library.artists().find(x => x.key === key);
  if (!a) { A.go('artists'); return; }
  setTitle(a.name, true);
  const albums = library.albums().filter(al => al.tracks.some(t => t.artist.toLowerCase() === key));
  const tracks = [...a.tracks].sort((x, y) => (y.playCount || 0) - (x.playCount || 0) || x.album.localeCompare(y.album) || byDiscTrack(x, y));
  view().innerHTML = `<div class="detail-head"><div class="avatar" style="width:140px;height:140px;font-size:54px">${esc(a.name.slice(0, 1).toUpperCase())}</div><div><div class="kind">Artis</div><h2>${esc(a.name)}</h2><div class="muted">${albums.length} album · ${a.tracks.length} lagu</div>
    <div class="acts"><button class="btn primary" id="pAll">${icon('play')}Putar</button><button class="btn" id="pShuf">${icon('shuffle')}Acak</button></div></div></div>
    <div class="section"><h2>Album</h2></div><div class="shelf">${albums.map(al => `<button class="card" data-album="${esc(al.key)}">${artBox(al.tracks.find(t => t.artKey) || al.tracks[0])}<b>${esc(al.title)}</b><span>${al.year || ''}</span></button>`).join('')}</div>
    <div class="section"><h2>Lagu</h2></div><div id="tl"></div>`;
  fillArt(view());
  view().querySelectorAll('[data-album]').forEach(b => b.onclick = () => A.go('album:' + b.dataset.album));
  trackList($('#tl'), tracks);
  $('#pAll').onclick = () => A.player.playTracks(playable(tracks).map(t => t.id));
  $('#pShuf').onclick = () => { A.player.setShuffle(true); A.player.playTracks(playable(tracks).map(t => t.id)); };
}

// ---------------------------------------------------------------- Playlist
export function renderPlaylists() {
  setTitle('Playlist', false, `<button class="btn sm" data-act="import-m3u">${icon('upload')}Impor M3U</button><button class="btn sm primary" data-act="new-playlist">${icon('plus')}Playlist baru</button>`);
  bindActs($('#topActions'));
  const own = playlists.list();
  view().innerHTML = `<div class="section" style="margin-top:4px"><h2>Playlist Pintar</h2><span class="muted" style="font-size:13px">diperbarui otomatis</span></div>
    <div class="pl-tiles">${SMART.map(s => `<button class="pl-tile" data-go="playlist:${s.id}"><span class="pi">${icon(s.icon === 'flame' ? 'visual' : s.icon === 'sparkle' ? 'plus' : s.icon === 'wave' ? 'eq' : s.icon === 'circle' ? 'song' : 'star')}</span><span><b>${esc(s.name)}</b><br><small class="muted">${s.fn(library.list()).length} lagu</small></span></button>`).join('')}</div>
    <div class="section"><h2>Playlist Saya</h2></div>
    ${own.length ? `<div class="pl-tiles">${own.map(p => `<button class="pl-tile" data-go="playlist:${esc(p.id)}"><span class="pi">${icon('playlist')}</span><span><b>${esc(p.name)}</b><br><small class="muted">${p.trackIds.length} lagu</small></span></button>`).join('')}</div>` : `<div class="empty" style="padding:30px">${icon('playlist')}<b>Belum ada playlist</b>Buat playlist, lalu tambahkan lagu dari menu ⋯ di setiap lagu.</div>`}`;
  bindActs();
}
export function renderPlaylist(id) {
  const smart = SMART.find(s => s.id === id); const p = playlists.get(id);
  if (!smart && !p) { A.go('playlists'); return; }
  const tracks = playlists.tracksOf(id);
  setTitle(smart ? smart.name : p.name, true, `<button class="btn sm" id="plMenu">${icon('more')}</button>`);
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
  view().innerHTML = `<div class="detail-head"><div class="art" style="background:linear-gradient(135deg,rgba(143,107,255,.6),rgba(217,181,106,.5))">${icon('playlist')}</div><div><div class="kind">${smart ? 'Playlist pintar' : 'Playlist'}</div><h2>${esc(smart ? smart.name : p.name)}</h2><div class="muted">${tracks.length} lagu · ${fmtLong(total)}</div>
    <div class="acts"><button class="btn primary" id="pAll" ${tracks.length ? '' : 'disabled'}>${icon('play')}Putar</button><button class="btn" id="pShuf" ${tracks.length ? '' : 'disabled'}>${icon('shuffle')}Acak</button></div></div></div>
    <div id="tl">${tracks.length ? '' : `<div class="empty">${icon('song')}<b>Playlist kosong</b>${smart ? 'Lagu akan muncul otomatis sesuai kriteria.' : 'Tambahkan lagu dari menu ⋯ pada lagu mana pun.'}</div>`}</div>`;
  if (tracks.length) trackList($('#tl'), tracks, { sortableFor: smart ? null : async (from, to) => { await playlists.move(id, from, to); A.refresh(); } });
  $('#pAll').onclick = () => A.player.playTracks(playable(tracks).map(t => t.id));
  $('#pShuf').onclick = () => { A.player.setShuffle(true); A.player.playTracks(playable(tracks).map(t => t.id)); };
  $('#plMenu').onclick = (e) => menu(e.currentTarget, [
    !smart && { label: 'Ganti nama…', icon: 'settings', action: async () => { const n = await ask('Ganti nama playlist', { value: p.name }); if (n) { await playlists.rename(id, n); A.refresh(); } } },
    { label: 'Tambahkan semua ke antrean', icon: 'queue', action: () => { A.player.addToQueue(playable(tracks).map(t => t.id)); toast('Ditambahkan ke antrean'); } },
    { label: 'Ekspor sebagai M3U', icon: 'download', action: () => { const m = playlists.toM3U(id); download(m.name.replace(/[\\/:*?"<>|]/g, '_') + '.m3u8', m.text, 'audio/x-mpegurl'); } },
    !smart && '-',
    !smart && { label: 'Hapus playlist', icon: 'trash', danger: true, action: async () => { if (await confirmBox('Hapus playlist?', `Playlist "${p.name}" akan dihapus. Lagu di pustaka tidak terpengaruh.`, { ok: 'Hapus', danger: true })) { await playlists.remove(id); A.go('playlists'); } } },
  ]);
}

export function renderFavorites() { renderSimple('Favorit', library.list().filter(t => t.favorite).sort((a, b) => a.title.localeCompare(b.title, 'id')), 'heart', 'Belum ada favorit', 'Ketuk ikon hati pada lagu untuk menyimpannya di sini.'); }
export function renderRecent() { renderSimple('Terakhir Diputar', A.player.history.map(id => library.get(id)).filter(Boolean), 'history', 'Belum ada riwayat', 'Lagu yang Anda putar akan muncul di sini.'); }
function renderSimple(title, tracks, ic, et, ed) {
  setTitle(title, false, tracks.length ? `<button class="btn sm primary" id="pAll">${icon('play')}Putar</button>` : '');
  view().innerHTML = tracks.length ? '<div id="tl"></div>' : `<div class="empty">${icon(ic)}<b>${et}</b>${ed}</div>`;
  if (tracks.length) { trackList($('#tl'), tracks); $('#pAll').onclick = () => A.player.playTracks(playable(tracks).map(t => t.id)); }
}
function emptyLib() { view().innerHTML = emptyHero(); bindActs(); }

// ---------------------------------------------------------------- Pustaka (ringkasan & alat)
export async function renderLibrary() {
  setTitle('Pustaka Musik');
  const all = library.list(); const est = await storageEstimate();
  const folders = [...library.folders.values()];
  const imported = all.filter(t => t.source === 'blob');
  const dups = library.duplicates(), broken = library.broken();
  const mobileNav = `<div class="pl-tiles" style="margin-bottom:6px">${[['songs', 'song', 'Lagu', all.length], ['albums', 'album', 'Album', library.albums().length], ['artists', 'artist', 'Artis', library.artists().length], ['playlists', 'playlist', 'Playlist', playlists.list().length], ['favorites', 'heart', 'Favorit', all.filter(t => t.favorite).length], ['recent', 'history', 'Terakhir Diputar', A.player.history.length]].map(([r, ic, n, c]) => `<button class="pl-tile" data-go="${r}"><span class="pi">${icon(ic)}</span><span><b>${n}</b><br><small class="muted">${c}</small></span></button>`).join('')}</div>`;
  view().innerHTML = `${mobileNav}
    <div class="set-grid" style="max-width:none;margin-top:16px">
    <div class="set-card"><h3>${icon('folder')}Sumber musik</h3>
      <p>${caps.folderAccess ? 'Folder dibaca langsung dari komputer; file asli tidak pernah diubah atau dihapus. Pustaka dipindai ulang otomatis setiap aplikasi dibuka.' : 'Di perangkat ini, lagu diimpor (disalin) ke penyimpanan aplikasi agar tetap bisa diputar kapan saja.'}</p>
      ${folders.map(f => `<div class="set-row"><div class="lbl"><b>${icon('folder')} ${esc(f.name)}</b><small>${all.filter(t => t.folderId === f.id).length} lagu · dipindai ${f.lastScan ? new Date(f.lastScan).toLocaleString('id-ID') : '—'}</small></div>${(f.excluded || []).length ? `<button class="btn sm" data-unhide="${f.id}" title="Tampilkan lagi lagu yang pernah dihapus dari pustaka">${f.excluded.length} tersembunyi</button>` : ''}<button class="btn sm" data-rescan="${f.id}">${icon('refresh')}Pindai ulang</button><button class="icon-btn sm" data-rmfolder="${f.id}" aria-label="Lepas folder">${icon('close')}</button></div>`).join('')}
      ${library.handleTracks().length ? `<div class="set-row"><div class="lbl"><b>Lagu ditambahkan per file</b><small>${library.handleTracks().length} lagu · Chrome meminta izin untuk setiap lagu. Pindahkan ke folder agar izin cukup sekali.</small></div><button class="btn sm primary" data-act="migrate">${icon('folder')}Pilih folder</button></div>` : ''}
      ${imported.length ? `<div class="set-row"><div class="lbl"><b>Lagu impor</b><small>${imported.length} lagu · ${fmtBytes(imported.reduce((s, t) => s + (t.size || 0), 0))} di penyimpanan aplikasi</small></div></div>` : ''}
      <div class="row-end" style="justify-content:flex-start">${caps.folderAccess ? `<button class="btn primary" data-act="folder">${icon('folder')}Tambah folder</button><button class="btn" data-act="files">${icon('file')}Tambah file</button>` : `<button class="btn primary" data-act="import">${icon('plus')}Impor lagu</button>`}${folders.length ? `<button class="btn" data-act="rescan-all">${icon('refresh')}Pindai ulang semua</button>` : ''}</div>
      ${library.scanning ? `<div class="progress"><i style="width:${library.scanning.total ? library.scanning.done / library.scanning.total * 100 : 5}%"></i></div><small class="muted">${esc(library.scanning.label)}</small>` : ''}
    </div>
    <div class="set-card"><h3>${icon('eq')}Jelajahi berdasarkan kualitas</h3>
      <div class="filters">${library.formats().map(f => `<button class="chip" data-fmt="${esc(f)}">${esc(f)} · ${all.filter(t => formatName(t.tech) === f).length}</button>`).join('') || '<span class="muted">—</span>'}<button class="chip gold" data-go="playlist:smart:hires">Hi-Res · ${library.hiRes().length}</button></div>
      <h3 style="margin-top:12px">${icon('song')}Genre</h3><div class="filters">${library.genres().map(g => `<button class="chip" data-genre="${esc(g)}">${esc(g)}</button>`).join('') || '<span class="muted">Belum ada data genre</span>'}</div></div>
    <div class="set-card"><h3>${icon('warning')}Perawatan pustaka</h3>
      <div class="set-row"><div class="lbl"><b>Lagu ganda</b><small>Judul, artis, dan durasi sama</small></div><button class="btn sm" data-go="duplicates">${dups.length} kelompok</button></div>
      <div class="set-row"><div class="lbl"><b>File bermasalah</b><small>Hilang, dipindah, atau tidak dapat dibaca</small></div><button class="btn sm" data-go="broken">${broken.length} file</button></div>
      <div class="set-row"><div class="lbl"><b>Penyimpanan aplikasi</b><small>${est ? `${fmtBytes(est.usage)} dipakai dari ${fmtBytes(est.quota)} tersedia` : 'Tidak dapat dihitung di perangkat ini'}</small></div></div>
    </div></div>`;
  bindActs();
  view().querySelectorAll('[data-rescan]').forEach(b => b.onclick = () => A.action('rescan', b.dataset.rescan));
  view().querySelectorAll('[data-unhide]').forEach(b => b.onclick = async () => { const f = library.folders.get(b.dataset.unhide); if (await confirmBox('Tampilkan lagi?', `${f.excluded.length} lagu yang pernah dihapus dari pustaka akan ditampilkan lagi dari folder "${f.name}".`, { ok: 'Tampilkan' })) { const n = await library.unhideFolder(f.id); toast(`${n} lagu ditampilkan lagi`); A.refresh(); } });
  view().querySelectorAll('[data-rmfolder]').forEach(b => b.onclick = async () => { const f = library.folders.get(b.dataset.rmfolder); if (await confirmBox('Lepas folder?', `Lagu dari "${f.name}" dihapus dari pustaka. File asli di komputer tetap aman.`, { ok: 'Lepas', danger: true })) { await library.removeFolder(f.id); A.refresh(); } });
  view().querySelectorAll('[data-fmt]').forEach(b => b.onclick = () => { A.go('songs'); renderSongs('Lagu', { format: b.dataset.fmt, genre: '', hires: false, fav: false }); });
  view().querySelectorAll('[data-genre]').forEach(b => b.onclick = () => { A.go('songs'); renderSongs('Lagu', { genre: b.dataset.genre, format: '', hires: false, fav: false }); });
}
export function renderDuplicates() {
  setTitle('Lagu Ganda', true);
  const groups = library.duplicates();
  if (!groups.length) { view().innerHTML = `<div class="empty">${icon('check')}<b>Tidak ada lagu ganda</b>Pustaka Anda rapi.</div>`; return; }
  view().innerHTML = `<p class="muted">Pilih salinan yang ingin dihapus dari pustaka. File musik asli di komputer tidak ikut terhapus.</p>` + groups.map((g, gi) => `<div class="set-card" style="margin-bottom:12px">${g.map(t => `<div class="set-row"><div class="lbl"><b>${esc(t.title)} — ${esc(t.artist)}</b><small>${esc(t.path || t.name)} · ${esc(techLabel(t.tech))} · ${fmtBytes(t.size)}</small></div><button class="btn sm danger" data-rm="${esc(t.id)}">${icon('trash')}Hapus dari pustaka</button></div>`).join('')}</div>`).join('');
  view().onclick = async (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; await library.removeTracks([b.dataset.rm]); toast('Dihapus dari pustaka'); renderDuplicates(); };
}
export function renderBroken() {
  setTitle('File Bermasalah', true, library.broken().length ? `<button class="btn sm danger" id="rmAll">${icon('trash')}Hapus semua dari pustaka</button>` : '');
  const list = library.broken();
  if (!list.length) { view().innerHTML = `<div class="empty">${icon('check')}<b>Semua file sehat</b>Tidak ada file yang hilang atau rusak.</div>`; return; }
  view().innerHTML = `<p class="muted">File yang dipindah bisa dipulihkan dengan "Pindai ulang" di menu Pustaka setelah file dikembalikan. Menghapus dari pustaka tidak menghapus file asli.</p>` + list.map(t => `<div class="set-row"><div class="lbl"><b>${esc(t.title)}</b><small>${t.missing ? 'Hilang/dipindah' : 'Tidak dapat dibaca'} · ${esc(t.path || t.name)}</small></div><button class="btn sm" data-rm="${esc(t.id)}">Hapus dari pustaka</button></div>`).join('');
  view().onclick = async (e) => { const b = e.target.closest('[data-rm]'); if (b) { await library.removeTracks([b.dataset.rm]); renderBroken(); } };
  $('#rmAll').onclick = async () => { if (await confirmBox('Hapus semua dari pustaka?', `${list.length} entri akan dihapus dari pustaka. File asli tidak dihapus.`, { ok: 'Hapus', danger: true })) { await library.removeTracks(list.map(t => t.id)); renderBroken(); } };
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
    <button class="icon-btn ${cur ? 'on' : ''}" data-play aria-label="${cur ? 'Hentikan' : 'Putar'}">${icon(cur ? 'stop' : 'play')}</button>
    ${saved ? `<button class="icon-btn ${s.fav ? 'fav on' : ''}" data-fav aria-label="Favorit">${icon(s.fav ? 'heart' : 'heartO')}</button><button class="icon-btn" data-more aria-label="Menu">${icon('more')}</button>`
      : `<button class="icon-btn ${inLib ? 'on' : ''}" data-save aria-label="${inLib ? 'Sudah disimpan' : 'Simpan ke Stasiun Saya'}" ${inLib ? 'disabled' : ''}>${icon(inLib ? 'check' : 'plus')}</button>`}
  </div>`;
}
export async function renderRadio() {
  await seedStations();
  setTitle('Radio Internet', false, `<button class="btn sm" id="addSt">${icon('plus')}Tambah manual</button>`);
  const stations = (await db.all('stations')).sort((a, b) => (b.fav - a.fav) || (b.addedAt || 0) - (a.addedAt || 0));
  const savedUrls = new Set(stations.map(s => s.url));
  view().innerHTML = `
    <div class="section" style="margin-top:0"><h2>Stasiun Saya</h2><span class="muted" style="font-size:13px">${stations.length} stasiun</span></div>
    <div class="st-list" id="myStations">${stations.length ? stations.map(s => stRow(s, { saved: true })).join('') : `<div class="empty" style="padding:24px">${icon('radio')}<b>Belum ada stasiun</b>Simpan dari "Jelajahi" di bawah, atau tambah manual.</div>`}</div>
    <div class="section"><h2>Jelajahi</h2></div>
    <div class="seg" id="rTabs" style="margin-bottom:12px">${[['id', 'Populer Indonesia'], ['world', 'Populer Dunia'], ['search', 'Cari']].map(([k, n]) => `<button data-t="${k}" class="${radioTab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <form id="rSearch" class="r-search" ${radioTab === 'search' ? '' : 'hidden'}><input class="field" name="q" placeholder="Nama stasiun, mis. Gen FM" value="${esc(radioQuery)}" autocomplete="off"><select class="field" name="cc"><option value="ID" ${radioCountry === 'ID' ? 'selected' : ''}>Indonesia</option><option value="" ${radioCountry === '' ? 'selected' : ''}>Semua negara</option></select><button class="btn primary">${icon('search')}Cari</button></form>
    <div class="st-list" id="rResults"><div class="muted" style="padding:14px">Memuat…</div></div>
    <p class="faint" style="font-size:12px;margin-top:12px">Daftar stasiun dari direktori terbuka Radio Browser. Siaran diputar langsung dari server stasiun; ketersediaan bisa berubah sewaktu-waktu.</p>`;
  const loadTab = async () => {
    const box = $('#rResults'); if (!box) return;
    if (radioTab === 'search' && !radioQuery) { box.innerHTML = `<div class="muted" style="padding:14px">Ketik nama stasiun lalu tekan Cari.</div>`; return; }
    box.innerHTML = `<div class="muted" style="padding:14px">Memuat…</div>`;
    try {
      radioResults = radioTab === 'id' ? await RD.popular('ID', 40) : radioTab === 'world' ? await RD.popular('', 40) : await RD.search(radioQuery, radioCountry);
      if (!$('#rResults')) return;
      box.innerHTML = radioResults.length ? radioResults.map(s => stRow(s, { inLib: savedUrls.has(s.url) })).join('') : `<div class="muted" style="padding:14px">Tidak ada stasiun yang cocok dengan "${esc(radioQuery)}".</div>`;
      box.querySelectorAll('.st-art[style]').forEach(el => { const img = new Image(); img.onerror = () => { el.removeAttribute('style'); el.innerHTML = icon('radio'); }; img.src = el.style.backgroundImage.slice(5, -2); });
    } catch (e) { box.innerHTML = `<div class="note">${icon('warning')}<span>Direktori radio tidak dapat dihubungi. Periksa koneksi internet, lalu coba lagi. Stasiun Saya tetap bisa diputar.</span></div>`; }
  };
  $('#rTabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; radioTab = b.dataset.t; $$('#rTabs button').forEach(x => x.classList.toggle('on', x === b)); $('#rSearch').hidden = radioTab !== 'search'; if (radioTab === 'search') $('#rSearch input').focus(); loadTab(); };
  $('#rSearch').onsubmit = (e) => { e.preventDefault(); radioQuery = e.target.q.value.trim(); radioCountry = e.target.cc.value; loadTab(); };
  $('#addSt').onclick = () => stationForm();
  const playOrStop = (s) => {
    const cur = A.player.station && (A.player.station.id === s.id || A.player.station.url === s.url);
    if (cur) { A.player.stopRadio(); } else { A.player.playStation(s); RD.click(s.rbId); toast(`Menyambungkan ke ${s.name}…`); }
    paintStations();
  };
  $('#myStations').onclick = async (e) => {
    const row = e.target.closest('[data-st]'); if (!row) return;
    const s = stations.find(x => x.id === row.dataset.st); if (!s) return;
    if (e.target.closest('[data-fav]')) { s.fav = !s.fav; await db.put('stations', s); renderRadio(); return; }
    if (e.target.closest('[data-more]')) { menu(e.target.closest('[data-more]'), [{ label: 'Ubah', icon: 'settings', action: () => stationForm(s) }, { label: 'Hapus', icon: 'trash', danger: true, action: async () => { await db.del('stations', s.id); if (A.player.station?.id === s.id) A.player.stopRadio(); renderRadio(); } }]); return; }
    playOrStop(s);
  };
  $('#rResults').onclick = async (e) => {
    const row = e.target.closest('[data-st]'); if (!row || !radioResults) return;
    const s = radioResults.find(x => x.id === row.dataset.st); if (!s) return;
    if (e.target.closest('[data-save]')) { await db.put('stations', { id: uid(), name: s.name, url: s.url, art: s.art, country: s.country, codec: s.codec, bitrate: s.bitrate, rbId: s.rbId, fav: false, addedAt: Date.now() }); toast(`${s.name} disimpan ke Stasiun Saya`); renderRadio(); return; }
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
    <div class="note">${icon('info')}<span>Alamat stream adalah alamat siaran audio, biasanya berakhiran <b>.mp3</b>, <b>.aac</b>, <b>.m3u8</b>, <b>/stream</b>, atau <b>/live</b>. Alamat halaman web (mis. halaman aplikasi radio) tidak bisa diputar; gunakan <b>Jelajahi → Cari</b> untuk menemukan stasiun dengan mudah.</span></div>
    <label>Nama stasiun<input class="field" name="name" required value="${esc(s?.name || '')}" placeholder="mis. Gen FM"></label>
    <label>Alamat stream<input class="field" name="url" required value="${esc(s?.url || '')}" placeholder="https://…" inputmode="url" autocomplete="off"></label>
    <label>Gambar stasiun (opsional, https)<input class="field" name="art" value="${esc(s?.art || '')}" placeholder="https://…/logo.png" inputmode="url"></label>
    <div class="row-end"><button type="button" class="btn" id="stTest">Uji siaran</button><button class="btn primary">Simpan</button></div><small class="muted" id="stMsg"></small></form>`, { title: s ? 'Ubah stasiun' : 'Tambah stasiun' });
  const f = sh.body.querySelector('form');
  const norm = () => { let u = f.url.value.trim(); if (u && !/^[a-z]+:\/\//i.test(u)) u = 'https://' + u; u = RD.secureUrl(u); f.url.value = u; return u; };
  const test = () => new Promise((res) => {
    const u = norm(); if (!u) return res(false);
    const say = (m) => { const el = $('#stMsg'); if (el) el.textContent = m; };
    say('Menguji siaran…');
    const a = new Audio(); a.muted = true; let done = false;
    const end = (ok, m) => { if (done) return; done = true; say(m); a.src = ''; res(ok); };
    a.oncanplay = () => end(true, 'Siaran dapat diputar ✓');
    a.onerror = () => end(false, 'Tidak dapat diputar. Pastikan ini alamat stream audio, bukan alamat halaman web. Coba cari stasiunnya di Jelajahi → Cari.');
    setTimeout(() => end(false, 'Tidak ada respons dalam 10 detik. Periksa alamat atau koneksi internet.'), 10000);
    a.src = u; a.load();
  });
  $('#stTest').onclick = () => test();
  f.onsubmit = async (e) => {
    e.preventDefault(); const u = norm(); if (!u) return;
    if (!(await test()) && !(await confirmBox('Simpan tetap?', 'Siaran belum bisa diputar saat diuji. Tetap simpan stasiun ini?', { ok: 'Simpan' }))) return;
    const art = f.art.value.trim();
    await db.put('stations', { ...(s || {}), id: s?.id || uid(), name: f.name.value.trim(), url: u, art: /^https:\/\//i.test(art) ? art : '', fav: s?.fav || false, addedAt: s?.addedAt || Date.now() });
    sh.close(); renderRadio();
  };
}

// ---------------------------------------------------------------- Streaming
export function renderStreaming() {
  setTitle('Streaming');
  view().innerHTML = `<div class="set-grid">
    <div class="set-card"><h3>${icon('cloud')}Apple Music</h3><p>Status: <b class="gold">Belum dikonfigurasi</b></p>
      <p>Integrasi Apple Music memerlukan akun <b>Apple Developer Program</b> (berbayar) untuk membuat token pengembang MusicKit, serta langganan Apple Music aktif di akun pengguna. Kerangka penyedia sudah disiapkan di aplikasi; fitur ini akan aktif setelah token tersedia.</p>
      <p class="muted">Lagu Apple Music dilindungi DRM: walau nanti tersambung, EQ, spektrum, dan info teknis tidak dapat diterapkan pada lagu tersebut. Queen Aurora tidak akan pernah mengunduh atau menyalin musik yang dilindungi.</p></div>
    <div class="set-card"><h3>${icon('radio')}Radio Internet</h3><p>Status: <b style="color:var(--ok)">Aktif</b> — tambahkan stasiun melalui menu Radio.</p><button class="btn" data-go="radio">${icon('radio')}Buka Radio</button></div>
    <div class="set-card"><h3>${icon('plus')}Layanan lain</h3><p>Penyedia lain dapat ditambahkan melalui antarmuka penyedia yang sama, selama layanan tersebut menyediakan API resmi untuk aplikasi web.</p></div></div>`;
  bindActs();
}

// ---------------------------------------------------------------- Pengaturan
export async function renderSettings() {
  setTitle('Pengaturan');
  const s = A.settings, e = A.engine; const cap = e.capabilities('local');
  const devs = await e.devices();
  const hasNames = devs.some(d => d.label);
  const out = e.outputInfo();
  const sw = (id, on, dis = false) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><i></i></label>`;
  view().innerHTML = `<div class="set-grid">
  <div class="set-card"><h3>${icon('image')}Tampilan</h3>
    <div class="set-row"><div class="lbl"><b>Tema</b></div><div class="seg" id="theme">${[['dark', 'Gelap'], ['light', 'Terang'], ['system', 'Ikuti sistem']].map(([v, n]) => `<button data-v="${v}" class="${s.theme === v ? 'on' : ''}">${n}</button>`).join('')}</div></div></div>

  <div class="set-card"><h3>${icon('speaker')}Profil audio</h3><p>Menentukan jalur pemrosesan suara. Status pemrosesan ditampilkan apa adanya.</p>
    <div class="profiles" id="profiles">${Object.entries(PROFILES).map(([k, p]) => `<button class="profile ${s.profile === k ? 'on' : ''}" data-p="${k}"><b>${p.name}</b><small>${p.desc}</small></button>`).join('')}</div>
    ${s.profile === 'audiophile' ? `<div class="set-row"><div class="lbl"><b>Jalur pemrosesan minimal</b><small>Lewati EQ, normalisasi, balance, dan limiter — hanya volume.</small></div>${sw('minimal', s.minimalPath !== false)}</div>` : ''}
    ${env.iOS ? `<div class="note">${icon('info')}<span>Di iPhone/iPad, profil Adaptive memakai jalur langsung agar musik tetap berjalan saat layar dikunci. Profil lain mengaktifkan EQ tetapi musik bisa berhenti di latar belakang.</span></div>` : ''}
    <div class="report" id="report"></div></div>

  <div class="set-card"><h3>${icon('eq')}Suara</h3>
    <div class="set-row"><div class="lbl"><b>Equalizer 10 band</b><small>${cap.eq ? 'Untuk lagu lokal' : 'Tidak tersedia di profil Standard'}</small></div><button class="btn sm" data-act="eq">${icon('eq')}Buka EQ</button></div>
    <div class="set-row"><div class="lbl"><b>Normalisasi volume</b><small>Memakai tag ReplayGain bila ada di file. Lagu tanpa tag tidak diubah.</small></div>${sw('normalize', s.normalize, !cap.normalization)}</div>
    <div class="set-row"><div class="lbl"><b>Pelindung clipping</b><small>Menurunkan preamp otomatis + limiter agar EQ tidak membuat suara pecah.</small></div>${sw('clipGuard', s.clipGuard !== false, !cap.eq)}</div>
    <div class="set-row"><div class="lbl"><b>Balance kiri/kanan</b><small id="balLbl">${balText(s.balance)}</small></div><input type="range" id="balance" min="-100" max="100" value="${Math.round((s.balance || 0) * 100)}" ${cap.balance ? '' : 'disabled'}></div>
    <div class="set-row"><div class="lbl"><b>Crossfade</b><small id="cfLbl">${s.crossfade ? s.crossfade + ' detik' : 'Mati — lagu berikutnya disiapkan lebih awal agar jeda sesingkat mungkin'}</small></div><input type="range" id="crossfade" min="0" max="12" value="${s.crossfade || 0}" ${cap.crossfade ? '' : 'disabled'}></div>
    ${cap.crossfade ? '' : `<small class="muted">Crossfade tidak tersedia di iPhone/iPad karena volume tidak dapat diatur oleh aplikasi web.</small>`}
    <div class="set-row"><div class="lbl"><b>Gapless</b><small>Tidak sempurna di aplikasi web: transisi dipercepat dengan menyiapkan lagu berikutnya, tetapi jeda sangat singkat mungkin masih terdengar.</small></div></div></div>

  <div class="set-card"><h3>${icon('speaker')}Perangkat keluaran</h3>
    ${cap.deviceSelect ? `<div class="set-row"><div class="lbl"><b>Keluaran audio</b><small>Speaker internal, headphone, atau DAC eksternal</small></div><select class="field" id="output"><option value="">Default sistem</option>${devs.filter(d => d.deviceId && d.deviceId !== 'default').map(d => `<option value="${esc(d.deviceId)}" ${s.outputId === d.deviceId ? 'selected' : ''}>${esc(d.label || 'Perangkat audio')}</option>`).join('')}</select></div>
      ${hasNames ? '' : `<div class="set-row"><div class="lbl"><b>Nama perangkat belum terlihat</b><small>Chrome hanya menampilkan nama perangkat setelah izin mikrofon diberikan sekali. Mikrofon langsung dimatikan lagi dan tidak dipakai.</small></div><button class="btn sm" id="unlock">Tampilkan nama</button></div>`}`
    : `<p>Pemilihan perangkat keluaran tidak didukung di browser ini. Atur keluaran dari pengaturan suara sistem.</p>`}
    <dl class="kv" style="margin-top:10px"><dt>Jalur saat ini</dt><dd>${out.path === 'webaudio' ? 'Web Audio' : out.path === 'radio' ? 'Radio (langsung)' : 'Langsung ke sistem'}</dd>
    ${out.sampleRate ? `<dt>Sample rate keluaran</dt><dd>${fmtRate(out.sampleRate)} (ditentukan sistem)</dd>` : ''}${out.channels ? `<dt>Channel maks.</dt><dd>${out.channels}</dd>` : ''}${out.latency ? `<dt>Latensi</dt><dd>${Math.round(out.latency * 1000)} ms</dd>` : ''}
    <dt>Bit-perfect</dt><dd>Tidak tersedia di aplikasi web</dd></dl></div>

  <div class="set-card"><h3>${icon('visual')}Visualisasi</h3>
    <div class="set-row"><div class="lbl"><b>Mode</b></div><select class="field" id="visMode">${[['auto', 'Otomatis'], ['spectrum', 'Dynamic Spectrum'], ['waveform', 'Audio Waveform'], ['ambient', 'Ambient Aurora'], ['artwork', 'Album Art Reactive'], ['off', 'Mati']].map(([v, n]) => `<option value="${v}" ${s.visMode === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="set-row"><div class="lbl"><b>Warna</b></div><select class="field" id="visTheme">${[['aurora', 'Aurora'], ['gold', 'Emas'], ['purple', 'Ungu'], ['ice', 'Es'], ['art', 'Warna sampul album']].map(([v, n]) => `<option value="${v}" ${s.visTheme === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="set-row"><div class="lbl"><b>Intensitas animasi</b></div><input type="range" id="visIntensity" min="20" max="150" value="${Math.round((s.visIntensity ?? 1) * 100)}"></div>
    <div class="set-row"><div class="lbl"><b>Sensitivitas</b></div><input type="range" id="visSensitivity" min="30" max="150" value="${Math.round((s.visSensitivity ?? 1) * 100)}"></div>
    <div class="set-row"><div class="lbl"><b>Kualitas</b><small>Rendah menghemat baterai</small></div><div class="seg" id="visQuality">${[['low', 'Rendah'], ['balanced', 'Seimbang'], ['high', 'Tinggi']].map(([v, n]) => `<button data-v="${v}" class="${s.visQuality === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="set-row"><div class="lbl"><b>Garis waktu di mode gelombang</b></div>${sw('visTimeline', s.visTimeline !== false)}</div>
    <div class="set-row"><div class="lbl"><b>Layar penuh saat Immersive</b></div>${sw('immFull', s.immFullscreen !== false)}</div></div>

  <div class="set-card"><h3>${icon('timer')}Timer tidur</h3>
    <div class="set-row"><div class="lbl"><b>Hentikan musik setelah</b><small id="sleepLbl">${sleepText()}</small></div><div class="seg" id="sleep">${[['0', 'Mati'], ['15', '15m'], ['30', '30m'], ['60', '60m'], ['end', 'Akhir lagu']].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div></div></div>

  <div class="set-card"><h3>${icon('install')}Aplikasi</h3>
    <div class="set-row"><div class="lbl"><b>Instal Queen Aurora</b><small>${A.installed ? 'Aplikasi sudah terpasang di perangkat ini.' : env.iOS ? 'Di iPhone/iPad: buka di Safari → tombol Bagikan → "Tambah ke Layar Utama".' : 'Pasang sebagai aplikasi agar terbuka di jendela sendiri tanpa browser.'}</small></div>${A.installPrompt ? `<button class="btn sm primary" data-act="install">${icon('install')}Instal</button>` : ''}</div>
    <div class="set-row"><div class="lbl"><b>Tombol pintas keyboard</b></div><button class="btn sm" data-act="shortcuts">Lihat</button></div>
    <div class="set-row"><div class="lbl"><b>Kemampuan perangkat ini</b><small>${[caps.folderAccess ? 'akses folder ✓' : 'impor lagu', cap.deviceSelect ? 'pilih keluaran ✓' : null, 'documentPictureInPicture' in window ? 'mini player mengambang ✓' : 'mini player di jendela', env.iOS ? 'iOS' : env.android ? 'Android' : 'desktop'].filter(Boolean).join(' · ')}</small></div></div>
    <div class="set-row"><div class="lbl"><b>Versi</b><small>Queen Aurora ${A.version}</small></div><button class="btn sm" id="chkUpd">${icon('refresh')}Periksa pembaruan</button></div>
    <div class="set-row"><div class="lbl"><b>Riwayat pembaruan</b><small>Semua perubahan dari versi ke versi</small></div><button class="btn sm" id="histUpd">Lihat</button></div>
    <div class="set-row"><div class="lbl"><b>Notifikasi pembaruan</b><small id="notifTxt">Memeriksa…</small></div><label class="switch"><input type="checkbox" id="notifOn" ${U.notifSupported() ? '' : 'disabled'}><i></i></label></div></div>
  </div>`;
  bindActs();
  const save = () => A.save();
  const seg = (id, key, after) => $('#' + id).onclick = (ev) => { const b = ev.target.closest('button[data-v]'); if (!b) return; s[key] = b.dataset.v; $$('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b)); save(); after && after(); };
  seg('theme', 'theme', () => A.applyTheme());
  seg('visQuality', 'visQuality', () => A.vis.forEach(v => v.resize()));
  $('#profiles').onclick = (ev) => { const b = ev.target.closest('[data-p]'); if (!b) return; e.setProfile(b.dataset.p); save(); renderSettings(); };
  const chk = (id, fn) => { const el = $('#' + id); if (el) el.onchange = () => { fn(el.checked); save(); e.applyAll(); updateReport(); }; };
  chk('minimal', v => (s.minimalPath = v)); chk('normalize', v => (s.normalize = v)); chk('clipGuard', v => (s.clipGuard = v));
  chk('visTimeline', v => (s.visTimeline = v)); chk('immFull', v => (s.immFullscreen = v));
  const rng = (id, fn) => { const el = $('#' + id); if (!el) return; const upd = () => el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); upd(); el.oninput = () => { fn(+el.value); upd(); }; el.onchange = () => { save(); updateReport(); }; };
  rng('balance', v => { s.balance = v / 100; $('#balLbl').textContent = balText(s.balance); e.applyBalance(); e.wire(); });
  rng('crossfade', v => { s.crossfade = v; $('#cfLbl').textContent = v ? v + ' detik' : 'Mati'; });
  rng('visIntensity', v => (s.visIntensity = v / 100)); rng('visSensitivity', v => (s.visSensitivity = v / 100));
  $('#visMode').onchange = (ev) => { s.visMode = ev.target.value; save(); };
  $('#visTheme').onchange = (ev) => { s.visTheme = ev.target.value; save(); };
  const outSel = $('#output'); if (outSel) outSel.onchange = async () => { const ok = await e.setOutput(outSel.value); save(); toast(ok ? 'Keluaran audio diganti' : 'Perangkat tidak dapat dipilih'); };
  const un = $('#unlock'); if (un) un.onclick = async () => { try { await e.unlockDeviceNames(); renderSettings(); } catch (err) { toast('Izin tidak diberikan — nama perangkat tetap tersembunyi.'); } };
  $('#sleep').onclick = (ev) => { const b = ev.target.closest('button[data-v]'); if (!b) return; A.player.setSleep(b.dataset.v === 'end' ? 'end' : +b.dataset.v); $('#sleepLbl').textContent = sleepText(); };
  $('#chkUpd').onclick = () => U.checkNow();
  $('#histUpd').onclick = () => U.historySheet();
  const paintNotif = async () => { const st = await U.notifStatus(); if (!$('#notifOn')) return; $('#notifOn').checked = st.on; $('#notifTxt').textContent = st.text; };
  paintNotif();
  $('#notifOn').onchange = async (ev) => { if (ev.target.checked) { const r = await U.enableNotifications(); toast(r.message, 5000); } else { await U.disableNotifications(); toast('Notifikasi pembaruan dimatikan.'); } paintNotif(); };
  const updateReport = () => { const r = $('#report'); if (r) r.innerHTML = `<b style="color:var(--text)">Pemrosesan saat ini</b><ul>${e.processingReport(A.player.track).map(l => `<li>${esc(l)}</li>`).join('')}</ul>`; };
  updateReport();
}
const balText = (b) => !b ? 'Tengah' : b < 0 ? `Kiri ${Math.round(-b * 100)}%` : `Kanan ${Math.round(b * 100)}%`;
export function sleepText() { const sl = A.player.sleep; if (!sl) return 'Mati'; if (sl.endOfTrack) return 'Setelah lagu ini selesai'; return `Berhenti pukul ${new Date(sl.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`; }

// ---------------------------------------------------------------- Equalizer
export function eqSheet() {
  const s = A.settings, e = A.engine; const cap = e.capabilities();
  const custom = s.eqCustom || {};
  const presetNames = [...Object.keys(EQ_PRESETS), ...Object.keys(custom)];
  const cur = s.eqPreset || 'Flat';
  const lab = (f) => f >= 1000 ? (f / 1000) + 'k' : f;
  const sh = sheet(`${cap.eq ? '' : `<div class="note">${icon('info')}<span>${A.player.mode === 'radio' ? 'EQ tidak dapat diterapkan pada siaran radio karena data audionya tidak dapat diakses aplikasi web.' : 'EQ tidak aktif pada profil Standard (jalur langsung).'} ${A.player.mode === 'radio' ? '' : '<button class="btn sm" id="toAdaptive">Ganti ke Adaptive</button>'}</span></div>`}
    ${s.profile === 'audiophile' && s.minimalPath !== false ? `<div class="note">${icon('info')}<span>Profil Audiophile sedang memakai jalur minimal, jadi EQ dilewati. Matikan "Jalur pemrosesan minimal" di Pengaturan untuk memakai EQ.</span></div>` : ''}
    <div class="eq-top"><label class="switch" title="EQ aktif"><input type="checkbox" id="eqOn" ${s.eqEnabled ? 'checked' : ''}><i></i></label><b>EQ</b>
      <select class="field" id="eqPreset">${presetNames.map(n => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('')}${presetNames.includes(cur) ? '' : `<option selected>Custom</option>`}</select>
      <button class="btn sm" id="eqReset">Reset</button><button class="btn sm" id="eqSave">Simpan preset</button><button class="icon-btn sm" id="eqMore" aria-label="Lainnya">${icon('more')}</button></div>
    <div class="eq ${s.eqEnabled && cap.eq ? '' : 'off'}" id="eqBands">
      <div class="band pre"><b id="vpre">${fmtDb(s.preamp || 0)}</b><input type="range" min="-12" max="12" step="0.5" value="${s.preamp || 0}" data-pre aria-label="Preamp"><span>Preamp</span></div>
      ${EQ_FREQS.map((f, i) => `<div class="band"><b id="v${i}">${fmtDb((s.eq || [])[i] || 0)}</b><input type="range" min="-12" max="12" step="0.5" value="${(s.eq || [])[i] || 0}" data-b="${i}" aria-label="${lab(f)} Hz"><span>${lab(f)}</span></div>`).join('')}
    </div>
    <p class="faint" style="font-size:12px;margin:10px 0 0">Pelindung clipping ${s.clipGuard !== false ? 'aktif: preamp diturunkan otomatis sebesar penguatan band tertinggi, ditambah limiter.' : 'mati: penguatan besar bisa membuat suara pecah.'}</p>`, { title: 'Equalizer', wide: true });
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
  $('#eqSave').onclick = async () => { const n = await ask('Nama preset', { placeholder: 'mis. Headphone Saya' }); if (!n) return; s.eqCustom = { ...(s.eqCustom || {}), [n]: { bands: [...(s.eq || EQ_PRESETS.Flat)], preamp: s.preamp || 0 } }; s.eqPreset = n; A.save(); toast(`Preset "${n}" disimpan`); eqSheet(); };
  $('#eqMore').onclick = (ev) => menu(ev.currentTarget, [
    { label: 'Ekspor preset (JSON)', icon: 'download', action: () => download('queen-aurora-eq.json', JSON.stringify({ app: 'Queen Aurora', type: 'eq-presets', current: { bands: s.eq, preamp: s.preamp }, custom: s.eqCustom || {} }, null, 2), 'application/json') },
    { label: 'Impor preset (JSON)', icon: 'upload', action: async () => { const [f] = await pickFile('.json,application/json'); if (!f) return; try { const j = JSON.parse(await f.text()); const c = j.custom || {}; for (const [k, v] of Object.entries(c)) if (!Array.isArray(v.bands) || v.bands.length !== 10) delete c[k]; s.eqCustom = { ...(s.eqCustom || {}), ...c }; A.save(); toast(`${Object.keys(c).length} preset diimpor`); eqSheet(); } catch (err) { toast('File preset tidak valid'); } } },
    Object.keys(custom).includes(cur) && { label: `Hapus preset "${cur}"`, icon: 'trash', danger: true, action: () => { delete s.eqCustom[cur]; s.eqPreset = 'Custom'; A.save(); eqSheet(); } },
  ]);
  const ta = $('#toAdaptive'); if (ta) ta.onclick = () => { e.setProfile('adaptive'); A.save(); sh.close(); eqSheet(); };
}
const fmtDb = (v) => (v > 0 ? '+' : '') + (+v).toFixed(v % 1 ? 1 : 0);

export function shortcutsSheet() {
  const rows = [['Spasi', 'Putar / jeda'], ['N / P', 'Lagu berikutnya / sebelumnya'], ['← / →', 'Mundur / maju 10 detik'], ['↑ / ↓', 'Volume naik / turun'], ['S', 'Acak'], ['R', 'Ulangi: mati → semua → satu'], ['M', 'Bisukan'], ['L', 'Favorit lagu ini'], ['Q', 'Antrean'], ['E', 'Equalizer'], ['F', 'Mode Immersive'], ['/', 'Cari'], ['Esc', 'Tutup panel']];
  sheet(`<dl class="kv">${rows.map(([k, v]) => `<dt><kbd>${k}</kbd></dt><dd>${v}</dd>`).join('')}</dl><p class="faint" style="font-size:12px;margin-top:12px">Tombol media keyboard (⏯ ⏭ ⏮) dan kontrol Now Playing sistem juga berfungsi.</p>`, { title: 'Tombol pintas' });
}
