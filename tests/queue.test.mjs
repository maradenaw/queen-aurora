import { Queue } from '../js/queue.js';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  GAGAL:', m); } };
const ids = ['a', 'b', 'c', 'd', 'e'];
let q = new Queue();
ok(q.set(ids, 1) === 'b', 'mulai di indeks 1');
ok(q.next(true) === 'c' && q.next(true) === 'd' && q.next(true) === 'e', 'berurutan');
ok(q.next(true) === null, 'berhenti di akhir bila ulangi mati');
q.setRepeat('all'); ok(q.next(true) === 'a', 'ulangi semua kembali ke awal');
q.setRepeat('one'); ok(q.next(true) === 'a', 'ulangi satu tetap lagu sama'); ok(q.next(false) === 'b', 'tombol berikutnya tetap pindah saat ulangi satu');
q.setRepeat('off'); ok(q.prev() === 'a', 'sebelumnya'); ok(q.prev() === 'a', 'sebelumnya di awal tetap');
// acak: semua lagu diputar sekali, lagu saat ini tetap pertama
let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
q = new Queue(rnd); q.set(ids, 2); q.setShuffle(true);
ok(q.currentId === 'c', 'acak mempertahankan lagu saat ini');
const seen = [q.currentId]; let n; while ((n = q.next(true))) seen.push(n);
ok(seen.length === 5 && new Set(seen).size === 5, 'acak memutar semua tanpa ulang: ' + seen.join(''));
// pindah urutan & hapus
q = new Queue(); q.set(ids, 0); q.move(4, 1); ok(q.entries.map(e => e.id).join('') === 'aebcd', 'geser urutan');
ok(q.next(true) === 'e', 'urutan putar mengikuti geser');
q.remove(1); ok(q.currentId === 'b', 'hapus lagu yang diputar pindah ke berikutnya');
q.addNext(['x']); ok(q.next(true) === 'x', 'putar berikutnya');
q.add(['y']); ok(q.entries.at(-1).id === 'y', 'tambah ke akhir');
// simpan & pulihkan
const snap = JSON.parse(JSON.stringify(q)); const q2 = new Queue(); q2.restore(snap);
ok(q2.currentId === q.currentId && q2.entries.map(e => e.id).join() === q.entries.map(e => e.id).join(), 'pulihkan antrean');
q2.prune(id => id !== 'x'); ok(!q2.entries.some(e => e.id === 'x'), 'buang lagu yang sudah tidak ada');
q2.clear(); ok(q2.next(true) === null && q2.currentId === null, 'antrean kosong aman');
console.log(`Hasil: ${pass} lulus, ${fail} gagal`); process.exit(fail ? 1 : 0);
