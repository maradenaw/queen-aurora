// Queen Aurora — koordinator pemutaran (satu-satunya pengendali suara: tidak ada dua sumber berbunyi bersamaan)
import { Queue } from './queue.js';
import { library } from './library.js';
import { kv, db } from './db.js';
import { aiffToWav, canPlay } from './metadata.js';
import { t as T } from './i18n.js';

export class Player extends EventTarget {
  constructor(engine, settings) {
    super();
    this.engine = engine; this.s = settings;
    this.queue = new Queue();
    this.track = null; this.station = null; this.mode = 'local';
    this.urls = new Map(); // trackId → objectURL (maks 2 aktif: saat ini + berikutnya)
    this.counted = false; this.loadingId = null; this.sleep = null;
    this.history = [];
    const e = engine;
    e.addEventListener('timeupdate', () => this.onTime());
    e.addEventListener('ended', () => this.onEnded());
    e.addEventListener('error', () => this.onError());
    for (const ev of ['play', 'pause', 'loadedmetadata', 'durationchange', 'waiting', 'playing']) e.addEventListener(ev, () => { this.emit('status'); this.syncMediaSession(); });
    for (const ev of ['radio-play', 'radio-pause', 'radio-playing', 'radio-waiting']) e.addEventListener(ev, () => { this.emit('status'); this.syncState(); });
    e.addEventListener('seeked', () => this.syncPosition());
    e.addEventListener('radio-error', () => this.emit('radio-error', this.station));
    e.addEventListener('swap', () => this.emit('status'));
    this.initMediaSession();
    setInterval(() => this.saveState(), 5000);
    window.addEventListener('pagehide', () => this.saveState());
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  get playing() { return !this.engine.paused; }

  // ---------------------------------------------------------------- lokal
  async playTracks(ids, start = 0) {
    if (!ids.length) return;
    this.queue.set(ids, start);
    if (this.s.shuffle) this.queue.setShuffle(true);
    this.queue.setRepeat(this.s.repeat);
    await this.loadCurrent(true);
    this.emit('queue');
  }
  async playId(id, contextIds) { const ids = contextIds || [id]; await this.playTracks(ids, Math.max(0, ids.indexOf(id))); }
  playNext(ids) { if (!this.queue.length) return this.playTracks(ids); this.queue.addNext(ids); this.emit('queue'); }
  addToQueue(ids) { if (!this.queue.length) return this.playTracks(ids); this.queue.add(ids); this.emit('queue'); }

  async urlFor(t, ask = true) {
    if (this.urls.has(t.id)) return this.urls.get(t.id);
    if (t.tech?.codec === 'ALAC' && !canPlay(t.tech)) throw Object.assign(new Error(T('format ALAC tidak didukung browser ini (dapat diputar di Safari/iPhone/iPad)')), { code: 'unsupported' });
    let file = await library.getFile(t, ask);
    // AIFF: dikonversi ke WAV di memori tanpa mengubah sampel bila browser tidak mendukung AIFF
    if ((t.tech?.container || '').startsWith('AIFF') && !canPlay(t.tech)) file = await aiffToWav(file);
    const url = URL.createObjectURL(file);
    this.urls.set(t.id, url);
    return url;
  }
  /** Ganti ID lagu di antrean & riwayat (setelah lagu dipindah ke folder). */
  remapIds(map) {
    for (const e of this.queue.entries) if (map.has(e.id)) e.id = map.get(e.id);
    this.history = [...new Set(this.history.map(id => map.get(id) || id))]; kv.set('history', this.history);
    if (this.track && map.has(this.track.id)) { this.track = library.get(map.get(this.track.id)); this.emit('track', this.track); }
    this.saveState(); this.emit('queue');
  }
  releaseUrls(keep) { for (const [id, u] of this.urls) if (!keep.includes(id)) { URL.revokeObjectURL(u); this.urls.delete(id); } }

  async loadCurrent(autoplay = true, startAt = 0, viaSwap = false) {
    const id = this.queue.currentId;
    const t = id && library.get(id);
    if (!t) { this.track = null; this.emit('track', null); return; }
    this.mode = 'local'; this.station = null;
    this.track = t; this.counted = false; this.loadingId = id;
    this.emit('track', t);
    try {
      const url = await this.urlFor(t);
      if (this.loadingId !== id) return;
      if (viaSwap && this.engine.preloadedUrl() === url) this.engine.swap(this.s.crossfade || 0);
      else this.engine.load(url, { autoplay, startAt });
      this.engine.setTrackGain(t.replayGain);
      // lepas URL lama setelah transisi selesai (jangan saat crossfade masih berjalan)
      clearTimeout(this.releaseTimer);
      this.releaseTimer = setTimeout(() => {
        const nk = this.queue.peekNext(true); const nid = nk && this.queue.entries.find(e => e.k === nk)?.id;
        this.releaseUrls([this.track?.id, nid].filter(Boolean));
      }, ((this.s.crossfade || 0) + 3) * 1000);
      this.syncMediaSession();
      this.loadLyrics(t);
    } catch (err) {
      if (err.code === 'permission') { this.emit('needs-permission', t); return; }
      if (err.code !== 'unsupported') await library.update(t.id, { missing: err.code === 'missing' || t.missing, broken: err.code !== 'missing' ? true : t.broken });
      this.emit('toast', T('Tidak bisa memutar "{x}": {e}', { x: t.title, e: T(err.message) }));
      this.skipBroken();
    }
  }
  skipBroken() {
    this.brokenSkips = (this.brokenSkips || 0) + 1;
    if (this.brokenSkips > Math.min(10, this.queue.length)) { this.brokenSkips = 0; this.engine.pause(); return; }
    if (this.queue.next(true) || this.queue.next(false)) this.loadCurrent(true); else this.engine.pause();
  }

  toggle() {
    // radio dijeda = siaran disambung lagi ke siaran langsung saat diputar
    if (this.mode === 'radio') { if (this.playing) this.engine.pause(); else if (this.station) this.playStation(this.station); return; }
    if (!this.track && this.queue.currentId) { this.resumeLocal(); return; }
    if (!this.track) { const all = library.list().filter(t => !t.broken && !t.missing); if (all.length) this.playTracks(all.map(t => t.id)); return; }
    if (this.playing) this.engine.pause();
    else if (!this.engine.el.src) this.loadCurrent(true, this.resumeAt || 0);
    else { if (this.engine.el.ended) this.engine.currentTime = 0; this.engine.play(); }
  }
  next() { if (this.mode === 'radio') return; if (this.queue.next(false)) this.loadCurrent(true); this.emit('queue'); }
  prev() {
    if (this.mode === 'radio') return;
    if (this.engine.currentTime > 3) { this.engine.currentTime = 0; return; }
    if (this.queue.prev()) this.loadCurrent(true); this.emit('queue');
  }
  jump(index) { if (this.queue.jump(index)) this.loadCurrent(true); this.emit('queue'); }
  seek(t) { if (this.mode === 'local') this.engine.currentTime = t; }
  seekBy(d) { this.seek(Math.max(0, Math.min((this.engine.duration || 0) - 0.5, this.engine.currentTime + d))); }
  setShuffle(on) { this.s.shuffle = on; this.queue.setShuffle(on); this.emit('queue'); this.emit('status'); }
  setRepeat(m) { this.s.repeat = m; this.queue.setRepeat(m); this.emit('status'); }

  onTime() {
    const e = this.engine, t = this.track; if (!t) return;
    const cur = e.currentTime, dur = e.duration || t.duration || 0;
    // hitung "diputar" setelah 50% atau 4 menit
    if (!this.counted && dur && (cur > dur * 0.5 || cur > 240)) {
      this.counted = true; this.brokenSkips = 0;
      library.update(t.id, { playCount: (t.playCount || 0) + 1, lastPlayed: Date.now() });
      this.history = [t.id, ...this.history.filter(x => x !== t.id)].slice(0, 200); kv.set('history', this.history);
      this.emit('played', t);
    }
    if (dur && (!t.duration || Math.abs(t.duration - dur) > 2) && isFinite(dur)) library.update(t.id, { duration: dur });
    const remain = dur - cur;
    // siapkan lagu berikutnya lebih awal (transisi cepat/crossfade)
    if (dur && remain < 20 && !this.preparing && this.queue.repeat !== 'one') this.prepareNext();
    const cf = this.s.crossfade || 0;
    if (cf > 0 && dur > cf * 2 && remain <= cf && remain > 0.05 && !this.crossing && this.queue.repeat !== 'one' && !(this.sleep && this.sleep.endOfTrack)) {
      const nk = this.queue.peekNext(true);
      if (nk) { this.crossing = true; this.queue.next(true); this.loadCurrent(true, 0, true).finally(() => setTimeout(() => (this.crossing = false), 500)); this.emit('queue'); }
    }
    if (this.sleep && this.sleep.at && Date.now() > this.sleep.at - 10000) this.sleepFade();
    this.emit('time');
  }
  async prepareNext() {
    this.preparing = true;
    try {
      const nk = this.queue.peekNext(true); const id = nk && this.queue.entries.find(e => e.k === nk)?.id;
      const t = id && library.get(id);
      // menyiapkan lagu berikutnya tidak boleh memunculkan permintaan izin
      if (t && t.id !== this.track?.id) this.engine.preload(await this.urlFor(t, false));
    } catch (e) {} finally { setTimeout(() => (this.preparing = false), 15000); }
  }
  onEnded() {
    if (this.crossing) return;
    if (this.sleep && this.sleep.endOfTrack) { this.cancelSleep(); this.emit('toast', T('Timer tidur: pemutaran dihentikan.')); this.emit('status'); return; }
    if (this.queue.repeat === 'one') { this.engine.currentTime = 0; this.engine.play(); this.counted = false; return; }
    if (this.queue.next(true)) this.loadCurrent(true, 0, true);
    else { this.emit('status'); this.emit('ended-all'); }
    this.emit('queue');
  }
  onError() {
    const t = this.track; if (!t) return;
    const code = this.engine.el.error?.code;
    library.update(t.id, { broken: true });
    this.emit('toast', T(code === 4 ? '"{x}" tidak dapat diputar (format tidak didukung perangkat ini). Lanjut ke lagu berikutnya.' : '"{x}" tidak dapat diputar. Lanjut ke lagu berikutnya.', { x: t.title }));
    this.skipBroken();
  }

  // ---------------------------------------------------------------- radio
  playStation(st) {
    // lagu lokal hanya dijeda: posisi diingat agar bisa dilanjutkan
    if (this.mode === 'local' && this.track) this.parked = { id: this.track.id, t: this.engine.currentTime || 0 };
    this.mode = 'radio'; this.station = st; this.lastStation = st; this.track = null;
    this.engine.playRadio(String(st.url || '').replace(/^http:\/\//i, 'https://'));
    this.emit('track', null); this.emit('status'); this.syncMediaSession();
  }
  /** Kembali ke lagu lokal yang dijeda (melanjutkan dari posisi terakhir). */
  async resumeLocal(autoplay = true) {
    const id = this.queue.currentId; const t = id && library.get(id);
    if (!t) { if (autoplay) this.toggle(); return; }
    if (this.mode === 'radio') { this.engine.stopRadio(); this.engine.sourceKind = 'local'; this.mode = 'local'; this.station = null; }
    const pk = this.parked && this.parked.id === id ? this.parked.t : (this.track && this.track.id === id ? null : this.resumeAt || 0);
    const same = this.urls.has(id) && this.engine.el.src === this.urls.get(id);
    this.track = t; this.emit('track', t); this.emit('status');
    if (same) { if (pk != null && Math.abs((this.engine.currentTime || 0) - pk) > 1) this.engine.currentTime = pk; if (autoplay) this.engine.play(); }
    else await this.loadCurrent(autoplay, pk || 0);
    this.parked = null; this.syncMediaSession();
  }
  stopRadio() { this.engine.stopRadio(); this.engine.sourceKind = 'local'; this.mode = 'local'; this.station = null; this.emit('status'); this.emit('track', null); if (this.queue.currentId) this.loadCurrent(false); }

  // ---------------------------------------------------------------- timer tidur
  setSleep(minutes) {
    this.cancelSleep();
    if (minutes === 'end') this.sleep = { endOfTrack: true };
    else if (minutes > 0) this.sleep = { at: Date.now() + minutes * 60000, timer: setTimeout(() => this.sleepStop(), minutes * 60000) };
    this.emit('sleep', this.sleep);
  }
  sleepFade() { if (this.sleep && !this.sleep.fading) { this.sleep.fading = true; this.sleep.vol = this.engine.volume; const v0 = this.engine.volume; const t0 = Date.now(); this.sleep.fi = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / 10000); this.engine.setVolume(v0 * (1 - k)); }, 200); } }
  sleepStop() { const v = this.sleep?.vol; this.engine.pause(); this.cancelSleep(); if (v != null) this.engine.setVolume(v); this.emit('toast', T('Timer tidur: pemutaran dihentikan.')); this.emit('status'); }
  cancelSleep() { if (this.sleep) { clearTimeout(this.sleep.timer); clearInterval(this.sleep.fi); if (this.sleep.fading && this.sleep.vol != null) this.engine.setVolume(this.sleep.vol); } this.sleep = null; this.emit('sleep', null); }

  // ---------------------------------------------------------------- lirik
  async loadLyrics(t) {
    this.lyrics = null;
    let text = await library.getLyricsFile(t).catch(() => null);
    if (!text) text = t.lyrics;
    if (this.track !== t) return;
    this.lyrics = text ? parseLRC(text) : null;
    this.emit('lyrics', this.lyrics);
  }

  // ---------------------------------------------------------------- simpan & pulihkan
  saveState() {
    if (this.mode !== 'local') return;
    kv.set('playback', { queue: this.queue.toJSON(), time: this.engine.currentTime || this.resumeAt || 0, trackId: this.track?.id || null });
  }
  async restore() {
    this.history = await kv.get('history', []);
    const st = await kv.get('playback');
    if (!st || !st.queue) return;
    this.queue.restore(st.queue);
    this.queue.prune(id => !!library.get(id));
    this.s.shuffle = this.queue.shuffle; this.s.repeat = this.queue.repeat;
    const t = this.queue.currentId && library.get(this.queue.currentId);
    if (t) { this.track = t; const tm = st.time || 0; this.resumeAt = t.duration && tm > t.duration - 2 ? 0 : tm; this.emit('track', t); this.loadLyrics(t); }
    this.emit('queue'); this.emit('status');
  }

  // ---------------------------------------------------------------- integrasi sistem (Now Playing / tombol media)
  initMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession; const set = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) {} };
    // "play" dari mobil/headset harus memutar, bukan membalik status (mis. saat Bluetooth tersambung lagi)
    set('play', () => { if (!this.playing) this.toggle(); }); set('pause', () => { if (this.playing) this.engine.pause(); });
    // tombol next/prev di setir mobil: lagu berikutnya, atau stasiun berikutnya saat radio diputar
    set('nexttrack', () => (this.mode === 'radio' ? this.stepStation(1) : this.next()));
    set('previoustrack', () => (this.mode === 'radio' ? this.stepStation(-1) : this.prev()));
    set('seekto', (d) => d.seekTime != null && this.seek(d.seekTime));
    set('seekforward', () => this.seekBy(10)); set('seekbackward', () => this.seekBy(-10));
    set('stop', () => this.engine.pause());
  }
  /** Pindah ke stasiun berikutnya/sebelumnya di "Stasiun Saya" (urutan sama seperti di menu Radio). */
  async stepStation(d) {
    const list = (await db.all('stations')).sort((a, b) => (b.fav - a.fav) || (b.addedAt || 0) - (a.addedAt || 0));
    if (!list.length) return;
    const i = list.findIndex(x => x.id === this.station?.id || x.url === this.station?.url);
    const st = list[((i < 0 ? -d : i) + d + list.length) % list.length];
    this.playStation(st); this.emit('toast', T('Radio: {x}', { x: st.name }));
  }
  syncState() { if ('mediaSession' in navigator) try { navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused'; } catch (e) {} }
  syncPosition() {
    if (!('mediaSession' in navigator) || this.mode !== 'local') return;
    const d = this.engine.duration;
    try { if (d && isFinite(d) && navigator.mediaSession.setPositionState) navigator.mediaSession.setPositionState({ duration: d, position: Math.min(d, Math.max(0, this.engine.currentTime || 0)), playbackRate: 1 }); } catch (e) {}
  }
  async syncMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      if (this.mode === 'radio' && this.station) {
        ms.metadata = new MediaMetadata({ title: this.station.name, artist: 'Radio Internet', album: 'Queen Aurora', artwork: this.station.art ? [{ src: this.station.art }] : [{ src: 'icons/icon-512.png', sizes: '512x512' }] });
      } else if (this.track) {
        const t = this.track; const art = await library.artUrl(t);
        ms.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: art ? [{ src: art, sizes: '512x512' }] : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
        this.syncPosition();
      } else if (ms.setPositionState) { try { ms.setPositionState(); } catch (e) {} }
      ms.playbackState = this.playing ? 'playing' : 'paused';
    } catch (e) {}
  }
}

/** Lirik: LRC bersinkron ([mm:ss.xx]) atau teks biasa. */
export function parseLRC(text) {
  const lines = []; let synced = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const txt = raw.replace(/\[[^\]]*\]/g, '').trim();
    if (tags.length) { synced = true; for (const m of tags) lines.push({ t: +m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0), text: txt }); }
    else if (!/^\[[a-z]+:/i.test(raw) && (txt || lines.length)) lines.push({ t: null, text: txt });
  }
  if (synced) return { synced: true, lines: lines.filter(l => l.t != null).sort((a, b) => a.t - b.t) };
  return { synced: false, lines };
}
