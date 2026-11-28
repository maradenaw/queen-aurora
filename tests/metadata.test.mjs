// Uji pembaca metadata dengan file audio asli (dibuat dengan ffmpeg).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseAudio, techLabel, isHiRes, guessFromName } from '../js/metadata.js';

const dir = process.argv[2];
const expect = {
  't_cbr.mp3':    { codec: 'MP3', detail: /Layer III/, sampleRate: 44100, lossless: false, bitrate: [180, 200], pic: true },
  't_vbr.mp3':    { codec: 'MP3', detail: /Layer III/, sampleRate: 44100, lossless: false, pic: false },
  't_24_96.flac': { codec: 'FLAC', sampleRate: 96000, bitDepth: 24, lossless: true, pic: true, hires: true },
  't_aac.m4a':    { codec: 'AAC', sampleRate: 44100, lossless: false, pic: true },
  't_alac.m4a':   { codec: 'ALAC', sampleRate: 48000, bitDepth: 24, lossless: true, hires: true },
  't_vorbis.ogg': { codec: 'Vorbis', sampleRate: 44100, lossless: false },
  't_opus.opus':  { codec: 'Opus', sampleRate: 48000, lossless: false },
  't_16_44.wav':  { codec: 'PCM', sampleRate: 44100, bitDepth: 16, lossless: true, hires: false },
  't_24_48.aiff': { codec: 'PCM', sampleRate: 48000, bitDepth: 24, lossless: true, hires: true },
};
let fail = 0, pass = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('  GAGAL:', msg); } };
for (const f of readdirSync(dir).filter(f => f.startsWith('t_')).sort()) {
  const m = await parseAudio(new Uint8Array(readFileSync(join(dir, f))));
  const e = expect[f]; const t = m.tech;
  console.log(`${f.padEnd(14)} ok=${m.ok} | ${techLabel(t)} | ${t.duration?.toFixed(2)}s | "${m.title}" / ${m.artist} / ${m.album} / ${m.genre} / ${m.year} / #${m.track} | art=${!!m.picture}`);
  ok(m.ok, f + ' terbaca');
  ok(m.title === 'Lagu Uji' && m.artist === 'Artis Uji' && m.album === 'Album Uji', f + ' tag judul/artis/album');
  ok(m.year === 2021 && m.track === 3, f + ' tahun/track ' + m.year + ' ' + m.track);
  ok(m.genre === 'Jazz', f + ' genre');
  ok(t.duration && Math.abs(t.duration - 7) < 0.15, f + ' durasi ' + t.duration);
  ok(t.channels === 1, f + ' channel ' + t.channels);
  if (e.codec instanceof RegExp) ok(e.codec.test(t.codec), f + ' codec ' + t.codec); else ok(t.codec === e.codec, f + ' codec ' + t.codec);
  if (e.detail) ok(e.detail.test(t.codecDetail), f + ' detail ' + t.codecDetail);
  ok(t.sampleRate === e.sampleRate, f + ' sampleRate ' + t.sampleRate);
  if (e.bitDepth) ok(t.bitDepth === e.bitDepth, f + ' bitDepth ' + t.bitDepth);
  ok(t.lossless === e.lossless, f + ' lossless');
  if (e.bitrate) ok(t.bitrate >= e.bitrate[0] && t.bitrate <= e.bitrate[1], f + ' bitrate ' + t.bitrate);
  if (e.pic) ok(m.picture && m.picture.data[0] === 0xff && m.picture.data[1] === 0xd8, f + ' sampul JPEG');
  if ('hires' in e) ok(isHiRes(t) === e.hires, f + ' hires');
}
// file rusak / bukan audio
const junk = await parseAudio(new Uint8Array(5000).fill(7));
ok(junk.ok === false, 'file rusak ditolak');
const g = guessFromName('07 - Raisa - Kali Kedua.mp3');
ok(g.artist === 'Raisa' && g.title === 'Kali Kedua' && g.track === 7, 'tebak dari nama file');
console.log(`\nHasil: ${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);
