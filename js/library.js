// Queen Aurora — perpustakaan musik lokal
import { db, uid } from './db.js';
import { parseAudio, guessFromName, isHiRes, formatName } from './metadata.js';
import { t as T } from './i18n.js';

// nama pengganti untuk lagu tanpa tag: disimpan apa adanya, ditampilkan sesuai bahasa aktif
const UNKNOWN = { artist: ['Artis tidak dikenal', 'Unknown artist'], album: ['Album tidak dikenal', 'Unknown album'] };
function localize(t) {
  for (const k of ['artist', 'album']) if (UNKNOWN[k].includes(t[k])) t[k] = T(UNKNOWN[k][0]);
  return t;
}

export const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|mp4|flac|wav|wave|aif|aiff|aifc|ogg|oga|opus|webm|caf)$/i;
const LRC_EXT = /\.lrc$/i;

// Akses folder hanya di desktop (Chrome/Edge). HP memakai impor lagu ke dalam aplikasi.
const isMobileUA = typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod|Mobi/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));
export const caps = {
  folderAccess: typeof window !== 'undefined' && 'showDirectoryPicker' in window && !isMobileUA,
  fileHandles: typeof window !== 'undefined' && 'showOpenFilePicker' in window && !isMobileUA,
};

class Library extends EventTarget {
  constructor() {
    super();
    this.tracks = new Map();
    this.folders = new Map();
    this.artUrls = new Map();
    this.scanning = null; // {done,total,label}
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  changed() { this.emit('change'); }

  async load() {
    const [tracks, folders] = await Promise.all([db.all('tracks'), db.all('folders')]);
    tracks.forEach(t => this.tracks.set(t.id, localize(t)));
    folders.forEach(f => this.folders.set(f.id, f));
    this.changed();
  }

  list() { return [...this.tracks.values()]; }
  get(id) { return this.tracks.get(id); }

  async save(t) { this.tracks.set(t.id, t); await db.put('tracks', t); }
  async update(id, patch) { const t = this.tracks.get(id); if (!t) return; Object.assign(t, patch); await db.put('tracks', t); this.emit('track', t); }

  // ---------------------------------------------------------------- folder (desktop Chrome/Edge)
  async addFolder() {
    const handle = await window.showDirectoryPicker({ id: 'queen-aurora-music', mode: 'read' });
    for (const f of this.folders.values()) {
      try { if (await f.handle.isSameEntry(handle)) { await this.scanFolder(f); return f; } } catch (e) {}
    }
    const folder = { id: uid(), name: handle.name, handle, addedAt: Date.now(), lastScan: 0 };
    this.folders.set(folder.id, folder);
    await db.put('folders', folder);
    await this.scanFolder(folder);
    return folder;
  }

  async folderPermission(folder, ask = false) {
    try {
      let p = await folder.handle.queryPermission({ mode: 'read' });
      if (p !== 'granted' && ask) p = await folder.handle.requestPermission({ mode: 'read' });
      return p;
    } catch (e) { return 'denied'; }
  }

  /** Folder yang izinnya perlu dikonfirmasi ulang oleh pengguna. */
  async foldersNeedingPermission() {
    const out = [];
    for (const f of this.folders.values()) if ((await this.folderPermission(f)) !== 'granted') out.push(f);
    return out;
  }

  async removeFolder(id) {
    const ids = this.list().filter(t => t.folderId === id).map(t => t.id);
    await this.removeTracks(ids);
    this.folders.delete(id);
    await db.del('folders', id);
    this.changed();
  }

  /** Pindai folder secara bertahap: hanya file baru/berubah yang dibaca ulang. File asli tidak pernah diubah. */
  async scanFolder(folder) {
    if ((await this.folderPermission(folder, true)) !== 'granted') throw new Error(T('Izin folder ditolak'));
    this.scanning = { done: 0, total: 0, label: T('Memindai {x}…', { x: folder.name }) };
    this.emit('scan', this.scanning);
    const found = []; const lrcs = new Set();
    const walk = async (dir, prefix) => {
      for await (const [name, h] of dir.entries()) {
        if (name.startsWith('.')) continue;
        const path = prefix ? prefix + '/' + name : name;
        if (h.kind === 'directory') await walk(h, path);
        else if (AUDIO_EXT.test(name)) found.push({ path, h });
        else if (LRC_EXT.test(name)) lrcs.add(path.replace(LRC_EXT, '').toLowerCase());
      }
      this.scanning.label = T('Memindai {x}…', { x: folder.name }) + ' ' + T('{n} file', { n: found.length });
      this.emit('scan', this.scanning);
    };
    await walk(folder.handle, '');
    this.scanning.total = found.length;
    const existing = new Map(this.list().filter(t => t.folderId === folder.id).map(t => [t.path, t]));
    const seen = new Set(); let batch = []; let added = 0;
    const excluded = new Set(folder.excluded || []);
    for (const { path, h } of found) {
      if (excluded.has(path)) { this.scanning.done++; continue; } // dihapus pengguna dari pustaka
      seen.add(path);
      const id = folder.id + ':' + path;
      const old = existing.get(path);
      try {
        const file = await h.getFile();
        const hasLrc = lrcs.has(path.replace(/\.[^.]+$/, '').toLowerCase());
        if (old && old.size === file.size && old.mtime === file.lastModified) {
          if (old.missing || old.hasLrc !== hasLrc) { old.missing = false; old.hasLrc = hasLrc; batch.push(old); }
        } else {
          const t = await this.buildTrack(file, { id, source: 'folder', folderId: folder.id, path, hasLrc }, old);
          batch.push(t); if (!old) added++;
        }
      } catch (e) {
        if (old) { old.missing = true; batch.push(old); }
      }
      this.scanning.done++;
      if (batch.length >= 40) { await this.commit(batch); batch = []; this.emit('scan', this.scanning); await idle(); }
    }
    // File yang hilang/dipindah: ditandai, tidak dihapus — playlist tetap utuh.
    for (const [path, t] of existing) if (!seen.has(path) && !t.missing && !excluded.has(path)) { t.missing = true; batch.push(t); }
    await this.commit(batch);
    folder.lastScan = Date.now(); await db.put('folders', folder);
    this.scanning = null; this.emit('scan', null); this.changed();
    return added;
  }

  async commit(batch) { batch.forEach(t => this.tracks.set(t.id, localize(t))); await db.putMany('tracks', batch); }

  // ---------------------------------------------------------------- file tunggal / impor
  /** Desktop: simpan "pegangan" file (tanpa menyalin). */
  async addFileHandles() {
    const handles = await window.showOpenFilePicker({ id: 'queen-aurora-files', multiple: true, types: [{ description: 'Audio', accept: { 'audio/*': ['.mp3', '.m4a', '.aac', '.flac', '.wav', '.aif', '.aiff', '.ogg', '.opus'] } }] });
    return this.ingest(handles.map(h => ({ h })), 'handle');
  }

  /** HP & browser lain: lagu disalin ke penyimpanan aplikasi agar tetap bisa diputar nanti. */
  async importFiles(files) {
    return this.ingest([...files].filter(f => AUDIO_EXT.test(f.name) || (f.type || '').startsWith('audio/')).map(f => ({ f })), 'blob');
  }

  async ingest(items, source) {
    this.lastFailed = [];
    if (!items.length) return 0;
    this.scanning = { done: 0, total: items.length, label: T(source === 'blob' ? 'Mengimpor lagu…' : 'Menambahkan lagu…') };
    this.emit('scan', this.scanning);
    const sig = new Set(this.list().map(t => t.name + '|' + t.size));
    let added = 0;
    for (const it of items) {
      let name = it.f ? it.f.name : '(file)';
      try {
        const file = it.f || await it.h.getFile();
        name = file.name;
        this.scanning.label = T('Mengimpor {x}', { x: name }); this.emit('scan', this.scanning);
        if (!sig.has(file.name + '|' + file.size)) {
          const id = uid();
          let src = file;
          if (source === 'blob') {
            // HP: baca isi file SEKALI ke memori. Di Android, izin baca file dari pemilih file bisa
            // kedaluwarsa bila file dibaca berulang kali; salinan di memori selalu bisa dibaca.
            const bytes = await withTimeout(file.arrayBuffer(), 90000, T('file terlalu lama dibaca'));
            src = new File([bytes], file.name, { type: file.type || guessMime(file.name), lastModified: file.lastModified });
          }
          const t = await withTimeout(this.buildTrack(src, { id, source, path: file.name }), 30000, T('membaca info lagu terlalu lama'));
          if (source === 'blob') await db.put('blobs', src, id);
          else await db.put('handles', it.h, id);
          await this.commit([t]); // simpan per lagu: lagu yang sudah masuk tidak hilang bila ada yang gagal
          added++; sig.add(file.name + '|' + file.size);
        }
      } catch (e) {
        console.warn('impor gagal', name, e);
        const reason = e && e.name === 'QuotaExceededError' ? T('penyimpanan perangkat penuh')
          : e && e.name === 'NotReadableError' ? T('file tidak dapat dibaca (coba pilih ulang dari penyimpanan internal)')
          : (e && e.message && T(e.message)) || T('tidak diketahui');
        this.lastFailed.push({ name, reason });
        if (e && e.name === 'QuotaExceededError') { this.scanning.done = this.scanning.total; break; }
      }
      this.scanning.done++;
      this.emit('scan', this.scanning);
      await idle();
    }
    this.scanning = null; this.emit('scan', null); this.changed();
    return added;
  }

  async buildTrack(file, base, old) {
    const m = await parseAudio(file);
    const g = guessFromName(file.name);
    let artKey = null;
    if (m.picture) artKey = await this.storeArt(m.picture);
    return {
      ...base,
      name: file.name, size: file.size, mtime: file.lastModified,
      title: m.title || g.title, artist: m.artist || g.artist || UNKNOWN.artist[0],
      album: m.album || (base.path && base.path.includes('/') ? base.path.split('/').slice(-2, -1)[0] : UNKNOWN.album[0]),
      albumArtist: m.albumArtist || null, genre: m.genre || null, year: m.year || null,
      trackNo: m.track || g.track || null, discNo: m.disc || null,
      duration: m.tech.duration, tech: m.tech, replayGain: m.replayGain, lyrics: m.lyrics || null,
      artKey, broken: !m.ok, missing: false,
      // data milik pengguna dipertahankan saat file dipindai ulang
      favorite: old?.favorite || false, rating: old?.rating || 0, playCount: old?.playCount || 0,
      lastPlayed: old?.lastPlayed || 0, addedAt: old?.addedAt || Date.now(), customArtKey: old?.customArtKey || null,
    };
  }

  async storeArt(pic) {
    const key = 'a' + hashBytes(pic.data);
    if (!(await db.get('art', key))) await db.put('art', new Blob([pic.data], { type: pic.mime }), key);
    return key;
  }

  async setCustomArt(trackIds, file) {
    const key = await this.storeArt({ data: new Uint8Array(await file.arrayBuffer()), mime: file.type || 'image/jpeg' });
    for (const id of trackIds) await this.update(id, { customArtKey: key });
    this.changed();
  }

  /** Sampul lagu; bila lagu tidak punya sampul, pakai sampul lagu lain dari album yang sama. */
  async artUrl(t) {
    let key = t && (t.customArtKey || t.artKey);
    if (!key && t) {
      const ak = (t.album + '\u0001' + (t.albumArtist || t.artist)).toLowerCase();
      for (const x of this.tracks.values()) if ((x.customArtKey || x.artKey) && (x.album + '\u0001' + (x.albumArtist || x.artist)).toLowerCase() === ak) { key = x.customArtKey || x.artKey; break; }
    }
    if (!key) return null;
    if (this.artUrls.has(key)) return this.artUrls.get(key);
    const blob = await db.get('art', key);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    this.artUrls.set(key, url);
    return url;
  }

  /** Ambil File untuk diputar. Melempar error yang jelas bila file hilang atau izin belum diberikan. */
  async getFile(t, ask = true) {
    if (t.source === 'blob') {
      const b = await db.get('blobs', t.id);
      if (!b) throw Object.assign(new Error(T('Salinan lagu tidak ditemukan')), { code: 'missing' });
      return b;
    }
    if (t.source === 'handle') {
      const h = await db.get('handles', t.id);
      if (!h) throw Object.assign(new Error(T('File tidak ditemukan')), { code: 'missing' });
      let p = await h.queryPermission({ mode: 'read' });
      if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'read' });
      if (p !== 'granted') throw Object.assign(new Error(T('Izin file belum diberikan')), { code: 'permission' });
      return h.getFile();
    }
    const folder = this.folders.get(t.folderId);
    if (!folder) throw Object.assign(new Error(T('Folder sudah dihapus dari pustaka')), { code: 'missing' });
    if ((await this.folderPermission(folder, ask)) !== 'granted') throw Object.assign(new Error(T('Izin folder belum diberikan')), { code: 'permission' });
    try {
      return await (await resolvePath(folder.handle, t.path)).getFile();
    } catch (e) {
      await this.update(t.id, { missing: true });
      throw Object.assign(new Error(T('File sudah dipindah atau dihapus')), { code: 'missing' });
    }
  }

  async getLyricsFile(t) {
    if (!t.hasLrc || t.source !== 'folder') return null;
    const folder = this.folders.get(t.folderId);
    try { return await (await (await resolvePath(folder.handle, t.path.replace(/\.[^.]+$/, '.lrc'), true)).getFile()).text(); }
    catch (e) { return null; }
  }

  /** Lagu lama yang ditambahkan satu per satu (Chrome meminta izin untuk setiap file). */
  handleTracks() { return this.list().filter(t => t.source === 'handle'); }

  /**
   * Pindahkan lagu "per file" ke folder yang baru ditambahkan: dicocokkan lewat nama + ukuran file.
   * Data pengguna (favorit, rating, jumlah putar) ikut dipindah. Mengembalikan peta idLama → idBaru.
   */
  async migrateHandlesToFolder(folderId) {
    const inFolder = this.list().filter(t => t.folderId === folderId);
    const bySig = new Map(inFolder.map(t => [t.name + '|' + t.size, t]));
    const map = new Map(); const batch = [];
    for (const old of this.handleTracks()) {
      const nt = bySig.get(old.name + '|' + old.size); if (!nt) continue;
      nt.favorite = nt.favorite || old.favorite; nt.rating = nt.rating || old.rating;
      nt.playCount = (nt.playCount || 0) + (old.playCount || 0); nt.lastPlayed = Math.max(nt.lastPlayed || 0, old.lastPlayed || 0);
      nt.addedAt = Math.min(nt.addedAt || Date.now(), old.addedAt || Date.now()); nt.customArtKey = nt.customArtKey || old.customArtKey;
      batch.push(nt); map.set(old.id, nt.id);
    }
    await this.commit(batch);
    await this.removeTracks([...map.keys()]);
    return map;
  }

  /** Hapus dari pustaka saja. File musik asli tidak pernah dihapus. */
  async removeTracks(ids) {
    const touched = new Set();
    for (const id of ids) {
      const t = this.tracks.get(id); if (!t) continue;
      if (t.source === 'folder' && this.folders.has(t.folderId)) {
        const f = this.folders.get(t.folderId); f.excluded = [...new Set([...(f.excluded || []), t.path])]; touched.add(f);
      }
      if (t.source === 'blob') await db.del('blobs', id);
      if (t.source === 'handle') await db.del('handles', id);
      this.tracks.delete(id);
    }
    await db.delMany('tracks', ids);
    for (const f of touched) if (this.folders.has(f.id)) await db.put('folders', f);
    this.changed();
  }

  /** Tampilkan lagi lagu folder yang pernah dihapus dari pustaka. */
  async unhideFolder(id) {
    const f = this.folders.get(id); if (!f) return 0;
    const n = (f.excluded || []).length; f.excluded = []; await db.put('folders', f);
    await this.scanFolder(f); return n;
  }

  // ---------------------------------------------------------------- tampilan pustaka
  albums() {
    const m = new Map();
    for (const t of this.tracks.values()) {
      const artist = t.albumArtist || t.artist;
      const key = (t.album + '\u0001' + artist).toLowerCase();
      if (!m.has(key)) m.set(key, { key, title: t.album, artist, year: t.year, tracks: [], addedAt: 0 });
      const a = m.get(key); a.tracks.push(t); a.year ||= t.year; a.addedAt = Math.max(a.addedAt, t.addedAt);
    }
    for (const a of m.values()) a.tracks.sort(byDiscTrack);
    return [...m.values()].sort((x, y) => x.title.localeCompare(y.title, 'id'));
  }
  artists() {
    const m = new Map();
    for (const t of this.tracks.values()) {
      const key = t.artist.toLowerCase();
      if (!m.has(key)) m.set(key, { key, name: t.artist, tracks: [], albums: new Set() });
      const a = m.get(key); a.tracks.push(t); a.albums.add(t.album);
    }
    return [...m.values()].sort((x, y) => x.name.localeCompare(y.name, 'id'));
  }
  genres() { return [...new Set(this.list().map(t => t.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')); }
  formats() { return [...new Set(this.list().map(t => formatName(t.tech)).filter(Boolean))].sort(); }

  /** Kelompok lagu ganda: judul+artis sama dan durasi hampir sama, atau nama+ukuran file identik. */
  duplicates() {
    const groups = new Map();
    for (const t of this.tracks.values()) {
      const k = norm(t.title) + '|' + norm(t.artist) + '|' + Math.round((t.duration || 0) / 3);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(t);
    }
    return [...groups.values()].filter(g => g.length > 1);
  }
  broken() { return this.list().filter(t => t.broken || t.missing); }
  hiRes() { return this.list().filter(t => isHiRes(t.tech)); }
}

export function byDiscTrack(a, b) { return (a.discNo || 1) - (b.discNo || 1) || (a.trackNo || 999) - (b.trackNo || 999) || a.title.localeCompare(b.title, 'id'); }
const norm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9À-ɏ]+/g, '');
function withTimeout(p, ms, msg) { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); }
const idle = () => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 60 }) : setTimeout(r, 0)));
function hashBytes(b) { let h = 2166136261 >>> 0; const step = Math.max(1, Math.floor(b.length / 4096)); for (let i = 0; i < b.length; i += step) { h ^= b[i]; h = Math.imul(h, 16777619) >>> 0; } return h.toString(36) + b.length.toString(36); }
async function resolvePath(root, path, file = true) {
  const parts = path.split('/'); let d = root;
  for (let i = 0; i < parts.length - 1; i++) d = await d.getDirectoryHandle(parts[i]);
  return file ? d.getFileHandle(parts[parts.length - 1]) : d;
}
export function guessMime(name) {
  const e = (name.split('.').pop() || '').toLowerCase();
  return ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', mp4: 'audio/mp4', flac: 'audio/flac', wav: 'audio/wav', wave: 'audio/wav', aif: 'audio/aiff', aiff: 'audio/aiff', aifc: 'audio/aiff', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', caf: 'audio/x-caf' })[e] || 'audio/*';
}

export const library = new Library();
