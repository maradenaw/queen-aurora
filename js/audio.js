// Queen Aurora — mesin audio adaptif
// Jalur "langsung"  : elemen audio → macOS/Windows/Android/iOS (tanpa pemrosesan aplikasi).
// Jalur "Web Audio" : elemen → preamp → normalisasi → EQ 10 band → balance → pelindung clipping → volume → keluaran.
// Radio selalu memakai jalur langsung (data audio siaran dari server lain tidak bisa diproses aplikasi web).
import { t as T } from './i18n.js';

export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_PRESETS = {
  'Flat':         [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Pop':          [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
  'Rock':         [5, 4, 2, -1, -2, -1, 2, 3, 4, 5],
  'Jazz':         [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  'Classical':    [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
  'Acoustic':     [3, 3, 2, 1, 1, 1, 2, 2, 2, 1],
  'Vocal':        [-2, -2, -1, 1, 3, 4, 4, 3, 1, 0],
  'Bass Boost':   [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  'Treble Boost': [0, 0, 0, 0, 0, 1, 2, 4, 5, 6],
};
export const PROFILES = {
  adaptive:   { name: 'Adaptive', desc: 'Memilih jalur otomatis. Di HP memakai jalur langsung (paling stabil untuk Bluetooth & layar terkunci); pemrosesan hanya aktif saat EQ, normalisasi, atau balance dinyalakan.' },
  standard:   { name: 'Standard', desc: 'Pemutaran langsung, paling hemat baterai/CPU. EQ & spektrum nonaktif.' },
  high:       { name: 'High Quality', desc: 'Menjaga karakter sumber; EQ hanya aktif bila Anda mengubahnya.' },
  audiophile: { name: 'Audiophile', desc: 'Jalur pemrosesan minimal + informasi teknis lengkap.' },
};

export const env = (() => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const iOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  return {
    iOS, android: /Android/.test(ua), mobile: iOS || /Android|Mobi/.test(ua),
    sinkId: typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype,
    ctxSinkId: typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype,
  };
})();

const dB = (g) => Math.pow(10, g / 20);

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

  /** Apakah profil saat ini mengizinkan jalur Web Audio (EQ, normalisasi, balance, spektrum). */
  graphAllowed() {
    const p = this.s.profile;
    if (typeof AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined') return false;
    if (p === 'standard') return false;
    if (p === 'adaptive' && env.iOS) return false; // iOS: jalur langsung agar musik tetap jalan saat layar terkunci
    return true;
  }
  /** Apakah ada pemrosesan yang memang diminta pengguna. */
  needsProcessing() {
    const s = this.s, eq = s.eq || EQ_PRESETS.Flat;
    return (s.eqEnabled && (eq.some(g => g !== 0) || (s.preamp || 0) !== 0)) || !!s.normalize || (s.balance || 0) !== 0;
  }
  /** Apakah jalur Web Audio dipakai sekarang.
   *  HP (Android) + Adaptive: jalur langsung seperti radio, karena Web Audio di HP mudah tersendat/terdengar tenggelam
   *  lewat Bluetooth atau saat layar mati. Web Audio baru dipakai bila EQ/normalisasi/balance dinyalakan. */
  wantGraph() {
    if (!this.graphAllowed()) return false;
    if (this.s.profile === 'adaptive' && env.mobile) return this.needsProcessing();
    return true;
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
      n.preamp = c.createGain();
      n.rg = c.createGain();
      n.eq = EQ_FREQS.map((f, i) => { const b = c.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.41; b.gain.value = 0; return b; });
      n.pan = c.createStereoPanner ? c.createStereoPanner() : null;
      n.limiter = c.createDynamicsCompressor();
      Object.assign(n.limiter, {}); n.limiter.threshold.value = -1; n.limiter.knee.value = 0; n.limiter.ratio.value = 20; n.limiter.attack.value = 0.003; n.limiter.release.value = 0.1;
      n.master = c.createGain();
      n.analyser = c.createAnalyser(); n.analyser.fftSize = 2048; n.analyser.smoothingTimeConstant = 0.78;
      n.master.connect(n.analyser); n.analyser.connect(c.destination);
      this.elNodes = new WeakMap();
    }
    for (const el of this.els) {
      if (this.elNodes.has(el)) continue;
      const src = this.ctx.createMediaElementSource(el); const g = this.ctx.createGain();
      src.connect(g); g.connect(this.nodes.bus); this.elNodes.set(el, g);
    }
    this.wire();
  }

  /** Susun rangkaian sesuai pengaturan. Jalur minimal = bus → volume → keluaran. */
  wire() {
    if (!this.nodes) return;
    const n = this.nodes;
    [n.bus, n.preamp, n.rg, ...n.eq, n.pan, n.limiter].filter(Boolean).forEach(x => { try { x.disconnect(); } catch (e) {} });
    const chain = [n.bus];
    const st = this.state();
    if (!st.minimal) {
      if (st.preampActive || st.eqActive) chain.push(n.preamp);
      if (st.rgActive) chain.push(n.rg);
      if (st.eqActive) chain.push(...n.eq);
      if (st.balanceActive && n.pan) chain.push(n.pan);
      if (st.limiterActive) chain.push(n.limiter);
    }
    chain.push(n.master);
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
  }

  /** Status pemrosesan sebenarnya (bukan klaim). */
  state() {
    const s = this.s; const eq = s.eq || EQ_PRESETS.Flat;
    const graph = this.graph && this.sourceKind === 'local';
    const minimal = graph && s.profile === 'audiophile' && s.minimalPath !== false;
    const eqActive = graph && !minimal && s.eqEnabled && eq.some(g => g !== 0);
    const preampActive = graph && !minimal && s.eqEnabled && (s.preamp || 0) !== 0;
    const rgActive = graph && !minimal && s.normalize && this.currentGain !== 0;
    const balanceActive = graph && !minimal && (s.balance || 0) !== 0;
    const limiterActive = graph && !minimal && s.clipGuard !== false && (eqActive || preampActive || rgActive);
    return { graph, minimal, eqActive, preampActive, rgActive, balanceActive, limiterActive };
  }

  applyAll() {
    // jalur menyesuaikan diri: mis. EQ dinyalakan di HP → pindah ke Web Audio; dimatikan lagi → kembali ke jalur langsung
    if (!this.building && this.wantGraph() !== this.graph) { this.build(this.wantGraph()); return; }
    this.applyEQ(); this.applyBalance(); this.applyGain(); this.wire(); this.emit('state', this.state()); }

  applyEQ() {
    if (!this.nodes) return;
    const eq = this.s.eq || EQ_PRESETS.Flat; const t = this.ctx.currentTime;
    this.nodes.eq.forEach((b, i) => b.gain.setTargetAtTime(this.s.eqEnabled ? eq[i] : 0, t, 0.02));
    // pelindung clipping: kurangi preamp sebesar penguatan band tertinggi
    let pre = this.s.eqEnabled ? (this.s.preamp || 0) : 0;
    if (this.s.clipGuard !== false && this.s.eqEnabled) pre -= Math.max(0, ...eq);
    this.nodes.preamp.gain.setTargetAtTime(dB(pre), t, 0.02);
  }
  applyBalance() { if (this.nodes && this.nodes.pan) this.nodes.pan.pan.value = Math.max(-1, Math.min(1, this.s.balance || 0)); }
  applyGain() {
    if (!this.nodes) return;
    const g = Math.max(-15, Math.min(10, this.currentGain || 0));
    this.nodes.rg.gain.value = this.s.normalize ? dB(g) : 1;
  }
  setTrackGain(db) { this.currentGain = (typeof db === 'number' && isFinite(db)) ? db : 0; this.applyGain(); this.wire(); this.emit('state', this.state()); }

  setProfile(p) { this.s.profile = p; this.applyAll(); }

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
    const can = this.graphAllowed() && kind === 'local'; // bisa diaktifkan (jalur pindah otomatis saat dinyalakan)
    return {
      eq: can, balance: can && !!(this.nodes ? this.nodes.pan : true), normalization: can,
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
      lines.push(T('Radio: diputar langsung oleh sistem. EQ & spektrum tidak tersedia untuk siaran dari server lain.'));
      return lines;
    }
    if (!st.graph) lines.push(T('Jalur langsung: audio diteruskan ke sistem tanpa pemrosesan aplikasi.'));
    else if (st.minimal) lines.push(T('Jalur minimal: hanya pengaturan volume (Web Audio, 32-bit float).'));
    else {
      const p = [];
      if (st.eqActive) p.push(T('EQ 10 band')); if (st.preampActive) p.push('preamp'); if (st.rgActive) p.push(T('normalisasi ReplayGain {x} dB', { x: (this.currentGain > 0 ? '+' : '') + this.currentGain.toFixed(1) }));
      if (st.balanceActive) p.push('balance'); if (st.limiterActive) p.push(T('pelindung clipping'));
      lines.push('Web Audio (32-bit float)' + (p.length ? ': ' + p.join(', ') : ': ' + T('tanpa efek aktif')));
    }
    if (this.s.normalize && st.graph && !st.rgActive && !st.minimal) lines.push(T('Normalisasi: lagu ini tidak memiliki tag ReplayGain, jadi volumenya tidak diubah.'));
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
