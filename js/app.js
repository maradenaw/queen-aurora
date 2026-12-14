// Queen Aurora Music Player — titik masuk aplikasi
import { A, $, $$, esc, icon, fmtTime, toast, sheet, ask, menu, closeMenu, sortable, fillArt, pickFile } from './ui.js';
import { openDB, kv, requestPersistence } from './db.js';
import { library, caps } from './library.js';
import { playlists } from './playlists.js';
import { AudioEngine, EQ_PRESETS, env } from './audio.js';
import { Player } from './player.js';
import { Visualizer, paletteFromUrl } from './visualizer.js';
import { techLabel, isHiRes, formatName } from './metadata.js';
import * as V from './views.js';
import * as U from './updates.js';
import { loadCampaigns } from './board.js';
import { host as SH } from './streamhost.js';
import { PROVIDERS as SXP } from './streaming.js';
import { net } from './net.js';
const SX_NAME = (k) => SXP[k]?.name || k;
import { t as T, translateStatic, LANG } from './i18n.js';

A.version = '1.10.0';
const DEFAULTS = {
  theme: 'dark', profile: 'adaptive', minimalPath: true, volume: 0.8, muted: false,
  eqEnabled: false, eq: [...EQ_PRESETS.Flat], preamp: 0, eqPreset: 'Flat', eqCustom: {}, clipGuard: true,
  normalize: false, balance: 0, crossfade: 0, outputId: '', shuffle: false, repeat: 'off',
  visMode: 'auto', visTheme: 'aurora', visIntensity: 1, visSensitivity: 1, visQuality: 'balanced', visTimeline: true, immFullscreen: true,
};

// ---------------------------------------------------------------- navigasi
// komputer dan HP memakai lima menu yang sama
const NAV = [['home', 'home', 'Beranda'], ['streaming', 'cloud', 'Streaming'], ['search', 'search', 'Cari'], ['radio', 'radio', 'Radio Internet'], ['settings', 'settings', 'Pengaturan']];
const TABS = [['home', 'home', 'Beranda'], ['streaming', 'cloud', 'Streaming'], ['search', 'search', 'Cari'], ['radio', 'radio', 'Radio'], ['settings', 'settings', 'Setelan']];
const TOP = ['home', 'streaming', 'search', 'radio', 'settings'];
A.route = 'home'; const stack = [];

A.go = (route, { push = true } = {}) => {
  V.exitSelect();
  if (push && route !== A.route) { stack.push(A.route); if (stack.length > 30) stack.shift(); }
  A.route = route; render(); $('#scroll').scrollTop = 0;
  armBack();
};
function back() { const r = stack.pop(); A.go(r || 'home', { push: false }); }

// ---------------------------------------------------------------- tombol kembali HP
// Kembali menutup menu/jendela/Now Playing dulu, lalu mundur per halaman sampai Beranda.
// Di Beranda aplikasi yang terpasang tidak ikut tertutup (keluar ke layar utama lewat tombol Home HP).
// Chrome melewati entri riwayat yang dibuat tanpa sentuhan pengguna, jadi entri cadangan hanya ditambah
// tepat pada kejadian sentuhan/klik/tombol (maks. DEPTH); setiap tekan kembali memakai satu entri.
const DEPTH = 60; let depth = 0, cancelled = false;
const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
function onBack() {
  if (document.querySelector('.menu')) { closeMenu(); return true; }
  const sh = $('#sheet'); if (sh.classList.contains('open')) { (sh.querySelector('.sheet-head [data-close]') || sh.querySelector('[data-close]'))?.click(); return true; }
  if (!$('#imm').hidden) { closeImm(); return true; }
  if (!$('#np').hidden) { if ($('#np').classList.contains('panel-open')) npPanel(false); else closeNP(); return true; }
  if (stack.length) { back(); return true; }
  if (A.route !== 'home') { A.go('home', { push: false }); return true; }
  return false;
}
function topUpBack() {
  if (depth >= DEPTH || (navigator.userActivation && !navigator.userActivation.isActive)) return;
  depth++; history.pushState({ qa: 'g', d: depth }, '');
}
// HP (Chrome Android 120+): tombol/gestur kembali ditangkap lewat CloseWatcher, bukan riwayat browser,
// sehingga layar tidak ikut bergeser (tidak ada animasi "keluar") dan tidak ada batas jumlah tekan.
const useCW = 'CloseWatcher' in window && matchMedia('(pointer: coarse)').matches;
let cw = null, lastEsc = -1e9;
addEventListener('keydown', (e) => { if (e.key === 'Escape') lastEsc = performance.now(); }, true);
function armBack() {
  if (!useCW || cw) return;
  // tombol Esc pada keyboard juga memicu CloseWatcher; Esc sudah ditangani sendiri, jadi diabaikan di sini
  try { cw = new CloseWatcher(); cw.onclose = () => { cw = null; if (performance.now() - lastEsc < 400) armBack(); else backPressed(); }; } catch (e) { cw = null; }
}
// petunjuk tampil setiap kali kembali ditekan di Beranda, agar pengguna tahu aplikasi tidak macet
function backHint() {
  if (matchMedia('(pointer: coarse)').matches) toast(T('Tekan tombol Home untuk keluar ke layar utama. Musik tetap menyala.'), 3500);
}
function backPressed() {
  if (onBack()) { armBack(); return; }
  if (standalone()) { backHint(); armBack(); } // di Beranda: aplikasi tetap terbuka, layar diam
  else history.back(); // di tab browser biasa: dari Beranda keluar ke situs sebelumnya
}
A.backPress = () => (cw ? cw.requestClose() : history.back());
function initBack() {
  if (useCW) { armBack(); addEventListener('pointerup', armBack, { capture: true, passive: true }); return; }
  const st = history.state;
  if (st && st.qa === 'g') depth = st.d; else history.replaceState({ qa: 'g', d: 0 }, '');
  addEventListener('popstate', (e) => {
    const st = e.state || history.state;
    depth = st && st.qa === 'g' ? st.d : 0;
    if (onBack()) return;
    if (standalone()) backHint(); // di Beranda aplikasi tetap terbuka (tidak ditutup)
    else history.go(-(depth + 1)); // di tab browser biasa: dari Beranda kembali ke situs sebelumnya
  });
  const o = { capture: true, passive: true };
  addEventListener('pointerdown', (e) => { cancelled = false; if (e.pointerType === 'mouse') topUpBack(); }, o);
  addEventListener('pointercancel', () => { cancelled = true; }, o); // geser/gulir bukan sentuhan
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse' && !cancelled) topUpBack(); }, o);
  addEventListener('touchend', () => { if (!cancelled) topUpBack(); }, o);
  addEventListener('mousedown', topUpBack, o);
  addEventListener('keydown', (e) => { if (e.key !== 'Escape') topUpBack(); }, o);
}
function render() {
  const r = A.route; A.applySearch = null;
  const top = r.split(':')[0];
  const tab = TOP.includes(top) ? top : ['duplicates', 'broken'].includes(top) ? 'settings' : 'home';
  $$('#nav .nav-i').forEach(b => b.classList.toggle('on', b.dataset.r === tab));
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.r === tab));
  if (top !== 'streaming') SH.attach(null); // pemutar streaming tetap hidup di menu lain
  const arg = r.slice(top.length + 1);
  switch (top) {
    case 'home': V.renderHome(); break;
    case 'library': V.renderHome(); break;
    case 'songs': V.renderSongs('Lagu'); break;
    case 'search': V.renderSongs('Cari'); mobileSearch(); break;
    case 'albums': V.renderAlbums(); break;
    case 'album': V.renderAlbum(arg); break;
    case 'artists': V.renderArtists(); break;
    case 'artist': V.renderArtist(arg); break;
    case 'playlists': V.renderPlaylists(); break;
    case 'playlist': V.renderPlaylist(arg); break;
    case 'favorites': V.renderFavorites(); break;
    case 'recent': V.renderRecent(); break;
    case 'radio': V.renderRadio(); break;
    case 'streaming': V.renderStreaming(); break;
    case 'settings': V.renderSettings(); break;
    case 'duplicates': V.renderDuplicates(); break;
    case 'broken': V.renderBroken(); break;
    default: V.renderHome();
  }
  if (stack.length && !TOP.includes(top) && top !== 'library') $('#backBtn').hidden = false;
  netPill(top === 'streaming' || top === 'radio');
}

// ---------------------------------------------------------------- indikator jaringan (Streaming & Radio)
const NET_LABEL = { online: 'Online', weak: 'Koneksi lemah', checking: 'Memeriksa…', offline: 'Offline' };
const NET_TIP = { online: 'Internet tersambung', weak: 'Internet tersambung, tetapi lambat. Siaran bisa tersendat.', checking: 'Sedang memeriksa koneksi internet…', offline: 'Internet terputus. Streaming dan radio tidak dapat diputar.' };
function netPill(show) {
  let el = $('#netPill');
  if (!el) {
    el = document.createElement('span'); el.id = 'netPill'; el.className = 'net-pill'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<i></i><b></b>'; $('#viewTitle').after(el);
  }
  if (show !== undefined) { el.hidden = !show; net.watch(show); }
  const s = net.state; el.dataset.net = s; el.querySelector('b').textContent = T(NET_LABEL[s]); el.title = T(NET_TIP[s]);
}
A.net = net;

A.refresh = () => { const y = $('#scroll').scrollTop; render(); $('#scroll').scrollTop = y; };
let refreshT; const softRefresh = () => { clearTimeout(refreshT); refreshT = setTimeout(() => { if (!['settings', 'radio'].includes(A.route) && !document.querySelector('.sheet-root.open')) A.refresh(); }, 250); };

function mobileSearch() {
  const box = document.createElement('label'); box.className = 'search'; box.style.marginBottom = '10px';
  box.innerHTML = `${icon('search')}<input type="search" placeholder="${T('Cari lagu, album, artis')}" value="${esc(A.searchQ || '')}" autocomplete="off">`;
  // kolom cari diletakkan di bawah banner (banner selalu paling atas)
  const bd = $('#view > .board'); if (bd) bd.after(box); else $('#view').prepend(box);
  const inp = box.querySelector('input'); inp.oninput = () => { A.searchQ = inp.value; $('#search').value = inp.value; A.applySearch && A.applySearch(); };
  if (!A.searchQ) setTimeout(() => inp.focus(), 50);
}

function buildNav() {
  $('#nav').innerHTML = NAV.map(([r, ic, n]) => `<button class="nav-i" data-r="${r}">${icon(ic)}<span>${T('nav|' + n)}</span></button>`).join('');
  $('#nav').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) A.go(b.dataset.r); };
  $('#tabbar').innerHTML = TABS.map(([r, ic, n]) => `<button data-r="${r}">${icon(ic)}<span>${T('nav|' + n)}</span></button>`).join('');
  $('#tabbar').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) A.go(b.dataset.r); };
  $('#newPlaylist').innerHTML = icon('plus');
  $('#newPlaylist').onclick = () => A.action('new-playlist');
  $('#backBtn').innerHTML = icon('back'); $('#backBtn').onclick = back;
}
function buildSidePlaylists() {
  $('#sidePlaylists').innerHTML = playlists.list().map(p => `<button class="nav-i" data-id="${esc(p.id)}">${icon('playlist')}<span>${esc(p.name)}</span></button>`).join('') || `<span class="faint" style="font-size:12.5px;padding:6px 10px">${T('Belum ada playlist')}</span>`;
  $('#sidePlaylists').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) A.go('playlist:' + b.dataset.id); };
}

// ---------------------------------------------------------------- aksi
A.action = async (act, arg) => {
  try {
    switch (act) {
      case 'folder': { const before = library.list().length; await library.addFolder(); toast(T('{n} lagu ditambahkan', { n: library.list().length - before })); break; }
      // file tunggal disalin ke aplikasi, agar Chrome tidak meminta izin untuk setiap lagu
      case 'files': A.action('import'); break;
      case 'migrate': {
        const before = new Set(library.folders.keys());
        await library.addFolder();
        const f = [...library.folders.values()].find(x => !before.has(x.id)) || [...library.folders.values()].pop();
        const map = await library.migrateHandlesToFolder(f.id);
        await playlists.replaceIds(map); A.player.remapIds(map);
        const left = library.handleTracks().length;
        toast(T('{n} lagu dipindahkan ke folder "{f}". Izin cukup sekali untuk satu folder.', { n: map.size, f: f.name }) + (left ? ' ' + T('{n} lagu lain ada di folder berbeda — ulangi untuk folder tersebut.', { n: left }) : ''), 7000);
        checkHandleTracks(); A.refresh(); break;
      }
      case 'import': {
        const files = await pickFile('audio/*,.mp3,.m4a,.aac,.flac,.wav,.aif,.aiff,.ogg,.opus', true); if (!files.length) return;
        requestPersistence();
        const n = await library.importFiles(files); const fail = library.lastFailed || [];
        if (fail.length) sheet(`<p>${T('{n} lagu berhasil diimpor.', { n })} ${T('{n} lagu gagal:', { n: fail.length })}</p><ul>${fail.map(f => `<li><b>${esc(f.name)}</b> — ${esc(f.reason)}</li>`).join('')}</ul><p class="muted">${T('Lagu yang gagal bisa dicoba impor lagi. Bila file tersimpan di Google Drive/awan, unduh dulu ke penyimpanan HP.')}</p>`, { title: T('Hasil impor') });
        else toast(n ? T('{n} lagu diimpor', { n }) : T('Semua lagu sudah ada di pustaka'));
        break;
      }
      case 'rescan': { const f = library.folders.get(arg); const n = await library.scanFolder(f); toast(n ? T('{n} lagu baru ditemukan', { n }) : T('Pustaka sudah terbaru')); break; }
      case 'rescan-all': { for (const f of library.folders.values()) await library.scanFolder(f); toast(T('Pemindaian selesai')); break; }
      case 'radio': A.go('radio'); break;
      case 'shuffle': { const ids = library.list().filter(t => !t.broken && !t.missing).map(t => t.id); if (!ids.length) return toast(T('Pustaka masih kosong')); A.player.setShuffle(true); A.player.playTracks(ids, Math.floor(Math.random() * ids.length)); break; }
      case 'resume': A.player.resumeLocal(); break;
      case 'new-playlist': { const n = await ask(T('Nama playlist baru'), { placeholder: T('mis. Perjalanan Pagi') }); if (n) { const p = await playlists.create(n); A.go('playlist:' + p.id); } break; }
      case 'import-m3u': { const [f] = await pickFile('.m3u,.m3u8,audio/x-mpegurl'); if (!f) return; const r = await playlists.fromM3U(await f.text(), f.name.replace(/\.m3u8?$/i, '')); toast(T('{n} lagu cocok', { n: r.matched }) + (r.missing ? ', ' + T('{n} tidak ditemukan di pustaka', { n: r.missing }) : '')); A.go('playlist:' + r.playlist.id); break; }
      case 'eq': V.eqSheet(); break;
      case 'install': if (A.installPrompt) { A.installPrompt.prompt(); const r = await A.installPrompt.userChoice; if (r.outcome === 'accepted') { A.installPrompt = null; updateInstallBtn(); } } else installHelp(); break;
      case 'shortcuts': V.shortcutsSheet(); break;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return; // pengguna menutup pemilih file
    console.error(err); toast(err && err.message ? T('Gagal: {x}', { x: err.message }) : T('Terjadi kesalahan'));
  }
};
A.toggleFav = async (t) => { await library.update(t.id, { favorite: !t.favorite }); updateBar(); toast(T(t.favorite ? 'Ditambahkan ke favorit' : 'Dihapus dari favorit')); };

// ---------------------------------------------------------------- pengaturan
let saveT;
A.save = () => { clearTimeout(saveT); saveT = setTimeout(() => kv.set('settings', { ...A.settings }), 250); };
A.applyTheme = () => {
  const t = A.settings.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : A.settings.theme;
  document.documentElement.dataset.theme = t;
};
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => A.applyTheme());

// ---------------------------------------------------------------- pemutar bawah
const pIcon = (playing) => icon(playing ? 'pause' : 'play');
function setRange(el, v) { el.value = v; el.style.setProperty('--p', (v / el.max * 100) + '%'); }
let seeking = false;
// sumber yang tampil di bar pemutar: 'player' (lagu lokal/radio) atau 'stream' (pemutar streaming)
A.barSrc = 'player';
const onStream = () => A.barSrc === 'stream' && !!SH.item;
A.togglePlay = () => (onStream() ? (SH.controllable ? SH.toggle() : A.go('streaming')) : A.player.toggle());
function streamTime() {
  const { pos, dur } = SH.state;
  if (!seeking) { const v = dur ? Math.round(pos / dur * 1000) : 0; setRange($('#seek'), v); setRange($('#npSeek'), v); }
  $('#tCur').textContent = $('#npCur').textContent = dur ? fmtTime(pos) : '';
  $('#tDur').textContent = $('#npDur').textContent = dur ? fmtTime(dur) : '';
  $('#thinBar').style.width = dur ? (pos / dur * 100) + '%' : '0';
}
function updateTime() {
  if (onStream()) return streamTime();
  const e = A.engine; const radio = A.player.mode === 'radio';
  const d = radio ? 0 : (e.duration || A.player.track?.duration || 0); const c = radio ? 0 : (A.player.track && e.el.src ? e.currentTime : (A.player.resumeAt || 0));
  if (!seeking) { const v = d ? Math.round(c / d * 1000) : 0; setRange($('#seek'), v); setRange($('#npSeek'), v); }
  $('#tCur').textContent = $('#npCur').textContent = radio ? 'LIVE' : fmtTime(c);
  $('#tDur').textContent = $('#npDur').textContent = radio ? '' : fmtTime(d);
  $('#thinBar').style.width = d ? (c / d * 100) + '%' : '0';
  if (A.player.lyrics?.synced && !$('#np').hidden) highlightLyric(c);
  miniUpdate();
}
function streamBar() {
  const it = SH.item, pv = SX_NAME(it.provider);
  $('#plTitle').textContent = $('#npTitle').textContent = $('#immTitle').textContent = it.title || pv;
  $('#plArtist').textContent = $('#npArtist').textContent = $('#immArtist').textContent = `${pv} · Streaming`;
  $('#npAlbum').textContent = '';
  for (const el of [$('#plArt'), $('#npArt')]) { el.style.backgroundImage = it.art ? `url("${it.art}")` : ''; el.classList.toggle('has-art', !!it.art); el.innerHTML = it.art ? '' : icon('cloud'); }
  for (const b of [$('#plFav'), $('#npFav')]) b.hidden = true;
  $('#qualityChip').hidden = true; $('#npTech').innerHTML = `<span class="chip">Streaming · ${esc(pv)}</span>`;
  $('#npSrc').textContent = 'Streaming';
  updateStatus(); updateTime(); miniUpdate(true);
}
async function updateBar() {
  if (onStream()) return streamBar();
  const p = A.player, t = p.track, st = p.station;
  const title = t ? t.title : st ? st.name : T('Belum ada lagu');
  const sub = t ? t.artist : st ? T('Radio Internet · siaran langsung') : T('Pilih lagu untuk diputar');
  $('#plTitle').textContent = $('#npTitle').textContent = $('#immTitle').textContent = title;
  $('#plArtist').textContent = $('#npArtist').textContent = $('#immArtist').textContent = sub;
  $('#npAlbum').textContent = t ? `${t.album}${t.year ? ' · ' + t.year : ''}` : '';
  const art = t ? await library.artUrl(t) : st?.art || null;
  for (const el of [$('#plArt'), $('#npArt')]) { el.style.backgroundImage = art ? `url("${art}")` : ''; el.classList.toggle('has-art', !!art); el.innerHTML = art ? '' : icon(st ? 'radio' : 'song'); }
  $('#npBg').style.backgroundImage = art ? `url("${art}")` : 'radial-gradient(circle at 30% 30%,#6b4cff,transparent 60%),radial-gradient(circle at 70% 70%,#d9b56a,transparent 60%)';
  const pal = A.settings.visTheme === 'art' || A.settings.visMode === 'artwork' ? await paletteFromUrl(art) : null;
  A.vis.forEach(v => v.setArt(art, pal));
  const fav = !!t?.favorite;
  for (const b of [$('#plFav'), $('#npFav')]) { b.innerHTML = icon(fav ? 'heart' : 'heartO'); b.classList.toggle('on', fav); b.hidden = !t; }
  const chip = $('#qualityChip');
  if (t && t.tech?.codec) { chip.hidden = false; chip.innerHTML = (isHiRes(t.tech) ? '<i class="hires">HI-RES</i>' : '') + esc(shortTech(t.tech)); chip.classList.toggle('gold', isHiRes(t.tech)); }
  else chip.hidden = true;
  $('#npTech').innerHTML = t ? [isHiRes(t.tech) ? '<span class="chip gold">Hi-Res Lossless</span>' : t.tech?.lossless ? '<span class="chip">Lossless</span>' : '', t.tech ? `<span class="chip">${esc(techLabel(t.tech))}</span>` : ''].join('') : st ? `<span class="chip">${T('Siaran langsung')}</span>` : '';
  $('#npSrc').textContent = st ? T('Radio Internet') : t ? T('Dari {n} lagu dalam antrean', { n: A.player.queue.length }) : T('Sedang diputar');
  updateStatus(); updateTime(); miniUpdate(true);
  if (!$('#np').hidden) renderNpPanel();
}
const shortTech = (x) => x.lossless && x.bitDepth && x.sampleRate ? `${formatName(x)} ${x.bitDepth}/${+(x.sampleRate / 1000).toFixed(1)}` : `${formatName(x)}${x.bitrate ? ' ' + x.bitrate + 'k' : ''}`;
function updateStatus() {
  const p = A.player, stream = onStream(), playing = stream ? SH.playing : p.playing;
  for (const b of [$('#btnPlay'), $('#npPlay'), $('#immPlay')]) b.innerHTML = pIcon(playing);
  const sh = A.settings.shuffle, rp = A.settings.repeat;
  for (const b of [$('#btnShuffle'), $('#npShuffle')]) { b.classList.toggle('on', sh); }
  for (const [b, one] of [[$('#btnRepeat'), $('#rep1')], [$('#npRepeat'), $('#npRep1')]]) { b.classList.toggle('on', rp !== 'off'); one.textContent = rp === 'one' ? '1' : ''; b.title = T({ off: 'Ulangi: mati', all: 'Ulangi: semua', one: 'Ulangi: satu lagu' }[rp]); }
  const radio = p.mode === 'radio' || stream;
  for (const id of ['btnPrev', 'btnNext', 'npPrev', 'npNext', 'btnShuffle', 'btnRepeat', 'npShuffle', 'npRepeat', 'immPrev', 'immNext']) $('#' + id).disabled = radio;
  $('#seek').disabled = $('#npSeek').disabled = radio;
  $('#btnMute').innerHTML = icon(A.engine.muted || A.engine.volume === 0 ? 'mute' : 'volume');
  if (A.route !== 'settings') $$('.trow').forEach(r => { const cur = p.track && r.dataset.id === p.track.id; r.classList.toggle('playing', !!cur); const n = r.querySelector('.num:not(.drag)'); if (n) n.innerHTML = cur && playing ? icon('visual') : (+r.dataset.i + 1); });
  miniUpdate(true);
}

function bindBar() {
  const p = A.player, e = A.engine;
  $('#btnPlay').onclick = $('#npPlay').onclick = $('#immPlay').onclick = () => A.togglePlay();
  $('#btnNext').onclick = $('#npNext').onclick = $('#immNext').onclick = () => p.next();
  $('#btnPrev').onclick = $('#npPrev').onclick = $('#immPrev').onclick = () => p.prev();
  $('#btnShuffle').onclick = $('#npShuffle').onclick = () => { p.setShuffle(!A.settings.shuffle); A.save(); toast(T(A.settings.shuffle ? 'Acak aktif' : 'Acak mati')); };
  $('#btnRepeat').onclick = $('#npRepeat').onclick = () => { const n = { off: 'all', all: 'one', one: 'off' }[A.settings.repeat]; p.setRepeat(n); A.save(); toast(T({ off: 'Ulangi mati', all: 'Ulangi semua', one: 'Ulangi satu lagu' }[n])); };
  for (const id of ['btnShuffle', 'npShuffle']) $('#' + id).innerHTML = icon('shuffle');
  for (const id of ['btnRepeat', 'npRepeat']) $('#' + id).insertAdjacentHTML('afterbegin', icon('repeat'));
  $('#btnPrev').innerHTML = $('#npPrev').innerHTML = $('#immPrev').innerHTML = icon('prev');
  $('#btnNext').innerHTML = $('#npNext').innerHTML = $('#immNext').innerHTML = icon('next');
  $('#btnQueue').innerHTML = icon('queue'); $('#btnQueue').onclick = queueSheet;
  $('#btnLyrics').innerHTML = icon('lyrics'); $('#btnLyrics').onclick = () => openNP('lyrics');
  $('#btnEQ').innerHTML = icon('eq'); $('#btnEQ').onclick = () => V.eqSheet();
  $('#btnMini').innerHTML = icon('mini'); $('#btnMini').onclick = openMini;
  $('#btnImm').innerHTML = icon('expand'); $('#btnImm').onclick = openImm;
  $('#plArt').onclick = $('#plMeta').onclick = () => (onStream() ? A.go('streaming') : openNP());
  $('#plFav').onclick = $('#npFav').onclick = () => p.track && A.toggleFav(p.track);
  $('#qualityChip').onclick = () => openNP('details');
  // HP: ketuk bilah pemutar membuka Now Playing
  $('#player').addEventListener('click', (ev) => { if (innerWidth <= 820 && !ev.target.closest('button,input')) (onStream() ? A.go('streaming') : openNP()); });
  const seekEl = (el) => {
    el.addEventListener('input', () => { seeking = true; const d = e.duration || 0; el.style.setProperty('--p', (el.value / 10) + '%'); $('#tCur').textContent = $('#npCur').textContent = fmtTime(el.value / 1000 * d); });
    el.addEventListener('change', () => { const d = e.duration || 0; if (A.player.track && !e.el.src) { A.player.resumeAt = el.value / 1000 * (A.player.track.duration || 0); } else p.seek(el.value / 1000 * d); seeking = false; });
  };
  seekEl($('#seek')); seekEl($('#npSeek'));
  const vol = $('#vol'); setRange(vol, Math.round(A.settings.volume * 100));
  vol.oninput = () => { e.setMuted(false); e.setVolume(vol.value / 100); A.settings.volume = e.volume; A.settings.muted = false; setRange(vol, vol.value); updateStatus(); A.save(); };
  $('#btnMute').onclick = () => { e.setMuted(!e.muted); A.settings.muted = e.muted; updateStatus(); A.save(); };
}

// ---------------------------------------------------------------- antrean
function queueHTML() {
  const q = A.player.queue;
  if (!q.length) return `<div class="empty" style="padding:30px">${icon('queue')}<b>${T('Antrean kosong')}</b>${T('Putar lagu, album, atau playlist untuk mengisi antrean.')}</div>`;
  const ci = q.currentIndex;
  return `<div class="row-end" style="margin:0 0 8px;justify-content:space-between"><span class="muted" style="font-size:13px">${T('{n} lagu', { n: q.length })}${A.settings.shuffle ? ' · ' + T('urutan putar diacak') : ''}</span><button class="btn sm" data-qclear>${T('Kosongkan')}</button></div><div class="qlist">` +
    q.entries.map((en, i) => { const t = library.get(en.id); if (!t) return ''; return `<div class="qrow ${i === ci ? 'cur' : ''}" data-index="${i}"><span class="icon-btn sm drag" aria-label="${T('Geser')}">${icon('drag')}</span><div class="art" data-art="${esc(t.id)}">${icon('song')}</div><div class="t-text" data-qplay="${i}" style="cursor:pointer"><span class="t-title"><span>${esc(t.title)}</span></span><span class="t-sub">${esc(t.artist)}</span></div><span class="t-dur">${fmtTime(t.duration)}</span><button class="icon-btn sm" data-qrm="${i}" aria-label="${T('Hapus dari antrean')}">${icon('close')}</button></div>`; }).join('') + '</div>';
}
function bindQueue(root, rerender) {
  fillArt(root);
  const list = root.querySelector('.qlist');
  if (list) sortable(list, (from, to) => { A.player.queue.move(from, to); A.player.emit('queue'); rerender(); });
  root.onclick = (ev) => {
    const pl = ev.target.closest('[data-qplay]'); if (pl) { A.player.jump(+pl.dataset.qplay); return; }
    const rm = ev.target.closest('[data-qrm]'); if (rm) { const i = +rm.dataset.qrm; const wasCur = i === A.player.queue.currentIndex; A.player.queue.remove(i); if (wasCur) A.player.loadCurrent(A.player.playing); A.player.emit('queue'); rerender(); return; }
    if (ev.target.closest('[data-qclear]')) { A.player.queue.clear(); A.engine.pause(); A.player.track = null; A.player.emit('queue'); A.player.emit('track', null); rerender(); }
  };
}
let queueSheetRef = null;
function queueSheet() {
  const s = sheet(queueHTML(), { title: T('Antrean'), onClose: () => (queueSheetRef = null) });
  queueSheetRef = () => { s.body.innerHTML = queueHTML(); bindQueue(s.body, queueSheetRef); };
  bindQueue(s.body, queueSheetRef);
}

// ---------------------------------------------------------------- Now Playing
let npTab = 'lyrics';
function openNP(tab) {
  if (tab) npTab = tab;
  $('#np').hidden = false; $$('#npTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === npTab));
  renderNpPanel(); A.vis[0].start(); A.vis[0].resize();
}
function closeNP() { if ($('#np').hidden) return; npPanel(false); $('#np').hidden = true; A.vis[0].stop(); }
const isPhone = () => matchMedia('(max-width: 820px)').matches;
/** HP: lirik/antrean/detail tampil di panel yang meluncur dari bawah, layar utama tidak bisa digeser. */
function npPanel(open, tab) {
  if (tab) { npTab = tab; $$('#npTabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === npTab)); }
  $('#np').classList.toggle('panel-open', !!open);
  if (open) renderNpPanel();
}
function renderNpPanel() {
  const panel = $('#npPanel'); const p = A.player;
  if (npTab === 'queue') { panel.innerHTML = queueHTML(); bindQueue(panel, renderNpPanel); return; }
  if (npTab === 'details') {
    const t = p.track; const out = A.engine.outputInfo();
    panel.innerHTML = t ? `<dl class="kv">${[[T('Format'), techLabel(t.tech)], [T('Kontainer'), t.tech?.container], ['Lossless', t.tech?.lossless == null ? null : t.tech.lossless ? T('Ya') : T('Tidak')], ['Bitrate', t.tech?.bitrate ? t.tech.bitrate + ' kbps' : null], [T('Diputar'), T('{n} kali', { n: t.playCount || 0 })], ['Rating', t.rating ? '★'.repeat(t.rating) : '—'], ['Genre', t.genre]].filter(([, v]) => v != null && v !== '').map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div class="report"><b style="color:var(--text)">${T('Profil')}: ${esc(({ adaptive: 'Adaptive', standard: 'Standard', high: 'High Quality', audiophile: 'Audiophile' })[A.settings.profile])}</b><ul>${A.engine.processingReport(t).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>
      <div class="row-end" style="justify-content:flex-start"><button class="btn sm" id="npInfo">${icon('info')}${T('Info lengkap')}</button><button class="btn sm" id="npAddPl">${icon('playlist')}${T('Tambah ke playlist')}</button></div>`
      : p.station ? `<div class="report"><ul>${A.engine.processingReport(null).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>` : `<p class="muted">${T('Belum ada lagu.')}</p>`;
    const i = $('#npInfo'); if (i) i.onclick = () => V.infoSheet(t);
    const a = $('#npAddPl'); if (a) a.onclick = () => V.addToPlaylist([t.id]);
    return;
  }
  const L = p.lyrics;
  if (!L || !L.lines.length) { panel.innerHTML = `<div class="empty" style="padding:40px 10px">${icon('lyrics')}<b>${T('Lirik tidak tersedia')}</b>${T('Lirik ditampilkan bila tersimpan di dalam file lagu, atau ada file <b>.lrc</b> dengan nama yang sama di folder lagu.')}</div>`; return; }
  panel.innerHTML = `<div class="lyrics ${L.synced ? '' : 'plain'}">${L.lines.map((l, i) => `<p data-l="${i}" ${L.synced ? `data-t="${l.t}" style="cursor:pointer"` : ''}>${esc(l.text) || '&nbsp;'}</p>`).join('')}</div>`;
  if (L.synced) panel.querySelector('.lyrics').onclick = (ev) => { const x = ev.target.closest('[data-t]'); if (x) p.seek(+x.dataset.t); };
  lastLyric = -1;
}
let lastLyric = -1;
function highlightLyric(t) {
  if (npTab !== 'lyrics') return;
  const L = A.player.lyrics; let idx = -1;
  for (let i = 0; i < L.lines.length; i++) { if (L.lines[i].t <= t + 0.25) idx = i; else break; }
  if (idx === lastLyric) return; lastLyric = idx;
  $$('#npPanel .lyrics p').forEach((el, i) => el.classList.toggle('on', i === idx));
  const el = $(`#npPanel .lyrics p[data-l="${idx}"]`); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function bindNP() {
  $('#npClose').innerHTML = icon('down'); $('#npClose').onclick = () => closeNP();
  $('#npMore').innerHTML = icon('more');
  $('#npMore').onclick = (ev) => { const t = A.player.track; if (t) V.trackMenu(ev.currentTarget, t, [], 0); };
  $('#npLyr').innerHTML = icon('lyrics') + `<span>${T('Lirik')}</span>`; $('#npLyr').onclick = () => npPanel(true, 'lyrics');
  $('#npQue').innerHTML = icon('queue') + `<span>${T('Antrean')}</span>`; $('#npQue').onclick = () => npPanel(true, 'queue');
  $('#npPanelClose').innerHTML = icon('down'); $('#npPanelClose').onclick = () => npPanel(false);
  // tarik ke bawah untuk menutup panel
  { let y0 = null; const head = $('#npRight .np-sheet-head');
    head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; head.setPointerCapture(e.pointerId); });
    head.addEventListener('pointermove', (e) => { if (y0 == null) return; const dy = Math.max(0, e.clientY - y0); $('#npRight').style.transform = `translateY(${dy}px)`; });
    const end = (e) => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; $('#npRight').style.transform = ''; if (dy > 70) npPanel(false); };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end); }
  $('#npTabs').onclick = (ev) => { const b = ev.target.closest('[data-tab]'); if (!b) return; npTab = b.dataset.tab; $$('#npTabs button').forEach(x => x.classList.toggle('on', x === b)); renderNpPanel(); };
  $('#npEQ').innerHTML = icon('eq') + '<span>Equalizer</span>'; $('#npEQ').onclick = () => V.eqSheet();
  $('#npVis').innerHTML = icon('visual') + '<span>Visual</span>'; $('#npVis').onclick = (ev) => visMenu(ev.currentTarget);
  $('#npImm').innerHTML = icon('expand') + '<span>Immersive</span>'; $('#npImm').onclick = openImm;
  $('#npSleep').innerHTML = icon('timer') + '<span>Timer</span>'; $('#npSleep').onclick = (ev) => menu(ev.currentTarget, [['Mati', 0], ['15 menit', 15], ['30 menit', 30], ['45 menit', 45], ['60 menit', 60], ['Akhir lagu ini', 'end']].map(([n, v]) => ({ label: T(n), icon: 'timer', action: () => { A.player.setSleep(v); toast(v ? T('Timer tidur: {x}', { x: V.sleepText() }) : T('Timer tidur mati')); } })));
  A.vis[0].onStatus = (n) => ($('#npVisNote').textContent = n);
}
function visMenu(anchor) {
  const modes = [['auto', 'Otomatis'], ['spectrum', 'Dynamic Spectrum'], ['waveform', 'Audio Waveform'], ['ambient', 'Ambient Aurora'], ['artwork', 'Album Art Reactive'], ['off', 'Mati']].map(([v, n]) => [v, T(n)]);
  menu(anchor, modes.map(([v, n]) => ({ label: (A.settings.visMode === v ? '✓ ' : '') + n, icon: 'visual', action: async () => { A.settings.visMode = v; A.save(); if (v === 'artwork') updateBar(); $('#immMode').textContent = T('Visual: {x}', { x: n }); } })));
}

// ---------------------------------------------------------------- Immersive
let idleT;
function openImm() {
  $('#imm').hidden = false; A.vis[1].start(); A.vis[1].resize();
  if (A.settings.immFullscreen !== false && document.documentElement.requestFullscreen && !env.iOS) $('#imm').requestFullscreen().catch(() => {});
  poke();
}
function closeImm() { $('#imm').hidden = true; A.vis[1].stop(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
function poke() { $('#immUi').classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => $('#immUi').classList.add('idle'), 3000); }
function bindImm() {
  $('#immClose').innerHTML = icon('close'); $('#immClose').onclick = () => closeImm();
  const names = { auto: 'Otomatis', spectrum: 'Dynamic Spectrum', waveform: 'Audio Waveform', ambient: 'Ambient Aurora', artwork: 'Album Art Reactive', off: 'Mati' };
  $('#immMode').textContent = T('Visual: {x}', { x: T(names[A.settings.visMode]) });
  $('#immMode').onclick = (ev) => visMenu(ev.currentTarget);
  $('#imm').addEventListener('pointermove', poke); $('#imm').addEventListener('click', poke);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !$('#imm').hidden && A.settings.immFullscreen !== false && !env.iOS) closeImm(); });
  A.vis[1].onStatus = (n) => ($('#immNote').textContent = n);
}

// ---------------------------------------------------------------- Mini Player (jendela mengambang, selalu di atas)
let miniWin = null;
async function openMini() {
  if (!('documentPictureInPicture' in window)) { toast(T('Mini player mengambang hanya tersedia di Chrome/Edge desktop versi terbaru.')); return; }
  if (miniWin) { miniWin.focus(); return; }
  try {
    miniWin = await documentPictureInPicture.requestWindow({ width: 360, height: 132 });
    const d = miniWin.document;
    d.documentElement.dataset.theme = document.documentElement.dataset.theme;
    [...document.styleSheets].forEach(ss => { try { const st = d.createElement('style'); st.textContent = [...ss.cssRules].map(r => r.cssText).join('\n'); d.head.appendChild(st); } catch (e) {} });
    const st = d.createElement('style'); st.textContent = `body{overflow:hidden;background:var(--bg2)}.mini{display:flex;gap:12px;align-items:center;padding:12px;height:100vh}.mini .art{width:88px;height:88px;border-radius:12px}.mini .m{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}.mini b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mini span{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mini .c{display:flex;gap:4px;align-items:center}.mini .bar{height:3px;border-radius:3px;background:var(--line2);overflow:hidden}.mini .bar i{display:block;height:100%;background:var(--gold);width:0}@media (max-height:100px){.mini .art{width:56px;height:56px}}`;
    d.head.appendChild(st);
    d.body.innerHTML = `<div class="mini"><div class="art" id="mArt">${icon('song')}</div><div class="m"><b id="mT"></b><span id="mA"></span><div class="bar"><i id="mBar"></i></div><div class="c"><button class="icon-btn" id="mPrev">${icon('prev')}</button><button class="play-btn" id="mPlay"></button><button class="icon-btn" id="mNext">${icon('next')}</button><button class="icon-btn" id="mOpen" title="${T('Buka Queen Aurora')}" aria-label="${T('Buka Queen Aurora')}">${icon('expand')}</button></div></div></div>`;
    d.getElementById('mPlay').onclick = () => A.togglePlay(); d.getElementById('mNext').onclick = () => A.player.next(); d.getElementById('mPrev').onclick = () => A.player.prev();
    d.getElementById('mOpen').onclick = () => { try { window.focus(); } catch (e) {} miniWin && miniWin.close(); };
    miniWin.addEventListener('pagehide', () => { miniWin = null; restoreMain(); });
    miniUpdate(true);
    minimizeMain();
  } catch (e) { miniWin = null; toast(T('Mini player tidak dapat dibuka: {x}', { x: e.message })); }
}
// Mini player dibuka → jendela utama otomatis di-minimize; mini player ditutup → jendela utama muncul lagi.
// Memakai window.minimize()/restore() (Chrome 155+, aplikasi terpasang, izin "Kelola jendela").
let minimizedByMini = false;
async function windowPermission(ask) {
  if (typeof window.minimize !== 'function') return 'unsupported';
  try { const st = await navigator.permissions.query({ name: 'window-management' }); if (st.state !== 'prompt' || !ask) return st.state; } catch (e) {}
  try { await window.getScreenDetails(); return 'granted'; } catch (e) { return 'denied'; }
}
const minKey = () => (/Mac/.test(navigator.userAgent) ? '⌘ + M' : /Win/.test(navigator.userAgent) ? 'Windows + ↓' : '');
async function minimizeMain() {
  const perm = await windowPermission(true);
  if (perm === 'granted') {
    try { await window.minimize(); minimizedByMini = true; return; } catch (e) { /* browser belum mengizinkan minimize otomatis untuk jendela ini */ }
  } else if (perm === 'denied') {
    toast(T('Agar jendela utama tersembunyi otomatis saat mini player dipakai, izinkan "Kelola jendela" untuk Queen Aurora.'), 6000); return;
  }
  // Chrome di Mac/Windows belum membuka minimize otomatis untuk semua pengguna: beri jalan pintas keyboard
  const k = minKey();
  if (k) toast(T('Tekan {k} untuk menyembunyikan jendela utama. Mini player tetap tampil; tutup mini player untuk kembali.', { k }), 7000);
}
async function restoreMain() {
  const was = minimizedByMini; minimizedByMini = false;
  if (was) { try { await window.restore(); } catch (e) {} }
  try { window.focus(); } catch (e) {}
}
async function miniUpdate(full = false) {
  if (!miniWin) return; const d = miniWin.document; const p = A.player, t = p.track;
  if (onStream()) { const it = SH.item; d.getElementById('mBar').style.width = SH.state.dur ? (SH.state.pos / SH.state.dur * 100) + '%' : '0'; if (!full) return; d.getElementById('mT').textContent = it.title || SX_NAME(it.provider); d.getElementById('mA').textContent = SX_NAME(it.provider) + ' · Streaming'; d.getElementById('mPlay').innerHTML = pIcon(SH.playing); const el = d.getElementById('mArt'); el.style.backgroundImage = it.art ? `url("${it.art}")` : ''; el.classList.toggle('has-art', !!it.art); return; }
  const e = A.engine; const dur = e.duration || 0;
  d.getElementById('mBar').style.width = dur && p.mode === 'local' ? (e.currentTime / dur * 100) + '%' : '0';
  if (!full) return;
  d.getElementById('mT').textContent = t ? t.title : p.station?.name || 'Queen Aurora';
  d.getElementById('mA').textContent = t ? t.artist : p.station ? T('Radio Internet') : '';
  d.getElementById('mPlay').innerHTML = pIcon(p.playing);
  const art = t ? await library.artUrl(t) : p.station?.art; const el = d.getElementById('mArt');
  el.style.backgroundImage = art ? `url("${art}")` : ''; el.classList.toggle('has-art', !!art);
}

// ---------------------------------------------------------------- pintasan keyboard
function bindKeys() {
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && document.querySelector('.menu')) return; // Esc menutup menu saja, bukan layar di belakangnya
    if (V.isSelecting() && !ev.target.closest('input:not([type=range]),textarea,select') && !$('#sheet').classList.contains('open')) {
      if (ev.key === 'Escape') { ev.preventDefault(); V.exitSelect(); return; }
      if ((ev.metaKey || ev.ctrlKey) && /^a$/i.test(ev.key)) { ev.preventDefault(); V.selectAll(true); return; }
    }
    if (ev.target.closest('input:not([type=range]),textarea,select,[contenteditable]') || ev.metaKey || ev.ctrlKey || ev.altKey) {
      if (ev.key === 'Escape' && ev.target.id === 'search') { ev.target.value = ''; A.searchQ = ''; A.applySearch && A.applySearch(); ev.target.blur(); }
      return;
    }
    if ($('#sheet').classList.contains('open') && ev.key !== ' ') return;
    const p = A.player, e = A.engine, k = ev.key;
    const doit = (fn) => { ev.preventDefault(); fn(); };
    if (k === ' ') doit(() => A.togglePlay());
    else if (k === 'ArrowRight') doit(() => ev.shiftKey ? p.next() : p.seekBy(10));
    else if (k === 'ArrowLeft') doit(() => ev.shiftKey ? p.prev() : p.seekBy(-10));
    else if (k === 'ArrowUp') doit(() => { e.setVolume(e.volume + 0.05); A.settings.volume = e.volume; setRange($('#vol'), Math.round(e.volume * 100)); A.save(); });
    else if (k === 'ArrowDown') doit(() => { e.setVolume(e.volume - 0.05); A.settings.volume = e.volume; setRange($('#vol'), Math.round(e.volume * 100)); A.save(); });
    else if (/^[nN]$/.test(k)) p.next(); else if (/^[pP]$/.test(k)) p.prev();
    else if (/^[sS]$/.test(k)) $('#btnShuffle').click(); else if (/^[rR]$/.test(k)) $('#btnRepeat').click();
    else if (/^[mM]$/.test(k)) $('#btnMute').click(); else if (/^[lL]$/.test(k)) p.track && A.toggleFav(p.track);
    else if (/^[qQ]$/.test(k)) queueSheet(); else if (/^[eE]$/.test(k)) V.eqSheet();
    else if (/^[fF]$/.test(k)) ($('#imm').hidden ? openImm() : closeImm());
    else if (k === '/') doit(() => A.go('search'));
    else if (k === '?') V.shortcutsSheet();
    else if (k === 'Escape') { if (!$('#imm').hidden) closeImm(); else if (!$('#np').hidden) closeNP(); }
  });
}

// ---------------------------------------------------------------- izin folder, instalasi, pembaruan
async function checkPermissions() {
  if (!caps.folderAccess || !library.folders.size) return;
  const need = await library.foldersNeedingPermission();
  const b = $('#banner');
  if (!need.length) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = `${icon('folder')}<span>${T('Izinkan Queen Aurora membaca folder musik Anda ({x}) untuk sesi ini.', { x: need.map(f => esc(f.name)).join(', ') })}</span><button class="btn sm primary" id="grant">${T('Izinkan')}</button>`;
  $('#grant').onclick = async () => {
    for (const f of need) await library.folderPermission(f, true);
    b.hidden = true;
    for (const f of need) if ((await library.folderPermission(f)) === 'granted') library.scanFolder(f).catch(() => {});
    if (A.player.track && !A.engine.el.src) A.player.loadCurrent(false, A.player.resumeAt || 0);
  };
}
/** Lagu lama yang ditambahkan per file memicu izin Chrome untuk setiap lagu → tawarkan pindah ke folder. */
function checkHandleTracks() {
  const n = library.handleTracks().length; const b = $('#banner');
  if (!n || !caps.folderAccess) { if (b.dataset.kind === 'handles') { b.hidden = true; b.dataset.kind = ''; } return; }
  b.hidden = false; b.dataset.kind = 'handles';
  b.innerHTML = `${icon('folder')}<span>${T('{n} lagu ditambahkan satu per satu, sehingga Chrome meminta izin setiap kali lagu berganti. Pilih <b>folder</b> tempat lagu-lagu itu disimpan agar izin cukup sekali. Favorit, playlist, dan riwayat tetap utuh.', { n })}</span><button class="btn sm primary" id="migrateBtn">${T('Pilih folder')}</button>`;
  $('#migrateBtn').onclick = () => A.action('migrate');
}
function updateInstallBtn() {
  const b = $('#installBtn'); const show = !A.installed && (A.installPrompt || env.iOS);
  b.hidden = !show; b.innerHTML = icon('install') + T('Instal aplikasi'); b.onclick = () => A.action('install');
}
function installHelp() {
  sheet(env.iOS ? `<ol style="line-height:1.9;padding-left:20px"><li>${T('Buka alamat aplikasi ini di <b>Safari</b>.')}</li><li>${T('Ketuk tombol <b>Bagikan</b> (kotak dengan panah ke atas).')}</li><li>${T('Pilih <b>Tambah ke Layar Utama</b>, lalu <b>Tambah</b>.')}</li></ol>`
    : `<p>${T('Di Chrome atau Edge: klik ikon <b>Instal</b> di ujung kanan bilah alamat, atau menu ⋮ → <b>Simpan dan bagikan</b> → <b>Instal Queen Aurora</b>.')}</p><p class="muted">${T('Di Android: menu ⋮ → <b>Instal aplikasi</b> / <b>Tambahkan ke layar utama</b>.')}</p>`, { title: T('Instal Queen Aurora') });
}
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    U.setRegistration(reg);
    const notify = (w) => w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) U.onUpdateReady(w); });
    if (reg.waiting && navigator.serviceWorker.controller) U.onUpdateReady(reg.waiting);
    reg.addEventListener('updatefound', () => notify(reg.installing));
    // periksa versi baru: tiap 30 menit selama aplikasi terbuka, dan setiap kali aplikasi kembali dibuka
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    let lastCheck = Date.now();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastCheck > 5 * 60 * 1000) { lastCheck = Date.now(); reg.update().catch(() => {}); } });
    if (new URLSearchParams(location.search).get('update') === '1') { history.replaceState(history.state, '', location.pathname); if (reg.waiting) U.onUpdateReady(reg.waiting); else reg.update().catch(() => {}); }
  }).catch((e) => console.warn('SW', e));
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'show-update') navigator.serviceWorker.getRegistration().then(r => r && r.waiting && U.onUpdateReady(r.waiting)); });
  // muat ulang hanya saat versi baru menggantikan versi lama (bukan pada kunjungan pertama)
  const hadController = !!navigator.serviceWorker.controller; let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
}

// ---------------------------------------------------------------- mulai
async function boot() {
  translateStatic();
  try { caches.open('qa-meta').then((c) => c.put('lang', new Response(LANG))).catch(() => {}); } catch (e) {} // bahasa untuk notifikasi latar belakang
  await openDB();
  A.settings = { ...DEFAULTS, ...(await kv.get('settings', {})) };
  A.applyTheme();
  A.engine = new AudioEngine(A.settings);
  A.engine.setVolume(A.settings.volume); A.engine.setMuted(!!A.settings.muted);
  A.player = new Player(A.engine, A.settings);
  A.vis = [new Visualizer($('#npCanvas'), A.engine, A.settings), new Visualizer($('#immCanvas'), A.engine, A.settings)];
  A.installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  buildNav(); bindBar(); bindNP(); bindImm(); bindKeys(); initBack();
  await Promise.all([library.load(), playlists.load()]);
  await A.player.restore();

  // peristiwa
  const P = A.player;
  P.addEventListener('track', () => updateBar());
  // satu sumber bersuara: yang baru diputar menjeda yang lain (dijeda, tidak dihentikan/diulang)
  const claimPlayer = () => {
    const name = SH.item ? SX_NAME(SH.item.provider) : '';
    if (SH.pause()) toast(T('Jeda pemutar {x} secara manual di halaman Streaming.', { x: name }), 5000);
    if (A.barSrc !== 'player') { A.barSrc = 'player'; updateBar(); }
  };
  A.engine.addEventListener('play', claimPlayer);
  A.engine.addEventListener('radio-play', claimPlayer);
  SH.addEventListener('play', () => {
    if (P.playing) P.engine.pause();
    if (SH.controllable || !P.track) { A.barSrc = 'stream'; }
    updateBar();
  });
  SH.addEventListener('change', () => {
    if (A.route === 'streaming') V.paintStreaming();
    if (A.barSrc === 'stream') { if (!SH.item) { A.barSrc = 'player'; updateBar(); } else streamBar(); }
  });
  P.addEventListener('status', () => { updateStatus(); if (A.route === 'radio') V.paintStations(); });
  P.addEventListener('time', updateTime);
  P.addEventListener('queue', () => { if (queueSheetRef) queueSheetRef(); if (!$('#np').hidden && npTab === 'queue') renderNpPanel(); });
  P.addEventListener('toast', (e) => toast(e.detail, 4500));
  P.addEventListener('lyrics', () => { if (!$('#np').hidden && npTab === 'lyrics') renderNpPanel(); });
  P.addEventListener('needs-permission', () => { checkPermissions(); toast(T('Klik "Izinkan" agar lagu dari folder bisa diputar.')); });
  // radio: ingat apakah pengguna ingin siaran tetap jalan, agar bisa disambung lagi setelah koneksi pulih
  let radioIntent = false, offAt = 0;
  A.engine.addEventListener('radio-play', () => { radioIntent = true; });
  A.engine.addEventListener('radio-pause', () => { radioIntent = false; net.stalled(false); });
  A.engine.addEventListener('radio-waiting', () => net.stalled(true));
  A.engine.addEventListener('radio-playing', () => net.stalled(false));
  const onlineStuff = () => A.route === 'streaming' || A.route === 'radio' || P.mode === 'radio' || !!SH.item;
  net.addEventListener('change', (e) => {
    const { state, prev } = e.detail; netPill();
    if (state === 'offline') {
      offAt = Date.now();
      if (onlineStuff()) toast(T('Koneksi internet terputus. Lagu di perangkat tetap bisa diputar.'), 4500);
    } else if ((state === 'online' || state === 'weak') && offAt) {
      offAt = 0;
      const st = P.station;
      if (radioIntent && P.mode === 'radio' && st) { // siaran langsung: sambung ulang agar tidak macet di sisa buffer
        P.playStation(st); toast(T('Tersambung kembali. Melanjutkan {x}.', { x: st.name })); }
      else if (onlineStuff()) toast(T('Internet tersambung kembali.'));
    }
  });
  A.engine.addEventListener('radio-error', () => net.probe());
  P.addEventListener('radio-error', (e) => { const s = e.detail;
    if (!navigator.onLine || net.state === 'offline' || net.state === 'checking') { toast(`${s ? s.name + ': ' : ''}${T('siaran terputus karena koneksi internet. Akan disambung lagi otomatis saat koneksi pulih.')}`, 5000); if (A.route === 'radio') V.paintStations(); return; }
    toast(`${s ? s.name + ': ' : ''}${T('siaran tidak dapat diputar. Mungkin stasiun sedang offline, alamatnya bukan stream audio, atau hanya tersedia lewat http. Coba stasiun lain di Radio → Jelajahi.')}`, 6500); if (A.route === 'radio') V.paintStations(); });
  P.addEventListener('played', () => { if (A.route === 'recent' || A.route === 'home') softRefresh(); });
  A.engine.addEventListener('device-lost', () => { toast(T('Perangkat audio terputus — beralih ke keluaran default.'), 4500); A.save(); });
  A.engine.addEventListener('play-error', (e) => { if (e.detail?.name === 'NotAllowedError') toast(T('Ketuk tombol putar untuk memulai.')); });
  A.engine.addEventListener('state', () => { if (!$('#np').hidden && npTab === 'details') renderNpPanel(); });
  library.addEventListener('change', () => { softRefresh(); buildSidePlaylists(); });
  library.addEventListener('track', (e) => { if (P.track && e.detail.id === P.track.id) { P.track = e.detail; updateBar(); } });
  library.addEventListener('scan', (e) => {
    const b = $('#banner'); const s = e.detail;
    if (s) { b.hidden = false; b.dataset.kind = 'scan'; b.innerHTML = `${icon('refresh')}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.label)}</span><b style="flex:none">${s.total ? `${Math.min(s.done + 1, s.total)}/${s.total}` : ''}</b>${s.total ? `<div class="progress" style="position:absolute;left:14px;right:14px;bottom:6px;margin:0"><i style="width:${s.done / s.total * 100}%"></i></div>` : ''}`; b.style.position = 'relative'; }
    else if (b.dataset.kind === 'scan') { b.hidden = true; b.dataset.kind = ''; checkHandleTracks(); U.reshowBanner(); }
  });
  playlists.addEventListener('change', () => { buildSidePlaylists(); if (A.route.startsWith('playlist') || A.route === 'home') softRefresh(); });

  // pencarian desktop
  $('#search').addEventListener('input', (e) => { A.searchQ = e.target.value; if (!['songs', 'search'].includes(A.route.split(':')[0])) A.go('songs'); else A.applySearch && A.applySearch(); });

  // instalasi
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); A.installPrompt = e; updateInstallBtn(); });
  window.addEventListener('appinstalled', () => { A.installed = true; A.installPrompt = null; updateInstallBtn(); toast(T('Queen Aurora terpasang')); });
  updateInstallBtn();

  // buka file audio dari Finder/Explorer ("Buka dengan Queen Aurora")
  if ('launchQueue' in window) launchQueue.setConsumer(async (lp) => {
    if (!lp.files || !lp.files.length) return;
    const before = new Set(library.list().map(t => t.id));
    await library.importFiles(await Promise.all(lp.files.map(h => h.getFile())));
    const fresh = library.list().filter(t => !before.has(t.id)).map(t => t.id);
    if (fresh.length) P.playTracks(fresh);
  });

  render(); updateBar(); updateStatus();
  loadCampaigns(); // isi papan kampanye terbaru (tanpa menunggu)
  checkPermissions(); checkHandleTracks();
  const newUser = !library.list().length; // dinilai saat aplikasi dibuka
  setTimeout(() => U.whatsNew(newUser), 1200);
  if (new URLSearchParams(location.search).get('aksi') === 'acak') { history.replaceState(history.state, '', location.pathname); A.action('shuffle'); }
  // folder dipindai ulang otomatis bila izin masih berlaku (memantau perubahan folder)
  setTimeout(async () => { for (const f of library.folders.values()) if ((await library.folderPermission(f)) === 'granted') library.scanFolder(f).catch(() => {}); }, 1500);
  if (library.list().some(t => t.source === 'blob')) requestPersistence();
  registerSW();
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('view').innerHTML = `<div class="empty"><b>${T('Queen Aurora tidak dapat dimulai')}</b>${esc(e.message || e)}<br><br>${T('Pastikan aplikasi dibuka melalui alamat https, bukan dari file lokal.')}</div>`;
});
