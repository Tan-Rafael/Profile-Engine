# Memasang README profil otomatis

Paket ini membuat README yang tampil di halaman profil GitHub Anda (`github.com/Tan-Rafael`). Gambar header, statistik, bahasa, aktivitas, dan tabel proyek diperbarui otomatis oleh GitHub Actions dari data **publik** GitHub. Tidak ada dependensi npm dan tidak ada rahasia (token, kata sandi) yang perlu Anda buat atau simpan.

> **Status jujur.** Kode dan 74 ujinya sudah dijalankan di lingkungan pengembangan, dan langkah commit pada workflow sudah disimulasikan di repositori git lokal. Workflow-nya sendiri **belum pernah berjalan di GitHub**. Setelah langkah 4 di bawah, jalankan sekali secara manual dan periksa hasilnya.

## Isi paket

| Berkas | Fungsi |
|---|---|
| `README.md` | Teks profil. Bagian di antara `<!-- AUTO:... -->` diisi mesin; teks lain bebas Anda ubah. |
| `profile.config.json` | Satu-satunya berkas pengaturan. |
| `assets/*.svg` | Delapan gambar (header, statistik, bahasa, aktivitas, masing-masing versi gelap dan terang). Saat ini berisi keadaan "belum ada data" yang jujur; terisi saat workflow pertama berjalan. |
| `scripts/` | Generator (Node 22, tanpa paket tambahan) dan ujinya di `scripts/test/`. |
| `.github/workflows/update-profile.yml` | Menjalankan uji lalu generator tiap 12 jam, saat Anda mengubah pengaturan atau skrip, dan saat dijalankan manual. |
| `.github/dependabot.yml` | Meminta pembaruan versi action tiap minggu lewat pull request. |

## Pasang

1. **Buat repositori khusus profil.** Di GitHub: *New repository*, nama **persis sama dengan username** (`Tan-Rafael`), visibilitas **Public**. Boleh kosong. GitHub hanya menampilkan README sebagai profil dari repositori dengan nama itu.
2. **Salin seluruh isi folder ini ke akar repositori itu** (bukan ke dalam subfolder): `README.md`, `profile.config.json`, `package.json`, `assets/`, `scripts/`, `.github/`, `.gitattributes`, `.gitignore`. Cabang utamanya harus `main` (workflow hanya terpicu push ke `main`; jadwal selalu memakai cabang bawaan repositori).
3. **Aktifkan Actions** bila belum: tab *Actions* → setujui penggunaan workflow.
4. **Jalankan pertama kali:** tab *Actions* → *Perbarui profil* → *Run workflow*. Setelah hijau, muat ulang halaman `github.com/Tan-Rafael`: statistik, bahasa, aktivitas, dan tabel proyek terisi dari repositori publik Anda.
5. **Setelah situs 3D terbit**, isi `portfolioUrl` di `profile.config.json` dengan alamat `https://...` situs Anda dan commit. Perubahan itu memicu workflow dan tombol tautan dwibahasa muncul di README. Selama kolom itu kosong, tidak ada tautan portfolio (tidak ada alamat karangan).

Jika langkah penyimpanan gagal dengan galat izin (403), buka *Settings → Actions → General → Workflow permissions* dan pilih *Read and write permissions*. Bila cabang `main` dilindungi aturan, izinkan `github-actions[bot]` mendorong ke sana.

## Mengubah isi

**Teks.** Sunting `README.md` di mana saja di luar penanda `<!-- AUTO:links -->`, `<!-- AUTO:visuals -->`, dan `<!-- AUTO:projects -->`. Isi di dalam penanda akan ditimpa pada pembaruan berikutnya. Jangan hapus atau ubah penanda itu: bila hilang, generator berhenti dengan pesan yang menyebut penanda mana.

**Pengaturan** (`profile.config.json`):

| Kolom | Arti | Batas |
|---|---|---|
| `handle` | Username GitHub yang dibaca datanya | username GitHub yang valid |
| `name` | Nama di header gambar | dipotong di 40 huruf |
| `tagline.id` | Kalimat di bawah nama pada header | dipotong di 48 huruf |
| `portfolioUrl` | Alamat situs portfolio; kosong = tanpa tautan | `https://`, tanpa spasi, kurung, atau kutip |
| `pinned` | Nama repo yang ditampilkan lebih dulu, berurutan | daftar teks |
| `hiddenRepos` | Repo yang tidak pernah ditampilkan (repo profil sendiri sudah termasuk) | daftar teks |
| `includeArchived` | Tampilkan repo arsip | `true` / `false` |
| `maxProjects` | Jumlah baris tabel proyek | 1 sampai 12 |
| `weeks` | Rentang grafik aktivitas | 4 sampai 26 minggu |
| `sections` | Matikan bagian dengan `false`: `stats`, `languages`, `activity`, `projects` | |

Fork tidak pernah ditampilkan. Setelah mengubah pengaturan, commit: workflow berjalan sendiri.

## Cara kerja dan perilaku saat gagal

- Data dari REST API GitHub (`/users/...`, `/repos`, `/events/public`). Di Actions, token bawaan `GITHUB_TOKEN` dipakai untuk mencoba kalender kontribusi (GraphQL); bila ditolak atau kosong, grafik memakai peristiwa publik (hanya sekitar 90 hari terakhir tersedia dari API) dan teks catatan di log menjelaskannya. Judul grafik menyebut sumbernya (`contributions` atau `public events`).
- Statistik bahasa menghitung **bahasa utama per repo**, bukan jumlah baris kode.
- Gangguan sementara (jaringan, batas laju, galat server): gambar lama dipertahankan dan langkah tetap hijau; log menyebut penyebabnya. Salah ketik username: gagal merah dengan pesan jelas. Pengecualian: jika belum ada gambar sama sekali, dibuat versi "belum ada data".
- Commit hanya terjadi bila `README.md` atau `assets/` benar-benar berubah, memakai identitas `github-actions[bot]`.
- GitHub dapat menunda jadwal saat beban tinggi, dan pada repositori publik **menonaktifkan workflow terjadwal setelah 60 hari tanpa aktivitas repositori**. Bila pembaruan berhenti, buka tab *Actions* dan aktifkan kembali, atau jalankan manual.

## Privasi dan keamanan

- Hanya data publik yang dibaca; tidak ada data privat, email, atau token pihak ketiga.
- Token tidak pernah dibaca dari argumen baris perintah, dicetak ke log, atau ditulis ke berkas. Sebelum menulis, generator memeriksa bahwa token tidak muncul di keluaran (termasuk bentuk yang di-escape) dan membatalkan penulisan bila muncul.
- Workflow hanya meminta izin `contents: write` pada satu job untuk mengirim `README.md` dan `assets/`; izin dasar `contents: read`.
- Gambar adalah SVG statis tanpa skrip, tautan, font, atau gambar luar. Animasi CSS di dalamnya (orbit, kursor) otomatis mati bagi pengunjung yang memilih "kurangi gerakan".
- Teks dari data GitHub (deskripsi repo, nama bahasa) di-escape sebelum masuk ke tabel Markdown dan gambar; URL selain `https://` tidak dijadikan tautan.

## Menjalankan di komputer sendiri (opsional)

Perlu Node 22.

```bash
node --test "scripts/test/*.test.mjs"    # jalankan uji
node scripts/generate.mjs --empty        # tanpa jaringan: gambar "belum ada data"
node scripts/generate.mjs --check        # tidak menulis; keluar 1 bila ada yang akan berubah
node scripts/generate.mjs                # ambil data hidup dan tulis berkas
```

Tanpa token, API publik GitHub dibatasi sekitar 60 permintaan per jam per alamat IP; cukup untuk pemakaian ini. Token boleh diberikan lewat variabel lingkungan `GITHUB_TOKEN` (jangan lewat argumen dan jangan disimpan di repositori).

## Pemecahan masalah

| Gejala | Penyebab dan langkah |
|---|---|
| README tidak muncul di profil | Repositori harus Public, bernama sama dengan username, dan `README.md` ada di akar. |
| Langkah uji gagal | Baca log; biasanya skrip diubah tanpa menyesuaikan uji. Jangan menimpa profil dengan skrip yang rusak: workflow memang berhenti di sini. |
| `Gagal mengambil data GitHub untuk ... (notfound)` | `handle` di `profile.config.json` salah ketik. |
| Log berisi `(ratelimit)` atau `(network)` | Sementara. Gambar lama dipertahankan; jalankan ulang nanti. |
| Tabel proyek kosong | Tidak ada repo publik non-fork, atau semuanya ada di `hiddenRepos`/arsip. |
| Gambar tidak berganti gelap/terang | Mengikuti pengaturan tema GitHub/peramban; versi terang dipakai bila tidak terdeteksi. |
| Pembaruan berhenti berbulan-bulan | Workflow terjadwal dinonaktifkan GitHub (lihat di atas). Aktifkan kembali di tab *Actions*. |

## Batasan yang perlu Anda ketahui

- README GitHub hanya menampilkan Markdown dan gambar statis; pengalaman 3D interaktif ada di situs GitHub Pages (paket `site/`), bukan di sini.
- Versi action (`actions/checkout@v7`, `actions/setup-node@v7`) saya ambil dari salinan tersimpan halaman rilis resmi (Okt 2026) dan belum saya verifikasi langsung ke GitHub. Jika workflow gagal pada tahap *Set up job* karena versi tidak ditemukan, ubah ke versi mayor yang tersedia; Dependabot akan membantu menjaganya.
- Tampilan di dalam GitHub sendiri (tema, kecepatan muat gambar) belum saya periksa. Yang sudah diperiksa: gambar dirender di Chromium lokal pada tema gelap dan terang, termasuk kasus nama panjang dan 4, 8, 12, serta 26 minggu.
