"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellRing,
  Crosshair,
  Flame,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Radar,
  Store,
  User,
  X,
} from "lucide-react";
import ActivePingTracker from "@/components/buyer/ActivePingTracker";
import DemandModal from "@/components/buyer/DemandModal";
import GeofenceRadarDrawer from "@/components/buyer/GeofenceRadarDrawer";
import PingModal from "@/components/buyer/PingModal";
import VendorDetailSheet from "@/components/buyer/VendorDetailSheet";
import JudgeDemoPanel from "@/components/demo/JudgeDemoPanel";
import type { GeofenceOverlay } from "@/components/map/VendorMap";
import { playChime, unlockAudio } from "@/lib/audio";
import {
  DEMO_BUYER_LOCATION,
  formatDistance,
  getDistanceMeters,
  SEMARANG_CENTER,
} from "@/lib/geo";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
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
  const [geofenceAlerts, setGeofenceAlerts] = useState<GeofenceAlert[]>([]);
  const [radarOpen, setRadarOpen] = useState(false);
  const [demandOpen, setDemandOpen] = useState(false);
  const [radarBanner, setRadarBanner] = useState<RadarMatchBanner | null>(null);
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
      if (selectedCategory !== "all") {
        params.set("category", selectedCategory);
      }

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
  }, [buyerLocation.lat, buyerLocation.lng, selectedCategory]);

  useEffect(() => {
    void fetchNearbyVendors();
  }, [fetchNearbyVendors]);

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
        if (latestRelevant) {
          setActivePing(latestRelevant);
        }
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
      router.push("/login");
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
        vendors={vendors}
        selectedVendorId={selectedVendorId}
        onSelectVendor={(vendor) => {
          unlockAudio();
          setSelectedVendorId(vendor.id);
        }}
        geofenceCircles={geofenceCircles}
        recenterSignal={recenterSignal}
      />

      {/* Floating Top Header & Category Pills */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 p-3 md:p-4">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5">
          <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EA580C] text-white">
                <Bell className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                    TengTeng
                  </span>
                  <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 sm:inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {vendors.length} Gerobak Aktif
                  </span>
                </div>
                <p className="flex items-center gap-1 truncate text-[11px] font-medium text-[#475569]">
                  <MapPin className="h-3 w-3 shrink-0 text-[#EA580C]" />
                  <span className="truncate">{buyerLocation.label}</span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {buyerLocation.source === "gps" ? (
                <button
                  type="button"
                  onClick={handleUseDemoPin}
                  className="hidden items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 sm:inline-flex"
                >
                  <LocateFixed className="h-3.5 w-3.5 text-[#EA580C]" />
                  Pin Pandanaran
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleUseRealGps}
                  title="Gunakan GPS Asli"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
                >
                  <Crosshair className="h-3.5 w-3.5 text-[#EA580C]" />
                  <span className="hidden sm:inline">Gunakan GPS</span>
                </button>
              )}

              {profile ? (
                <>
                  {profile.role === "vendor" && (
                    <Link
                      href="/vendor"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#EA580C] px-3 text-xs font-semibold text-white hover:bg-[#C2410C]"
                    >
                      <Store className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Mode Pedagang</span>
                    </Link>
                  )}
                  <div className="hidden items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] md:flex">
                    <User className="h-3.5 w-3.5 text-[#475569]" />
                    <span className="max-w-[110px] truncate">
                      {profile.full_name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    aria-label="Keluar"
                    title="Keluar"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#475569] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#EA580C] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#C2410C]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Masuk
                </Link>
              )}
            </div>
          </div>

          {/* Horizontal Category Filter Pills */}
          <div className="pointer-events-auto no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                selectedCategory === "all"
                  ? "border-[#EA580C] bg-[#EA580C] text-white"
                  : "border-[#E2E8F0] bg-white/95 text-[#0F172A] hover:bg-slate-50"
              }`}
            >
              Semua ({vendors.length})
            </button>
            {CATEGORY_LIST.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                  selectedCategory === cat
                    ? "border-[#EA580C] bg-[#EA580C] text-white"
                    : "border-[#E2E8F0] bg-white/95 text-[#0F172A] hover:bg-slate-50"
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {/* Geofence Radar Trigger Banner */}
          {radarBanner && (
            <div
              role="alert"
              className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border-2 border-[#EA580C] bg-[#0F172A] px-4 py-3 text-white shadow-xl"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EA580C]">
                  <BellRing className="h-5 w-5 animate-bounce" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-orange-300">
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
                  className="rounded-xl bg-[#EA580C] px-3 py-2 text-xs font-bold text-white hover:bg-[#C2410C]"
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
      <div className="fixed bottom-5 right-3 z-20 flex flex-col items-end gap-2.5 md:bottom-6 md:right-5">
        <button
          type="button"
          onClick={() => {
            if (!profile) {
              router.push("/login");
              return;
            }
            setDemandOpen(true);
          }}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#EA580C] px-4 text-xs font-bold text-white shadow-lg transition-colors hover:bg-[#C2410C]"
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
          className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#0F172A] shadow-lg transition-colors hover:border-[#EA580C] hover:bg-orange-50"
        >
          <Radar
            className={`h-4 w-4 ${
              geofenceAlerts.length > 0 ? "text-[#EA580C]" : "text-[#475569]"
            }`}
          />
          <span>
            Radar{geofenceAlerts.length > 0 ? ` (${geofenceAlerts.length})` : ""}
          </span>
        </button>
      </div>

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

      {/* Empty state badge */}
      {!loadingVendors && vendors.length === 0 && !selectedVendor && !activePing && (
        <div className="pointer-events-none fixed inset-x-4 bottom-6 z-20 flex justify-center">
          <div className="pointer-events-auto rounded-2xl border border-[#E2E8F0] bg-white/95 px-4 py-3 text-center text-sm text-[#475569] shadow-md backdrop-blur">
            Belum ada gerobak aktif untuk kategori ini di sekitar Semarang.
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
          onDismiss={() => setActivePing(null)}
          onPingUpdated={setActivePing}
          onToast={showToast}
        />
      )}

      {/* 1-Tap Ping Modal */}
      {pingTargetVendor && (
        <PingModal
          vendor={pingTargetVendor}
          buyerLocation={{ lat: buyerLocation.lat, lng: buyerLocation.lng }}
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
          onSuccess={(cat) => {
            setDemandOpen(false);
            showToast(
              `Sinyal Lagi Pengen ${CATEGORY_LABELS[cat]} terkirim! (Anonim)`
            );
          }}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#0F172A]/10 bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
