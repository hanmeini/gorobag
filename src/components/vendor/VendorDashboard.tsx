"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  Flame,
  Gauge,
  LogOut,
  Map,
} from "lucide-react";
import DrivingModePanel from "@/components/vendor/DrivingModePanel";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  CATEGORY_LABELS,
  type Profile,
  type Vendor,
  type VendorMenu,
} from "@/types/database";

type VendorTab = "drive" | "heatmap" | "analytics";

interface VendorDashboardProps {
  initialProfile: Profile;
  initialVendor: Vendor;
  initialMenus: VendorMenu[];
}

export default function VendorDashboard({
  initialProfile,
  initialVendor,
  initialMenus,
}: VendorDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<VendorTab>("drive");
  const [vendor, setVendor] = useState<Vendor>(initialVendor);
  const [menus, setMenus] = useState<VendorMenu[]>(initialMenus);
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

  // Keep vendor row synced via Supabase Realtime (e.g. demo step simulator)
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
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [vendor.id]);

  async function handleLogout() {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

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
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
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

          <div className="flex shrink-0 items-center gap-2">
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
                    ? "bg-white text-[#0F172A] shadow-sm border border-[#E2E8F0]"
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
          />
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
