// Queen Aurora — pemutar streaming yang tetap hidup saat berpindah menu.
// Pemutar resmi penyedia ditempatkan di satu lapisan tetap (tidak ikut terhapus saat halaman berganti).
// Spotify, YouTube, dan SoundCloud dikendalikan lewat API resmi mereka (putar/jeda/status);
// Deezer dan Apple Music tidak menyediakan API kendali, jadi jedanya manual.
import { parseLink, PROVIDERS } from './streaming.js';

const API_SRC = {
  spotify: 'https://open.spotify.com/embed/iframe-api/v1',
  youtube: 'https://www.youtube.com/iframe_api',
  soundcloud: 'https://w.soundcloud.com/player/api.js',
};
const apiOf = (prov) => (prov === 'ytmusic' ? 'youtube' : prov);
const loading = {};
function loadApi(kind, ms = 8000) {
  if (loading[kind]) return loading[kind];
  loading[kind] = new Promise((res, rej) => {
    const tm = setTimeout(() => { loading[kind] = null; rej(new Error('timeout')); }, ms);
    const ok = (v) => { clearTimeout(tm); res(v); };
    if (kind === 'spotify') {
      if (window.__qaSpotifyApi) return ok(window.__qaSpotifyApi);
      const prev = window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady = (api) => { window.__qaSpotifyApi = api; prev && prev(api); ok(api); };
    } else if (kind === 'youtube') {
      if (window.YT && window.YT.Player) return ok(window.YT);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev && prev(); ok(window.YT); };
    } else if (window.SC && window.SC.Widget) return ok(window.SC);
    const sc = document.createElement('script'); sc.src = API_SRC[kind]; sc.async = true;
    if (kind === 'soundcloud') sc.onload = () => (window.SC && window.SC.Widget ? ok(window.SC) : null);
    sc.onerror = () => { clearTimeout(tm); loading[kind] = null; rej(new Error('load')); };
    document.head.appendChild(sc);
  });
  return loading[kind];
}

function frame(p, extra = '') {
  const f = document.createElement('iframe');
  f.src = p.embed + extra;
  f.title = PROVIDERS[p.provider]?.name || 'Player';
  f.setAttribute('allow', 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture');
  f.setAttribute('allowfullscreen', '');
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  return f;
}

class StreamHost extends EventTarget {
  constructor() {
    super();
    this.item = null; this.p = null; this.ctl = null; this.kind = null; this.box = null; this.slot = null;
    this.state = { playing: false, pos: 0, dur: 0 };
    this.maybePlaying = false; // untuk penyedia tanpa API kendali
  }
  emit(type) { this.dispatchEvent(new Event(type)); }
  get controllable() { return !!this.ctl; }
  get playing() { return this.state.playing; }

  ensureBox() {
    if (this.box) return this.box;
    const scroll = document.getElementById('scroll');
    this.box = document.createElement('div'); this.box.id = 'sxHost'; this.box.className = 'sx-host off';
    scroll.appendChild(this.box);
    this.ro = new ResizeObserver(() => this.place());
    this.ro.observe(document.getElementById('view'));
    addEventListener('resize', () => this.place());
    // klik di dalam pemutar tanpa API: anggap mulai berbunyi
    addEventListener('blur', () => setTimeout(() => {
      const a = document.activeElement;
      if (a && a.tagName === 'IFRAME' && this.box.contains(a) && !this.ctl) { this.maybePlaying = true; this.emit('play'); }
    }, 0));
    return this.box;
  }

  /** Muat tautan ke pemutar (bila sudah termuat, tidak dimuat ulang). */
  async load(item) {
    if (this.item && this.item.id === item.id) return;
    const p = parseLink(item.url); if (p.error) return;
    this.unload(false);
    this.item = item; this.p = p; this.kind = null;
    this.state = { playing: false, pos: 0, dur: 0 }; this.maybePlaying = false;
    const box = this.ensureBox();
    const inner = document.createElement('div'); inner.className = 'sx-host-in';
    box.replaceChildren(inner);
    const token = this.token = {};
    const kind = API_SRC[apiOf(p.provider)] ? apiOf(p.provider) : null;
    this.emit('change');
    if (!kind) { inner.appendChild(frame(p)); this.place(); return; }
    try {
      if (kind === 'spotify') {
        const ph = document.createElement('div'); inner.appendChild(ph); this.place();
        const api = await loadApi('spotify');
        if (token !== this.token) return;
        await new Promise((res) => api.createController(ph, { uri: `spotify:${p.kind}:${p.ref}`, width: '100%', height: p.height }, (c) => {
          if (token !== this.token) { try { c.destroy(); } catch (e) {} return res(); }
          this.ctl = { play: () => (this.state.pos > 0 ? c.resume() : c.play()), pause: () => c.pause(), destroy: () => { try { c.destroy(); } catch (e) {} } };
          c.addListener('playback_update', (e) => { const d = e.data || {}; this.update(!d.isPaused && !d.isBuffering ? true : d.isPaused ? false : this.state.playing, (d.position || 0) / 1000, (d.duration || 0) / 1000); });
          res();
        }));
      } else {
        const f = frame(p, kind === 'youtube' ? `&enablejsapi=1&playsinline=1&origin=${encodeURIComponent(location.origin)}` : '');
        inner.appendChild(f); this.place();
        if (kind === 'youtube') {
          const YT = await loadApi('youtube');
          if (token !== this.token) return;
          let poll = null;
          const pl = new YT.Player(f, { events: { onStateChange: (e) => {
            const on = e.data === 1; clearInterval(poll);
            if (on) poll = setInterval(() => { try { this.update(true, pl.getCurrentTime(), pl.getDuration()); } catch (er) {} }, 1000);
            if (e.data === 1 || e.data === 2 || e.data === 0) { let c = 0, d = 0; try { c = pl.getCurrentTime(); d = pl.getDuration(); } catch (er) {} this.update(on, c, d); }
          } } });
          this.ctl = { play: () => pl.playVideo && pl.playVideo(), pause: () => pl.pauseVideo && pl.pauseVideo(), destroy: () => { clearInterval(poll); try { pl.destroy(); } catch (e) {} } };
        } else {
          const SC = await loadApi('soundcloud');
          if (token !== this.token) return;
          const w = SC.Widget(f), E = SC.Widget.Events;
          w.bind(E.PLAY, () => w.getDuration((d) => this.update(true, this.state.pos, d / 1000)));
          w.bind(E.PAUSE, () => this.update(false));
          w.bind(E.FINISH, () => this.update(false));
          w.bind(E.PLAY_PROGRESS, (e) => this.update(true, (e.currentPosition || 0) / 1000, this.state.dur));
          this.ctl = { play: () => w.play(), pause: () => w.pause(), destroy: () => { try { w.unbind(E.PLAY); w.unbind(E.PAUSE); w.unbind(E.FINISH); w.unbind(E.PLAY_PROGRESS); } catch (e) {} } };
        }
      }
      this.kind = kind;
    } catch (e) {
      // API kendali tidak bisa dimuat (mis. luring): tetap tampilkan pemutar resmi tanpa kendali
      if (token !== this.token) return;
      this.ctl = null;
      if (!inner.querySelector('iframe')) { inner.replaceChildren(frame(p)); }
    }
    this.place(); this.emit('change');
  }

  update(playing, pos = this.state.pos, dur = this.state.dur) {
    const was = this.state.playing;
    this.state = { playing: !!playing, pos: pos || 0, dur: dur || this.state.dur || 0 };
    if (playing && !was) this.emit('play');
    this.emit('change');
  }

  pause() {
    if (this.ctl) { if (this.state.playing) { this.ctl.pause(); this.update(false); } return false; }
    const was = this.maybePlaying; this.maybePlaying = false;
    return was && !!this.item; // true = tidak bisa dijeda otomatis (beri tahu pengguna)
  }
  play() { if (this.ctl) this.ctl.play(); }
  toggle() { if (!this.ctl) return; this.state.playing ? this.pause() : this.play(); }

  unload(emit = true) {
    this.token = {};
    if (this.ctl) this.ctl.destroy();
    this.ctl = null; this.item = null; this.p = null; this.kind = null; this.maybePlaying = false;
    this.state = { playing: false, pos: 0, dur: 0 };
    if (this.box) this.box.replaceChildren();
    if (emit) { this.emit('change'); }
  }

  /** Tampilkan pemutar di tempat (slot) halaman Streaming; null = sembunyikan tetapi tetap hidup. */
  attach(slot) { this.slot = slot || null; this.ensureBox(); this.place(); }
  place() {
    if (!this.box) return;
    const slot = this.slot && this.slot.isConnected ? this.slot : null;
    if (!slot || !this.item) { this.box.classList.add('off'); return; }
    const sc = document.getElementById('scroll');
    const r = slot.getBoundingClientRect(), s = sc.getBoundingClientRect();
    this.box.classList.remove('off');
    Object.assign(this.box.style, { top: (r.top - s.top + sc.scrollTop) + 'px', left: (r.left - s.left + sc.scrollLeft) + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
}

export const host = new StreamHost();
