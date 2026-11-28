# Checklist Pengembangan — Queen Aurora 1.0.0

Status: ✓ selesai & diuji · ◐ sebagian (batasan platform) · ✗ membutuhkan persyaratan eksternal

## Identitas & desain
- ✓ Nama Queen Aurora Music Player, tagline, ikon mahkota-aurora, ikon maskable
- ✓ Tema gelap / terang / ikuti sistem — charcoal, grafit, champagne gold, ungu
- ✓ Tata letak desktop (sidebar, konten, pemutar bawah) & HP (tab bawah, mini bar)

## Instalasi
- ✓ Manifest + service worker (diuji aktif di Chrome)
- ✓ Instal di Mac/Windows (Chrome/Edge), Android (Chrome), iPhone/iPad (Safari, Tambah ke Layar Utama)
- ✓ Buka file audio dari Finder/Explorer ("Buka dengan") untuk aplikasi terpasang di Chrome desktop
- ✓ Pemberitahuan versi baru + tombol Perbarui

## Pustaka
- ✓ Folder bertingkat (desktop), impor (HP), file tunggal
- ✓ Metadata & sampul: MP3, FLAC, M4A/AAC, ALAC, OGG Vorbis, Opus, WAV, AIFF (97 uji lulus)
- ✓ Info teknis asli: format, sample rate, bit depth, channel, bitrate, durasi
- ✓ Album, artis, genre, tahun; filter format, genre, Hi-Res, favorit; pencarian; pengurutan
- ✓ Lagu ganda, file rusak/hilang, pindai ulang bertahap, pulih otomatis
- ✓ Favorit, rating, jumlah putar, Terakhir Diputar, Baru Ditambahkan
- ✓ Ganti sampul album (disimpan di aplikasi, file asli tidak diubah)
- ◐ Pemantauan folder: dipindai ulang otomatis saat aplikasi dibuka (bukan pemantauan terus-menerus)

## Pemutaran
- ✓ Putar/jeda, berikutnya/sebelumnya, seek, volume, bisu
- ✓ Acak, ulangi semua, ulangi satu; antrean dengan geser-urutkan
- ✓ Crossfade 0–12 detik (diuji); timer tidur dengan fade-out
- ✓ Simpan & pulihkan antrean serta posisi setelah dibuka ulang (diuji)
- ✓ Tombol media keyboard & Now Playing sistem (Media Session)
- ✓ Penanganan file hilang/rusak/format tidak didukung tanpa macet
- ◐ Gapless: transisi dipercepat, belum sempurna (keterbatasan web)
- ◐ ALAC tidak didukung Chrome — diberi pesan; dapat diputar di Safari

## Audio lanjutan
- ✓ Profil Adaptive, Standard, High Quality, Audiophile (jalur minimal)
- ✓ Laporan pemrosesan apa adanya (jalur, efek aktif, resampling)
- ✓ EQ 10 band, preamp, 9 preset + Custom, simpan/impor/ekspor preset
- ✓ Pelindung clipping (preamp otomatis + limiter) — diuji
- ✓ Balance kiri/kanan; normalisasi ReplayGain
- ✓ Pilih perangkat keluaran (Chrome/Edge desktop), deteksi perangkat dicabut
- ◐ Bit-perfect / akses eksklusif DAC: tidak tersedia di web (dinyatakan di aplikasi)

## Visualisasi & mode tampilan
- ✓ Dynamic Spectrum, Audio Waveform (+ garis waktu), Ambient Aurora, Album Art Reactive
- ✓ Otomatis, Mati, layar penuh; intensitas, sensitivitas, warna (termasuk warna sampul), kualitas Low/Balanced/High
- ✓ Now Playing (lirik bersinkron .lrc, antrean, detail), Immersive, Mini Player mengambang (Chrome/Edge desktop)

## Playlist
- ✓ Buat, ganti nama, hapus, tambah/hapus lagu, geser-urutkan
- ✓ Playlist pintar: Baru Ditambahkan, Paling Sering, Rating Tertinggi, Hi-Res, Belum Pernah Diputar
- ✓ Impor/ekspor M3U; playlist tetap utuh saat file dipindah

## Streaming
- ✓ Radio internet: tambah/ubah/hapus, favorit, uji siaran, penanganan error
- ✗ Apple Music: kerangka siap; butuh Apple Developer Program + token MusicKit
- ◐ Metadata judul lagu dari radio: tidak dapat dibaca aplikasi web

## Pengujian (semua dijalankan)
- ✓ `tests/metadata.test.mjs` — 97 lulus
- ✓ `tests/queue.test.mjs` — 18 lulus
- ✓ `tests/aiff.test.mjs` — sampel identik dengan referensi
- ✓ `tests/browser_test.py` — 32 lulus (Chrome desktop, emulasi iPhone & Android)
- ✓ `tests/folder_test.py` — 8 lulus
- ✓ Kinerja: 3.000 lagu tampil dalam 17 ms
- ☐ Uji di perangkat fisik (MacBook, iPhone, Android, Windows) — menunggu setelah diunggah ke GitHub Pages

## Rencana berikutnya
- Sinkronisasi antarperangkat (memerlukan server/akun — setelah pindah ke hosting berbayar)
- Apple Music setelah token MusicKit tersedia
