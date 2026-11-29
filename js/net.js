// Queen Aurora — status jaringan untuk menu Streaming dan Radio.
// online = hijau, checking/weak = kuning, offline = merah.
const PROBE_EVERY = 20000, PROBE_TIMEOUT = 8000, SLOW = 2500, RETRY = 3000, STALL = 6000;

class Net extends EventTarget {
  constructor() {
    super();
    this.state = navigator.onLine === false ? 'offline' : 'checking';
    this.active = false; this.timer = null; this.seq = 0; this.fails = 0; this.retryT = null; this.stallT = null;
    addEventListener('offline', () => { this.fails = 2; this.set('offline'); });
    addEventListener('online', () => { this.set('checking'); this.probe(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.active) this.probe(); });
  }
  set(s) {
    if (s === this.state) return;
    const prev = this.state; this.state = s;
    this.dispatchEvent(new CustomEvent('change', { detail: { state: s, prev } }));
  }
  get up() { return this.state === 'online' || this.state === 'weak'; }
  /** Pemeriksaan berkala hanya selama menu Streaming/Radio terbuka. */
  watch(on) {
    if (on === this.active) return;
    this.active = on; clearInterval(this.timer); this.timer = null;
    if (on) { this.probe(); this.timer = setInterval(() => this.probe(), PROBE_EVERY); }
  }
  /** Cek nyata ke server (HEAD tidak melewati cache service worker). */
  async probe() {
    clearTimeout(this.retryT);
    if (navigator.onLine === false) { this.fails = 2; this.set('offline'); return; }
    const my = ++this.seq, t0 = performance.now(), ac = new AbortController();
    const to = setTimeout(() => ac.abort(), PROBE_TIMEOUT);
    if (this.state === 'offline') this.set('checking');
    let ok = false;
    try { const r = await fetch('./changelog.json?net=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: ac.signal }); ok = r.status > 0 && r.status < 500; } catch (e) { ok = false; }
    clearTimeout(to);
    if (my !== this.seq) return;
    if (ok) { this.fails = 0; this.set(performance.now() - t0 > SLOW ? 'weak' : 'online'); return; }
    this.fails++;
    if (this.fails >= 2) { this.set('offline'); return; }
    this.set('checking'); this.retryT = setTimeout(() => this.probe(), RETRY); // satu kali gagal: pastikan dulu
  }
  /** Laporan dari pemutar radio: tersendat lama → periksa jaringan. */
  stalled(on) {
    clearTimeout(this.stallT);
    if (!on) { if (this.state === 'weak') this.probe(); return; }
    this.stallT = setTimeout(async () => { await this.probe(); if (this.state === 'online') this.set('weak'); }, STALL);
  }
}
export const net = new Net();
