# Queen Aurora Music Player

**Your Music. Your World. Your Sound.**

Pemutar musik yang bisa dipasang di MacBook, Windows, Android, dan iPhone/iPad dari satu alamat web. Musik tetap tersimpan di perangkat Anda dan tidak pernah diunggah ke mana pun.

---

## 1. Mengunggah ke GitHub Pages (sekali saja)

1. Masuk ke **github.com** → klik **+** (kanan atas) → **New repository**.
2. Isi **Repository name**: `queen-aurora`. Pilih **Public**. Klik **Create repository**.
3. Di halaman repositori baru, klik tautan **uploading an existing file**.
4. Buka folder `Queen Aurora Music Player` di Desktop, pilih **semua isinya** (bukan foldernya), lalu seret ke halaman GitHub. Pastikan folder `css`, `js`, dan `icons` ikut terunggah.
5. Klik **Commit changes**.
6. Buka **Settings** → **Pages**. Pada **Branch**, pilih `main` dan folder `/ (root)`, lalu klik **Save**.
7. Tunggu 1–2 menit. Alamat aplikasi akan muncul di halaman yang sama, misalnya:
   `https://NAMA-AKUN.github.io/queen-aurora/`

## 2. Memasang aplikasi

| Perangkat | Cara |
|---|---|
| **MacBook / Windows** | Buka alamat aplikasi di **Chrome** atau **Edge** → klik ikon **Instal** di ujung kanan bilah alamat (atau tombol **Instal aplikasi** di menu kiri). |
| **Android** | Buka di **Chrome** → menu ⋮ → **Instal aplikasi**. |
| **iPhone / iPad** | Buka di **Safari** → tombol **Bagikan** → **Tambah ke Layar Utama**. |

Setelah terpasang, Queen Aurora terbuka di jendelanya sendiri dari Dock, Start Menu, atau layar utama, tanpa membuka browser.

## 3. Memasukkan musik

- **MacBook / Windows:** menu **Pustaka Musik** → **Tambah folder**. Lagu dibaca langsung dari folder dan tidak disalin. Folder dipindai ulang otomatis setiap aplikasi dibuka. Bila Chrome meminta izin lagi, klik **Izinkan** pada pita di atas.
- **HP (Android/iPhone):** menu **Pustaka** → **Impor lagu**. Lagu disalin ke penyimpanan aplikasi, sehingga memakai ruang penyimpanan HP.
- **Lirik:** ditampilkan bila tersimpan di dalam file lagu, atau bila ada file `.lrc` dengan nama yang sama di folder lagu (desktop).

## 4. Format audio

Data teknis (format, sample rate, bit depth, channel, bitrate) dibaca dari isi file, bukan dari nama file.

| Format | Chrome / Edge (Mac & Windows, Android) | Safari (iPhone/iPad, Mac) |
|---|---|---|
| MP3, AAC/M4A, FLAC, WAV | ✓ | ✓ |
| OGG Vorbis, Opus | ✓ | ✓ (iOS 17 ke atas) |
| AIFF | ✓ dikonversi otomatis ke WAV di memori, sampel tetap identik | ✓ |
| ALAC (Apple Lossless) | ✗ tidak didukung Chrome; aplikasi memberi tahu dengan jelas | ✓ |

Tabel ini sudah diuji di Chrome. Dukungan di Safari mengikuti spesifikasi Apple dan belum diuji di perangkat fisik.

## 5. Batasan yang perlu diketahui (dinyatakan apa adanya)

- **Bit-perfect / akses eksklusif DAC:** tidak tersedia di aplikasi web. Suara selalu melewati mixer sistem operasi. Aplikasi menampilkan status pemrosesan yang sebenarnya, termasuk bila terjadi resampling.
- **Gapless:** tidak sempurna. Lagu berikutnya disiapkan lebih awal agar jedanya sesingkat mungkin.
- **iPhone/iPad:** musik bisa berhenti saat layar dikunci bila profil selain Adaptive dipakai. Crossfade tidak tersedia. iOS dapat menghapus data aplikasi web yang lama tidak dibuka.
- **Radio:** alamat stream harus `https://`. EQ, spektrum, dan judul lagu dari siaran tidak tersedia, karena data audio dari server lain tidak bisa diproses aplikasi web.
- **Apple Music:** kerangka penyedia sudah disiapkan. Untuk mengaktifkannya dibutuhkan akun Apple Developer Program (berbayar) untuk token MusicKit dan langganan Apple Music.
- **Sinkronisasi antarperangkat:** belum ada. Setiap perangkat menyimpan pustaka dan playlist sendiri. Strukturnya sudah disiapkan untuk ditambahkan saat pindah ke hosting berbayar.
- **Mini player mengambang (selalu di atas):** hanya di Chrome/Edge desktop.
- **Nama perangkat audio:** Chrome baru menampilkannya setelah izin mikrofon diberikan sekali. Mikrofon langsung dimatikan dan tidak dipakai.

## 6. Memperbarui aplikasi

1. Unggah file yang berubah ke repositori GitHub (timpa file lama).
2. Naikkan nomor versi di `sw.js` (baris `const VERSION = 'qa-1.0.0'`) setiap kali ada perubahan.
3. Aplikasi yang sudah terpasang akan menampilkan pita **"Versi baru tersedia → Perbarui"**.

## 7. Pindah ke hosting berbayar

Salin seluruh isi folder ke hosting baru, tanpa perubahan kode. Hosting harus memakai **https**. Setelah pindah, pasang ulang aplikasi dari alamat baru. Pustaka di alamat lama tidak ikut pindah, karena data browser terikat pada alamat.

## 8. Tombol pintas (desktop)

`Spasi` putar/jeda · `N`/`P` berikutnya/sebelumnya · `←`/`→` mundur/maju 10 detik · `↑`/`↓` volume · `S` acak · `R` ulangi · `M` bisukan · `L` favorit · `Q` antrean · `E` equalizer · `F` Immersive · `/` cari · `?` daftar pintasan.
