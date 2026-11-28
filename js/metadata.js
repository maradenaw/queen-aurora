// Queen Aurora — pembaca metadata & informasi teknis audio
// Mendukung: MP3 (ID3v1/v2), FLAC, M4A/AAC/ALAC (MP4), OGG Vorbis, Opus, WAV, AIFF.
// Semua angka teknis dibaca dari isi file; jika tidak tersedia, nilainya dibiarkan kosong (null).

const td = (enc) => { try { return new TextDecoder(enc); } catch (e) { return new TextDecoder('utf-8'); } };
const LATIN1 = td('latin1'), UTF8 = td('utf-8'), UTF16 = td('utf-16le'), UTF16BE = td('utf-16be');

/** Pembungkus sumber data: bekerja untuk Blob/File (browser) maupun Uint8Array (pengujian). */
export function makeReader(src) {
  if (src instanceof Uint8Array) {
    return { size: src.length, read: async (o, n) => src.subarray(Math.max(0, o), Math.min(src.length, o + n)) };
  }
  return {
    size: src.size,
    read: async (o, n) => new Uint8Array(await src.slice(Math.max(0, o), Math.min(src.size, o + n)).arrayBuffer()),
  };
}

const str = (b, o, n) => { let s = ''; for (let i = 0; i < n && o + i < b.length; i++) s += String.fromCharCode(b[o + i]); return s; };
const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u24be = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
const u32be = (b, o) => ((b[o] << 24) >>> 0) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
const u16le = (b, o) => b[o] | (b[o + 1] << 8);
const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + ((b[o + 3] << 24) >>> 0);
const u64be = (b, o) => u32be(b, o) * 4294967296 + u32be(b, o + 4);
const u64le = (b, o) => u32le(b, o) + u32le(b, o + 4) * 4294967296;
const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
const clean = (s) => (s || '').replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();

function emptyMeta() {
  return {
    title: null, artist: null, album: null, albumArtist: null, genre: null, year: null,
    track: null, disc: null, lyrics: null, picture: null, // picture: {mime, data:Uint8Array}
    replayGain: null, // dB
    tech: { container: null, codec: null, lossless: null, sampleRate: null, bitDepth: null, channels: null, bitrate: null, duration: null },
  };
}

const ID3_GENRES = ['Blues','Classic Rock','Country','Dance','Disco','Funk','Grunge','Hip-Hop','Jazz','Metal','New Age','Oldies','Other','Pop','R&B','Rap','Reggae','Rock','Techno','Industrial','Alternative','Ska','Death Metal','Pranks','Soundtrack','Euro-Techno','Ambient','Trip-Hop','Vocal','Jazz+Funk','Fusion','Trance','Classical','Instrumental','Acid','House','Game','Sound Clip','Gospel','Noise','AlternRock','Bass','Soul','Punk','Space','Meditative','Instrumental Pop','Instrumental Rock','Ethnic','Gothic','Darkwave','Techno-Industrial','Electronic','Pop-Folk','Eurodance','Dream','Southern Rock','Comedy','Cult','Gangsta','Top 40','Christian Rap','Pop/Funk','Jungle','Native American','Cabaret','New Wave','Psychadelic','Rave','Showtunes','Trailer','Lo-Fi','Tribal','Acid Punk','Acid Jazz','Polka','Retro','Musical','Rock & Roll','Hard Rock'];
function normGenre(g) {
  if (!g) return null;
  const m = g.match(/^\((\d+)\)(.*)$/) || g.match(/^(\d+)$/);
  if (m) return (m[2] && m[2].trim()) || ID3_GENRES[+m[1]] || g;
  return g;
}
const numPart = (s) => { if (s == null) return null; const n = parseInt(String(s).split('/')[0], 10); return isNaN(n) ? null : n; };
const yearOf = (s) => { const m = String(s || '').match(/(\d{4})/); return m ? +m[1] : null; };
function parseRG(s) { const m = String(s || '').match(/(-?\+?\d+(\.\d+)?)/); return m ? parseFloat(m[1]) : null; }

// ---------------------------------------------------------------- ID3v2
function decodeText(enc, b) {
  if (enc === 0) return LATIN1.decode(b);
  if (enc === 1) { // UTF-16 dengan BOM
    if (b[0] === 0xfe && b[1] === 0xff) return UTF16BE.decode(b.subarray(2));
    if (b[0] === 0xff && b[1] === 0xfe) return UTF16.decode(b.subarray(2));
    return UTF16.decode(b);
  }
  if (enc === 2) return UTF16BE.decode(b);
  return UTF8.decode(b);
}
function skipTerm(b, i, enc) {
  if (enc === 1 || enc === 2) { while (i + 1 < b.length && !(b[i] === 0 && b[i + 1] === 0)) i += 2; return i + 2; }
  while (i < b.length && b[i] !== 0) i++; return i + 1;
}

async function readID3v2(r, meta) {
  const h = await r.read(0, 10);
  if (str(h, 0, 3) !== 'ID3') return 0;
  const ver = h[3], flags = h[5];
  const size = syncsafe(h, 6);
  const total = 10 + size + (flags & 0x10 ? 10 : 0);
  let b = await r.read(10, Math.min(size, 16 * 1024 * 1024));
  if (flags & 0x80 && ver < 4) { // unsynchronisation (seluruh tag)
    const out = []; for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0xff && b[i + 1] === 0) i++; } b = Uint8Array.from(out);
  }
  let p = 0;
  if (flags & 0x40) p = ver === 4 ? syncsafe(b, 0) : u32be(b, 0) + 4;
  const idLen = ver === 2 ? 3 : 4, hdr = ver === 2 ? 6 : 10;
  const map2 = { TT2: 'TIT2', TP1: 'TPE1', TAL: 'TALB', TP2: 'TPE2', TCO: 'TCON', TYE: 'TYER', TRK: 'TRCK', TPA: 'TPOS', PIC: 'APIC', ULT: 'USLT', TXX: 'TXXX' };
  while (p + hdr <= b.length) {
    let id = str(b, p, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let fs = ver === 2 ? u24be(b, p + 3) : ver === 4 ? syncsafe(b, p + 4) : u32be(b, p + 4);
    if (ver === 4 && fs > 0 && p + hdr + fs < b.length && !/^[A-Z0-9]{4}$/.test(str(b, p + hdr + fs, 4)) && b[p + hdr + fs] !== 0) {
      const alt = u32be(b, p + 4); // beberapa encoder menulis ukuran v2.4 tanpa syncsafe
      if (p + hdr + alt <= b.length && /^[A-Z0-9]{4}$/.test(str(b, p + hdr + alt, 4))) fs = alt;
    }
    if (fs <= 0 || p + hdr + fs > b.length) break;
    let d = b.subarray(p + hdr, p + hdr + fs);
    if (ver === 4) {
      const ff = b[p + 9];
      if (ff & 0x01) d = d.subarray(4); // data length indicator
      if (ff & 0x02) { const o = []; for (let i = 0; i < d.length; i++) { o.push(d[i]); if (d[i] === 0xff && d[i + 1] === 0) i++; } d = Uint8Array.from(o); }
    }
    if (ver === 2) id = map2[id] || id;
    try { id3Frame(id, d, meta, ver); } catch (e) { /* abaikan frame rusak */ }
    p += hdr + fs;
  }
  return total;
}

function id3Frame(id, d, meta, ver) {
  if (id[0] === 'T' && id !== 'TXXX') {
    const v = clean(decodeText(d[0], d.subarray(1)));
    if (!v) return;
    switch (id) {
      case 'TIT2': meta.title = v; break;
      case 'TPE1': meta.artist = v; break;
      case 'TALB': meta.album = v; break;
      case 'TPE2': meta.albumArtist = v; break;
      case 'TCON': meta.genre = normGenre(v); break;
      case 'TYER': case 'TDRC': case 'TDOR': if (!meta.year) meta.year = yearOf(v); break;
      case 'TRCK': meta.track = numPart(v); break;
      case 'TPOS': meta.disc = numPart(v); break;
      case 'TLEN': if (!meta.tech.duration && +v > 0) meta.tech.duration = +v / 1000; break;
    }
  } else if (id === 'TXXX') {
    const enc = d[0]; const e = skipTerm(d, 1, enc);
    const key = clean(decodeText(enc, d.subarray(1, e))).toUpperCase();
    const val = clean(decodeText(enc, d.subarray(e)));
    if (key === 'REPLAYGAIN_TRACK_GAIN') meta.replayGain = parseRG(val);
  } else if (id === 'APIC' && !meta.picture) {
    const enc = d[0]; let i = 1, mime;
    if (ver === 2) { mime = str(d, 1, 3).toLowerCase() === 'png' ? 'image/png' : 'image/jpeg'; i = 4; }
    else { let s = i; while (i < d.length && d[i] !== 0) i++; mime = str(d, s, i - s) || 'image/jpeg'; i++; }
    i++; // jenis gambar
    i = skipTerm(d, i, enc);
    if (!mime.includes('/')) mime = 'image/' + (mime.toLowerCase() === 'png' ? 'png' : 'jpeg');
    const data = d.slice(i);
    if (data.length > 64) meta.picture = { mime, data };
  } else if (id === 'USLT' && !meta.lyrics) {
    const enc = d[0]; const e = skipTerm(d, 4, enc);
    meta.lyrics = clean(decodeText(enc, d.subarray(e))) || null;
  }
}

async function readID3v1(r, meta) {
  if (r.size < 128) return;
  const b = await r.read(r.size - 128, 128);
  if (str(b, 0, 3) !== 'TAG') return;
  const f = (o, n) => clean(LATIN1.decode(b.subarray(o, o + n)));
  meta.title ||= f(3, 30) || null; meta.artist ||= f(33, 30) || null; meta.album ||= f(63, 30) || null;
  meta.year ||= yearOf(f(93, 4));
  if (!meta.track && b[125] === 0 && b[126]) meta.track = b[126];
  if (!meta.genre && b[127] < ID3_GENRES.length) meta.genre = ID3_GENRES[b[127]];
}

// ---------------------------------------------------------------- MP3
const MP3_BR = {
  '1-1': [0,32,64,96,128,160,192,224,256,288,320,352,384,416,448], '1-2': [0,32,48,56,64,80,96,112,128,160,192,224,256,320,384],
  '1-3': [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320], '2-1': [0,32,48,56,64,80,96,112,128,144,160,176,192,224,256],
  '2-2': [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160],
};
const MP3_SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

async function readMP3(r, meta, start) {
  const b = await r.read(start, 256 * 1024);
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const verBits = (b[i + 1] >> 3) & 3, layerBits = (b[i + 1] >> 1) & 3;
    const brIdx = b[i + 2] >> 4, srIdx = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1, chMode = b[i + 3] >> 6;
    if (verBits === 1 || layerBits === 0 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
    const v = verBits === 3 ? 1 : 2, layer = 4 - layerBits;
    const br = MP3_BR[v === 1 ? `1-${layer}` : layer === 1 ? '2-1' : '2-2'][brIdx];
    const sr = MP3_SR[verBits][srIdx];
    const spf = layer === 1 ? 384 : (layer === 3 && v === 2) ? 576 : 1152;
    const frameLen = layer === 1 ? (12 * br * 1000 / sr + pad) * 4 : Math.floor((spf / 8) * br * 1000 / sr) + pad;
    // validasi dengan frame berikutnya
    const n = i + frameLen;
    if (n + 1 < b.length && !(b[n] === 0xff && (b[n + 1] & 0xe0) === 0xe0)) continue;
    const t = meta.tech;
    t.container = 'MP3'; t.codec = layer === 3 ? 'MP3' : layer === 2 ? 'MP2' : 'MP1';
    t.codecDetail = `MPEG-${v === 1 ? 1 : verBits === 2 ? 2 : 2.5} Layer ${['', 'I', 'II', 'III'][layer]}`;
    t.lossless = false; t.sampleRate = sr; t.channels = chMode === 3 ? 1 : 2; t.bitDepth = null;
    // Xing/Info/VBRI untuk VBR
    const sideInfo = v === 1 ? (chMode === 3 ? 17 : 32) : (chMode === 3 ? 9 : 17);
    const x = i + 4 + sideInfo, tag = str(b, x, 4);
    let frames = null, bytes = null;
    if (tag === 'Xing' || tag === 'Info') {
      const fl = u32be(b, x + 4); let q = x + 8;
      if (fl & 1) { frames = u32be(b, q); q += 4; }
      if (fl & 2) { bytes = u32be(b, q); }
    } else if (str(b, i + 36, 4) === 'VBRI') { bytes = u32be(b, i + 36 + 10); frames = u32be(b, i + 36 + 14); }
    const audioBytes = r.size - start - i - (await hasID3v1(r) ? 128 : 0);
    if (frames) {
      t.duration = frames * spf / sr;
      t.bitrate = Math.round(((bytes || audioBytes) * 8) / t.duration / 1000);
    } else {
      t.bitrate = br;
      if (!t.duration) t.duration = audioBytes * 8 / (br * 1000);
    }
    return true;
  }
  return false;
}
async function hasID3v1(r) { if (r.size < 128) return false; const b = await r.read(r.size - 128, 3); return str(b, 0, 3) === 'TAG'; }

// ---------------------------------------------------------------- Vorbis comment (FLAC/OGG)
function vorbisComments(b, o, meta) {
  const vlen = u32le(b, o); o += 4 + vlen;
  const n = u32le(b, o); o += 4;
  for (let k = 0; k < n && o + 4 <= b.length; k++) {
    const len = u32le(b, o); o += 4;
    const s = UTF8.decode(b.subarray(o, o + len)); o += len;
    const eq = s.indexOf('='); if (eq < 0) continue;
    const key = s.slice(0, eq).toUpperCase(), val = s.slice(eq + 1).trim();
    if (!val) continue;
    switch (key) {
      case 'TITLE': meta.title ||= val; break;
      case 'ARTIST': meta.artist ||= val; break;
      case 'ALBUM': meta.album ||= val; break;
      case 'ALBUMARTIST': case 'ALBUM ARTIST': meta.albumArtist ||= val; break;
      case 'GENRE': meta.genre ||= val; break;
      case 'DATE': case 'YEAR': meta.year ||= yearOf(val); break;
      case 'TRACKNUMBER': meta.track ||= numPart(val); break;
      case 'DISCNUMBER': meta.disc ||= numPart(val); break;
      case 'LYRICS': case 'UNSYNCEDLYRICS': meta.lyrics ||= val; break;
      case 'REPLAYGAIN_TRACK_GAIN': meta.replayGain = parseRG(val); break;
      case 'METADATA_BLOCK_PICTURE':
        if (!meta.picture) { try { const bin = Uint8Array.from(atob(val), c => c.charCodeAt(0)); flacPicture(bin, 0, meta); } catch (e) {} }
        break;
    }
  }
}
function flacPicture(b, o, meta) {
  if (meta.picture) return;
  o += 4; const ml = u32be(b, o); o += 4; const mime = str(b, o, ml); o += ml;
  const dl = u32be(b, o); o += 4 + dl + 16; const len = u32be(b, o); o += 4;
  const data = b.slice(o, o + len);
  if (data.length > 64) meta.picture = { mime: mime || 'image/jpeg', data };
}

// ---------------------------------------------------------------- FLAC
async function readFLAC(r, meta, start) {
  let p = start + 4, last = false;
  while (!last && p < r.size) {
    const h = await r.read(p, 4);
    last = !!(h[0] & 0x80); const type = h[0] & 0x7f, len = u24be(h, 1);
    if (type === 0 || type === 4 || type === 6) {
      const b = await r.read(p + 4, len);
      if (type === 0) {
        const sr = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
        const ch = ((b[12] >> 1) & 7) + 1, bps = (((b[12] & 1) << 4) | (b[13] >> 4)) + 1;
        const total = (b[13] & 0x0f) * 4294967296 + u32be(b, 14);
        Object.assign(meta.tech, { container: 'FLAC', codec: 'FLAC', lossless: true, sampleRate: sr, channels: ch, bitDepth: bps });
        if (total && sr) meta.tech.duration = total / sr;
      } else if (type === 4) vorbisComments(b, 0, meta);
      else flacPicture(b, 0, meta);
    }
    p += 4 + len;
  }
  const t = meta.tech;
  if (t.duration) t.bitrate = Math.round(((r.size - p) * 8) / t.duration / 1000);
  return true;
}

// ---------------------------------------------------------------- OGG (Vorbis/Opus/FLAC-in-OGG)
async function readOGG(r, meta) {
  // kumpulkan paket dari halaman-halaman awal
  const b = await r.read(0, Math.min(r.size, 2 * 1024 * 1024));
  const packets = []; let cur = []; let p = 0;
  while (p + 27 <= b.length && str(b, p, 4) === 'OggS' && packets.length < 3) {
    const segs = b[p + 26]; const table = b.subarray(p + 27, p + 27 + segs);
    let q = p + 27 + segs;
    for (let s = 0; s < segs; s++) {
      cur.push(b.subarray(q, q + table[s])); q += table[s];
      if (table[s] < 255) { const len = cur.reduce((a, x) => a + x.length, 0); const pk = new Uint8Array(len); let o = 0; for (const x of cur) { pk.set(x, o); o += x.length; } packets.push(pk); cur = []; if (packets.length >= 3) break; }
    }
    p = q;
  }
  if (!packets.length) return false;
  const id = packets[0], t = meta.tech;
  let rate = null, preSkip = 0;
  if (str(id, 1, 6) === 'vorbis') {
    Object.assign(t, { container: 'OGG', codec: 'Vorbis', lossless: false, channels: id[11], sampleRate: u32le(id, 12) });
    const nominal = u32le(id, 20); if (nominal && nominal < 2e6) t.bitrate = Math.round(nominal / 1000);
    rate = t.sampleRate;
    if (packets[1] && str(packets[1], 1, 6) === 'vorbis') vorbisComments(packets[1], 7, meta);
  } else if (str(id, 0, 8) === 'OpusHead') {
    preSkip = u16le(id, 10);
    Object.assign(t, { container: 'OGG', codec: 'Opus', lossless: false, channels: id[9], sampleRate: 48000 });
    const inRate = u32le(id, 12); if (inRate) t.inputSampleRate = inRate;
    rate = 48000;
    if (packets[1] && str(packets[1], 0, 8) === 'OpusTags') vorbisComments(packets[1], 8, meta);
  } else if (str(id, 1, 4) === 'FLAC') {
    const si = id.subarray(13 + 4);
    const sr = (si[10] << 12) | (si[11] << 4) | (si[12] >> 4);
    Object.assign(t, { container: 'OGG', codec: 'FLAC', lossless: true, sampleRate: sr, channels: ((si[12] >> 1) & 7) + 1, bitDepth: (((si[12] & 1) << 4) | (si[13] >> 4)) + 1 });
    rate = sr;
    if (packets[1]) vorbisComments(packets[1], 4, meta);
  } else return false;
  // durasi: granule halaman terakhir
  const tail = await r.read(Math.max(0, r.size - 65536), 65536);
  for (let i = tail.length - 14; i >= 0; i--) {
    if (tail[i] === 0x4f && str(tail, i, 4) === 'OggS') {
      const g = u64le(tail, i + 6);
      if (g > 0 && rate) { t.duration = (g - preSkip) / rate; break; }
    }
  }
  if (t.duration && !t.bitrate) t.bitrate = Math.round(r.size * 8 / t.duration / 1000);
  return true;
}

// ---------------------------------------------------------------- MP4 / M4A
async function readMP4(r, meta) {
  const t = meta.tech;
  t.container = 'MP4';
  let mdatSize = 0, moov = null;
  // telusuri atom tingkat atas
  let p = 0;
  while (p + 8 <= r.size) {
    const h = await r.read(p, 16);
    let size = u32be(h, 0); const type = str(h, 4, 4); let hs = 8;
    if (size === 1) { size = u64be(h, 8); hs = 16; } else if (size === 0) size = r.size - p;
    if (size < 8) break;
    if (type === 'moov') moov = await r.read(p, Math.min(size, 32 * 1024 * 1024));
    if (type === 'mdat') mdatSize += size - hs;
    p += size;
  }
  if (!moov) return false;
  const walk = (b, s, e, path, cb) => {
    let q = s;
    while (q + 8 <= e) {
      let size = u32be(b, q); const type = str(b, q + 4, 4); let hs = 8;
      if (size === 1) { size = u64be(b, q + 8); hs = 16; } else if (size === 0) size = e - q;
      if (size < 8 || q + size > e) break;
      cb(type, q + hs, q + size, path);
      q += size;
    }
  };
  let audioTrakFound = false;
  const visit = (type, s, e, path) => {
    const pth = path + '/' + type;
    if (type === 'mvhd') {
      const v = moov[s]; const ts = v === 1 ? u32be(moov, s + 20) : u32be(moov, s + 12);
      const dur = v === 1 ? u64be(moov, s + 24) : u32be(moov, s + 16);
      if (ts && !t.duration) t.duration = dur / ts;
    }
    if (type === 'stsd' && !audioTrakFound) {
      const ent = s + 8; const fmt = str(moov, ent + 4, 4);
      if (fmt === 'mp4a' || fmt === 'alac' || fmt === 'ac-3' || fmt === 'ec-3' || fmt === 'fLaC' || fmt === 'Opus') {
        audioTrakFound = true;
        const a = ent + 8; // SampleEntry
        t.channels = u16be(moov, a + 16); t.bitDepth = u16be(moov, a + 18);
        t.sampleRate = u32be(moov, a + 24) >>> 16;
        if (fmt === 'alac') {
          t.codec = 'ALAC'; t.lossless = true; t.container = 'M4A';
          // magic cookie 'alac' di dalam entri berisi nilai sebenarnya
          const c = a + 28; if (str(moov, c + 4, 4) === 'alac') { const k = c + 12; t.bitDepth = moov[k + 5]; t.channels = moov[k + 9]; t.sampleRate = u32be(moov, k + 20); }
        } else if (fmt === 'mp4a') { t.codec = 'AAC'; t.lossless = false; t.bitDepth = null; t.container = 'M4A'; }
        else if (fmt === 'fLaC') { t.codec = 'FLAC'; t.lossless = true; }
        else { t.codec = fmt.toUpperCase(); t.lossless = false; t.bitDepth = null; }
      }
      return;
    }
    if (['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'ilst'].includes(type)) walk(moov, s, e, pth, visit);
    else if (type === 'meta') walk(moov, s + 4, e, pth, visit);
    else if (path.endsWith('/ilst')) {
      // item metadata → atom 'data'
      walk(moov, s, e, pth, (dt, ds, de) => {
        if (dt !== 'data') return;
        const kind = u32be(moov, ds) & 0xffffff; const v = moov.subarray(ds + 8, de);
        const txt = () => clean(UTF8.decode(v));
        switch (type) {
          case '©nam': meta.title ||= txt(); break;
          case '©ART': meta.artist ||= txt(); break;
          case '©alb': meta.album ||= txt(); break;
          case 'aART': meta.albumArtist ||= txt(); break;
          case '©gen': meta.genre ||= txt(); break;
          case 'gnre': if (v.length >= 2) meta.genre ||= ID3_GENRES[u16be(v, 0) - 1] || null; break;
          case '©day': meta.year ||= yearOf(txt()); break;
          case 'trkn': if (v.length >= 4) meta.track ||= u16be(v, 2) || null; break;
          case 'disk': if (v.length >= 4) meta.disc ||= u16be(v, 2) || null; break;
          case '©lyr': meta.lyrics ||= txt(); break;
          case 'covr': if (!meta.picture && v.length > 64) meta.picture = { mime: kind === 14 ? 'image/png' : 'image/jpeg', data: v.slice() }; break;
        }
      });
    }
  };
  walk(moov, 8, moov.length, '', visit);
  if (t.duration && mdatSize) t.bitrate = Math.round(mdatSize * 8 / t.duration / 1000);
  if (!audioTrakFound) return false;
  return true;
}

// ---------------------------------------------------------------- WAV
async function readWAV(r, meta) {
  const t = meta.tech; let p = 12, dataSize = 0, fmtOk = false, byteRate = 0;
  while (p + 8 <= r.size) {
    const h = await r.read(p, 8); const id = str(h, 0, 4); const size = u32le(h, 4);
    if (id === 'fmt ') {
      const b = await r.read(p + 8, Math.min(size, 64));
      let fmt = u16le(b, 0);
      if (fmt === 0xfffe && size >= 40) fmt = u16le(b, 24);
      t.channels = u16le(b, 2); t.sampleRate = u32le(b, 4); byteRate = u32le(b, 8); t.bitDepth = u16le(b, 14);
      t.codec = fmt === 1 ? 'PCM' : fmt === 3 ? 'PCM (float)' : fmt === 0x55 ? 'MP3' : `WAV format 0x${fmt.toString(16)}`;
      t.lossless = fmt === 1 || fmt === 3; fmtOk = true;
    } else if (id === 'data') { dataSize = size === 0xffffffff ? r.size - p - 8 : size; }
    else if (id === 'LIST') {
      const b = await r.read(p + 8, Math.min(size, 65536));
      if (str(b, 0, 4) === 'INFO') {
        let q = 4;
        while (q + 8 <= b.length) {
          const k = str(b, q, 4), l = u32le(b, q + 4); const v = clean(LATIN1.decode(b.subarray(q + 8, q + 8 + l)));
          if (k === 'INAM') meta.title ||= v; if (k === 'IART') meta.artist ||= v; if (k === 'IPRD') meta.album ||= v;
          if (k === 'IGNR') meta.genre ||= v; if (k === 'ICRD') meta.year ||= yearOf(v); if (k === 'ITRK' || k === 'IPRT') meta.track ||= numPart(v);
          q += 8 + l + (l & 1);
        }
      }
    } else if (id === 'id3 ' || id === 'ID3 ') {
      const b = await r.read(p + 8, size); await readID3v2(makeReader(b), meta);
    }
    p += 8 + size + (size & 1);
  }
  if (!fmtOk) return false;
  t.container = 'WAV';
  if (byteRate) { t.duration = dataSize / byteRate; t.bitrate = Math.round(byteRate * 8 / 1000); }
  return true;
}

// ---------------------------------------------------------------- AIFF
function ext80(b, o) { // 80-bit IEEE extended → number
  const exp = ((b[o] & 0x7f) << 8) | b[o + 1]; const hi = u32be(b, o + 2), lo = u32be(b, o + 6);
  if (!exp && !hi && !lo) return 0;
  return (hi * Math.pow(2, exp - 16383 - 31)) + (lo * Math.pow(2, exp - 16383 - 63));
}
async function readAIFF(r, meta, form) {
  const t = meta.tech; let p = 12, ok = false;
  while (p + 8 <= r.size) {
    const h = await r.read(p, 8); const id = str(h, 0, 4); const size = u32be(h, 4);
    if (id === 'COMM') {
      const b = await r.read(p + 8, Math.min(size, 64));
      t.channels = u16be(b, 0); const frames = u32be(b, 2); t.bitDepth = u16be(b, 6); t.sampleRate = Math.round(ext80(b, 8));
      if (t.sampleRate) t.duration = frames / t.sampleRate;
      let comp = 'NONE'; if (form === 'AIFC' && size >= 22) comp = str(b, 18, 4);
      t.codec = comp === 'NONE' || comp === 'twos' || comp === 'sowt' ? 'PCM' : comp === 'fl32' || comp === 'FL32' ? 'PCM (float)' : comp;
      t.lossless = t.codec.startsWith('PCM'); ok = true;
    } else if (id === 'ID3 ' || id === 'id3 ') { const b = await r.read(p + 8, size); await readID3v2(makeReader(b), meta); }
    else if (id === 'NAME') { const b = await r.read(p + 8, size); meta.title ||= clean(LATIN1.decode(b)); }
    p += 8 + size + (size & 1);
  }
  if (!ok) return false;
  t.container = form === 'AIFC' ? 'AIFF-C' : 'AIFF';
  if (t.sampleRate && t.bitDepth && t.channels) t.bitrate = Math.round(t.sampleRate * t.bitDepth * t.channels / 1000);
  return true;
}

// ---------------------------------------------------------------- utama
/**
 * Baca metadata + info teknis.
 * @param {Blob|Uint8Array} src
 * @returns {Promise<object>} meta, dengan meta.ok=false bila format tidak dikenali
 */
export async function parseAudio(src) {
  const r = makeReader(src);
  const meta = emptyMeta();
  meta.ok = false;
  if (r.size < 12) return meta;
  try {
    const head = await r.read(0, 12);
    const sig4 = str(head, 0, 4);
    if (sig4 === 'RIFF' && str(head, 8, 4) === 'WAVE') meta.ok = await readWAV(r, meta);
    else if (sig4 === 'FORM' && (str(head, 8, 4) === 'AIFF' || str(head, 8, 4) === 'AIFC')) meta.ok = await readAIFF(r, meta, str(head, 8, 4));
    else if (sig4 === 'OggS') meta.ok = await readOGG(r, meta);
    else if (str(head, 4, 4) === 'ftyp') meta.ok = await readMP4(r, meta);
    else {
      const start = await readID3v2(r, meta);
      const after = await r.read(start, 4);
      if (str(after, 0, 4) === 'fLaC') meta.ok = await readFLAC(r, meta, start);
      else { meta.ok = await readMP3(r, meta, start); if (meta.ok) await readID3v1(r, meta); }
    }
  } catch (e) { meta.error = String(e && e.message || e); }
  const t = meta.tech;
  for (const k of ['sampleRate', 'bitDepth', 'channels', 'bitrate']) if (!(t[k] > 0)) t[k] = null;
  if (!(t.duration > 0) || !isFinite(t.duration)) t.duration = null;
  return meta;
}

/** Nama format untuk ditampilkan & difilter: WAV/AIFF untuk PCM, selain itu nama codec. */
export function formatName(t) {
  if (!t || !t.codec) return '';
  if (t.codec.startsWith('PCM')) return t.container || 'PCM';
  return t.codec;
}

/** Hi-Res: lossless dengan bit depth > 16 atau sample rate > 48 kHz (berdasarkan data file sebenarnya). */
export function isHiRes(tech) {
  return !!(tech && tech.lossless && ((tech.bitDepth || 0) > 16 || (tech.sampleRate || 0) > 48000));
}

/** Label ringkas kualitas, mis. "FLAC · 24-bit · 96 kHz · Stereo". Hanya memuat nilai yang benar-benar terbaca. */
export function techLabel(t) {
  if (!t) return '';
  const parts = [];
  if (t.codec) parts.push(t.codec.startsWith('PCM') && t.container ? `${t.container} ${t.codec}` : t.codec);
  if (t.bitDepth) parts.push(`${t.bitDepth}-bit`);
  if (t.sampleRate) parts.push(`${+(t.sampleRate / 1000).toFixed(1)} kHz`);
  if (t.channels) parts.push(t.channels === 1 ? 'Mono' : t.channels === 2 ? 'Stereo' : `${t.channels} ch`);
  if (t.bitrate && !t.lossless) parts.push(`${t.bitrate} kbps`);
  return parts.join(' · ');
}

/** Judul/artis cadangan dari nama file: "01 - Artis - Judul.mp3" */
export function guessFromName(name) {
  let base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  let track = null;
  const tm = base.match(/^(\d{1,3})\s*[-.)\s]\s*(.+)$/); if (tm) { track = +tm[1]; base = tm[2]; }
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim(), track } : { artist: null, title: base, track };
}

/**
 * AIFF → WAV tanpa mengubah sampel (hanya urutan byte), untuk browser yang tidak bisa memutar AIFF (mis. Chrome).
 * Kualitas identik: PCM 16/24/32-bit dan float 32-bit dipertahankan apa adanya.
 */
export async function aiffToWav(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (str(b, 0, 4) !== 'FORM') throw new Error('Bukan file AIFF');
  const form = str(b, 8, 4); let p = 12, ch = 0, bits = 0, rate = 0, comp = 'NONE', ssnd = null;
  while (p + 8 <= b.length) {
    const id = str(b, p, 4), size = u32be(b, p + 4), d = p + 8;
    if (id === 'COMM') { ch = u16be(b, d); bits = u16be(b, d + 6); rate = Math.round(ext80(b, d + 8)); if (form === 'AIFC' && size >= 22) comp = str(b, d + 18, 4); }
    else if (id === 'SSND') { const off = u32be(b, d); ssnd = b.subarray(d + 8 + off, Math.min(b.length, d + size)); }
    p += 8 + size + (size & 1);
  }
  if (!ssnd || !ch || !rate) throw new Error('AIFF tidak lengkap');
  const float = comp === 'fl32' || comp === 'FL32';
  const little = comp === 'sowt';
  if (!['NONE', 'twos', 'sowt', 'fl32', 'FL32'].includes(comp)) throw new Error('Kompresi AIFF-C ' + comp + ' tidak didukung');
  const bps = Math.ceil(bits / 8), frames = Math.floor(ssnd.length / (bps * ch)), dataLen = frames * bps * ch;
  const out = new Uint8Array(44 + dataLen); const v = new DataView(out.buffer);
  const w = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  w(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, float ? 3 : 1, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * bps, true); v.setUint16(32, ch * bps, true); v.setUint16(34, bps * 8, true);
  w(36, 'data'); v.setUint32(40, dataLen, true);
  if (little || bps === 1) {
    out.set(ssnd.subarray(0, dataLen), 44);
    if (bps === 1) for (let i = 44; i < out.length; i++) out[i] = (out[i] + 128) & 255; // AIFF 8-bit bertanda → WAV 8-bit tak bertanda
  } else {
    for (let i = 0; i < dataLen; i += bps) for (let k = 0; k < bps; k++) out[44 + i + k] = ssnd[i + bps - 1 - k];
  }
  return new Blob([out], { type: 'audio/wav' });
}

/** Apakah perangkat ini dapat memutar format tersebut (berdasarkan kemampuan browser, bukan tebakan). */
export function canPlay(tech) {
  if (typeof document === 'undefined' || !tech) return true;
  const a = document.createElement('audio');
  const c = tech.codec || '';
  if (c === 'ALAC') return !!a.canPlayType('audio/mp4; codecs="alac"');
  if ((tech.container || '').startsWith('AIFF')) return !!a.canPlayType('audio/aiff') || !!a.canPlayType('audio/x-aiff');
  return true;
}
