"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Minus, Plus, Users, X } from "lucide-react";
import { formatDistance, formatRupiah } from "@/lib/geo";
import {
  GROUP_ORDER_STATUS_LABELS,
  type GroupOrderSummary,
} from "@/types/database";

interface PatunganDrawerProps {
  buyerLocation: { lat: number; lng: number; label?: string };
  isLoggedIn: boolean;
  onClose: () => void;
  onRequireLogin: () => void;
  onToast: (message: string) => void;
}

function deadlineLabel(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "batas waktu lewat";
  const menit = Math.ceil(ms / 60_000);
  return menit < 60 ? `${menit} menit lagi` : `${Math.floor(menit / 60)} jam ${menit % 60} menit lagi`;
}

/**
 * Patungan titik kumpul sisi pembeli: lihat patungan aktif di sekitar,
 * gabung dengan pesanan sendiri (bayar di tempat saat kumpul).
 */
export default function PatunganDrawer({
  buyerLocation,
  isLoggedIn,
  onClose,
  onRequireLogin,
  onToast,
}: PatunganDrawerProps) {
  const [list, setList] = useState<GroupOrderSummary[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, Record<string, number>>>({});

  const refresh = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        lat: String(buyerLocation.lat),
        lng: String(buyerLocation.lng),
      });
      const res = await fetch(`/api/patungan?${params}`, { cache: "no-store" });
      const json = (await res.json()) as {
        patungan?: GroupOrderSummary[];
        available?: boolean;
      };
      setList(json.patungan ?? []);
      setAvailable(json.available !== false);
    } catch {
      setAvailable(false);
    } finally {
      setLoading(false);
    }
  }, [buyerLocation.lat, buyerLocation.lng]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function updateQty(orderId: string, menuId: string, delta: number) {
    setQuantities((prev) => {
      const forOrder = { ...(prev[orderId] ?? {}) };
      forOrder[menuId] = Math.max(0, Math.min(20, (forOrder[menuId] ?? 0) + delta));
      return { ...prev, [orderId]: forOrder };
    });
  }

  async function handleJoin(p: GroupOrderSummary) {
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    const items = Object.entries(quantities[p.id] ?? {})
      .filter(([, qty]) => qty > 0)
      .map(([menu_id, qty]) => ({ menu_id, qty }));
    if (items.length === 0) {
      onToast("Pilih minimal 1 menu dulu untuk ikut patungan.");
      return;
    }
    setBusyId(p.id);
    try {
      const res = await fetch(`/api/patungan/${p.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyer_lat: buyerLocation.lat,
          buyer_lng: buyerLocation.lng,
          items_json: items,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(json.error ?? "Gagal ikut patungan.");
        return;
      }
      onToast(`Kamu ikut patungan ${p.vendor_name}. Bayar di titik kumpul ya.`);
      await refresh();
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLeave(p: GroupOrderSummary) {
    if (
      p.status === "reached" &&
      !window.confirm(
        "Target patungan sudah tercapai. Membatalkan slot sekarang akan mengurangi Trust Score Anda 10 poin. Lanjutkan?"
      )
    ) {
      return;
    }
    setBusyId(p.id);
    try {
      const res = await fetch(`/api/patungan/${p.id}`, { method: "DELETE" });
      const json = (await res.json()) as {
        error?: string;
        trust_score?: number;
      };
      if (!res.ok) {
        onToast(json.error ?? "Gagal keluar dari patungan.");
        return;
      }
      if (json.trust_score !== undefined) {
        onToast(
          `Kamu keluar dari patungan. Trust Score sekarang ${json.trust_score}.`
        );
      } else {
        onToast("Kamu keluar dari patungan.");
      }
      await refresh();
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Patungan titik kumpul"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#0F172A]">
              <Users className="h-5 w-5 text-[#00AA13]" /> Patungan Titik Kumpul
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#475569]">
              Pedagang membuka titik kumpul; kalau cukup banyak yang ikut
              sebelum batas waktu, gerobaknya datang ke titik itu. Kamu
              bayar pesanmu sendiri di tempat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup patungan"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <p className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-[#475569]">
            <Loader2 className="h-5 w-5 animate-spin" /> Mencari patungan di sekitar…
          </p>
        ) : available === false ? (
          <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
            Fitur patungan belum diaktifkan di database.
          </p>
        ) : list.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs font-medium text-[#475569]">
            Belum ada patungan aktif di sekitarmu. Coba lagi nanti, atau
            panggil gerobak langsung seperti biasa.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {list.map((p) => {
              const joined = Boolean(p.my_membership);
              const full = p.participant_count >= p.max_participants;
              const expired = new Date(p.deadline).getTime() <= Date.now();
              const pct = Math.min(
                100,
                (p.participant_count / Math.max(1, p.min_participants)) * 100
              );
              return (
                <section key={p.id} className="rounded-3xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-[#0F172A]">{p.vendor_name}</p>
                      <p className="mt-0.5 text-xs font-semibold text-[#475569]">
                        📍 {p.meeting_point}
                        {p.distance_meters !== null ? ` • ${formatDistance(p.distance_meters)}` : ""}
                      </p>
                      <p className="text-xs font-semibold text-[#475569]">
                        {GROUP_ORDER_STATUS_LABELS[p.status]} • {deadlineLabel(p.deadline)}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${p.target_reached ? "bg-emerald-50 text-emerald-700" : "bg-white text-[#475569]"}`}>
                      {p.target_reached ? "Target tercapai" : `${p.participant_count}/${p.min_participants} peserta`}
                    </span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-[#E2E8F0]">
                    <div className="h-2 rounded-full bg-[#00AA13]" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-[#475569]">
                    Terkumpul {formatRupiah(p.total_amount)}
                    {p.min_total_amount > 0 ? ` dari target ${formatRupiah(p.min_total_amount)}` : ""}
                    {full ? " • kuota penuh" : ""}
                  </p>

                  {joined ? (
                    <div className="mt-3">
                      <p className="rounded-2xl bg-green-50 px-3.5 py-2.5 text-xs font-bold text-[#00880F]">
                        Kamu sudah ikut: {p.my_membership!.items_json.map((i) => `${i.qty}× ${i.item_name}`).join(", ")} ({formatRupiah(p.my_membership!.amount)}). Datang ke titik kumpul dan bayar di tempat ya.
                      </p>
                      {!expired && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => void handleLeave(p)}
                          className="mt-2 min-h-[40px] w-full rounded-2xl border border-rose-200 bg-white text-xs font-extrabold text-rose-700 disabled:opacity-60"
                        >
                          Keluar dari Patungan
                        </button>
                      )}
                    </div>
                  ) : expired || full ? (
                    <p className="mt-3 text-xs font-semibold text-[#475569]">
                      {full ? "Kuota peserta sudah penuh." : "Pendaftaran sudah ditutup."}
                    </p>
                  ) : (
                    <div className="mt-3">
                      <ul className="space-y-1.5">
                        {(p.menus ?? []).map((menu) => {
                          const qty = quantities[p.id]?.[menu.id] ?? 0;
                          return (
                            <li key={menu.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] bg-white px-3 py-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[#0F172A]">{menu.item_name}</p>
                                <p className="text-[11px] font-medium text-[#475569]">{formatRupiah(menu.price)}</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button type="button" aria-label={`Kurangi ${menu.item_name}`}
                                  onClick={() => updateQty(p.id, menu.id, -1)}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A]">
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-4 text-center text-xs font-bold">{qty}</span>
                                <button type="button" aria-label={`Tambah ${menu.item_name}`}
                                  onClick={() => updateQty(p.id, menu.id, 1)}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#00AA13] text-white">
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleJoin(p)}
                        className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] text-xs font-extrabold text-white hover:bg-[#00880F] disabled:opacity-60"
                      >
                        {busyId === p.id && <Loader2 className="h-4 w-4 animate-spin" />}
                        {isLoggedIn ? "Ikut Patungan" : "Masuk untuk Ikut Patungan"}
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
