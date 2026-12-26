"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Power,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { formatRupiah, getAreaLabel, getDistanceMeters } from "@/lib/geo";
import {
  STOCK_STATUS_META,
  type StockStatus,
  type Vendor,
  type VendorMenu,
} from "@/types/database";

interface DrivingModePanelProps {
  vendor: Vendor;
  menus: VendorMenu[];
  isDemoVendor: boolean;
  onVendorUpdated: (vendor: Vendor) => void;
  onMenusUpdated: (menus: VendorMenu[]) => void;
  onToast: (message: string) => void;
  children?: React.ReactNode;
}

const GPS_THROTTLE_MS = 30_000;
const GPS_THROTTLE_METERS = 25;

export default function DrivingModePanel({
  vendor,
  menus,
  isDemoVendor,
  onVendorUpdated,
  onMenusUpdated,
  onToast,
  children,
}: DrivingModePanelProps) {
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [gpsEnabled, setGpsEnabled] = useState(!isDemoVendor);
  const [gpsStatus, setGpsStatus] = useState<string>(
    isDemoVendor ? "Mode Simulator Aktif (GPS jeda)" : "Menunggu GPS…"
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [savingMenu, setSavingMenu] = useState(false);

  const lastSentRef = useRef<{ lat: number; lng: number; time: number } | null>(
    null
  );

  // Throttled GPS watchPosition: send PATCH /api/vendor/location only if >= 30s OR >= 25m
  useEffect(() => {
    if (!vendor.is_online || !gpsEnabled) {
      if (!vendor.is_online) {
        setGpsStatus("GPS berhenti saat istirahat");
      } else if (isDemoVendor) {
        setGpsStatus("Mode Simulator Aktif (GPS jeda)");
      }
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Perangkat tidak mendukung GPS");
      return;
    }

    setGpsStatus("Melacak posisi GPS…");

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const now = Date.now();
        const last = lastSentRef.current;

        const elapsed = last ? now - last.time : Infinity;
        const moved = last ? getDistanceMeters(last.lat, last.lng, lat, lng) : Infinity;

        if (elapsed < GPS_THROTTLE_MS && moved < GPS_THROTTLE_METERS) {
          return;
        }

        lastSentRef.current = { lat, lng, time: now };

        void fetch("/api/vendor/location", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lng }),
        })
          .then(async (res) => {
            if (!res.ok) return;
            const json = (await res.json()) as { vendor?: Vendor };
            if (json.vendor) {
              onVendorUpdated(json.vendor);
            }
            const label = getAreaLabel(lat, lng);
            setGpsStatus(`Terkirim • ${label}`);
          })
          .catch(() => {
            setGpsStatus("Gangguan sinkronisasi GPS");
          });
      },
      () => {
        setGpsStatus("Izin GPS ditolak browser");
      },
      {
        enableHighAccuracy: true,
        maximumAge: 15_000,
        timeout: 15_000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [vendor.is_online, gpsEnabled, isDemoVendor, onVendorUpdated]);

  async function patchStatus(payload: {
    is_online?: boolean;
    stock_status?: StockStatus;
  }) {
    setUpdatingStatus(true);
    try {
      const res = await fetch("/api/vendor/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { vendor?: Vendor; error?: string };
      if (!res.ok || !json.vendor) {
        onToast(json.error ?? "Gagal memperbarui status");
        return;
      }
      onVendorUpdated(json.vendor);
      if (payload.is_online !== undefined) {
        onToast(
          payload.is_online
            ? "Status aktif: Gerobak tampil di peta!"
            : "Istirahat: Gerobak disembunyikan dari peta."
        );
      } else if (payload.stock_status) {
        onToast(
          `Stok diubah ke ${STOCK_STATUS_META[payload.stock_status].label}`
        );
      }
    } catch {
      onToast("Gangguan jaringan saat mengubah status.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleToggleMenu(menu: VendorMenu) {
    try {
      const res = await fetch("/api/vendor/menus", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: menu.id, is_available: !menu.is_available }),
      });
      const json = (await res.json()) as { menu?: VendorMenu; error?: string };
      if (!res.ok || !json.menu) {
        onToast(json.error ?? "Gagal mengubah menu");
        return;
      }
      onMenusUpdated(
        menus.map((m) => (m.id === menu.id ? json.menu! : m))
      );
    } catch {
      onToast("Gangguan jaringan saat mengubah menu.");
    }
  }

  async function handleAddMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceNum = Number(newItemPrice);
    if (!newItemName.trim() || !Number.isFinite(priceNum) || priceNum < 0) {
      onToast("Masukkan nama menu dan harga yang valid.");
      return;
    }

    setSavingMenu(true);
    try {
      const res = await fetch("/api/vendor/menus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_name: newItemName.trim(),
          price: Math.round(priceNum),
        }),
      });
      const json = (await res.json()) as { menu?: VendorMenu; error?: string };
      if (!res.ok || !json.menu) {
        onToast(json.error ?? "Gagal menambah menu");
        return;
      }
      onMenusUpdated([...menus, json.menu]);
      setNewItemName("");
      setNewItemPrice("");
      onToast(`Menu "${json.menu.item_name}" ditambahkan.`);
    } catch {
      onToast("Gangguan jaringan saat menambah menu.");
    } finally {
      setSavingMenu(false);
    }
  }

  async function handleDeleteMenu(menuId: string) {
    try {
      const res = await fetch(`/api/vendor/menus?id=${menuId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        onToast("Gagal menghapus menu.");
        return;
      }
      onMenusUpdated(menus.filter((m) => m.id !== menuId));
      onToast("Menu dihapus.");
    } catch {
      onToast("Gangguan jaringan saat menghapus menu.");
    }
  }

  const currentArea = getAreaLabel(vendor.current_lat, vendor.current_lng);

  return (
    <div className="space-y-4">
      {/* Slot for Active Accepted Order card (Phase 4) */}
      {children}

      {/* Oversized Online / Offline Driving Toggle */}
      <button
        type="button"
        disabled={updatingStatus}
        onClick={() => void patchStatus({ is_online: !vendor.is_online })}
        className={`flex min-h-[84px] w-full items-center justify-between gap-4 rounded-3xl border-2 px-6 py-4 text-left transition-all active:scale-[0.99] disabled:opacity-70 ${
          vendor.is_online
            ? "border-[#EA580C] bg-[#EA580C] text-white shadow-md"
            : "border-[#0F172A] bg-white text-[#0F172A] shadow-sm hover:bg-slate-50"
        }`}
      >
        <div className="flex items-center gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              vendor.is_online
                ? "bg-white/20 text-white"
                : "bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0]"
            }`}
          >
            {updatingStatus ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Power className="h-6 w-6" />
            )}
          </div>
          <div>
            <p className="text-lg font-extrabold tracking-tight sm:text-xl">
              {vendor.is_online ? "SEDANG KELILING" : "MULAI KELILING"}
            </p>
            <p
              className={`text-xs font-medium sm:text-sm ${
                vendor.is_online ? "text-orange-100" : "text-[#475569]"
              }`}
            >
              {vendor.is_online
                ? "Ketuk untuk istirahat & sembunyikan pin"
                : "Ketuk agar pembeli melihat gerobak Anda"}
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
            vendor.is_online
              ? "bg-white text-[#EA580C]"
              : "bg-slate-100 text-[#475569]"
          }`}
        >
          {vendor.is_online ? "Aktif" : "Off"}
        </span>
      </button>

      {/* Current Position & Throttled GPS Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <MapPin className="h-4 w-4 shrink-0 text-[#EA580C]" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#0F172A]">
              {currentArea}
            </p>
            <p className="truncate text-xs text-[#475569]">{gpsStatus}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGpsEnabled((prev) => !prev)}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
            gpsEnabled
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
          }`}
        >
          <Navigation className="h-3.5 w-3.5" />
          {gpsEnabled ? "GPS Otomatis On" : "GPS Jeda"}
        </button>
      </div>

      {/* 1-Tap Stock Status Bar */}
      <section className="rounded-3xl border border-[#E2E8F0] bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#475569]">
            Status Stok 1-Ketuk
          </h2>
          <span className="text-xs font-semibold text-[#0F172A]">
            {STOCK_STATUS_META[vendor.stock_status].label}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {(["abundant", "low", "sold_out"] as StockStatus[]).map((status) => {
            const active = vendor.stock_status === status;
            const styleMap: Record<StockStatus, string> = {
              abundant: active
                ? "border-emerald-600 bg-emerald-500 text-white shadow-sm"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
              low: active
                ? "border-amber-600 bg-amber-500 text-white shadow-sm"
                : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
              sold_out: active
                ? "border-rose-600 bg-rose-500 text-white shadow-sm"
                : "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100",
            };

            return (
              <button
                key={status}
                type="button"
                disabled={updatingStatus}
                onClick={() => void patchStatus({ stock_status: status })}
                className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-3 text-center transition-all active:scale-[0.98] disabled:opacity-70 ${styleMap[status]}`}
              >
                {active && <Check className="h-4 w-4 stroke-[3]" />}
                <span className="text-xs font-extrabold leading-tight sm:text-sm">
                  {STOCK_STATUS_META[status].label}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2.5 text-xs text-[#475569]">
          Saat menekan <strong>Habis</strong>, gerobak otomatis hilang dari peta pembeli dan panggilan pending dibatalkan.
        </p>
      </section>

      {/* Compact Menu Manager Drawer */}
      <section className="rounded-3xl border border-[#E2E8F0] bg-white shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex min-h-[64px] w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-[#F8FAFC]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#EA580C]">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0F172A]">
                Kelola Menu ({menus.length})
              </p>
              <p className="text-xs text-[#475569]">
                Atur ketersediaan atau tambah item baru
              </p>
            </div>
          </div>
          {menuOpen ? (
            <ChevronUp className="h-5 w-5 text-[#475569]" />
          ) : (
            <ChevronDown className="h-5 w-5 text-[#475569]" />
          )}
        </button>

        {menuOpen && (
          <div className="border-t border-[#E2E8F0] p-4 space-y-4">
            {menus.length === 0 ? (
              <p className="text-sm text-[#475569]">
                Belum ada menu. Tambahkan di bawah.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E8F0] rounded-2xl border border-[#E2E8F0]">
                {menus.map((menu) => (
                  <li
                    key={menu.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-semibold ${
                          menu.is_available
                            ? "text-[#0F172A]"
                            : "text-[#475569] line-through"
                        }`}
                      >
                        {menu.item_name}
                      </p>
                      <p className="text-xs text-[#475569]">
                        {formatRupiah(menu.price)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleMenu(menu)}
                        className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold ${
                          menu.is_available
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {menu.is_available ? "Ada" : "Kosong"}
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus ${menu.item_name}`}
                        onClick={() => void handleDeleteMenu(menu.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] text-[#475569] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={handleAddMenu}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_130px_auto]"
            >
              <input
                type="text"
                required
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="Nama menu baru"
                className="min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm text-[#0F172A] outline-none focus:border-[#EA580C] focus:bg-white"
              />
              <input
                type="number"
                required
                min={0}
                step={500}
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(e.target.value)}
                placeholder="Harga (Rp)"
                className="min-h-[44px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-sm text-[#0F172A] outline-none focus:border-[#EA580C] focus:bg-white"
              />
              <button
                type="submit"
                disabled={savingMenu}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                Tambah
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
