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

**Menu (sama di komputer dan HP):** **Beranda** · **Streaming** · **Cari** · **Radio** · **Pengaturan**.
Beranda berisi pintasan Lagu, Album, Artis, Playlist, dan Favorit, ditambah lagu terakhir diputar, album baru, dan playlist Anda.

**Tombol kembali (HP):** menutup menu, jendela, dan Now Playing lebih dulu, lalu mundur halaman demi halaman sampai Beranda. Di Beranda aplikasi tidak tertutup; tekan tombol Home HP untuk keluar ke layar utama, musik tetap menyala. Aplikasi ditutup lewat pengelola multitasking HP.

## 3. Memasukkan musik

- **MacBook / Windows:** **Beranda** → **Tambah musik**, atau **Pengaturan** → **Sumber musik** → **Tambah folder**. Lagu dibaca langsung dari folder dan tidak disalin. Folder dipindai ulang otomatis setiap aplikasi dibuka. Bila Chrome meminta izin lagi, klik **Izinkan** pada pita di atas.
- **HP (Android/iPhone):** **Beranda** → **Tambah musik**, atau **Pengaturan** → **Sumber musik** → **Impor lagu**. Lagu disalin ke penyimpanan aplikasi, sehingga memakai ruang penyimpanan HP.
- **Perawatan pustaka** (lagu ganda, file bermasalah, pindai ulang): menu **Pengaturan**.
- **Lirik:** ditampilkan bila tersimpan di dalam file lagu, atau bila ada file `.lrc` dengan nama yang sama di folder lagu (desktop).

## 4. Streaming

Menu **Streaming** menyimpan tautan lagu, album, dan playlist dari **Spotify, YouTube, YouTube Music, SoundCloud, Deezer, dan Apple Music**, lalu memutarnya dengan **pemutar resmi** layanan tersebut. Queen Aurora tidak mengunduh atau menyimpan musik dari layanan streaming.

- Salin tautan dari aplikasi layanan (**Bagikan → Salin tautan**), lalu tempel di menu Streaming.
- Musik streaming tetap berbunyi saat pindah menu dan berlanjut dari posisi terakhir.
- Hanya satu sumber yang bersuara: memutar lagu, radio, atau streaming menjeda sumber lain tanpa mengulangnya dari awal. Radio yang diputar lagi tersambung ke siaran langsung.
- Bar pemutar di bawah ikut mengendalikan Spotify, YouTube, dan SoundCloud. Deezer dan Apple Music tidak menyediakan kendali dari luar, jadi jedanya manual.
- Aturan akun penyedia tetap berlaku. Di Spotify, lagu penuh lewat pemutar sematan hanya untuk akun Premium yang sudah masuk di browser yang sama; selain itu hanya cuplikan. Tombol **Buka di Spotify/YouTube** membuka lagu langsung di aplikasi layanan.
- Iklan di dalam pemutar berasal dari layanan penyedia dan tidak boleh dihalangi. Halaman Streaming sendiri bebas banner.
- **Lampu jaringan** di samping judul menu Streaming dan Radio: **hijau** = internet tersambung, **kuning** = sedang memeriksa atau koneksi lambat, **merah** = internet terputus (termasuk Wi-Fi yang tersambung tetapi tidak ada internet). Lampu berubah otomatis. Radio yang terputus karena jaringan disambung lagi otomatis begitu internet pulih; lagu di perangkat tetap bisa diputar saat offline.

## 5. Banner

Banner tampil **paling atas** di Beranda, Cari, Radio, dan Pengaturan; isinya diatur di `campaigns.json`. Halaman turunan (Album, Artis, Lagu, Playlist, Favorit) dan halaman Streaming tidak memakai banner.

## 6. Format audio

Data teknis (format, sample rate, bit depth, channel, bitrate) dibaca dari isi file, bukan dari nama file.

| Format | Chrome / Edge (Mac & Windows, Android) | Safari (iPhone/iPad, Mac) |
|---|---|---|
| MP3, AAC/M4A, FLAC, WAV | ✓ | ✓ |
| OGG Vorbis, Opus | ✓ | ✓ (iOS 17 ke atas) |
| AIFF | ✓ dikonversi otomatis ke WAV di memori, sampel tetap identik | ✓ |
| ALAC (Apple Lossless) | ✗ tidak didukung Chrome; aplikasi memberi tahu dengan jelas | ✓ |

Tabel ini sudah diuji di Chrome. Dukungan di Safari mengikuti spesifikasi Apple dan belum diuji di perangkat fisik.

## 7. Batasan yang perlu diketahui (dinyatakan apa adanya)

- **Bit-perfect / akses eksklusif DAC:** tidak tersedia di aplikasi web. Suara selalu melewati mixer sistem operasi. Aplikasi menampilkan status pemrosesan yang sebenarnya, termasuk bila terjadi resampling.
- **Gapless:** tidak sempurna. Lagu berikutnya disiapkan lebih awal agar jedanya sesingkat mungkin.
- **iPhone/iPad:** gunakan profil Standard agar musik tetap berjalan saat layar dikunci; dengan Audiophile musik bisa berhenti di latar belakang. Crossfade tidak tersedia. iOS dapat menghapus data aplikasi web yang lama tidak dibuka.
- **Suara selalu asli:** tidak ada equalizer, normalisasi, atau balance di aplikasi. Profil **Standard** (bawaan) diputar langsung oleh sistem dan paling stabil, termasuk lewat Bluetooth di mobil dan saat layar terkunci. Profil **Audiophile** memakai jalur minimal (hanya volume) dengan spektrum visual dan informasi teknis. Untuk mengatur bass/treble, pakai equalizer di HP, komputer, atau headset. Tombol next/prev di setir mobil saat radio diputar berpindah antarstasiun di Stasiun Saya.
- **Radio:** alamat stream harus `https://`. Spektrum dan judul lagu dari siaran tidak tersedia, karena data audio dari server lain tidak bisa diproses aplikasi web.
- **Integrasi Spotify penuh** (masuk dengan akun Spotify di dalam aplikasi): ditunda. Aturan pengembang Spotify membatasi aplikasi baru pada 5 pengguna dan penggunaan nonkomersial.
- **Streaming di HP saat layar terkunci:** browser HP biasanya menghentikan pemutar sematan. Lagu lokal dan radio tetap berjalan.
- **Tombol kembali:** di Chrome Android versi lama (sebelum 120) dan browser lain, penahanan tombol kembali di Beranda bergantung pada jumlah sentuhan sebelumnya di aplikasi.
- **Sinkronisasi antarperangkat:** belum ada. Setiap perangkat menyimpan pustaka dan playlist sendiri. Strukturnya sudah disiapkan untuk ditambahkan saat pindah ke hosting berbayar.
- **Mini player mengambang (selalu di atas):** hanya di Chrome/Edge desktop.
- **Nama perangkat audio:** Chrome baru menampilkannya setelah izin mikrofon diberikan sekali. Mikrofon langsung dimatikan dan tidak dipakai.

## 8. Merilis versi baru (dan memberi tahu pengguna)

1. Tambahkan catatan versi baru di bagian **paling atas** `changelog.json` (versi, tanggal, judul, daftar perubahan dalam bahasa sederhana).
2. Samakan nomor versi di tiga tempat: `changelog.json`, `js/app.js` (`A.version`), dan `sw.js` (`VERSION` dan `APP_VERSION`).
3. Unggah file yang berubah ke repositori GitHub.
4. Pengguna otomatis mendapat jendela **"Queen Aurora X tersedia"** berisi daftar perubahan dan tombol **Perbarui sekarang**. Pemeriksaan berjalan saat aplikasi dibuka, tiap 30 menit, dan saat aplikasi kembali dibuka. Setelah memperbarui, catatan **"Apa yang baru"** tampil sekali.
5. Pengguna yang mengaktifkan **Notifikasi pembaruan** (Pengaturan → Aplikasi) juga mendapat notifikasi sistem. Di Android dan Chrome/Edge desktop yang sudah memasang aplikasi, pemeriksaan juga berjalan saat aplikasi tertutup (jadwal diatur browser). Di iPhone, pemberitahuan muncul saat aplikasi dibuka.

## 9. Pindah ke hosting berbayar

Salin seluruh isi folder ke hosting baru, tanpa perubahan kode. Hosting harus memakai **https**. Setelah pindah, pasang ulang aplikasi dari alamat baru. Pustaka di alamat lama tidak ikut pindah, karena data browser terikat pada alamat.

## 10. Tombol pintas (desktop)

`Spasi` putar/jeda · `N`/`P` berikutnya/sebelumnya · `←`/`→` mundur/maju 10 detik · `↑`/`↓` volume · `S` acak · `R` ulangi · `M` bisukan · `L` favorit · `Q` antrean · `F` Immersive · `/` cari · `?` daftar pintasan.
