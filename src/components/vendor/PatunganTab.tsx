"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Users } from "lucide-react";
import { formatRupiah } from "@/lib/geo";
import {
  GROUP_ORDER_STATUS_LABELS,
  type GroupOrderSummary,
  type Vendor,
} from "@/types/database";

interface PatunganTabProps {
  vendor: Vendor;
  onToast: (message: string) => void;
}

function deadlineLabel(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "batas waktu lewat";
  const menit = Math.ceil(ms / 60_000);
  return menit < 60 ? `${menit} menit lagi` : `${Math.floor(menit / 60)} jam ${menit % 60} menit lagi`;
}

/**
 * Patungan titik kumpul sisi pedagang — fitur pendukung, bukan utama:
 * pedagang membuka satu titik kumpul, pembeli sekitar bergabung
 * sampai target peserta/nominal tercapai sebelum batas waktu.
 * Bayar di tempat saat kumpul.
 */
export default function PatunganTab({ vendor, onToast }: PatunganTabProps) {
  const [list, setList] = useState<GroupOrderSummary[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [meetingPoint, setMeetingPoint] = useState("");
  const [minParticipants, setMinParticipants] = useState(3);
  const [minTotal, setMinTotal] = useState(50000);
  const [duration, setDuration] = useState(60);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/patungan?mine=vendor", { cache: "no-store" });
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
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const active = list.find((p) => p.status === "open" || p.status === "reached");

  async function handleCreate() {
    if (meetingPoint.trim().length < 3) {
      onToast("Isi nama titik kumpul dulu, mis. Depan Indomaret Pandanaran.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/patungan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meeting_point: meetingPoint.trim(),
          meeting_lat: vendor.current_lat,
          meeting_lng: vendor.current_lng,
          min_participants: minParticipants,
          max_participants: 20,
          min_total_amount: minTotal,
          duration_minutes: duration,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(json.error ?? "Gagal membuka patungan.");
        return;
      }
      onToast("Patungan dibuka! Pembeli sekitar bisa ikut sampai batas waktu.");
      setMeetingPoint("");
      await refresh();
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(id: string, action: "close" | "cancel" | "complete") {
    setBusy(true);
    try {
      const res = await fetch(`/api/patungan/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(json.error ?? "Gagal memperbarui patungan.");
        return;
      }
      onToast(
        action === "complete"
          ? "Patungan selesai. Terima kasih!"
          : action === "cancel"
            ? "Patungan dibatalkan."
            : "Pendaftaran patungan ditutup."
      );
      await refresh();
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-3xl border border-[#E2E8F0] bg-white p-8 text-sm font-semibold text-[#475569]">
        <Loader2 className="h-5 w-5 animate-spin" /> Memuat patungan…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-[#0F172A]">
          <Users className="h-5 w-5 text-[#00AA13]" /> Patungan Titik Kumpul
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#475569]">
          Buka satu titik kumpul, pembeli di sekitar ikut dengan pesanannya
          masing-masing. Kalau target peserta dan nominal tercapai sebelum
          batas waktu, kamu berangkat ke titik itu. Bayar di tempat, jadi
          tidak ada uang yang ditahan aplikasi.
        </p>

        {available === false ? (
          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
            Fitur patungan belum diaktifkan di database (migrasi patungan
            belum dijalankan di Supabase).
          </p>
        ) : active ? (
          <p className="mt-3 rounded-2xl bg-green-50 px-3.5 py-2.5 text-xs font-semibold text-[#00880F]">
            Kamu sedang punya patungan aktif di bawah. Tutup atau selesaikan
            dulu sebelum membuka yang baru.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            <label className="block text-xs font-bold text-[#475569]">
              Titik kumpul
              <input
                value={meetingPoint}
                onChange={(e) => setMeetingPoint(e.target.value)}
                placeholder="Mis. Depan Indomaret Pandanaran"
                maxLength={120}
                className="mt-1 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#0F172A] outline-none focus:border-[#00AA13]"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs font-bold text-[#475569]">
                Target peserta
                <input
                  type="number" min={2} max={20} value={minParticipants}
                  onChange={(e) => setMinParticipants(Number(e.target.value))}
                  className="mt-1 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F172A] outline-none focus:border-[#00AA13]"
                />
              </label>
              <label className="text-xs font-bold text-[#475569]">
                Target nominal (Rp)
                <input
                  type="number" min={0} step={5000} value={minTotal}
                  onChange={(e) => setMinTotal(Number(e.target.value))}
                  className="mt-1 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F172A] outline-none focus:border-[#00AA13]"
                />
              </label>
              <label className="text-xs font-bold text-[#475569]">
                Batas waktu
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="mt-1 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F172A] outline-none focus:border-[#00AA13]"
                >
                  <option value={30}>30 menit</option>
                  <option value={60}>1 jam</option>
                  <option value={120}>2 jam</option>
                  <option value={180}>3 jam</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreate()}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] px-4 text-sm font-extrabold text-white hover:bg-[#00880F] disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Buka Patungan
            </button>
          </div>
        )}
      </section>

      {list.map((p) => {
        const pctPeserta = Math.min(100, (p.participant_count / p.min_participants) * 100);
        const pctNominal = p.min_total_amount > 0
          ? Math.min(100, (p.total_amount / p.min_total_amount) * 100)
          : 100;
        const isActive = p.status === "open" || p.status === "reached";
        return (
          <section key={p.id} className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold text-[#0F172A]">📍 {p.meeting_point}</p>
                <p className="mt-0.5 text-xs font-semibold text-[#475569]">
                  {GROUP_ORDER_STATUS_LABELS[p.status]}
                  {isActive ? ` • ${deadlineLabel(p.deadline)}` : ""}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${p.target_reached ? "bg-emerald-50 text-emerald-700" : "bg-[#F8FAFC] text-[#475569]"}`}>
                {p.target_reached ? "Target tercapai" : "Belum tercapai"}
              </span>
            </div>

            <div className="mt-3 space-y-2 text-xs font-semibold text-[#475569]">
              <div>
                <div className="flex justify-between">
                  <span>Peserta {p.participant_count}/{p.min_participants}</span>
                  <span>kuota {p.max_participants}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-[#E2E8F0]">
                  <div className="h-2 rounded-full bg-[#00AA13]" style={{ width: `${pctPeserta}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Total {formatRupiah(p.total_amount)}</span>
                  <span>target {formatRupiah(p.min_total_amount)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-[#E2E8F0]">
                  <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${pctNominal}%` }} />
                </div>
              </div>
            </div>

            {p.members && p.members.length > 0 && (
              <ul className="mt-3 space-y-1.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs font-semibold text-[#0F172A]">
                {p.members.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {m.buyer_name}: {m.items_json.map((i) => `${i.qty}× ${i.item_name}`).join(", ")}
                    </span>
                    <span className="shrink-0">{formatRupiah(m.amount)}</span>
                  </li>
                ))}
              </ul>
            )}

            {isActive && (
              <div className="mt-4 grid grid-cols-3 gap-2">
                <button type="button" disabled={busy}
                  onClick={() => void handleAction(p.id, "close")}
                  className="min-h-[44px] rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-extrabold text-[#0F172A] disabled:opacity-60">
                  Tutup Pendaftaran
                </button>
                <button type="button" disabled={busy || !p.target_reached}
                  onClick={() => void handleAction(p.id, "complete")}
                  className="min-h-[44px] rounded-2xl bg-emerald-600 text-xs font-extrabold text-white disabled:opacity-40">
                  Selesai
                </button>
                <button type="button" disabled={busy}
                  onClick={() => void handleAction(p.id, "cancel")}
                  className="min-h-[44px] rounded-2xl border border-rose-200 bg-rose-50 text-xs font-extrabold text-rose-700 disabled:opacity-60">
                  Batalkan
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
