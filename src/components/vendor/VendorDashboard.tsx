"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  CheckCircle2,
  Flame,
  Gauge,
  Loader2,
  LogOut,
  Map,
  Volume2,
  Users,
  VolumeX,
} from "lucide-react";
import JudgeDemoPanel from "@/components/demo/JudgeDemoPanel";
import { CategoryArt } from "@/components/illustrations";
import AnalyticsTab from "@/components/vendor/AnalyticsTab";
import DemandHeatmapTab from "@/components/vendor/DemandHeatmapTab";
import DrivingModePanel from "@/components/vendor/DrivingModePanel";
import IncomingPingOverlay from "@/components/vendor/IncomingPingOverlay";
import PatunganTab from "@/components/vendor/PatunganTab";
import { enableBackgroundPushNotifications } from "@/components/PwaRegistrar";
import { unlockAudio } from "@/lib/audio";
import { formatDistance, formatRupiah } from "@/lib/geo";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  CATEGORY_LABELS,
  splitPingNote,
  type Ping,
  type Profile,
  type Vendor,
  type VendorMenu,
} from "@/types/database";

type VendorTab = "drive" | "heatmap" | "patungan" | "analytics";

interface VendorDashboardProps {
  initialProfile: Profile;
  initialVendor: Vendor;
  initialMenus: VendorMenu[];
  initialActivePings: Ping[];
}

export default function VendorDashboard({
  initialProfile,
  initialVendor,
  initialMenus,
  initialActivePings,
}: VendorDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<VendorTab>("drive");
  const [vendor, setVendor] = useState<Vendor>(initialVendor);
  const [menus, setMenus] = useState<VendorMenu[]>(initialMenus);
  const [activePings, setActivePings] = useState<Ping[]>(initialActivePings);
  const [respondingPingId, setRespondingPingId] = useState<string | null>(null);
  const [checkinCodeInput, setCheckinCodeInput] = useState("");
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshActivePings = useCallback(async () => {
    try {
      const res = await fetch("/api/vendor/me", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { active_pings?: Ping[] };
      if (json.active_pings) {
        setActivePings(json.active_pings);
      }
    } catch {
      // Keep current pings on transient error
    }
  }, []);

  // Keep vendor row & incoming pings synced via Supabase Realtime
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`vendor-self-${vendor.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "vendors",
          filter: `id=eq.${vendor.id}`,
        },
        (payload) => {
          if (payload.new) {
            setVendor(payload.new as Vendor);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "pings",
          filter: `vendor_id=eq.${vendor.id}`,
        },
        (payload) => {
          const incoming = payload.new as Ping | undefined;
          if (!incoming || incoming.status !== "pending") return;
          setActivePings((prev) =>
            prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "pings",
          filter: `vendor_id=eq.${vendor.id}`,
        },
        (payload) => {
          const updated = payload.new as Ping | undefined;
          if (!updated) return;
          if (updated.status === "pending" || updated.status === "accepted") {
            setActivePings((prev) =>
              prev.some((p) => p.id === updated.id)
                ? prev.map((p) => (p.id === updated.id ? updated : p))
                : [updated, ...prev]
            );
          } else {
            setActivePings((prev) => prev.filter((p) => p.id !== updated.id));
            if (updated.status === "expired") {
              showToast("Pembeli membatalkan panggilan.");
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [vendor.id, showToast]);

  async function handlePingStatus(
    pingId: string,
    status: "accepted" | "rejected" | "completed",
    checkinCode?: string
  ) {
    setRespondingPingId(pingId);
    try {
      const res = await fetch(`/api/pings/${pingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(checkinCode ? { checkin_code: checkinCode } : {}),
        }),
      });
      const json = (await res.json()) as { ping?: Ping; error?: string };
      if (!res.ok) {
        showToast(json.error ?? "Gagal memperbarui panggilan.");
        await refreshActivePings();
        return;
      }

      if (status === "accepted" && json.ping) {
        setActivePings((prev) =>
          prev.map((p) => (p.id === pingId ? json.ping! : p))
        );
        setCheckinCodeInput("");
        showToast("Pesanan diterima! Menuju lokasi pembeli.");
      } else if (status === "rejected") {
        setActivePings((prev) => prev.filter((p) => p.id !== pingId));
        showToast("Panggilan dilewati.");
      } else if (status === "completed") {
        setActivePings((prev) => prev.filter((p) => p.id !== pingId));
        setCheckinCodeInput("");
        showToast(
          checkinCode
            ? "Pesanan terverifikasi & selesai! Tercatat di Rekap Omzet."
            : "Pesanan selesai! Tercatat di Rekap Omzet."
        );
      }
    } catch {
      showToast("Gangguan jaringan.");
    } finally {
      setRespondingPingId(null);
    }
  }

  function handleEnableAudio() {
    unlockAudio();
    setAudioUnlocked(true);
    void enableBackgroundPushNotifications().then((res) => {
      showToast(
        res.ok
          ? `Suara otomatis aktif! ${res.reason}`
          : "Suara otomatis Bahasa Indonesia aktif!"
      );
    });
  }

  async function handleLogout() {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const pendingPing = activePings.find((p) => p.status === "pending") ?? null;
  const acceptedPing = activePings.find((p) => p.status === "accepted") ?? null;

  const tabs: { id: VendorTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "drive",
      label: "Mode Keliling",
      icon: <Gauge className="h-4 w-4" />,
    },
    {
      id: "heatmap",
      label: "Zona Ramai",
      icon: <Flame className="h-4 w-4" />,
    },
    {
      id: "patungan",
      label: "Patungan",
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: "analytics",
      label: "Rekap Omzet",
      icon: <BarChart3 className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7F4] pb-24 md:pb-10">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[#00AA13] shadow-md shadow-green-900/15">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative h-11 w-14 shrink-0 overflow-hidden rounded-2xl bg-white shadow-sm">
              <CategoryArt
                category={vendor.category}
                className="absolute inset-0 h-full w-full"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-green-100">
                Geroobag Pedagang
              </p>
              <h1 className="truncate text-base font-extrabold tracking-tight text-white">
                {vendor.cart_name}
              </h1>
              <p className="truncate text-xs font-semibold text-green-50">
                {CATEGORY_LABELS[vendor.category]} • {initialProfile.full_name}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleEnableAudio}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors ${
                audioUnlocked
                  ? "border-white bg-white text-[#00880F]"
                  : "border-white/40 bg-white/15 text-white"
              }`}
            >
              {audioUnlocked ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {audioUnlocked ? "Suara Aktif" : "Aktifkan Suara"}
              </span>
            </button>

            <Link
              href="/"
              title="Lihat Peta Pembeli"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-bold text-white transition-colors hover:bg-white/25"
            >
              <Map className="h-4 w-4" />
              <span className="hidden sm:inline">Peta Publik</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Keluar"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop Tab Switcher */}
        <div className="mx-auto hidden max-w-4xl px-4 pb-3 md:block">
          <div className="inline-flex gap-1.5 rounded-full bg-white/15 p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors ${
                  activeTab === tab.id
                    ? "bg-white text-[#00880F] shadow-sm"
                    : "text-green-50 hover:bg-white/10 hover:text-white"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-5">
        {activeTab === "drive" && (
          <DrivingModePanel
            vendor={vendor}
            menus={menus}
            isDemoVendor={initialProfile.is_demo}
            onVendorUpdated={setVendor}
            onMenusUpdated={setMenus}
            onToast={showToast}
          >
            {/* Active Accepted Order Card */}
            {acceptedPing && (
              <section className="rounded-3xl border-2 border-emerald-500 bg-white p-5 shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700 border border-emerald-200">
                      Pesanan Aktif
                    </span>
                    <h2 className="mt-2 text-xl font-extrabold text-[#0F172A]">
                      {formatDistance(acceptedPing.distance_meters)} • 📍{" "}
                      {splitPingNote(acceptedPing).meetingPoint}
                    </h2>
                  </div>
                  <span className="text-lg font-black text-emerald-600">
                    {formatRupiah(acceptedPing.estimated_total)}
                  </span>
                </div>

                {acceptedPing.items_json.length > 0 && (
                  <ul className="mt-3 space-y-1 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm font-semibold text-[#0F172A]">
                    {acceptedPing.items_json.map((item, idx) => (
                      <li key={`${item.menu_id}-${idx}`}>
                        {item.qty}× {item.item_name}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <label
                    htmlFor="checkin-code-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]"
                  >
                    Kode Serah Terima (Opsional — anti-omzet fiktif)
                  </label>
                  <input
                    id="checkin-code-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={checkinCodeInput}
                    onChange={(e) =>
                      setCheckinCodeInput(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    placeholder="4 digit dari layar pembeli"
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-center font-mono text-lg font-black tracking-[0.3em] text-[#0F172A] outline-none focus:border-[#00AA13]"
                  />
                </div>

                <button
                  type="button"
                  disabled={respondingPingId === acceptedPing.id}
                  onClick={() =>
                    void handlePingStatus(
                      acceptedPing.id,
                      "completed",
                      checkinCodeInput.length === 4 ? checkinCodeInput : undefined
                    )
                  }
                  className="mt-3 flex min-h-[76px] w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-4 py-4 text-lg font-black tracking-wide text-white shadow-sm transition-colors hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {respondingPingId === acceptedPing.id ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-6 w-6" />
                  )}
                  {checkinCodeInput.length === 4
                    ? "VERIFIKASI & SELESAI"
                    : "PESANAN SELESAI"}
                </button>
              </section>
            )}
          </DrivingModePanel>
        )}

        {activeTab === "heatmap" && (
          <DemandHeatmapTab
            vendorCategory={vendor.category}
            vendorLat={vendor.current_lat}
            vendorLng={vendor.current_lng}
          />
        )}

        {activeTab === "patungan" && (
          <PatunganTab vendor={vendor} onToast={showToast} />
        )}

        {activeTab === "analytics" && <AnalyticsTab />}
      </main>

      {/* Judge Demo Simulator (visible ONLY when profile.is_demo === true) */}
      {initialProfile.is_demo && (
        <JudgeDemoPanel
          onReset={() => {
            setActivePings([]);
          }}
          onToast={showToast}
          className="!top-auto !bottom-[74px] !right-3 md:!bottom-6 md:!right-5"
        />
      )}

      {/* Fullscreen High-Contrast Incoming Ping TTS Overlay */}
      {pendingPing && (
        <IncomingPingOverlay
          ping={pendingPing}
          processing={respondingPingId === pendingPing.id}
          onRespond={(pingId, status) => void handlePingStatus(pingId, status)}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi pedagang"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E2E8F0] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-4">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[64px] flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                  active ? "text-[#00AA13]" : "text-[#475569]"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-lg md:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
