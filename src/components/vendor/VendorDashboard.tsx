"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  CheckCircle2,
  Flame,
  Gauge,
  Loader2,
  LogOut,
  Map,
  Volume2,
  VolumeX,
} from "lucide-react";
import DrivingModePanel from "@/components/vendor/DrivingModePanel";
import IncomingPingOverlay from "@/components/vendor/IncomingPingOverlay";
import { unlockAudio } from "@/lib/audio";
import { formatDistance, formatRupiah } from "@/lib/geo";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  CATEGORY_LABELS,
  type Ping,
  type Profile,
  type Vendor,
  type VendorMenu,
} from "@/types/database";

type VendorTab = "drive" | "heatmap" | "analytics";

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
    status: "accepted" | "rejected" | "completed"
  ) {
    setRespondingPingId(pingId);
    try {
      const res = await fetch(`/api/pings/${pingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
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
        showToast("Pesanan diterima! Menuju lokasi pembeli.");
      } else if (status === "rejected") {
        setActivePings((prev) => prev.filter((p) => p.id !== pingId));
        showToast("Panggilan dilewati.");
      } else if (status === "completed") {
        setActivePings((prev) => prev.filter((p) => p.id !== pingId));
        showToast("Pesanan selesai! Tercatat di Rekap Omzet.");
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
    showToast("Suara otomatis Bahasa Indonesia aktif!");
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
      id: "analytics",
      label: "Rekap Omzet",
      icon: <BarChart3 className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24 md:pb-10">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EA580C] text-white">
              <Bell className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-tight text-[#0F172A]">
                {vendor.cart_name}
              </h1>
              <p className="truncate text-xs font-medium text-[#475569]">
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
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-orange-200 bg-orange-50 text-[#EA580C]"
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
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
            >
              <Map className="h-4 w-4 text-[#EA580C]" />
              <span className="hidden sm:inline">Peta Publik</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Keluar"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#475569] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop Tab Switcher */}
        <div className="mx-auto hidden max-w-4xl px-4 pb-3 md:block">
          <div className="inline-flex gap-1.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
                  activeTab === tab.id
                    ? "border border-[#E2E8F0] bg-white text-[#0F172A] shadow-sm"
                    : "text-[#475569] hover:text-[#0F172A]"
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
                      {formatDistance(acceptedPing.distance_meters)} • “
                      {acceptedPing.note_preset}”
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

                <button
                  type="button"
                  disabled={respondingPingId === acceptedPing.id}
                  onClick={() =>
                    void handlePingStatus(acceptedPing.id, "completed")
                  }
                  className="mt-4 flex min-h-[76px] w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 px-4 py-4 text-lg font-black tracking-wide text-white shadow-sm transition-colors hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {respondingPingId === acceptedPing.id ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-6 w-6" />
                  )}
                  PESANAN SELESAI
                </button>
              </section>
            )}
          </DrivingModePanel>
        )}

        {activeTab === "heatmap" && (
          <div className="rounded-3xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
            <Flame className="mx-auto h-8 w-8 text-[#EA580C]" />
            <h2 className="mt-3 text-lg font-bold text-[#0F172A]">
              Zona Ramai (Demand Heatmap)
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Akan diaktifkan pada Fase 5.
            </p>
          </div>
        )}

        {activeTab === "analytics" && (
          <div className="rounded-3xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
            <BarChart3 className="mx-auto h-8 w-8 text-[#EA580C]" />
            <h2 className="mt-3 text-lg font-bold text-[#0F172A]">
              Rekap Omzet & Rute Terlaris
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Akan diaktifkan pada Fase 5.
            </p>
          </div>
        )}
      </main>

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
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E2E8F0] bg-white/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-3">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[64px] flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                  active ? "text-[#EA580C]" : "text-[#475569]"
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
