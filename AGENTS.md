# AGENTS.md — Geroobag (ITC 9.0 UDINUS 2027 Full-Stack Web App)

## 1. Project Overview
Geroobag is a full-stack mobile-first web application for mobile street food vendors (PKL gerobak keliling) and nearby customers in Semarang.
Core value: Real-time vendor map, 1-Tap Ping with server-side anti-prank geofence + hands-free Indonesian Voice TTS for vendors, buyer Geofence Radar Alert, 1-Tap Stock Status, and anonymous Demand Heatmap ("Lagi Pengen").

## 2. Tech Stack & Strict Rules
- **Framework:** Next.js (App Router), TypeScript (`strict: true`), Tailwind CSS, Lucide React.
- **Database & Auth:** Supabase (`@supabase/supabase-js` + `@supabase/ssr`).
  - NEVER use deprecated `@supabase/auth-helpers-nextjs`.
  - Use `createServerClient` in Server Components / Route Handlers / Middleware and `createBrowserClient` in Client Components.
- **Validation:** `zod` on EVERY Route Handler (`/api/*`) input.
- **Map:** `leaflet` + `react-leaflet` + `leaflet.heat` (with OpenStreetMap / CartoDB Voyager light tiles).
  - ALWAYS load map components via `next/dynamic(..., { ssr: false })` to prevent `window is not defined` SSR errors.
  - ALWAYS use custom `L.divIcon` (HTML/SVG pins) instead of Leaflet's default PNG markers so marker icons never break in Next.js builds.
- **Voice TTS:** Native `window.speechSynthesis` with `lang = 'id-ID'` plus a visual high-contrast alert card + fallback Web Audio chime sound when TTS is unavailable or blocked by browser autoplay policy.
- **Security:**
  - Never expose `SUPABASE_SERVICE_ROLE_KEY` to the client (`NEXT_PUBLIC_*` is strictly for `SUPABASE_URL` and `SUPABASE_ANON_KEY`).
  - Enforce Haversine distance (`<= 1000m`), stock availability (`!= 'sold_out'`), and rate limits (max 1 active ping & max 3 pings/hour per buyer) strictly inside `/api/pings` on the server.
  - Anonymize `/api/demand` GET response by rounding `lat` and `lng` to 3 decimal places (~110m precision) and NEVER returning `buyer_id`.

## 3. UI & Design System Rules
- **Aesthetic:** Clean, minimalist, food-delivery-app-inspired layout (green header, search, chips, cards, bottom nav) with Geroobag's own identity. Avoid cluttered rainbow icons or heavy gradients.
- **Color Palette:**
  - Surfaces: `#FFFFFF` (cards/sheets) and `#F8FAFC` (app background), borders `#E2E8F0`.
  - Typography: `#0F172A` (primary), `#475569` (secondary).
  - Primary Accent: `#00AA13` (Warm Orange — for primary CTA buttons & active cart pins).
  - Semantic Stock Status ONLY: Emerald `#10B981` (Masih Banyak), Amber `#F59E0B` (Tinggal Sedikit), Rose `#EF4444` (Habis / Tolak).
- **Layout:**
  - Customer View (`/`): Full-bleed responsive map with green header + search bar, category filter chips, horizontal "Gerobak terdekat" cards, mobile bottom navigation (Beranda/Radar/Lagi Pengen/Akun), floating bottom sheet for selected vendor details, and desktop floating action buttons (Radar & "Lagi Pengen").
  - Vendor Driving Mode (`/vendor`): Ultra-high-contrast mobile-first dashboard with oversized touch targets (min height `64px`–`80px`) so vendors can tap safely without reading small text.
- **Responsive:** Must work cleanly on 360px mobile screens AND 1280px desktop screens with zero horizontal overflow.

## 4. Folder Structure
- `src/app/` — Pages (`/`, `/login`, `/register`, `/vendor`) & API Route Handlers (`/api/*`)
- `src/components/map/` — Dynamic Leaflet map, vendor markers, heatmap layer
- `src/components/buyer/` — Vendor bottom sheet, 1-Tap Ping modal, Geofence Radar drawer, "Lagi Pengen" modal
- `src/components/vendor/` — Driving mode toggle, incoming ping TTS overlay, 1-tap stock bar, daily analytics card
- `src/components/demo/` — Floating Judge Demo Simulator panel (visible only when `profile.is_demo === true`)
- `src/lib/supabase/` — `client.ts`, `server.ts`, `admin.ts`, `middleware.ts`
- `src/lib/geo.ts` — Pure Haversine distance calculator (`getDistanceMeters`) & Semarang demo waypoints
- `src/types/database.ts` — Shared TypeScript interfaces

## 5. Demo Accounts & Semarang Reference Coordinates
- Default map center: **Imam Bonjol – Tugu Muda – Pandanaran, Semarang** (`-6.9850, 110.4150`).
- Demo Buyer (`demo.pembeli@tengteng.id` / `DemoJuri2027!`): fixed default pin at Jl. Pandanaran (`-6.9852, 110.4135`).
- Demo Vendor (`demo.pedagang@tengteng.id` / `DemoJuri2027!`): "Bakso Pak Budi" moving along 5 preset waypoints from UDINUS (`-6.9826, 110.4092`, 555m away) -> Tugu Muda (`-6.9840, 110.4105`, 357m — triggers 400m Geofence Radar) -> Jl. Pandanaran (`-6.9848, 110.4122`, 150m) -> Lokasi Pembeli (`-6.9851, 110.4133`, 25m) -> Simpang Lima (`-6.9875, 110.4178`).

## 6. Verification Standard
After completing every phase:
1. Run `npm run build` and fix ALL TypeScript or ESLint errors.
2. Verify there are no broken links, unhandled promise rejections, or hydration mismatches.
