"use client";

import { useState } from "react";
import { Loader2, Radar, Trash2, X } from "lucide-react";
import { unlockAudio } from "@/lib/audio";
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  type GeofenceAlert,
  type VendorCategory,
} from "@/types/database";

interface GeofenceRadarDrawerProps {
  alerts: GeofenceAlert[];
  buyerLocation: { lat: number; lng: number; label: string };
  isLoggedIn: boolean;
  onClose: () => void;
  onAlertsChanged: (alerts: GeofenceAlert[]) => void;
  onRequireLogin: () => void;
  onToast: (message: string) => void;
}

const RADIUS_OPTIONS = [300, 400, 500] as const;

export default function GeofenceRadarDrawer({
  alerts,
  buyerLocation,
  isLoggedIn,
  onClose,
  onAlertsChanged,
  onRequireLogin,
  onToast,
}: GeofenceRadarDrawerProps) {
  const [category, setCategory] = useState<VendorCategory | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(400);
  const [saving, setSaving] = useState(false);

  async function handleCreateAlert() {
    if (!category) { onToast("Pilih kategori radarnya dulu ya."); return; }
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }

    unlockAudio();
    setSaving(true);
    try {
      const res = await fetch("/api/geofence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          target_lat: buyerLocation.lat,
          target_lng: buyerLocation.lng,
          radius_meters: radiusMeters,
        }),
      });
      const json = (await res.json()) as {
        alert?: GeofenceAlert;
        error?: string;
      };
      if (!res.ok || !json.alert) {
        onToast(json.error ?? "Gagal mengaktifkan radar.");
        return;
      }
      onAlertsChanged([json.alert, ...alerts]);
      onToast(
        `Radar ${CATEGORY_LABELS[category]} (${radiusMeters} m) aktif!`
      );
    } catch {
      onToast("Gangguan jaringan saat menyimpan radar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAlert(alertId: string) {
    try {
      const res = await fetch(`/api/geofence?id=${alertId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        onToast("Gagal menghapus radar.");
        return;
      }
      onAlertsChanged(alerts.filter((a) => a.id !== alertId));
      onToast("Radar dinonaktifkan.");
    } catch {
      onToast("Gangguan jaringan.");
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Geofence Radar Alert"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/40 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-green-50 text-[#00AA13] border border-green-200">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A]">
                Radar Gerobak
              </h2>
              <p className="text-xs text-[#475569]">
                Bunyi lonceng otomatis saat jajanan masuk radius
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup radar"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 rounded-2xl bg-green-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-[#475569]">
          <strong className="text-[#0F172A]">Radar</strong> mengabari kamu saat gerobak kategori ini masuk radius dari <strong className="text-[#0F172A]">{buyerLocation.label}</strong>. Beda dengan <strong className="text-[#0F172A]">Lagi Pengen</strong>, yang memberi tahu pedagang bahwa kamu lagi pengen jajan.
        </p>

        {/* Add alert form */}
        <div className="mt-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
          <div>
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#475569]">
              Kategori Jajanan
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_LIST.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    category === cat
                      ? "border-[#00AA13] bg-[#00AA13] text-white"
                      : "border-[#E2E8F0] bg-white text-[#0F172A]"
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#475569]">
              Radius Peringatan
            </p>
            <div className="grid grid-cols-3 gap-2">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusMeters(r)}
                  className={`min-h-[42px] rounded-xl border text-xs font-bold transition-colors ${
                    radiusMeters === r
                      ? "border-[#0F172A] bg-[#0F172A] text-white"
                      : "border-[#E2E8F0] bg-white text-[#0F172A]"
                  }`}
                >
                  {r} meter
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={saving || !category}
            onClick={() => void handleCreateAlert()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] text-sm font-bold text-white hover:bg-[#00880F] disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Radar className="h-4 w-4" />
            )}
            {isLoggedIn ? "Aktifkan Radar" : "Masuk untuk Aktifkan Radar"}
          </button>
        </div>

        {/* Active alerts list */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            Radar Aktif ({alerts.length})
          </h3>
          {alerts.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#E2E8F0] px-4 py-4 text-center text-xs text-[#475569]">
              Belum ada radar aktif. Atur kategori di atas agar tidak ketinggalan gerobak lewat.
            </p>
          ) : (
            <ul className="space-y-2">
              {alerts.map((alert) => (
                <li
                  key={alert.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">
                      {CATEGORY_LABELS[alert.category]}
                    </p>
                    <p className="text-xs text-[#475569]">
                      Radius {alert.radius_meters} m • Aktif sejak {new Date(alert.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "short" })} • Berlaku sampai kamu matikan
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Hapus radar"
                    onClick={() => void handleDeleteAlert(alert.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] text-[#475569] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
