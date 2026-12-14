// Queen Aurora — mesin audio
// Standard   : elemen audio → sistem operasi (tanpa pemrosesan aplikasi). Paling stabil, termasuk lewat Bluetooth & layar terkunci.
// Audiophile : elemen → volume → keluaran (Web Audio, jalur minimal) + spektrum & informasi teknis. Suara tidak diubah.
// Radio selalu memakai jalur langsung (data audio siaran dari server lain tidak bisa diproses aplikasi web).
import { t as T } from './i18n.js';

export const PROFILES = {
  standard:   { name: 'Standard', desc: 'Diputar langsung oleh sistem: paling stabil (termasuk lewat Bluetooth dan saat layar terkunci) dan paling hemat baterai.' },
  audiophile: { name: 'Audiophile', desc: 'Jalur minimal tanpa mengubah suara (hanya volume), ditambah spektrum visual dan informasi teknis lengkap.' },
};
/** Profil lama (Adaptive, High Quality) dipindah ke Standard. */
export const normProfile = (p) => (PROFILES[p] ? p : 'standard');

export const env = (() => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const iOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  return {
    iOS, android: /Android/.test(ua), mobile: iOS || /Android|Mobi/.test(ua),
    sinkId: typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype,
    ctxSinkId: typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype,
  };
})();

export class AudioEngine extends EventTarget {
  constructor(settings) {
    super();
    this.s = settings; // objek pengaturan bersama (lihat app.js)
    this.ctx = null; this.nodes = null;
    this.els = []; this.active = 0; this.graph = false;
    this.fade = [1, 1]; this.volume = settings.volume ?? 0.8; this.muted = false;
    this.sourceKind = 'local'; // 'local' | 'radio'
    this.currentGain = 0; // ReplayGain dB untuk lagu saat ini
    this.radioEl = this.makeEl(true);
    this.build(this.wantGraph());
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => this.onDeviceChange());
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  /** Jalur Web Audio hanya untuk profil Audiophile. */
  wantGraph() {
    if (typeof AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined') return false;
    return normProfile(this.s.profile) === 'audiophile';
  }

  makeEl(radio = false) {
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = radio ? null : 'anonymous';
    el.setAttribute('playsinline', '');
    if (!radio) {
      for (const ev of ['timeupdate', 'ended', 'play', 'pause', 'error', 'loadedmetadata', 'waiting', 'playing', 'durationchange', 'seeked']) {
        el.addEventListener(ev, (e) => { if (this.els[this.active] === el && this.sourceKind === 'local') this.emit(ev, e); });
      }
    } else {
      for (const ev of ['play', 'pause', 'error', 'waiting', 'playing']) el.addEventListener(ev, (e) => { if (this.sourceKind === 'radio') this.emit('radio-' + ev, e); });
    }
    return el;
  }

  /** (Re)bangun elemen dan jalur. Dipanggil saat profil berubah. */
  build(graph) {
    this.building = true;
    const prev = this.els[this.active];
    const state = prev ? { src: prev.src, t: prev.currentTime, playing: !prev.paused } : null;
    this.els.forEach(el => { el.pause(); el.removeAttribute('src'); el.load(); });
    this.els = [this.makeEl(), this.makeEl()]; this.active = 0; this.fade = [1, 1];
    this.graph = graph;
    if (graph) this.ensureGraph();
    this.applyVolume(); this.applyAll(); this.building = false;
    if (this.s.outputId) this.setOutput(this.s.outputId, true);
    if (state && state.src) {
      const el = this.els[0]; el.src = state.src;
      el.addEventListener('loadedmetadata', () => { try { el.currentTime = state.t; } catch (e) {} if (state.playing) this.play(); }, { once: true });
    }
    this.emit('graph', graph);
  }

  ensureGraph() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      const c = this.ctx;
      const n = this.nodes = {};
      n.bus = c.createGain();
      n.master = c.createGain();
      n.analyser = c.createAnalyser(); n.analyser.fftSize = 2048; n.analyser.smoothingTimeConstant = 0.78;
      n.bus.connect(n.master); n.master.connect(n.analyser); n.analyser.connect(c.destination);
      this.elNodes = new WeakMap();
    }
    for (const el of this.els) {
      if (this.elNodes.has(el)) continue;
      const src = this.ctx.createMediaElementSource(el); const g = this.ctx.createGain();
      src.connect(g); g.connect(this.nodes.bus); this.elNodes.set(el, g);
    }
  }

  /** Status pemrosesan sebenarnya (bukan klaim). */
  state() { const graph = this.graph && this.sourceKind === 'local'; return { graph, minimal: graph }; }

  applyAll() {
    if (!this.building && this.wantGraph() !== this.graph) { this.build(this.wantGraph()); return; }
    this.emit('state', this.state());
  }
  /** ReplayGain tidak lagi dipakai (suara selalu asli); nilai disimpan hanya untuk informasi. */
  setTrackGain(db) { this.currentGain = (typeof db === 'number' && isFinite(db)) ? db : 0; }

  setProfile(p) { this.s.profile = normProfile(p); this.applyAll(); }

  // ---------------------------------------------------------------- volume & fade
  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); this.applyVolume(); }
  setMuted(m) { this.muted = m; this.applyVolume(); }
  applyVolume() {
    const v = this.muted ? 0 : this.volume;
    const curve = v * v; // kurva lebih alami untuk telinga
    if (this.graph && this.nodes) {
      this.nodes.master.gain.value = curve;
      this.els.forEach((el, i) => { el.volume = 1; const g = this.elNodes.get(el); if (g && !this.ramping) g.gain.value = this.fade[i]; });
    } else this.els.forEach((el, i) => { el.volume = Math.max(0, Math.min(1, curve * this.fade[i])); });
    this.radioEl.volume = curve;
  }

  get el() { return this.els[this.active]; }
  get other() { return this.els[1 - this.active]; }

  async resume() { if (this.ctx && this.ctx.state !== 'running') { try { await this.ctx.resume(); } catch (e) {} } }

  load(url, { autoplay = true, startAt = 0 } = {}) {
    this.stopRadio();
    this.sourceKind = 'local';
    this.cancelFade();
    this.other.pause();
    const el = this.el; this.fade[this.active] = 1; this.applyVolume();
    el.src = url;
    if (startAt > 0) el.addEventListener('loadedmetadata', () => { try { el.currentTime = startAt; } catch (e) {} }, { once: true });
    if (autoplay) this.play(); else el.load();
    this.emit('state', this.state());
  }

  /** Siapkan lagu berikutnya di elemen cadangan (untuk crossfade/transisi cepat). */
  preload(url) { const o = this.other; if (o.src !== url) { o.src = url; o.load(); } }
  preloadedUrl() { return this.other.src; }

  /** Pindah ke elemen cadangan; dengan crossfade bila detik > 0. */
  swap(seconds = 0) {
    const from = this.active, to = 1 - from;
    this.active = to;
    const inc = this.els[to], out = this.els[from];
    this.cancelFade();
    const gin = this.graph && this.elNodes && this.elNodes.get(inc), gout = this.graph && this.elNodes && this.elNodes.get(out);
    if (seconds > 0 && !env.iOS && gin && gout) {
      // crossfade di jalur Web Audio: dijadwalkan di utas audio, tetap mulus walau layar mati
      const t = this.ctx.currentTime; this.ramping = true;
      gin.gain.cancelScheduledValues(t); gin.gain.setValueAtTime(0, t); gin.gain.linearRampToValueAtTime(1, t + seconds);
      gout.gain.cancelScheduledValues(t); gout.gain.setValueAtTime(gout.gain.value, t); gout.gain.linearRampToValueAtTime(0, t + seconds);
      this.fade[to] = 1; this.fade[from] = 1; inc.play().catch(() => {});
      this.fadeTimer = setTimeout(() => { this.cancelFade(); out.pause(); }, seconds * 1000 + 150);
    } else if (seconds > 0 && !env.iOS) {
      this.fade[to] = 0; this.applyVolume(); inc.play().catch(() => {});
      const t0 = performance.now();
      this.fadeTimer = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / (seconds * 1000));
        this.fade[to] = k; this.fade[from] = 1 - k; this.applyVolume();
        if (k >= 1) { this.cancelFade(); out.pause(); this.fade[from] = 1; this.applyVolume(); }
      }, 40);
    } else {
      out.pause(); this.fade[to] = 1; this.applyVolume(); inc.play().catch(() => {});
    }
    this.emit('swap'); this.emit('state', this.state());
  }
  cancelFade() {
    if (this.fadeTimer) { clearInterval(this.fadeTimer); clearTimeout(this.fadeTimer); this.fadeTimer = null; }
    if (this.ramping) {
      this.ramping = false;
      const t = this.ctx.currentTime;
      this.els.forEach(el => { const g = this.elNodes.get(el); if (g) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(1, t); } });
      this.fade = [1, 1]; this.applyVolume();
    }
  }

  async play() {
    await this.resume();
    const el = this.sourceKind === 'radio' ? this.radioEl : this.el;
    try { await el.play(); } catch (e) { if (e.name !== 'AbortError') this.emit('play-error', e); }
  }
  pause() { (this.sourceKind === 'radio' ? this.radioEl : this.el).pause(); this.other.pause(); this.cancelFade(); }
  get paused() { return this.sourceKind === 'radio' ? this.radioEl.paused : this.el.paused; }
  get currentTime() { return this.el.currentTime || 0; }
  set currentTime(t) { try { this.el.currentTime = t; } catch (e) {} }
  get duration() { return this.el.duration; }
  stopLocal() { this.els.forEach(el => el.pause()); }

  // ---------------------------------------------------------------- radio
  async playRadio(url) {
    this.stopLocal(); this.cancelFade(); this.stopRadio();
    this.sourceKind = 'radio';
    this.applyVolume();
    const hls = /\.m3u8(\?|$)/i.test(url);
    // HLS (.m3u8): Safari, Android & Chrome terbaru memutarnya langsung; selain itu memakai hls.js (dimuat hanya saat dibutuhkan)
    if (hls && !this.radioEl.canPlayType('application/vnd.apple.mpegurl')) {
      try {
        await loadHlsJs();
        if (window.Hls && window.Hls.isSupported()) {
          this.hls = new window.Hls({ lowLatencyMode: false });
          this.hls.on(window.Hls.Events.ERROR, (e, d) => { if (d.fatal) this.emit('radio-error'); });
          this.hls.loadSource(url); this.hls.attachMedia(this.radioEl);
          this.play(); this.emit('state', this.state()); return;
        }
      } catch (e) { this.emit('radio-error'); return; }
    }
    this.radioEl.src = url;
    this.play();
    this.emit('state', this.state());
  }
  stopRadio() {
    if (this.hls) { try { this.hls.destroy(); } catch (e) {} this.hls = null; }
    if (this.radioEl.src) { this.radioEl.pause(); this.radioEl.removeAttribute('src'); this.radioEl.load(); }
  }

  // ---------------------------------------------------------------- kemampuan per sumber
  capabilities(kind = this.sourceKind) {
    const graph = this.graph && kind === 'local';
    return {
      spectrum: graph, waveform: graph, ambient: true, albumArt: kind === 'local',
      crossfade: kind === 'local' && !env.iOS, deviceSelect: env.sinkId || env.ctxSinkId,
      techInfo: kind === 'local',
    };
  }
  get analyser() { return (this.graph && this.sourceKind === 'local' && this.nodes) ? this.nodes.analyser : null; }

  outputInfo() {
    const c = this.ctx;
    return {
      path: this.sourceKind === 'radio' ? 'radio' : this.graph ? 'webaudio' : 'direct',
      sampleRate: c ? c.sampleRate : null,
      channels: c ? c.destination.maxChannelCount : null,
      latency: c ? (c.outputLatency || c.baseLatency || null) : null,
    };
  }

  /** Daftar ringkas pemrosesan yang benar-benar terjadi, untuk ditampilkan apa adanya. */
  processingReport(track) {
    const st = this.state(), out = this.outputInfo(), lines = [];
    if (this.sourceKind === 'radio') {
      lines.push(T('Radio: diputar langsung oleh sistem. Spektrum tidak tersedia untuk siaran dari server lain.'));
      return lines;
    }
    if (!st.graph) lines.push(T('Jalur langsung: audio diteruskan ke sistem tanpa pemrosesan aplikasi.'));
    else lines.push(T('Jalur minimal: hanya pengaturan volume (Web Audio, 32-bit float).'));
    const sr = track?.tech?.sampleRate;
    if (st.graph && out.sampleRate && sr) {
      lines.push(sr === out.sampleRate ? T('Tanpa resampling di aplikasi ({x}).', { x: fmtRate(sr) }) : T('Resampling {a} → {b} (mengikuti keluaran sistem).', { a: fmtRate(sr), b: fmtRate(out.sampleRate) }));
    } else if (!st.graph && sr) lines.push(T('Sumber {x}; konversi ke perangkat keluaran ditangani sistem operasi.', { x: fmtRate(sr) }));
    lines.push(T('Bit-perfect/akses eksklusif DAC: tidak tersedia di aplikasi web; suara selalu melewati mixer sistem.'));
    return lines;
  }

  // ---------------------------------------------------------------- perangkat keluaran
  async devices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput'); } catch (e) { return []; }
  }
  /** Chrome hanya menampilkan nama perangkat setelah izin mikrofon pernah diberikan. Mikrofon langsung dimatikan lagi. */
  async unlockDeviceNames() {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    st.getTracks().forEach(t => t.stop());
  }
  async setOutput(id, silent = false) {
    try {
      if (this.graph && this.ctx && env.ctxSinkId) await this.ctx.setSinkId(id || '');
      else if (env.sinkId) for (const el of this.els) await el.setSinkId(id || '');
      if (env.sinkId) await this.radioEl.setSinkId(id || '');
      this.s.outputId = id || '';
      if (!silent) this.emit('output', id);
      return true;
    } catch (e) { if (!silent) this.emit('output-error', e); return false; }
  }
  /** Bangun ulang AudioContext (mis. setelah Bluetooth tersambung/terputus) agar tidak memakai format keluaran lama. */
  resetGraph() {
    if (!this.ctx) return;
    const old = this.ctx; this.cancelFade();
    this.ctx = null; this.nodes = null; this.elNodes = null;
    if (this.graph) this.build(true);
    try { old.close(); } catch (e) {}
  }
  async onDeviceChange() {
    if (env.mobile && this.graph && this.ctx) this.resetGraph();
    const list = await this.devices();
    if (this.s.outputId && !list.some(d => d.deviceId === this.s.outputId)) {
      await this.setOutput('', true);
      this.emit('device-lost');
    }
    this.emit('devices', list);
  }
}

let hlsP = null;
function loadHlsJs() {
  if (window.Hls) return Promise.resolve();
  return hlsP ||= new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js'; sc.onload = res; sc.onerror = () => { hlsP = null; rej(new Error('hls.js')); }; document.head.appendChild(sc); });
}

export const fmtRate = (r) => r ? `${+(r / 1000).toFixed(1)} kHz` : '—';
