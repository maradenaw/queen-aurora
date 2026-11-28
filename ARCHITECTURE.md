# Arsitektur Queen Aurora

Aplikasi web progresif (PWA) tanpa server dan tanpa dependensi luar. Satu kode untuk desktop dan HP. Semua data disimpan di perangkat (IndexedDB).

```
index.html            kerangka tampilan
manifest.webmanifest  identitas aplikasi untuk instalasi (nama, ikon, file handler)
sw.js                 service worker: cache aplikasi agar cepat & bisa offline (musik tidak pernah di-cache)
css/app.css           sistem desain (gelap/terang/sistem, desktop & HP)
js/
  app.js        titik masuk: navigasi, bilah pemutar, Now Playing, Immersive, Mini Player, pintasan, instalasi
  views.js      halaman: Beranda, Pustaka, Lagu, Album, Artis, Playlist, Radio, Streaming, Pengaturan, EQ
  ui.js         komponen bersama: ikon, dialog, menu, daftar virtual, urut-geser
  db.js         IndexedDB (tracks, blobs, art, folders, handles, playlists, stations, kv) + migrasi bertahap
  metadata.js   pembaca tag & data teknis: ID3v1/v2, FLAC, MP4/M4A/ALAC, OGG Vorbis/Opus, WAV, AIFF; AIFF→WAV
  library.js    pustaka: folder (desktop), impor (HP), pindai bertahap, sampul, duplikat, file hilang/rusak
  queue.js      logika antrean murni (acak, ulangi, geser, simpan/pulihkan) — diuji otomatis
  player.js     koordinator pemutaran tunggal: lokal/radio, crossfade, timer tidur, lirik, Media Session
  audio.js      mesin audio adaptif: profil, rangkaian Web Audio (EQ, preamp, ReplayGain, balance, limiter),
                model kemampuan per sumber, laporan pemrosesan jujur, perangkat keluaran
  playlists.js  playlist biasa & pintar, impor/ekspor M3U
  visualizer.js Spectrum, Waveform, Ambient Aurora, Album Art Reactive; kualitas Low/Balanced/High
tests/          uji otomatis (Node + Chrome headless)
```

## Keputusan utama

- **Satu sumber suara:** `Player` adalah satu-satunya pengendali. Radio dan lagu lokal tidak pernah berbunyi bersamaan.
- **Dua jalur audio:** *langsung* (elemen audio → sistem) dan *Web Audio* (elemen → preamp → ReplayGain → EQ → balance → limiter → volume → analyser → keluaran). Rangkaian disusun ulang sesuai pengaturan, jadi node yang tidak dipakai benar-benar dilewati.
- **Model kemampuan:** `engine.capabilities(sumber)` menentukan kontrol mana yang aktif. Kontrol yang tidak bisa bekerja dinonaktifkan disertai alasannya.
- **Radio** selalu memakai jalur langsung. Data audio lintas-server tanpa izin CORS hanya akan menghasilkan sunyi bila dialirkan ke Web Audio.
- **iOS:** profil Adaptive memakai jalur langsung agar musik tetap berjalan saat layar terkunci.
- **Pustaka desktop** menyimpan pegangan folder (`FileSystemDirectoryHandle`). File asli tidak disalin atau diubah. File yang hilang ditandai, bukan dihapus, sehingga playlist tetap utuh dan pulih otomatis saat file dikembalikan.
- **Pustaka HP** menyalin lagu ke IndexedDB dan meminta penyimpanan permanen (`navigator.storage.persist`).
- **Daftar virtual** untuk daftar lebih dari 150 lagu: hanya ±20 baris yang ada di halaman. Teruji 3.000 lagu tampil dalam 17 ms.
- **Penyedia streaming** dipisah: Apple Music memerlukan token MusicKit (Apple Developer Program), sehingga statusnya "belum dikonfigurasi".
- **Persiapan sinkronisasi:** semua data memakai ID stabil dan cap waktu (`addedAt`, `updatedAt`, `lastPlayed`), siap disinkronkan saat ada server.
