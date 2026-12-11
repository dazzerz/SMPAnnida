# SMP Annida 24/7 VM Bridge (Antigravity CLI)

Server HTTP ringan (tanpa `npm install`, cukup Node.js 20+) yang menghubungkan fitur **Asisten AI & Buat Soal** di website GitHub Pages langsung ke **Antigravity CLI** yang sudah login di VM kamu 24/7.

## 3 Langkah Jalankan di VM

### 1. Siapkan `.env` dan jalankan bridge
```bash
cd vm-bridge
cp .env.example .env
nano .env   # Isi SUPABASE_URL, SUPABASE_ANON_KEY, dan cek AI_CLI_BIN / AI_CLI_ARGS
node server.js
```
Cek kesehatan bridge secara lokal di VM:
```bash
curl http://127.0.0.1:3001/health
```

### 2. Ekspos ke HTTPS otomatis pakai Cloudflare Tunnel (Gratis, tanpa buka port firewall)
Untuk tes cepat:
```bash
cloudflared tunnel --url http://127.0.0.1:3001
```
Atau buat **Named Tunnel permanen** (URL tidak berubah saat VM restart) lewat dashboard Cloudflare Zero Trust (`one.dash.cloudflare.com` -> Networks -> Tunnels) dan arahkan ke `http://127.0.0.1:3001`.

Supaya jalan 24/7 otomatis saat VM reboot, jalankan `node server.js` pakai `pm2` atau `systemd`:
```bash
pm2 start server.js --name annida-vm-bridge
pm2 save && pm2 startup
```

### 3. Tempel URL HTTPS di Website SMP Annida
1. Buka **Dashboard Akademik -> Bank Soal & LJK**.
2. Klik tombol **Tanya Asisten AI** di pojok kanan bawah -> klik ikon gerigi (**Sambungkan VM**).
3. Tempel URL HTTPS Cloudflare Tunnel (contoh: `https://ai.smpannida.sch.id` atau `https://xxx.trycloudflare.com`) lalu klik **Tes & Simpan**.
4. Selesai! Guru tinggal ketik topik atau chat biasa, balasan langsung datang dari VM kamu.
