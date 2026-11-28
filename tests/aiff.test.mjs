// Uji konversi AIFF → WAV: sampel harus identik (hanya urutan byte yang berubah).
import { readFileSync } from 'node:fs';
import { aiffToWav, parseAudio } from '../js/metadata.js';
import { execFileSync } from 'node:child_process';
const src = process.argv[2];
const wav = new Uint8Array(await (await aiffToWav(new Blob([readFileSync(src)]))).arrayBuffer());
const m = await parseAudio(wav);
// bandingkan dengan konversi ffmpeg ke PCM s24le mentah
const ref = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', src, '-f', 's24le', '-c:a', 'pcm_s24le', '-'], { maxBuffer: 1 << 26 });
const pcm = wav.subarray(44);
let same = pcm.length === ref.length; for (let i = 0; same && i < ref.length; i++) if (pcm[i] !== ref[i]) same = false;
console.log(`WAV: ${m.tech.codec} ${m.tech.bitDepth}-bit ${m.tech.sampleRate} Hz ${m.tech.duration?.toFixed(2)}s · sampel identik dengan referensi ffmpeg: ${same}`);
process.exit(same && m.tech.bitDepth === 24 && m.tech.sampleRate === 48000 ? 0 : 1);
