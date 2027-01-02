"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BellRing,
  Crosshair,
  Flame,
  Home,
  Search,
  Star,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Radar,
  Store,
  User,
  Users,
  ChevronRight,
  List,
  X,
} from "lucide-react";
import ActivePingTracker from "@/components/buyer/ActivePingTracker";
import DemandModal from "@/components/buyer/DemandModal";
import GeofenceRadarDrawer from "@/components/buyer/GeofenceRadarDrawer";
import PatunganDrawer from "@/components/buyer/PatunganDrawer";
import PingModal from "@/components/buyer/PingModal";
import VendorDetailSheet from "@/components/buyer/VendorDetailSheet";
import JudgeDemoPanel from "@/components/demo/JudgeDemoPanel";
import { CategoryArt, LogoMark } from "@/components/illustrations";
import type { GeofenceOverlay } from "@/components/map/VendorMap";
import { playChime, unlockAudio } from "@/lib/audio";
import {
  DEMO_BUYER_LOCATION,
  formatDistance,
  formatRupiah,
  getDistanceMeters,
  SEMARANG_CENTER,
} from "@/lib/geo";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  STOCK_STATUS_META,
  type GeofenceAlert,
  type NearbyVendor,
  type Ping,
  type Profile,
  type VendorCategory,
} from "@/types/database";

const VendorMap = dynamic(() => import("@/components/map/VendorMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#F1F5F9]">
      <p className="text-sm font-medium text-[#475569]">Memuat peta Semarang…</p>
    </div>
  ),
});

interface BuyerMapWorkspaceProps {
  profile: Profile | null;
}

interface RadarMatchBanner {
  vendor: NearbyVendor;
  distanceMeters: number;
  radiusMeters: number;
}

export default function BuyerMapWorkspace({ profile }: BuyerMapWorkspaceProps) {
  const router = useRouter();
  const isDemoBuyer = Boolean(profile?.is_demo && profile.role === "buyer");

  const [buyerLocation, setBuyerLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
    source: "demo" | "gps" | "default";
  }>({
    lat: DEMO_BUYER_LOCATION.lat,
    lng: DEMO_BUYER_LOCATION.lng,
    label: DEMO_BUYER_LOCATION.label,
    source: isDemoBuyer ? "demo" : "default",
  });

  const [selectedCategory, setSelectedCategory] = useState<
    VendorCategory | "all"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [vendors, setVendors] = useState<NearbyVendor[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  // Phase 4 state: Ping & Geofence Radar
  const [pingTargetVendor, setPingTargetVendor] = useState<NearbyVendor | null>(
    null
  );
  const [activePing, setActivePing] = useState<Ping | null>(null);
  const [liveRoute, setLiveRoute] = useState<{
    geometry: [number, number][];
    distanceMeters: number;
    etaMinutes: number;
  } | null>(null);
  const [geofenceAlerts, setGeofenceAlerts] = useState<GeofenceAlert[]>([]);
  const [radarOpen, setRadarOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [promoVisible, setPromoVisible] = useState(true);
  const [demandOpen, setDemandOpen] = useState(false);
  const [patunganOpen, setPatunganOpen] = useState(false);
  const [radarBanner, setRadarBanner] = useState<RadarMatchBanner | null>(null);
  const [lastDemand, setLastDemand] = useState<{ category: VendorCategory; expiresAt: string } | null>(null);
  const notifiedVendorIdsRef = useRef<Set<string>>(new Set());

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const fetchNearbyVendors = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        lat: String(buyerLocation.lat),
        lng: String(buyerLocation.lng),
        max_km: "12",
      });
      const res = await fetch(`/api/vendors/nearby?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { vendors?: NearbyVendor[] };
      const list = json.vendors ?? [];
      setVendors(list);
      setSelectedVendorId((prev) =>
        prev && list.some((v) => v.id === prev) ? prev : null
      );
    } catch {
      // Keep last known vendor state on transient network failure
    } finally {
      setLoadingVendors(false);
    }
  }, [buyerLocation.lat, buyerLocation.lng]);

  useEffect(() => {
    void fetchNearbyVendors();
  }, [fetchNearbyVendors]);

  // Pulihkan status Lagi Pengen yang masih berlaku
  useEffect(() => {
    try {
      const raw = localStorage.getItem("geroobag-last-demand");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { category: VendorCategory; expiresAt: string };
      if (new Date(parsed.expiresAt).getTime() > Date.now()) setLastDemand(parsed);
      else localStorage.removeItem("geroobag-last-demand");
    } catch { /* abaikan */ }
  }, []);

  // Lanjutkan ping yang tertunda login: kembali ke detail + buka modal ping
  const pendingPingHandledRef = useRef(false);
  useEffect(() => {
    if (!profile || pendingPingHandledRef.current || vendors.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const pingVendorId = params.get("ping") ?? sessionStorage.getItem("geroobag-pending-ping");
    if (!pingVendorId) return;
    const vendor = vendors.find((v) => v.id === pingVendorId);
    if (!vendor) return;
    pendingPingHandledRef.current = true;
    sessionStorage.removeItem("geroobag-pending-ping");
    window.history.replaceState(null, "", "/");
    setSelectedVendorId(vendor.id);
    setPingTargetVendor(vendor);
    showToast(`Lanjut panggil ${vendor.cart_name} ya.`);
  }, [profile, vendors, showToast]);

  // Fetch active pings & geofence alerts when logged in
  const fetchBuyerSessionData = useCallback(async () => {
    if (!profile) return;
    try {
      const [pingsRes, alertsRes] = await Promise.all([
        fetch("/api/pings", { cache: "no-store" }),
        fetch("/api/geofence", { cache: "no-store" }),
      ]);
      if (pingsRes.ok) {
        const pingsJson = (await pingsRes.json()) as { pings?: Ping[] };
        const latestRelevant = (pingsJson.pings ?? []).find(
          (p) =>
            p.status === "pending" ||
            p.status === "accepted" ||
            (p.status === "completed" && !p.has_review)
        );
        setActivePing(latestRelevant ?? null);
      }
      if (alertsRes.ok) {
        const alertsJson = (await alertsRes.json()) as {
          alerts?: GeofenceAlert[];
        };
        setGeofenceAlerts(alertsJson.alerts ?? []);
      }
    } catch {
      // Ignore transient load error
    }
  }, [profile]);

  useEffect(() => {
    void fetchBuyerSessionData();
  }, [fetchBuyerSessionData]);

  // Supabase Realtime updates for vendors (movement, online/offline, stock changes)
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel("public-vendors-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vendors" },
        () => {
          void fetchNearbyVendors();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchNearbyVendors]);

  // Supabase Realtime updates for buyer's own pings
  useEffect(() => {
    if (!profile || !isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`buyer-pings-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "pings",
          filter: `buyer_id=eq.${profile.id}`,
        },
        (payload) => {
          const updated = payload.new as Ping | undefined;
          if (!updated) return;
          setActivePing((prev) =>
            prev && prev.id === updated.id
              ? { ...prev, ...updated, vendor: prev.vendor }
              : prev
          );
          if (updated.status === "accepted") {
            playChime("ping");
            showToast("Pesanan diterima! Pedagang sedang menuju lokasi.");
          } else if (updated.status === "completed") {
            playChime("ping");
            showToast("Pesanan selesai! Yuk beri ulasan singkat.");
          } else if (updated.status === "rejected") {
            showToast("Pedagang sedang tidak bisa menerima panggilan.");
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile, showToast]);

  // Live OSRM polyline & dynamic ETA while vendor is heading to buyer
  const trackedVendorCoords = useMemo(() => {
    if (!activePing || activePing.status !== "accepted") return null;
    const match = vendors.find((v) => v.id === activePing.vendor_id);
    if (match) {
      return `${match.current_lat.toFixed(4)},${match.current_lng.toFixed(4)}`;
    }
    if (activePing.vendor) {
      return `${activePing.vendor.current_lat.toFixed(4)},${activePing.vendor.current_lng.toFixed(4)}`;
    }
    return null;
  }, [activePing, vendors]);

  useEffect(() => {
    if (!activePing || activePing.status !== "accepted") {
      setLiveRoute(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/pings/${activePing.id}/route`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            geometry?: [number, number][];
            distance_meters?: number;
            eta_minutes?: number;
          } | null
        ) => {
          if (cancelled || !json?.geometry) return;
          setLiveRoute({
            geometry: json.geometry,
            distanceMeters: json.distance_meters ?? activePing.distance_meters,
            etaMinutes: json.eta_minutes ?? 1,
          });
        }
      )
      .catch(() => {
        // Keep last valid route on transient failure
      });
    return () => {
      cancelled = true;
    };
  }, [activePing, trackedVendorCoords]);

  // Geofence Radar Monitor: triggers chime & banner ONCE per vendor entry
  useEffect(() => {
    if (geofenceAlerts.length === 0 || vendors.length === 0) return;

    for (const alert of geofenceAlerts) {
      for (const vendor of vendors) {
        if (vendor.category !== alert.category) continue;
        const dist = getDistanceMeters(
          alert.target_lat,
          alert.target_lng,
          vendor.current_lat,
          vendor.current_lng
        );

        const matchKey = `${alert.id}:${vendor.id}`;
        if (dist <= alert.radius_meters) {
          if (!notifiedVendorIdsRef.current.has(matchKey)) {
            notifiedVendorIdsRef.current.add(matchKey);
            playChime("radar");
            setRadarBanner({
              vendor,
              distanceMeters: dist,
              radiusMeters: alert.radius_meters,
            });
          }
        } else if (dist > alert.radius_meters + 80) {
          // Reset notification if vendor moves clearly outside the radar zone
          notifiedVendorIdsRef.current.delete(matchKey);
        }
      }
    }
  }, [vendors, geofenceAlerts]);

  const geofenceCircles = useMemo<GeofenceOverlay[]>(
    () =>
      geofenceAlerts.map((a) => ({
        lat: a.target_lat,
        lng: a.target_lng,
        radiusMeters: a.radius_meters,
      })),
    [geofenceAlerts]
  );

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) ?? null,
    [vendors, selectedVendorId]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<VendorCategory, number>();
    for (const vendor of vendors) {
      counts.set(vendor.category, (counts.get(vendor.category) ?? 0) + 1);
    }
    return counts;
  }, [vendors]);

  const displayedVendors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return vendors.filter((vendor) => {
      if (selectedCategory !== "all" && vendor.category !== selectedCategory) {
        return false;
      }
      if (!query) return true;
      return (
        vendor.cart_name.toLowerCase().includes(query) ||
        CATEGORY_LABELS[vendor.category].toLowerCase().includes(query) ||
        vendor.menus.some((menu) =>
          menu.item_name.toLowerCase().includes(query)
        )
      );
    });
  }, [vendors, selectedCategory, searchQuery]);

  function handleUseRealGps() {
    if (!navigator.geolocation) {
      showToast("Browser Anda tidak mendukung GPS.");
      return;
    }
    showToast("Mencari lokasi GPS Anda…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBuyerLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "Lokasi GPS Anda",
          source: "gps",
        });
        setRecenterSignal((n) => n + 1);
        showToast("Lokasi diperbarui dari GPS asli.");
      },
      () => {
        showToast("Izin GPS ditolak. Tetap menggunakan pin Pandanaran.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleUseDemoPin() {
    setBuyerLocation({
      lat: DEMO_BUYER_LOCATION.lat,
      lng: DEMO_BUYER_LOCATION.lng,
      label: DEMO_BUYER_LOCATION.label,
      source: "demo",
    });
    setRecenterSignal((n) => n + 1);
    showToast("Kembali ke Pin Demo Jl. Pandanaran.");
  }

  async function handleLogout() {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  }

  function handlePingClick(vendor: NearbyVendor) {
    unlockAudio();
    if (!profile) {
      sessionStorage.setItem("geroobag-pending-ping", vendor.id);
      router.push(`/login?next=${encodeURIComponent(`/?ping=${vendor.id}`)}&reason=ping&vendor=${encodeURIComponent(vendor.cart_name)}`);
      return;
    }
    if (
      activePing &&
      (activePing.status === "pending" || activePing.status === "accepted")
    ) {
      showToast("Anda masih memiliki panggilan aktif.");
      return;
    }
    setPingTargetVendor(vendor);
  }

  const hasActiveOngoingPing = Boolean(
    activePing &&
      (activePing.status === "pending" || activePing.status === "accepted")
  );

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#F1F5F9]">
      {/* Full-bleed Map */}
      <VendorMap
        center={SEMARANG_CENTER}
        buyerLocation={{ lat: buyerLocation.lat, lng: buyerLocation.lng }}
        vendors={displayedVendors}
        selectedVendorId={selectedVendorId}
        onSelectVendor={(vendor) => {
          unlockAudio();
          setSelectedVendorId(vendor.id);
        }}
        geofenceCircles={geofenceCircles}
        activeRouteGeometry={liveRoute?.geometry ?? null}
        recenterSignal={recenterSignal}
      />

      {/* Floating Top Header, Search & Category Chips (Geroobag green) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 p-3 md:p-4">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5">
          <div className="pointer-events-auto rounded-3xl bg-[#00AA13] px-4 pb-4 pt-3 shadow-lg shadow-green-900/20">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm">
                  <LogoMark className="h-9 w-9" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-black italic tracking-tight text-white">
                      Geroobag
                    </span>
                    <span className="hidden items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white sm:inline-flex">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                      {loadingVendors ? "Memuat gerobak…" : `${vendors.length} Gerobak Aktif`}
                    </span>
                  </div>
                  <p className="flex items-center gap-1 truncate text-[11px] font-semibold text-green-50">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{buyerLocation.label}</span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {buyerLocation.source === "gps" ? (
                  <button
                    type="button"
                    onClick={handleUseDemoPin}
                    className="hidden h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-bold text-white transition-colors hover:bg-white/25 sm:inline-flex"
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    Pin Pandanaran
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleUseRealGps}
                    title="Gunakan GPS Asli"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-bold text-white transition-colors hover:bg-white/25"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Gunakan GPS</span>
                  </button>
                )}

                {profile ? (
                  <>
                    {profile.role === "vendor" && (
                      <Link
                        href="/vendor"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-extrabold text-[#00880F] transition-colors hover:bg-green-50"
                      >
                        <Store className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Mode Pedagang</span>
                      </Link>
                    )}
                    <div className="hidden items-center gap-1.5 rounded-full bg-white/15 px-3 py-2 text-xs font-bold text-white md:flex">
                      <User className="h-3.5 w-3.5" />
                      <span className="max-w-[110px] truncate">
                        {profile.full_name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      aria-label="Keluar"
                      title="Keluar"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <Link
                    href="/login"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-extrabold text-[#00880F] transition-colors hover:bg-green-50"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Masuk
                  </Link>
                )}
              </div>
            </div>

            {/* Search bar */}
            <label className="mt-3 flex items-center gap-2.5 rounded-full bg-white px-4 py-2.5 shadow-sm">
              <Search className="h-4 w-4 shrink-0 text-[#00AA13]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Mau jajan apa hari ini? Bakso, siomay…"
                aria-label="Cari gerobak atau menu"
                className="w-full min-w-0 bg-transparent text-sm font-medium text-[#0F172A] outline-none placeholder:text-[#94A3B8]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearchQuery("")}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[#475569] hover:bg-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
          </div>

          {/* Horizontal Category Filter Chips */}
          <div className="pointer-events-auto no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-xs font-bold shadow-sm transition-colors ${
                selectedCategory === "all"
                  ? "border-[#00AA13] bg-[#00AA13] text-white"
                  : "border-[#E2E8F0] bg-white/95 text-[#0F172A] hover:border-green-300 hover:text-[#00880F]"
              }`}
            >
              <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-green-50">
                <LogoMark className="h-7 w-7" />
              </span>
              Semua ({vendors.length})
            </button>
            {CATEGORY_LIST.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 text-xs font-bold shadow-sm transition-colors ${
                  selectedCategory === cat
                    ? "border-[#00AA13] bg-[#00AA13] text-white"
                    : "border-[#E2E8F0] bg-white/95 text-[#0F172A] hover:border-green-300 hover:text-[#00880F]"
                }`}
              >
                <span className="block h-8 w-10 shrink-0 overflow-hidden rounded-full">
                  <CategoryArt category={cat} className="h-full w-full" />
                </span>
                {CATEGORY_LABELS[cat]} ({categoryCounts.get(cat) ?? 0})
              </button>
            ))}
          </div>

          {searchQuery.trim() && (
            <p className="pointer-events-auto self-start rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-[#0F172A] shadow-sm">
              Hasil untuk &ldquo;{searchQuery.trim()}&rdquo;: {displayedVendors.length} gerobak
            </p>
          )}

          {/* Promo banner vektor ala GoFood (bisa ditutup) */}
          {promoVisible && !selectedVendor && !activePing && (
            <div className="pointer-events-auto relative overflow-hidden rounded-3xl bg-[#00880F] shadow-lg shadow-green-900/20">
              <div className="flex items-stretch">
                <div className="min-w-0 flex-1 px-4 py-3">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FFD23F] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[#7C4A03]">
                    Teng-teng!
                  </span>
                  <p className="mt-1.5 text-sm font-black leading-snug text-white sm:text-base">
                    Gerobak favorit lagi lewat dekat kamu
                  </p>
                  <p className="mt-0.5 hidden text-xs font-semibold text-green-100 sm:block">
                    Panggil sekali ketuk, pedagang langsung dengar suaranya.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      setRadarOpen(true);
                    }}
                    className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#00880F] transition-colors hover:bg-green-50"
                  >
                    <Radar className="h-3.5 w-3.5" />
                    Pasang Radar
                  </button>
                </div>
                <div className="relative m-2 w-[46%] shrink-0 overflow-hidden rounded-2xl bg-[#E8F8EC] sm:w-[42%]">
                  <Image
                    src="/illustrations/deliveries.svg"
                    alt="Ilustrasi kurir makanan menuju lokasi pembeli"
                    fill
                    className="object-contain p-1.5"
                  />
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup banner promo"
                onClick={() => setPromoVisible(false)}
                className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/25 text-white transition-colors hover:bg-black/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Geofence Radar Trigger Banner */}
          {radarBanner && (
            <div
              role="alert"
              className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border-2 border-[#00AA13] bg-[#052E10] px-4 py-3 text-white shadow-xl"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00AA13]">
                  <BellRing className="h-5 w-5 animate-bounce" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-green-300">
                    Radar Masuk ({radarBanner.radiusMeters} m)
                  </p>
                  <p className="truncate text-sm font-extrabold">
                    {radarBanner.vendor.cart_name} tinggal{" "}
                    {formatDistance(radarBanner.distanceMeters)}!
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVendorId(radarBanner.vendor.id);
                    setRadarBanner(null);
                  }}
                  className="rounded-xl bg-[#00AA13] px-3 py-2 text-xs font-bold text-white hover:bg-[#00880F]"
                >
                  Lihat
                </button>
                <button
                  type="button"
                  aria-label="Tutup peringatan radar"
                  onClick={() => setRadarBanner(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Compact Floating Action Buttons ("Lagi Pengen" & Radar) */}
      <div className="fixed bottom-6 right-5 z-20 hidden flex-col items-end gap-2.5 md:flex">
        <button
          type="button"
          onClick={() => {
            if (!profile) {
              router.push("/login");
              return;
            }
            setDemandOpen(true);
          }}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#00AA13] px-4 text-xs font-bold text-white shadow-lg transition-colors hover:bg-[#00880F]"
        >
          <Flame className="h-4 w-4" />
          <span>Lagi Pengen</span>
        </button>

        <button
          type="button"
          onClick={() => {
            unlockAudio();
            setRadarOpen(true);
          }}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#0F172A] shadow-lg transition-colors hover:border-[#00AA13] hover:bg-green-50"
        >
          <Radar
            className={`h-4 w-4 ${
              geofenceAlerts.length > 0 ? "text-[#00AA13]" : "text-[#475569]"
            }`}
          />
          <span>
            Radar{geofenceAlerts.length > 0 ? ` (${geofenceAlerts.length})` : ""}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPatunganOpen(true)}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#0F172A] shadow-lg transition-colors hover:border-[#00AA13] hover:bg-green-50"
        >
          <Users className="h-4 w-4 text-[#475569]" />
          <span>Patungan</span>
        </button>
      </div>

      {/* Nearby cart cards (GoFood-style horizontal list) */}
      {!selectedVendor && !activePing && displayedVendors.length > 0 && (
        <section
          aria-label="Gerobak terdekat"
          className="fixed inset-x-0 bottom-[76px] z-20 md:bottom-6 md:right-auto md:max-w-[calc(100vw-190px)]"
        >
          <div className="flex items-center justify-between gap-3 px-4 pb-1.5 md:px-5">
            <h2 className="text-sm font-black text-[#0F172A] [text-shadow:0_1px_0_rgba(255,255,255,0.9)]">
              Gerobak terdekat dari kamu
            </h2>
            <button
              type="button"
              onClick={() => setListOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-extrabold text-[#00880F] shadow-sm transition-colors hover:bg-green-50"
            >
              <List className="h-3.5 w-3.5" />
              Lihat semua ({displayedVendors.length})
            </button>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto px-4 pb-1 md:px-5">
            {displayedVendors.slice(0, 10).map((vendor) => {
              const stockMeta = STOCK_STATUS_META[vendor.stock_status];
              const cheapest = vendor.menus
                .filter((menu) => menu.is_available)
                .reduce<number | null>(
                  (min, menu) => (min === null || menu.price < min ? menu.price : min),
                  null
                );
              return (
                <button
                  key={vendor.id}
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setSelectedVendorId(vendor.id);
                  }}
                  className="w-[232px] shrink-0 overflow-hidden rounded-3xl border border-[#E2E8F0] bg-white text-left shadow-lg shadow-slate-900/10 transition-transform active:scale-[0.98]"
                >
                  <span className="relative block h-[104px]">
                    <CategoryArt
                      category={vendor.category}
                      className="absolute inset-0 h-full w-full"
                    />
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#00880F] shadow-sm">
                      {CATEGORY_LABELS[vendor.category]}
                    </span>
                    <span
                      className={`absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border bg-white/95 px-2 py-0.5 text-[10px] font-bold shadow-sm ${stockMeta.textClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${stockMeta.dotClass}`} />
                      {stockMeta.shortLabel}
                    </span>
                    <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#0F172A]/80 px-2 py-0.5 text-[10px] font-bold text-white">
                      <MapPin className="h-3 w-3" />
                      {formatDistance(vendor.distance_meters)}
                    </span>
                  </span>
                  <span className="block px-3.5 pb-3.5 pt-2.5">
                    <span className="block truncate text-[15px] font-extrabold text-[#0F172A]">
                      {vendor.cart_name}
                    </span>
                    <span className="mt-1 flex items-center gap-2 text-xs font-semibold text-[#475569]">
                      {vendor.avg_rating !== null ? (
                        <span className="inline-flex items-center gap-0.5 text-[#0F172A]">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {vendor.avg_rating.toFixed(1)} ({vendor.review_count} ulasan)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="h-3.5 w-3.5 text-slate-300" />
                          Belum ada ulasan
                        </span>
                      )}
                    </span>
                    <span className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-extrabold text-[#00880F]">
                        {cheapest !== null
                          ? `Mulai ${formatRupiah(cheapest)}`
                          : "Lihat menu"}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-[#00AA13]">
                        Panggil
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Daftar semua gerobak (sheet di atas bottom nav) */}
      {listOpen && (
        <section
          aria-label="Daftar semua gerobak"
          className="fixed inset-x-0 bottom-0 z-40 flex max-h-[72vh] flex-col rounded-t-3xl border-t border-[#E2E8F0] bg-white shadow-[0_-8px_32px_rgba(15,23,42,0.16)] md:inset-x-auto md:bottom-5 md:right-5 md:w-[400px] md:max-h-[calc(100vh-140px)] md:rounded-3xl md:border md:shadow-xl"
        >
          <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#E2E8F0] md:hidden" />
          <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
            <div>
              <h2 className="text-base font-black text-[#0F172A]">
                Semua gerobak di sekitarmu
              </h2>
              <p className="text-xs font-semibold text-[#475569]">
                {displayedVendors.length} gerobak aktif
                {selectedCategory !== "all"
                  ? ` · ${CATEGORY_LABELS[selectedCategory]}`
                  : ""}
                {searchQuery ? ` · "${searchQuery}"` : ""}
              </p>
            </div>
            <button
              type="button"
              aria-label="Tutup daftar gerobak"
              onClick={() => setListOpen(false)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] transition-colors hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-y-auto px-4 pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-4">
            {displayedVendors.length === 0 ? (
              <div className="px-2 py-4 text-center">
                <Image
                  src="/illustrations/location-search.svg"
                  alt="Ilustrasi mencari lokasi gerobak di peta"
                  width={320}
                  height={220}
                  className="mx-auto h-28 w-auto object-contain"
                />
                <p className="mt-2 text-sm font-bold text-[#0F172A]">
                  Gerobaknya belum ketemu
                </p>
                <p className="mt-1 text-xs font-medium text-[#475569]">
                  Coba kategori atau kata kunci lain ya.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#F1F5F9]">
                {[...displayedVendors]
                  .sort((a, b) => a.distance_meters - b.distance_meters)
                  .map((vendor) => {
                    const stockMeta = STOCK_STATUS_META[vendor.stock_status];
                    const cheapest = vendor.menus
                      .filter((menu) => menu.is_available)
                      .reduce<number | null>(
                        (min, menu) =>
                          min === null || menu.price < min ? menu.price : min,
                        null
                      );
                    return (
                      <li key={vendor.id}>
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudio();
                            setListOpen(false);
                            setSelectedVendorId(vendor.id);
                          }}
                          className="flex w-full items-center gap-3 py-3 text-left"
                        >
                          <span className="relative block h-16 w-20 shrink-0 overflow-hidden rounded-2xl">
                            <CategoryArt
                              category={vendor.category}
                              className="absolute inset-0 h-full w-full"
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-extrabold text-[#0F172A]">
                              {vendor.cart_name}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#475569]">
                              <span>{CATEGORY_LABELS[vendor.category]}</span>
                              {vendor.avg_rating !== null && (
                                <span className="inline-flex items-center gap-0.5 text-[#0F172A]">
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                  {vendor.avg_rating.toFixed(1)} ({vendor.review_count})
                                </span>
                              )}
                              <span className="inline-flex items-center gap-0.5">
                                <MapPin className="h-3.5 w-3.5 text-[#00AA13]" />
                                {formatDistance(vendor.distance_meters)}
                              </span>
                            </span>
                            <span className="mt-1.5 flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${stockMeta.bgClass} ${stockMeta.textClass}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${stockMeta.dotClass}`} />
                                {stockMeta.shortLabel}
                              </span>
                              {cheapest !== null && (
                                <span className="text-xs font-extrabold text-[#00880F]">
                                  Mulai {formatRupiah(cheapest)}
                                </span>
                              )}
                            </span>
                          </span>
                          <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                        </button>
                      </li>
                    );
                  })}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setSelectedVendorId(null);
              setSelectedCategory("all");
              setSearchQuery("");
            }}
            className="flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#00AA13]"
          >
            <Home className="h-5 w-5" />
            Beranda
          </button>
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setRadarOpen(true);
            }}
            className="relative flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#475569]"
          >
            <Radar className="h-5 w-5" />
            Radar
            {geofenceAlerts.length > 0 && (
              <span className="absolute right-[calc(50%-22px)] top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#00AA13] px-1 text-[9px] font-black text-white">
                {geofenceAlerts.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!profile) {
                router.push("/login");
                return;
              }
              setDemandOpen(true);
            }}
            className="flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#475569]"
          >
            <Flame className="h-5 w-5" />
            Lagi Pengen
          </button>
          <button
            type="button"
            onClick={() => setPatunganOpen(true)}
            className="flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#475569]"
          >
            <Users className="h-5 w-5" />
            Patungan
          </button>
          {profile?.role === "vendor" ? (
            <Link
              href="/vendor"
              className="flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#475569]"
            >
              <Store className="h-5 w-5" />
              Pedagang
            </Link>
          ) : profile ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#475569]"
            >
              <User className="h-5 w-5" />
              <span className="max-w-[72px] truncate">{profile.full_name}</span>
            </button>
          ) : (
            <Link
              href="/login"
              className="flex min-h-[62px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#475569]"
            >
              <LogIn className="h-5 w-5" />
              Masuk
            </Link>
          )}
        </div>
      </nav>

      {/* Judge Demo Simulator (visible ONLY when profile.is_demo === true) */}
      {profile?.is_demo && (
        <JudgeDemoPanel
          onStepped={() => {
            void fetchNearbyVendors();
          }}
          onReset={() => {
            notifiedVendorIdsRef.current.clear();
            setRadarBanner(null);
            setActivePing(null);
            void fetchNearbyVendors();
          }}
          onToast={showToast}
        />
      )}

      {/* Empty state dengan ilustrasi */}
      {!loadingVendors && displayedVendors.length === 0 && !selectedVendor && (
        <div className="pointer-events-none fixed inset-x-4 bottom-24 z-20 flex justify-center md:bottom-6">
          <div className="pointer-events-auto w-full max-w-sm rounded-3xl border border-[#E2E8F0] bg-white/95 px-5 pb-4 pt-2 text-center shadow-lg backdrop-blur">
            <Image
                  src="/illustrations/location-search.svg"
                  alt="Ilustrasi mencari lokasi gerobak di peta"
                  width={320}
                  height={220}
                  className="mx-auto h-28 w-auto object-contain"
                />
            <p className="text-sm font-black text-[#0F172A]">
              Gerobaknya belum ketemu
            </p>
            <p className="mt-1 text-xs font-medium leading-relaxed text-[#475569]">
              {searchQuery
                ? `Tidak ada gerobak yang cocok dengan "${searchQuery}". Coba kata lain, misalnya "bakso".`
                : "Belum ada gerobak aktif untuk kategori ini di sekitar Semarang. Pasang Radar biar dikabari saat ada yang lewat."}
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("all");
                  setSearchQuery("");
                }}
                className="rounded-full border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-extrabold text-[#0F172A] transition-colors hover:bg-slate-50"
              >
                Lihat semua kategori
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  setRadarOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#00AA13] px-3.5 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#00880F]"
              >
                <Radar className="h-3.5 w-3.5" />
                Pasang Radar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selected Vendor Floating Sheet */}
      {selectedVendor && !activePing && (
        <VendorDetailSheet
          vendor={selectedVendor}
          onClose={() => setSelectedVendorId(null)}
          onPingClick={handlePingClick}
          disabledPing={hasActiveOngoingPing}
          pingDisabledReason={
            hasActiveOngoingPing
              ? "Anda sedang memiliki panggilan aktif."
              : null
          }
        />
      )}

      {/* Live Ping Status Tracker & Quick Review */}
      {activePing && (
        <ActivePingTracker
          ping={activePing}
          liveDistanceMeters={liveRoute?.distanceMeters ?? null}
          liveEtaMinutes={liveRoute?.etaMinutes ?? null}
          onDismiss={() => setActivePing(null)}
          onPingUpdated={setActivePing}
          onToast={showToast}
        />
      )}

      {/* 1-Tap Ping Modal */}
      {pingTargetVendor && (
        <PingModal
          vendor={pingTargetVendor}
          buyerLocation={{ lat: buyerLocation.lat, lng: buyerLocation.lng, label: buyerLocation.label }}
          onClose={() => setPingTargetVendor(null)}
          onSuccess={(createdPing) => {
            setPingTargetVendor(null);
            setSelectedVendorId(null);
            setActivePing(createdPing);
            showToast("Panggilan terkirim! Pedagang menerima suara TTS.");
          }}
        />
      )}

      {/* Geofence Radar Drawer */}
      {radarOpen && (
        <GeofenceRadarDrawer
          alerts={geofenceAlerts}
          buyerLocation={buyerLocation}
          isLoggedIn={Boolean(profile)}
          onClose={() => setRadarOpen(false)}
          onAlertsChanged={setGeofenceAlerts}
          onRequireLogin={() => router.push("/login")}
          onToast={showToast}
        />
      )}

      {/* Demand Request ("Lagi Pengen") Modal */}
      {demandOpen && (
        <DemandModal
          buyerLocation={buyerLocation}
          onClose={() => setDemandOpen(false)}
          onSuccess={(cat, expiresAt) => {
            setDemandOpen(false);
            const expiry = expiresAt ?? new Date(Date.now() + 2 * 60 * 60_000).toISOString();
            setLastDemand({ category: cat, expiresAt: expiry });
            try { localStorage.setItem("geroobag-last-demand", JSON.stringify({ category: cat, expiresAt: expiry })); } catch { /* abaikan */ }
            showToast(
              `Sinyal Lagi Pengen ${CATEGORY_LABELS[cat]} aktif sampai ${new Date(expiry).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}. Lokasimu disamarkan ke pedagang.`
            );
          }}
        />
      )}

      {lastDemand && new Date(lastDemand.expiresAt).getTime() > Date.now() && !demandOpen && (
        <div className="fixed bottom-24 left-4 z-20 md:bottom-6 rounded-full border border-green-200 bg-white/95 px-3.5 py-2 text-xs font-bold text-[#00880F] shadow-lg">
          🔥 Lagi Pengen {CATEGORY_LABELS[lastDemand.category]} aktif s.d. {new Date(lastDemand.expiresAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
        </div>
      )}

      {patunganOpen && (
        <PatunganDrawer
          buyerLocation={buyerLocation}
          isLoggedIn={Boolean(profile)}
          onClose={() => setPatunganOpen(false)}
          onRequireLogin={() => router.push("/login")}
          onToast={showToast}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 md:bottom-5 -translate-x-1/2 rounded-full border border-[#0F172A]/10 bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
