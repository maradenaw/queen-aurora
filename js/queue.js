// Queen Aurora — logika antrean (murni, tanpa ketergantungan browser agar bisa diuji otomatis)
let seq = 0;
const key = () => 'q' + (++seq).toString(36) + Math.random().toString(36).slice(2, 5);

export class Queue {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.entries = [];   // urutan tampilan: [{k, id}]
    this.order = [];     // urutan putar (k) — sama dengan entries bila acak mati
    this.current = null; // k
    this.shuffle = false;
    this.repeat = 'off'; // 'off' | 'all' | 'one'
  }

  get length() { return this.entries.length; }
  get currentId() { const e = this.entries.find(x => x.k === this.current); return e ? e.id : null; }
  get currentIndex() { return this.entries.findIndex(x => x.k === this.current); }
  pos() { return this.order.indexOf(this.current); }

  /** Ganti antrean dengan daftar baru dan mulai dari indeks tertentu. */
  set(ids, start = 0) {
    this.entries = ids.map(id => ({ k: key(), id }));
    this.current = this.entries[Math.max(0, Math.min(start, ids.length - 1))]?.k ?? null;
    this.rebuild();
    return this.currentId;
  }

  rebuild() {
    const ks = this.entries.map(e => e.k);
    if (!this.shuffle) { this.order = ks; return; }
    const rest = ks.filter(k => k !== this.current);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    this.order = this.current ? [this.current, ...rest] : rest;
  }

  setShuffle(on) { this.shuffle = !!on; this.rebuild(); }
  setRepeat(mode) { this.repeat = ['off', 'all', 'one'].includes(mode) ? mode : 'off'; }

  /** Lagu berikutnya. auto=true berarti dipanggil karena lagu selesai (menghormati ulangi-satu). */
  peekNext(auto = false) {
    if (!this.order.length) return null;
    if (auto && this.repeat === 'one') return this.current;
    const p = this.pos() + 1;
    if (p < this.order.length) return this.order[p];
    // di akhir antrean: ulangi-semua kembali ke awal; tombol "berikutnya" manual juga kembali ke awal
    if (this.repeat === 'all' || !auto) return this.order[0];
    return null;
  }
  next(auto = false) {
    const k = this.peekNext(auto);
    if (k == null) return null;
    this.current = k;
    return this.currentId;
  }
  prev() {
    if (!this.order.length) return null;
    let p = this.pos() - 1;
    if (p < 0) p = this.repeat === 'all' ? this.order.length - 1 : 0;
    this.current = this.order[p];
    return this.currentId;
  }
  jump(index) { const e = this.entries[index]; if (!e) return null; this.current = e.k; if (this.shuffle) this.rebuild(); return e.id; }

  add(ids) { const ne = ids.map(id => ({ k: key(), id })); this.entries.push(...ne); this.order.push(...ne.map(e => e.k)); if (!this.current && ne[0]) this.current = ne[0].k; }
  addNext(ids) {
    const ne = ids.map(id => ({ k: key(), id }));
    const ci = this.currentIndex; this.entries.splice(ci + 1, 0, ...ne);
    const op = this.pos(); this.order.splice(op + 1, 0, ...ne.map(e => e.k));
    if (!this.current && ne[0]) this.current = ne[0].k;
  }
  remove(index) {
    const e = this.entries[index]; if (!e) return;
    if (e.k === this.current) { const nk = this.peekNext(false); this.current = nk === e.k ? null : nk; }
    this.entries.splice(index, 1); this.order = this.order.filter(k => k !== e.k);
    if (!this.entries.length) this.current = null;
  }
  move(from, to) {
    if (from === to || from < 0 || to < 0 || from >= this.entries.length || to >= this.entries.length) return;
    const [e] = this.entries.splice(from, 1); this.entries.splice(to, 0, e);
    if (!this.shuffle) this.order = this.entries.map(x => x.k);
  }
  clear() { this.entries = []; this.order = []; this.current = null; }
  /** Hapus lagu yang sudah tidak ada di pustaka. */
  prune(exists) { for (let i = this.entries.length - 1; i >= 0; i--) if (!exists(this.entries[i].id)) this.remove(i); }

  toJSON() { return { ids: this.entries.map(e => e.id), index: this.currentIndex, shuffle: this.shuffle, repeat: this.repeat, order: this.order.map(k => this.entries.findIndex(e => e.k === k)) }; }
  restore(s) {
    if (!s || !Array.isArray(s.ids)) return;
    this.entries = s.ids.map(id => ({ k: key(), id }));
    this.current = this.entries[s.index]?.k ?? this.entries[0]?.k ?? null;
    this.shuffle = !!s.shuffle; this.setRepeat(s.repeat);
    if (this.shuffle && Array.isArray(s.order) && s.order.length === this.entries.length) this.order = s.order.map(i => this.entries[i]?.k).filter(Boolean);
    else this.rebuild();
    if (this.order.length !== this.entries.length) this.rebuild();
  }
}
