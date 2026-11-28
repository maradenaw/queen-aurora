// Queen Aurora — tautan streaming: mengenali alamat dari layanan streaming
// dan menampilkannya dengan pemutar resmi (embed) milik layanan tersebut.
// Queen Aurora tidak mengunduh, menyalin, atau memproses audio dari layanan ini.
import { kv, uid } from './db.js';

export const PROVIDERS = {
  spotify: { name: 'Spotify', color: '#1ED760' },
  youtube: { name: 'YouTube', color: '#FF3B3B' },
  ytmusic: { name: 'YouTube Music', color: '#FF3B3B' },
  soundcloud: { name: 'SoundCloud', color: '#FF6A1F' },
  deezer: { name: 'Deezer', color: '#A238FF' },
  apple: { name: 'Apple Music', color: '#FA3D56' },
};

// jenis isi → label (sumber teks bahasa Indonesia; diterjemahkan di tampilan)
export const KINDS = { track: 'Lagu', album: 'Album', playlist: 'Playlist', artist: 'Artis', episode: 'Episode', show: 'Podcast', video: 'Video', station: 'Stasiun' };

const SHORT = /^(spotify\.link|spoti\.fi|link\.deezer\.com|deezer\.page\.link|dzr\.page\.link|on\.soundcloud\.com)$/i;

/**
 * Mengurai tautan. Hasil: { provider, kind, ref, url, embed, height, ratio }
 * atau { error: 'short' | 'unknown' }.
 */
export function parseLink(input) {
  let s = String(input || '').trim();
  if (!s) return { error: 'empty' };
  // ambil alamat pertama bila yang ditempel berupa teks bagikan ("Dengarkan … https://…")
  const m0 = s.match(/(https?:\/\/[^\s<>"']+|spotify:[a-z]+:[A-Za-z0-9]+)/i);
  if (m0) s = m0[1];
  const sp = s.match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{22})$/i);
  if (sp) return spotify(sp[1].toLowerCase(), sp[2]);
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u; try { u = new URL(s); } catch (e) { return { error: 'unknown' }; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  if (SHORT.test(host)) return { error: 'short' };

  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const m = path.match(/^(?:\/intl-[a-z-]+)?(?:\/embed)?\/(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{22})$/i);
    return m ? spotify(m[1].toLowerCase(), m[2]) : { error: 'unknown' };
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const music = host === 'music.youtube.com';
    const prov = music ? 'ytmusic' : 'youtube';
    const base = music ? 'https://music.youtube.com' : 'https://www.youtube.com';
    const ID = /^[A-Za-z0-9_-]{11}$/;
    let v = '';
    if (host === 'youtu.be') v = path.slice(1);
    else if (path === '/watch') v = u.searchParams.get('v') || '';
    else { const m = path.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})$/); if (m) v = m[1]; }
    const list = u.searchParams.get('list') || '';
    if (v && ID.test(v)) {
      return { provider: prov, kind: music ? 'track' : 'video', ref: v, url: `${base}/watch?v=${v}`, embed: `https://www.youtube-nocookie.com/embed/${v}?rel=0`, ratio: '16 / 9' };
    }
    if ((path === '/playlist' || path === '/watch') && /^[A-Za-z0-9_-]{10,64}$/.test(list)) {
      return { provider: prov, kind: 'playlist', ref: list, url: `${base}/playlist?list=${list}`, embed: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&rel=0`, ratio: '16 / 9' };
    }
    return { error: 'unknown' };
  }

  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
    const seg = path.split('/').filter(Boolean);
    const reserved = ['discover', 'search', 'stream', 'you', 'upload', 'charts', 'pages', 'settings', 'messages', 'notifications', 'terms-of-use', 'jobs', 'mobile', 'signin'];
    if (!seg.length || reserved.includes(seg[0].toLowerCase())) return { error: 'unknown' };
    let kind = 'artist';
    if (seg.length >= 3 && seg[1] === 'sets') kind = 'playlist';
    else if (seg.length >= 2 && !['tracks', 'albums', 'sets', 'popular-tracks', 'likes', 'reposts', 'followers', 'following'].includes(seg[1])) kind = 'track';
    const clean = 'https://soundcloud.com/' + seg.slice(0, kind === 'playlist' ? 3 : kind === 'track' ? 2 : 1).join('/');
    return { provider: 'soundcloud', kind, ref: clean.slice(23).toLowerCase(), url: clean, embed: `https://w.soundcloud.com/player/?url=${encodeURIComponent(clean)}&color=%23d9b56a&auto_play=false&hide_related=true&show_comments=false&show_reposts=false&visual=false`, height: kind === 'track' ? 166 : 450 };
  }

  if (host === 'deezer.com') {
    const m = path.match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(track|album|playlist|artist|episode|show)\/(\d+)$/i);
    if (!m) return { error: 'unknown' };
    const kind = m[1].toLowerCase();
    return { provider: 'deezer', kind, ref: m[2], url: `https://www.deezer.com/${kind}/${m[2]}`, embed: `https://widget.deezer.com/widget/dark/${kind}/${m[2]}`, height: kind === 'track' || kind === 'episode' ? 152 : 380 };
  }

  if (host === 'music.apple.com' || host === 'embed.music.apple.com') {
    const m = path.match(/^\/([a-z]{2})\/(album|playlist|song|music-video|artist|station)\/(?:[^/]+\/)?([A-Za-z0-9.-]+)$/i);
    if (!m) return { error: 'unknown' };
    const type = m[2].toLowerCase(), i = u.searchParams.get('i');
    const kind = type === 'song' || (type === 'album' && i) ? 'track' : type === 'music-video' ? 'video' : type;
    const q = type === 'album' && i ? `?i=${encodeURIComponent(i)}` : '';
    return { provider: 'apple', kind, ref: `${m[1]}/${type}/${m[3]}${q}`, url: `https://music.apple.com${path}${q}`, embed: `https://embed.music.apple.com${path}${q}`, height: kind === 'track' ? 175 : 450, slug: path.split('/')[3] };
  }

  return { error: 'unknown' };
}

function spotify(kind, id) {
  return { provider: 'spotify', kind, ref: id, url: `https://open.spotify.com/${kind}/${id}`, embed: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator`, height: kind === 'track' || kind === 'episode' ? 152 : 352 };
}

/** Judul cadangan dari alamat bila layanan tidak memberi judul. */
export function guessTitle(p) {
  const raw = p.slug || (p.provider === 'soundcloud' ? p.url.split('/').pop() : '');
  if (!raw) return '';
  let t = raw; try { t = decodeURIComponent(raw); } catch (e) {}
  t = t.replace(/[-_]+/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

const OEMBED = {
  spotify: (u) => `https://open.spotify.com/oembed?url=${encodeURIComponent(u)}`,
  youtube: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  ytmusic: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u.replace('music.youtube.com', 'www.youtube.com'))}`,
  soundcloud: (u) => `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(u)}`,
};

/** Judul, nama pembuat, dan gambar dari layanan (bila diizinkan browser). */
export async function lookupMeta(p, ms = 6000) {
  const f = OEMBED[p.provider]; if (!f) return {};
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(f(p.url), { signal: ctl.signal, credentials: 'omit' });
    if (!r.ok) return {};
    const j = await r.json();
    const art = /^https:\/\//i.test(j.thumbnail_url || '') ? j.thumbnail_url : '';
    return { title: String(j.title || '').slice(0, 200), author: String(j.author_name || '').slice(0, 120), art };
  } catch (e) { return {}; } finally { clearTimeout(tm); }
}

// ---------------------------------------------------------------- penyimpanan
const KEY = 'streamLinks';
export const links = {
  all: () => kv.get(KEY, []).then(a => (Array.isArray(a) ? a : [])),
  save: (a) => kv.set(KEY, a),
  async add(p, meta = {}) {
    const a = await links.all();
    const dup = a.find(x => x.provider === p.provider && x.kind === p.kind && x.ref === p.ref);
    if (dup) return { item: dup, dup: true };
    const item = { id: uid(), provider: p.provider, kind: p.kind, ref: p.ref, url: p.url, title: meta.title || guessTitle(p), author: meta.author || '', art: meta.art || '', addedAt: Date.now() };
    a.unshift(item); await links.save(a);
    return { item, dup: false };
  },
  async update(id, patch) { const a = await links.all(); const x = a.find(i => i.id === id); if (x) { Object.assign(x, patch); await links.save(a); } return x; },
  async remove(id) { const a = await links.all(); await links.save(a.filter(i => i.id !== id)); },
  async toTop(id) { const a = await links.all(); const i = a.findIndex(x => x.id === id); if (i > 0) { a.unshift(a.splice(i, 1)[0]); await links.save(a); } },
};
