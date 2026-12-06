# IFP Smartboard Tracker 2026 (Next.js + Supabase + Vercel + GitHub)

Aplikasi web pemantauan pengiriman IFP Smartboard tahun 2026 untuk 7 wilayah Jawa Timur:
- **Kabupaten Mojokerto** & **Kota Mojokerto**
- **Kabupaten Jombang**
- **Kabupaten Lamongan**
- **Kabupaten Sidoarjo**
- **Kota Surabaya**
- **Kabupaten Bojonegoro**

Sekolah yang sudah berstatus **`DELIVERED`** tetap tersimpan dan ditampilkan di dashboard, tabel, maupun peta, dan **otomatis dilewati** (`is_delivered = false`) saat pengecekan ulang.

## Langkah Setup & Deploy

### 1. Setup Supabase
1. Buat project baru di [supabase.com](https://supabase.com).
2. Buka **SQL Editor**, lalu jalankan seluruh isi file `supabase/schema.sql`.
3. Buka **Project Settings → API**, salin:
   - `Project URL` (`NEXT_PUBLIC_SUPABASE_URL`)
   - `anon public key` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `service_role secret key` (`SUPABASE_SERVICE_ROLE_KEY`)
4. Buat file `.env.local` di folder `ifp-web` berdasarkan `.env.example`, lalu unggah seluruh 21.078 NPSN & data tracking saat ini:
   ```bash
   node scripts/seed-supabase.mjs
   ```

### 2. Push ke GitHub
```bash
cd ifp-web
git init
git add .
git commit -m "Initial IFP Tracker 2026"
git branch -M main
git remote add origin https://github.com/USERNAME/ifp-tracker.git
git push -u origin main
```
*(Opsional untuk jadwal otomatis 06:00, 12:00, 18:00 WIB & background trigger dari HP: tambahkan `NEXT_PUBLIC_SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` di **GitHub Repo → Settings → Secrets and variables → Actions**.)*

### 3. Deploy ke Vercel
1. Buka [vercel.com/new](https://vercel.com/new) dan **Import** repo GitHub tersebut.
2. Masukkan Environment Variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, dan opsional `GITHUB_TOKEN` + `GITHUB_REPO`).
3. Klik **Deploy**.
