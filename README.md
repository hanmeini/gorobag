# Geroobag — Real-Time Street Food Cart Tracker (ITC 9.0 UDINUS 2027)

**Geroobag** adalah aplikasi web *full-stack mobile-first* yang menghubungkan **pedagang kaki lima (PKL) gerobak keliling** dan **pembeli di sekitar Semarang** secara *real-time* — dilengkapi 1-Tap Ping anti-prank, suara panggilan otomatis Bahasa Indonesia (*Voice TTS*) untuk pedagang yang sedang mendorong gerobak, *Geofence Radar Alert*, status stok 1-ketuk, dan *Demand Heatmap* anonim (**"Lagi Pengen"**).

---

## Fitur Utama

### Sisi Pembeli (`/`)
- **Peta Gerobak Real-Time (Guest-Friendly):** Peta interaktif Semarang (Leaflet + CartoDB Voyager) dengan pin SVG kustom & filter kategori tanpa perlu login untuk melihat gerobak aktif.
- **1-Tap Ping & Anti-Prank Server Guard:** Panggil gerobak dengan preset catatan cepat. Server (`/api/pings`) memvalidasi jarak Haversine (`<= 1000 m`), status stok (`!= 'sold_out'`), batas 1 panggilan aktif, maks. 3 panggilan/jam, skor kepercayaan (`trust_score >= 50`), serta menghitung total estimasi langsung dari harga database.
- **Live Ping Status & Ulasan Cepat:** Pantau status panggilan (*Menunggu → Pedagang Menuju Lokasi → Selesai*) via Supabase Realtime dan beri ulasan 1-ketuk pasca transaksi.
- **Geofence Radar Alert:** Setel kategori jajanan & radius (300m / 400m / 500m). Bunyi lonceng gerobak Web Audio otomatis berbunyi sekali ketika gerobak yang sesuai masuk ke radius Anda.
- **“Lagi Pengen” (Anonim):** Kirim sinyal permintaan kategori makanan di lokasi Anda (rate limit 1× per kategori per jam; koordinat disamarkan ~110 m saat ditampilkan di heatmap).

### Sisi Pedagang (`/vendor`)
- **Driving Mode Hands-Free:** Desain kontras tinggi dengan tombol raksasa (`min-h: 64–84px`) agar aman diketuk saat berkeliling.
- **Throttled GPS:** `watchPosition` hanya mengirim `PATCH /api/vendor/location` bila lewat `>= 30 detik` atau berpindah `>= 25 meter` untuk menghemat baterai dan kuota.
- **Incoming Ping Fullscreen + Indonesian Voice TTS:** Saat ada panggilan masuk, layar menampilkan overlay kontras tinggi **TERIMA / LEWATI** sekaligus membacakan pesanan via `window.speechSynthesis` (`lang = 'id-ID'`) dengan *fallback chime* Web Audio.
- **Status Stok 1-Ketuk & Kelola Menu:** Tombol besar *Masih Banyak / Tinggal Sedikit / Habis*. Menekan **Habis** langsung menyembunyikan gerobak dari peta pembeli & menolak panggilan pending secara otomatis.
- **Zona Ramai (*Demand Heatmap* & Rekomendasi Rute Terbaik):** Peta panas `leaflet.heat` dari `/api/demand` (koordinat dibulatkan 3 desimal tanpa `buyer_id`) plus **Spatial-Temporal Weighted Scoring** murni TypeScript (`/api/vendor/route-recommendation`) dari 5 faktor (*Lagi Pengen* ber-*time-decay*, Radar pembeli aktif, pola historis slot jam WIB, profil keramaian kawasan Semarang, dan penalti kompetitor 500 m) dengan garis rute jalan **OSRM** & tombol suara **Bacakan Rute**.
- **Rekap Omzet & Rute Terlaris:** Ringkasan pesanan selesai hari ini, estimasi omzet, rata-rata rating, dan Top 3 area terbaik (grid ~200 m).

### Panel Evaluator Juri (`Mode Demo Juri`)
- Muncul otomatis **hanya** saat login menggunakan akun demo (`profile.is_demo === true`).
- Tombol **Gerakkan Gerobak (+1)** memindahkan *Bakso Pak Budi* melewati 5 titik rute Semarang:
  1. `0`: UDINUS / Jl. Imam Bonjol (`~555 m` dari pembeli demo)
  2. `1`: Bundaran Tugu Muda (`~357 m` — **memicu Radar Geofence 400 m otomatis!**)
  3. `2`: Jl. Pandanaran (`~150 m` — ideal untuk uji 1-Tap Ping + Voice TTS)
  4. `3`: Lokasi Pembeli (`~25 m`)
  5. `4`: Simpang Lima (`~540 m`)
- Tombol **Reset Demo** mengembalikan posisi ke langkah 0, menghapus ping demo aktif, dan mereset `trust_score` demo ke 100.

---

## Arsitektur & Teknologi

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (`strict: true`)
- **Styling:** Tailwind CSS v4, Lucide React
- **Database, Auth & Realtime:** Supabase (`@supabase/supabase-js` + `@supabase/ssr`) dengan PostgreSQL RLS & Realtime Publication
- **Validasi:** Zod pada seluruh Route Handler (`/api/*`)
- **Pemetaan:** Leaflet, React-Leaflet, Leaflet.heat (selalu dimuat dengan `next/dynamic(..., { ssr: false })` & `L.divIcon`)
- **Audio / TTS:** Native Web Speech API (`id-ID`) + Web Audio API chime synthesizer

---

## Struktur Database (`supabase/schema.sql`)

| Tabel | Fungsi |
| --- | --- |
| `profiles` | Profil pengguna 1 sistem auth 2 peran (`buyer` / `vendor`), `trust_score`, `is_demo` |
| `vendors` | Data gerobak keliling, koordinat *real-time*, status online & stok |
| `vendor_menus` | Daftar menu & harga milik masing-masing gerobak |
| `pings` | Panggilan 1-Tap Ping lengkap dengan jarak Haversine & status transaksi |
| `demand_requests` | Sinyal "Lagi Pengen" (berlaku 2 jam, RLS ketat & GET dianonimkan 3 desimal) |
| `geofence_alerts` | Pengaturan Radar peringatan radius milik pembeli |
| `reviews` | Ulasan cepat & rating 1–5 untuk pesanan `completed` |

---

## Cara Menjalankan Secara Lokal

1. **Install dependensi**
   ```bash
   npm install
   ```

2. **Konfigurasi Environment Variables**
   Salin `.env.example` menjadi `.env.local` lalu isi kunci proyek Supabase Anda:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
   ```

3. **Jalankan Skema Database**
   Buka **Supabase Dashboard → SQL Editor**, lalu tempel dan jalankan seluruh isi file [`supabase/schema.sql`](supabase/schema.sql).

4. **Isi Data Contoh Semarang (Seed)**
   ```bash
   npm run seed
   ```
   Script ini idempoten dan akan membuat akun demo, 4 gerobak aktif (Bakso Pak Budi, Siomay Kang Asep, Mie Ayam Mas Joko, Tahu Bulat Mang Ujang), menu, 5 titik demand aktif, radar 400 m default untuk akun pembeli demo, serta 2 riwayat transaksi selesai + ulasan.

5. **Jalankan Server Pengembangan**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000`.

---

## Akun Demo Juri ITC 9.0

Tersedia tombol masuk 1-klik langsung di halaman `/login`:

| Peran | Email | Kata Sandi | Lokasi / Catatan |
| --- | --- | --- | --- |
| **Demo Pembeli** | `demo.pembeli@tengteng.id` | `DemoJuri2027!` | Pin tetap di Jl. Pandanaran (`-6.9852, 110.4135`), Radar Bakso 400 m aktif |
| **Demo Pedagang** | `demo.pedagang@tengteng.id` | `DemoJuri2027!` | **Bakso Pak Budi** — mulai di UDINUS (`-6.9826, 110.4092`, ~555 m) |

### Skenario Uji Cepat Juri (2 Jendela Berdampingan)
1. Jendela kiri: Login sebagai **Demo Pembeli** di `/`.
2. Jendela kanan: Login sebagai **Demo Pedagang** di `/vendor`, lalu klik **Aktifkan Suara**.
3. Di widget **Mode Demo Juri**, klik **Gerakkan Gerobak (+1)** sekali → *Bakso Pak Budi* pindah ke Tugu Muda (`~357 m`) dan **banner + lonceng Radar Geofence berbunyi otomatis** di jendela pembeli!
4. Klik **Gerakkan Gerobak (+1)** lagi → pindah ke Jl. Pandanaran (`~150 m`). Klik pin gerobak → **Panggil Gerobak** → pilih porsi & catatan → **Kirim Panggilan Sekarang**.
5. Di jendela pedagang, layar overlay **TERIMA / LEWATI** muncul penuh dan **suara TTS Bahasa Indonesia otomatis membacakan pesanan**.
6. Klik **TERIMA** lalu **PESANAN SELESAI** → jendela pembeli otomatis memunculkan kartu **Ulasan Cepat** dan omzet tercatat di tab **Rekap Omzet**.
7. Di jendela pembeli, coba klik **Lagi Pengen** lalu buka tab **Zona Ramai** di `/vendor` untuk melihat *Demand Heatmap* teranonimisasi.

---

## Keamanan & Privasi
- `SUPABASE_SERVICE_ROLE_KEY` hanya dipakai di server (`src/lib/supabase/admin.ts`) dan script seed — tidak pernah diekspos ke bundle client.
- Semua validasi jarak (`<= 1 km`), status stok, batas rate-limit anti-prank, serta kalkulasi harga dijalankan di server (`/api/pings`).
- Endpoint publik/pedagang `GET /api/demand` membulatkan koordinat ke 3 angka di belakang koma (~110 m) dan tidak pernah mengembalikan `buyer_id`.
- Seluruh Route Handler memvalidasi input menggunakan `zod`.


---

## Atribusi Ilustrasi

Ilustrasi vektor di `public/illustrations/` (`street-food.svg`, `eating-together.svg`, `deliveries.svg`, `location-search.svg`) berasal dari [unDraw](https://undraw.co) oleh Katerina Limpitsouni, dipakai di bawah [lisensi unDraw](https://undraw.co/license) yang mengizinkan penggunaan gratis untuk keperluan komersial maupun nonkomersial, termasuk modifikasi (warna aksen disesuaikan ke hijau Geroobag `#00AA13`), tanpa kewajiban atribusi. Ilustrasi kategori makanan dan logo gerobak adalah karya orisinal tim Geroobag.
