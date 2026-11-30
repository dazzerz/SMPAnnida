# Security Guide

*Panduan keamanan, mitigasi serangan, dan monitoring untuk SMP Annida.*

## Table of Contents
1. [Otentikasi & Manajemen Sesi](#otentikasi--manajemen-sesi)
2. [Row Level Security (RLS)](#row-level-security-rls)
3. [Mitigasi Cross-Site Scripting (XSS)](#mitigasi-cross-site-scripting-xss)
4. [Content-Security-Policy (CSP)](#content-security-policy-csp)
5. [Monitoring & Analytics](#monitoring--analytics)
6. [Enkripsi NIK (PPDB)](#enkripsi-nik-ppdb)
7. [Security Checklist untuk Reviewer](#security-checklist-untuk-reviewer)

---

## Otentikasi & Manajemen Sesi
Aplikasi ini memanfaatkan **Supabase Auth** sebagai provider identitas utama (IdP). Saat pengguna *login*, Supabase mengeluarkan token **JWT (JSON Web Token)** yang disimpan dengan aman di dalam penyimpanan perangkat klien (`localStorage`).

Klien Vite membaca token tersebut untuk membuktikan identitas pengguna di setiap *request* `fetch()` maupun ketika melakukan komunikasi *real-time* ke server Supabase. Tidak ada sesi berbasis *Cookie* yang rentan terhadap metode penyadapan lawas (CSRF) karena kita sepenuhnya bergantung pada arsitektur API JWT.

---

## Row Level Security (RLS)
Fitur terpenting di proyek ini adalah **Row Level Security (RLS)** PostgreSQL. RLS dihidupkan untuk **seluruh** tabel publik.
Aturan dasarnya adalah: **Semua *endpoint* akan memblokir 100% pembacaan atau penulisan data jika `auth.uid()` tidak sama dengan kolom pemilik *record*.** Pengecualian hanya diberikan secara selektif kepada entitas administrator.

**Referensi Kebijakan:**
- File definisi RLS lengkap dapat dilihat pada: `sql/rls_policies.sql`.
- Saat mendeploy *environment* baru, **selalu** pastikan mengeksekusi file SQL ini.

---

## Mitigasi Cross-Site Scripting (XSS)
Sebagai *Single Page Application* (SPA) yang merender string HTML statis melalui Javascript DOM, terdapat risiko **Cross-Site Scripting (XSS)** apabila pengguna meng-*input* payload perusak `<script>`.
Untuk mengatasi hal ini, modul internal `js/core/utils.js` telah memiliki fungsi bawaan:
- **`escapeHTML(str)`**: Menghilangkan karakter-karakter spesial HTML (`<`, `>`, `&`, `"`, `'`) dengan entity yang aman.
- **`escapeAttr(str)`**: Mengubah *input* menjadi atribut HTML yang aman.

Segala data dinamis yang ditarik dari *database* (misalnya: *Nama Siswa*, *Catatan Jurnal*) yang diinjeksi melalui *template literals* selalu dilewatkan ke fungsi sanitasi ini terlebih dahulu sebelum dirender oleh `innerHTML`.

---

## Content-Security-Policy (CSP)
Direkomendasikan agar platform hosting (misal: Netlify/Vercel) menambahkan *HTTP Header* **Content-Security-Policy (CSP)** untuk perlindungan tambahan dari eksekusi *script* jarak jauh (RCE).
Contoh implementasi Header yang aman:
```text
Content-Security-Policy: default-src 'self'; img-src 'self' data: https:; script-src 'self' 'unsafe-inline' https://apis.google.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co;
```

---

## Monitoring & Analytics
Jika ada anomali atau intrusi yang tertangkap sebagai *Error* JavaScript, kita wajib mencatatnya. Aplikasi ini siap dihubungkan dengan layanan Sentry atau LogRocket.
- Cukup isi nilai `VITE_ANALYTICS_PROVIDER` di dalam berkas `.env` dengan kata `sentry` atau `logrocket`.
- Konfigurasi `VITE_SENTRY_DSN` atau `VITE_LOGROCKET_ID`.
- Semua *error* yang ditangkap oleh `logError()` secara cerdas akan diteruskan ke panel analitik secara *real-time*.

---

## Enkripsi NIK (PPDB)
NIK dienkripsi **server-side** di PostgreSQL menggunakan `pgcrypto` (AES-256 OpenPGP dengan integrity check) dan kunci 256-bit yang disimpan di **Supabase Vault** (`ppdb_nik_encryption_key`) melalui trigger `trg_encrypt_biodata_nik` pada tabel `biodata_siswa` (migrasi `supabase/migrations/20261130_server_side_nik_encryption.sql`).

- **Penulisan**: Frontend mengirim NIK melalui HTTPS TLS; trigger database otomatis mengenkripsi nilai menjadi format `pgc:<base64>` sebelum disimpan ke disk. Kunci enkripsi tidak pernah dikirim ke browser.
- **Pembacaan/Dekripsi**: Dilakukan melalui RPC `SECURITY DEFINER` (`decrypt_biodata_nik` dan `decrypt_biodata_niks`) yang hanya dapat dipanggil oleh pengguna terautentikasi yang merupakan pemilik pendaftaran (`pendaftaran.user_id = auth.uid()`) atau role berwenang (`admin`, `panitia_ppdb`, `pembina`).
- **Kompatibilitas Legacy**: `js/ppdb/nik-crypto.js` tetap menyimpan fallback dekripsi lokal (`decryptNik`) bila ada data lama terenkripsi CryptoJS, serta guard `VITE_ENCRYPTION_KEY` di `vite.config.js`.

---

## Security Checklist untuk Reviewer
Setiap ada *Pull Request* atau penambahan fitur baru, *Reviewer* (Pemeriksa) wajib mengecek:
- [ ] **Auth**: Apakah modul ini mengecek hak akses (role) pengguna secara implisit menggunakan `checkAuth()`?
- [ ] **RLS**: Jika modul ini membuat tabel baru, apakah skrip pembuatan RLS-nya sudah disertakan dan di-*enable*?
- [ ] **Sanitasi**: Apakah pengolahan DOM *innerHTML* menyaring seluruh input *user* memakai `escapeHTML()`?
- [ ] **CSP**: Apakah *assets* (CSS/JS/Fonts) eksternal ditarik dari domain yang disetujui CSP?
