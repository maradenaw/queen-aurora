// Queen Aurora — mesin visualisasi
// Mode: spectrum, waveform, ambient, artwork, auto, off.
// Spektrum & gelombang membaca data audio sungguhan; bila tidak tersedia, aplikasi memberi tahu dan memakai mode Ambient.
import { t as T } from './i18n.js';

const THEMES = {
  aurora: [[143, 107, 255], [79, 125, 255], [232, 201, 135]],
  gold:   [[243, 220, 166], [199, 154, 75], [143, 107, 255]],
  purple: [[185, 140, 255], [123, 92, 255], [79, 125, 255]],
  ice:    [[120, 220, 255], [79, 125, 255], [200, 230, 255]],
};
const QUALITY = { low: { fps: 30, dpr: 1, bars: 32 }, balanced: { fps: 50, dpr: 1.5, bars: 56 }, high: { fps: 60, dpr: 2, bars: 96 } };
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export class Visualizer {
  constructor(canvas, engine, settings) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.engine = engine; this.s = settings;
    this.art = null; this.artImg = null; this.palette = null;
    this.running = false; this.last = 0; this.t = 0; this.peaks = []; this.level = 0;
    this.status = '';
    this.loop = this.loop.bind(this);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.running) requestAnimationFrame(this.loop); });
  }
  q() { return QUALITY[this.s.visQuality] || QUALITY.balanced; }
  resize() {
    const r = this.c.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, this.q().dpr);
    this.w = Math.max(1, Math.round(r.width * dpr)); this.h = Math.max(1, Math.round(r.height * dpr));
    if (this.c.width !== this.w || this.c.height !== this.h) { this.c.width = this.w; this.c.height = this.h; }
    this.dpr = dpr;
  }
  colors() {
    if (this.s.visTheme === 'art' && this.palette) return this.palette;
    return THEMES[this.s.visTheme] || THEMES.aurora;
  }
  setArt(url, palette) {
    this.palette = palette || null;
    if (!url) { this.artImg = null; return; }
    const img = new Image(); img.onload = () => { this.artImg = img; }; img.src = url;
  }
  start() { if (this.running) return; this.running = true; this.resize(); requestAnimationFrame(this.loop); }
  stop() { this.running = false; }

  /** Mode efektif + pesan jujur bila mode yang dipilih tidak bisa jalan untuk sumber ini. */
  effectiveMode() {
    const m = this.s.visMode || 'auto'; const an = this.engine.analyser;
    if (m === 'off') return { mode: 'off', note: '' };
    if (m === 'auto') return { mode: an ? 'spectrum' : 'ambient', note: '' };
    if ((m === 'spectrum' || m === 'waveform') && !an) {
      const radio = this.engine.sourceKind === 'radio', spec = m === 'spectrum';
      return { mode: 'ambient', note: T(radio ? (spec ? 'Mode Spektrum tidak tersedia karena siaran radio tidak memberi akses data audio. Menampilkan Ambient.' : 'Mode Gelombang tidak tersedia karena siaran radio tidak memberi akses data audio. Menampilkan Ambient.') : (spec ? 'Mode Spektrum tidak tersedia karena profil audio saat ini memakai jalur langsung (Standard). Menampilkan Ambient.' : 'Mode Gelombang tidak tersedia karena profil audio saat ini memakai jalur langsung (Standard). Menampilkan Ambient.')) };
    }
    if (m === 'artwork' && !this.artImg) return { mode: 'ambient', note: '' };
    return { mode: m, note: '' };
  }

  loop(now) {
    if (!this.running || document.hidden) return;
    requestAnimationFrame(this.loop);
    if (!this.c.offsetParent && !document.fullscreenElement) return; // tidak terlihat: hemat CPU/GPU
    const interval = 1000 / this.q().fps;
    if (now - this.last < interval - 1) return;
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.t += dt;
    if (!this.w) this.resize();
    const { mode, note } = this.effectiveMode();
    if (note !== this.status) { this.status = note; this.onStatus && this.onStatus(note); }
    const an = this.engine.analyser; const playing = !this.engine.paused;
    // tingkat energi (untuk mode yang reaktif)
    if (an && playing) {
      if (!this.fbuf || this.fbuf.length !== an.frequencyBinCount) { this.fbuf = new Uint8Array(an.frequencyBinCount); this.tbuf = new Uint8Array(an.fftSize); }
      an.getByteFrequencyData(this.fbuf);
      let sum = 0; const n = Math.min(64, this.fbuf.length); for (let i = 0; i < n; i++) sum += this.fbuf[i];
      this.level += ((sum / n / 255) - this.level) * 0.25;
    } else this.level += ((playing ? 0.35 + 0.08 * Math.sin(this.t * 1.7) : 0.12) - this.level) * 0.05;
    const g = this.g; g.clearRect(0, 0, this.w, this.h);
    if (mode === 'off') return;
    if (mode === 'spectrum') this.drawSpectrum(an);
    else if (mode === 'waveform') this.drawWave(an);
    else if (mode === 'artwork') this.drawArtwork();
    else this.drawAmbient();
  }

  drawSpectrum(an) {
    const g = this.g, w = this.w, h = this.h, cols = this.colors();
    const bars = this.q().bars, sens = this.s.visSensitivity ?? 1, inten = this.s.visIntensity ?? 1;
    const data = this.fbuf, nyq = (this.engine.ctx?.sampleRate || 48000) / 2;
    const gap = Math.max(1, w / bars * 0.22), bw = w / bars - gap;
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, rgba(cols[0], 0.95)); grad.addColorStop(0.6, rgba(cols[1], 0.95)); grad.addColorStop(1, rgba(cols[2], 0.95));
    g.fillStyle = grad;
    for (let i = 0; i < bars; i++) {
      const f0 = 30 * Math.pow(16000 / 30, i / bars), f1 = 30 * Math.pow(16000 / 30, (i + 1) / bars);
      const a = Math.floor(f0 / nyq * data.length), b = Math.max(a + 1, Math.floor(f1 / nyq * data.length));
      let m = 0; for (let k = a; k < b && k < data.length; k++) m = Math.max(m, data[k]);
      const v = Math.min(1, Math.pow(m / 255, 1.6 - 0.5 * sens) * (0.6 + 0.5 * inten));
      const bh = v * h * 0.92;
      const x = i * (bw + gap) + gap / 2;
      this.peaks[i] = Math.max(bh, (this.peaks[i] || 0) - h * 0.012);
      roundRect(g, x, h - bh, bw, bh, Math.min(bw / 2, 6 * this.dpr));
      if (this.peaks[i] > 4 * this.dpr) g.fillRect(x, h - this.peaks[i] - 3 * this.dpr, bw, 2 * this.dpr);
    }
  }

  drawWave(an) {
    const g = this.g, w = this.w, h = this.h, cols = this.colors();
    an.getByteTimeDomainData(this.tbuf);
    const amp = (this.s.visSensitivity ?? 1) * (0.7 + 0.6 * (this.s.visIntensity ?? 1));
    g.lineWidth = 2.5 * this.dpr; g.lineJoin = 'round';
    const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, rgba(cols[0], 1)); grad.addColorStop(0.5, rgba(cols[1], 1)); grad.addColorStop(1, rgba(cols[2], 1));
    g.strokeStyle = grad; g.shadowColor = rgba(cols[0], 0.6); g.shadowBlur = 14 * this.dpr;
    g.beginPath();
    const step = Math.max(1, Math.floor(this.tbuf.length / (w / (2 * this.dpr))));
    for (let i = 0, x = 0; i < this.tbuf.length; i += step, x = i / this.tbuf.length * w) {
      const y = h / 2 + ((this.tbuf[i] - 128) / 128) * h * 0.42 * amp;
      i === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke(); g.shadowBlur = 0;
    if (this.s.visTimeline !== false) { // garis waktu
      const d = this.engine.duration, p = d ? this.engine.currentTime / d : 0;
      g.fillStyle = rgba(cols[2], 0.25); g.fillRect(0, h - 3 * this.dpr, w, 3 * this.dpr);
      g.fillStyle = rgba(cols[2], 0.9); g.fillRect(0, h - 3 * this.dpr, w * p, 3 * this.dpr);
    }
  }

  drawAmbient() {
    const g = this.g, w = this.w, h = this.h, cols = this.colors(), t = this.t, lv = this.level, inten = this.s.visIntensity ?? 1;
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0d0c12'); bg.addColorStop(1, '#14121c');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    const bands = 4;
    for (let b = 0; b < bands; b++) {
      const c = cols[b % cols.length]; const yBase = h * (0.35 + b * 0.12);
      const speed = 0.12 + b * 0.05, ampl = h * (0.07 + 0.05 * inten) * (0.6 + lv);
      const grad = g.createLinearGradient(0, yBase - ampl * 2, 0, yBase + ampl * 2);
      grad.addColorStop(0, rgba(c, 0)); grad.addColorStop(0.5, rgba(c, 0.10 + 0.10 * inten * (0.5 + lv))); grad.addColorStop(1, rgba(c, 0));
      g.fillStyle = grad; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += Math.max(8, w / 90)) {
        const y = yBase + Math.sin(x / w * 6 + t * speed * 6 + b) * ampl + Math.sin(x / w * 13 - t * speed * 4) * ampl * 0.35;
        g.lineTo(x, y);
      }
      g.lineTo(w, h); g.closePath(); g.fill();
    }
    // titik cahaya halus
    for (let i = 0; i < 18; i++) {
      const x = (Math.sin(i * 91.7 + t * 0.05) * 0.5 + 0.5) * w, y = (Math.cos(i * 37.3 + t * 0.04) * 0.5 + 0.5) * h * 0.8;
      g.fillStyle = rgba(cols[2], 0.05 + 0.05 * Math.sin(t + i)); g.beginPath(); g.arc(x, y, (1 + (i % 3)) * this.dpr, 0, 7); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  drawArtwork() {
    const g = this.g, w = this.w, h = this.h, img = this.artImg, cols = this.palette || this.colors(), lv = this.level;
    g.save();
    if ('filter' in g) g.filter = 'blur(40px) saturate(1.3)';
    const s = Math.max(w / img.width, h / img.height) * (1.15 + 0.03 * Math.sin(this.t * 0.3));
    g.globalAlpha = 0.85; g.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    g.restore();
    const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, rgba(cols[0], 0.08 + 0.15 * lv * (this.s.visIntensity ?? 1))); vg.addColorStop(1, 'rgba(8,8,12,0.85)');
    g.fillStyle = vg; g.fillRect(0, 0, w, h);
    const size = Math.min(w, h) * 0.55 * (1 + 0.025 * lv);
    g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 40 * this.dpr;
    roundRect(g, (w - size) / 2, (h - size) / 2, size, size, 18 * this.dpr); g.clip();
    g.drawImage(img, (w - size) / 2, (h - size) / 2, size, size); g.restore();
  }
}

function roundRect(g, x, y, w, h, r) {
  if (h <= 0 || w <= 0) return; r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.arcTo(x, y, x + r, y, r); g.closePath(); g.fill();
}

/** Ambil 3 warna dominan dari sampul album (untuk tema "Warna sampul"). */
export async function paletteFromUrl(url) {
  if (!url) return null;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data;
    const buckets = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2]; const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      const sat = mx ? (mx - mn) / mx : 0; if (mx < 40) continue;
      const k = (r >> 5) << 6 | (gg >> 5) << 3 | (b >> 5);
      const e = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0, s: 0 }; e.n++; e.r += r; e.g += gg; e.b += b; e.s += sat; buckets.set(k, e);
    }
    const arr = [...buckets.values()].map(e => ({ c: [e.r / e.n | 0, e.g / e.n | 0, e.b / e.n | 0], score: e.n * (0.3 + e.s / e.n) })).sort((a, b) => b.score - a.score);
    if (!arr.length) return null;
    const out = [arr[0].c]; for (const x of arr) { if (out.length >= 3) break; if (out.every(o => Math.abs(o[0] - x.c[0]) + Math.abs(o[1] - x.c[1]) + Math.abs(o[2] - x.c[2]) > 90)) out.push(x.c); }
    while (out.length < 3) out.push(THEMES.aurora[out.length]);
    return out;
  } catch (e) { return null; }
}
