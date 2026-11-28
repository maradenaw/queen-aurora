// Queen Aurora — playlist biasa, smart playlist, impor/ekspor M3U
import { db, uid } from './db.js';
import { library } from './library.js';
import { isHiRes } from './metadata.js';
import { t as T } from './i18n.js';

export const SMART = [
  { id: 'smart:recent-added', name: 'Baru Ditambahkan', icon: 'sparkle', fn: (all) => all.filter(t => !t.missing).sort((a, b) => b.addedAt - a.addedAt).slice(0, 100) },
  { id: 'smart:most-played', name: 'Paling Sering Diputar', icon: 'flame', fn: (all) => all.filter(t => t.playCount > 0).sort((a, b) => b.playCount - a.playCount).slice(0, 100) },
  { id: 'smart:top-rated', name: 'Rating Tertinggi', icon: 'star', fn: (all) => all.filter(t => t.rating >= 4).sort((a, b) => b.rating - a.rating || b.playCount - a.playCount) },
  { id: 'smart:hires', name: 'Hi-Res', icon: 'wave', fn: (all) => all.filter(t => isHiRes(t.tech)) },
  { id: 'smart:never', name: 'Belum Pernah Diputar', icon: 'circle', fn: (all) => all.filter(t => !t.playCount && !t.broken && !t.missing) },
];

class Playlists extends EventTarget {
  constructor() { super(); this.items = new Map(); }
  changed() { this.dispatchEvent(new Event('change')); }
  async load() { (await db.all('playlists')).forEach(p => this.items.set(p.id, p)); this.changed(); }
  list() { return [...this.items.values()].sort((a, b) => a.name.localeCompare(b.name, 'id')); }
  get(id) { return this.items.get(id); }
  async save(p) { p.updatedAt = Date.now(); this.items.set(p.id, p); await db.put('playlists', p); this.changed(); }
  async create(name, trackIds = []) { const p = { id: uid(), name: name.trim() || 'Playlist baru', trackIds: [...trackIds], createdAt: Date.now() }; await this.save(p); return p; }
  async rename(id, name) { const p = this.get(id); if (p && name.trim()) { p.name = name.trim(); await this.save(p); } }
  async remove(id) { this.items.delete(id); await db.del('playlists', id); this.changed(); }
  async add(id, trackIds) { const p = this.get(id); if (!p) return 0; const before = p.trackIds.length; p.trackIds.push(...trackIds.filter(t => !p.trackIds.includes(t))); await this.save(p); return p.trackIds.length - before; }
  async removeAt(id, index) { const p = this.get(id); if (!p) return; p.trackIds.splice(index, 1); await this.save(p); }
  async move(id, from, to) { const p = this.get(id); if (!p || from === to) return; const [x] = p.trackIds.splice(from, 1); p.trackIds.splice(to, 0, x); await this.save(p); }

  /** Lagu dalam playlist. Lagu yang hilang tetap disimpan (ditandai), agar playlist tidak rusak saat file dipindah. */
  tracksOf(id) {
    const sm = SMART.find(s => s.id === id);
    if (sm) return sm.fn(library.list());
    const p = this.get(id); if (!p) return [];
    return p.trackIds.map(tid => library.get(tid) || { id: tid, title: T('(lagu tidak ditemukan)'), artist: '—', album: '—', missing: true, ghost: true });
  }

  async replaceIds(map) {
    for (const p of this.items.values()) {
      if (!p.trackIds.some(id => map.has(id))) continue;
      p.trackIds = [...new Set(p.trackIds.map(id => map.get(id) || id))];
      await this.save(p);
    }
  }

  toM3U(id) {
    const name = SMART.find(s => s.id === id)?.name || this.get(id)?.name || 'Playlist';
    const lines = ['#EXTM3U', `#PLAYLIST:${name}`];
    for (const t of this.tracksOf(id)) {
      if (t.ghost) continue;
      lines.push(`#EXTINF:${Math.round(t.duration || -1)},${t.artist} - ${t.title}`);
      lines.push(t.path || t.name);
    }
    return { name, text: lines.join('\n') + '\n' };
  }

  /** Impor M3U: cocokkan dengan pustaka berdasarkan jalur/nama file, lalu judul+artis. */
  async fromM3U(text, fallbackName) {
    const all = library.list();
    const byPath = new Map(), byName = new Map(), byTA = new Map();
    for (const t of all) {
      if (t.path) byPath.set(t.path.toLowerCase(), t);
      byName.set((t.name || '').toLowerCase(), t);
      byTA.set((t.artist + ' - ' + t.title).toLowerCase(), t);
    }
    let name = fallbackName, info = null; const ids = []; let miss = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line) continue;
      if (line.startsWith('#PLAYLIST:')) { name = line.slice(10).trim() || name; continue; }
      if (line.startsWith('#EXTINF:')) { info = line.replace(/^#EXTINF:[^,]*,/, '').trim().toLowerCase(); continue; }
      if (line.startsWith('#')) continue;
      const p = line.replace(/\\/g, '/').replace(/^file:\/\//, ''); const base = decodeURIComponent(p.split('/').pop()).toLowerCase();
      const hit = byPath.get(p.toLowerCase()) || [...byPath.entries()].find(([k]) => p.toLowerCase().endsWith('/' + k) || k.endsWith('/' + base))?.[1] || byName.get(base) || (info && byTA.get(info));
      if (hit) ids.push(hit.id); else miss++;
      info = null;
    }
    const pl = await this.create(name || 'Playlist impor', ids);
    return { playlist: pl, matched: ids.length, missing: miss };
  }
}

export const playlists = new Playlists();
