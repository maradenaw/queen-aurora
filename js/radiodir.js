// Queen Aurora — direktori radio (Radio Browser, direktori stasiun terbuka komunitas) + stasiun bawaan
const MIRRORS = ['de1', 'de2', 'fi1', 'at1'].map(m => `https://${m}.api.radio-browser.info`);
let mirror = 0;

async function api(path) {
  let lastErr;
  for (let i = 0; i < MIRRORS.length; i++) {
    const base = MIRRORS[(mirror + i) % MIRRORS.length];
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(base + path, { signal: ctl.signal }); clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      mirror = (mirror + i) % MIRRORS.length;
      return await r.json();
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Direktori radio tidak dapat dihubungi');
}

/** Ubah alamat http ke https (aplikasi aman tidak boleh memutar siaran http). */
export const secureUrl = (u) => String(u || '').trim().replace(/^http:\/\//i, 'https://');
export const isHls = (u) => /\.m3u8(\?|$)/i.test(u || '');

function toStation(s) {
  const url = secureUrl(s.url_resolved || s.url);
  return {
    id: 'rb:' + s.stationuuid, rbId: s.stationuuid, name: (s.name || '').trim() || 'Tanpa nama', url,
    art: /^https:\/\//i.test(s.favicon || '') ? s.favicon : '',
    country: s.countrycode || '', codec: s.codec && s.codec !== 'UNKNOWN' ? s.codec : (s.hls ? 'HLS' : ''),
    bitrate: s.bitrate || 0, wasHttp: /^http:\/\//i.test(s.url_resolved || s.url || ''), tags: s.tags || '',
  };
}
const dedupe = (list) => { const seen = new Set(); return list.filter(s => { const k = s.name.toLowerCase() + '|' + s.url; if (seen.has(k)) return false; seen.add(k); return true; }); };

export async function popular(countrycode = '', limit = 40) {
  const q = new URLSearchParams({ order: 'clickcount', reverse: 'true', limit: String(limit * 2), hidebroken: 'true' });
  if (countrycode) q.set('countrycode', countrycode); else q.set('is_https', 'true');
  return dedupe((await api('/json/stations/search?' + q)).map(toStation)).slice(0, limit);
}
/** Cari per kata: "gen fm" menemukan "Gen 98.7 FM Jakarta". */
export async function search(name, countrycode = '') {
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const words = norm(name).split(' ').filter(Boolean);
  if (!words.length) return [];
  const key = [...words].sort((a, b) => b.length - a.length)[0]; // kata terpanjang paling spesifik
  const q = new URLSearchParams({ name: key, order: 'clickcount', reverse: 'true', limit: '200', hidebroken: 'true' });
  if (countrycode) q.set('countrycode', countrycode);
  const all = dedupe((await api('/json/stations/search?' + q)).map(toStation));
  const score = (s) => { const n = ' ' + norm(s.name) + ' '; if (!words.every(w => n.includes(w))) return -1; return words.filter(w => n.includes(' ' + w + ' ')).length; };
  const hit = all.map(s => [score(s), s]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).map(x => x[1]); // kata utuh lebih dulu
  return (hit.length ? hit : all).slice(0, 50);
}
/** Memberi tahu direktori bahwa stasiun diputar (membantu peringkat stasiun populer). */
export function click(rbId) { if (rbId) api('/json/url/' + encodeURIComponent(rbId)).catch(() => {}); }

/** Stasiun bawaan — diuji dapat diputar dari aplikasi (28 Nov 2026). */
export const PRESETS = [
  { name: 'Gen FM 98.7 Jakarta', url: 'https://ic2.mari.co.id:8443/genfm', country: 'ID' },
  { name: 'Prambors FM', url: 'https://stream.rcs.revma.com/h77wwp48kxcwv', country: 'ID', codec: 'AAC' },
  { name: 'Delta FM', url: 'https://stream.rcs.revma.com/k02rmq48kxcwv', country: 'ID', codec: 'AAC' },
  { name: 'Jak FM 101', url: 'https://wz.mari.co.id:1936/noice_jakfm/jakfm/playlist.m3u8', country: 'ID', codec: 'HLS' },
  { name: 'I-Radio Jakarta', url: 'https://stream.radiojar.com/4ywdgup3bnzuv', country: 'ID', codec: 'MP3' },
  { name: 'Elshinta', url: 'https://stream-ssl.arenastreaming.com:8000/jakarta', country: 'ID', codec: 'MP3' },
  { name: 'Radio Music Indonesia', url: 'https://stream.zeno.fm/wvq442iwm6ztv', country: 'ID', codec: 'AAC' },
  { name: 'Suara Soneta', url: 'https://a2.siar.us//listen//suarasoneta//radio.mp3', country: 'ID', codec: 'AAC' },
  { name: 'BBC World Service', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service', country: 'GB', codec: 'MP3' },
  { name: 'Heart 80s', url: 'https://media-ssl.musicradio.com/Heart80sMP3', country: 'GB', codec: 'MP3' },
  { name: 'Capital UK', url: 'https://media-ssl.musicradio.com/CapitalUK', country: 'GB', codec: 'AAC' },
  { name: 'Deutschlandfunk', url: 'https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3?aggregator=web', country: 'DE', codec: 'MP3' },
  { name: '1LIVE', url: 'https://wdr-1live-live.icecastssl.wdr.de/wdr/1live/live/mp3/128/stream.mp3', country: 'DE', codec: 'MP3' },
  { name: 'Classic Vinyl HD', url: 'https://icecast.walmradio.com:8443/classic', country: 'US', codec: 'MP3' },
];

export const flag = (cc) => cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1F1E6 + c.charCodeAt(0) - 65)) : '';
