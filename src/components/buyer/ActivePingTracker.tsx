"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Loader2,
  Navigation,
  Star,
  X,
} from "lucide-react";
import { formatDistance, formatEta, formatRupiah } from "@/lib/geo";
import { REVIEW_QUICK_TAGS, splitPingNote, type Ping } from "@/types/database";

interface ActivePingTrackerProps {
  ping: Ping;
  liveDistanceMeters?: number | null;
  liveEtaMinutes?: number | null;
  onDismiss: () => void;
  onPingUpdated: (ping: Ping) => void;
  onToast: (message: string) => void;
}

export default function ActivePingTracker({
  ping,
  liveDistanceMeters = null,
  liveEtaMinutes = null,
  onDismiss,
  onPingUpdated,
  onToast,
}: ActivePingTrackerProps) {
  const [cancelling, setCancelling] = useState(false);
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([
    REVIEW_QUICK_TAGS[0],
  ]);
  const [submittingReview, setSubmittingReview] = useState(false);

  const vendorName = ping.vendor?.cart_name ?? "Gerobak Keliling";

  async function handleCancel() {
    if (
      ping.status === "accepted" &&
      !window.confirm(
        "Membatalkan panggilan yang sudah diterima pedagang akan mengurangi Trust Score Anda 15 poin. Lanjutkan?"
      )
    ) {
      return;
    }

    setCancelling(true);
    try {
      const res = await fetch(`/api/pings/${ping.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "expired" }),
      });
      const json = (await res.json()) as {
        ping?: Ping;
        trust_score?: number;
        error?: string;
      };
      if (!res.ok) {
        onToast(json.error ?? "Gagal membatalkan panggilan.");
        return;
      }
      if (json.trust_score !== undefined) {
        onToast(
          `Panggilan dibatalkan. Trust Score Anda sekarang ${json.trust_score}.`
        );
      } else {
        onToast("Panggilan dibatalkan.");
      }
      onDismiss();
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setCancelling(false);
    }
  }

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  async function handleSubmitReview() {
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ping_id: ping.id,
          rating,
          quick_tags: selectedTags,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(json.error ?? "Gagal mengirim ulasan.");
        return;
      }
      onPingUpdated({ ...ping, has_review: true });
      onToast("Terima kasih! Ulasan Anda berhasil disimpan.");
      onDismiss();
    } catch {
      onToast("Gangguan jaringan saat mengirim ulasan.");
    } finally {
      setSubmittingReview(false);
    }
  }

  // Completed & needs quick review
  if (ping.status === "completed" && !ping.has_review) {
    return (
      <div className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-md rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xl md:left-5 md:right-auto md:mx-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            <div>
              <h3 className="text-sm font-extrabold text-[#0F172A]">
                Pesanan Selesai! Beri Ulasan Cepat
              </h3>
              <p className="text-xs text-[#475569]">{vendorName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Tutup ulasan"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E8F0] text-[#475569]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              aria-label={`Beri ${star} bintang`}
              className="p-1"
            >
              <Star
                className={`h-8 w-8 transition-colors ${
                  star <= rating
                    ? "fill-amber-400 text-amber-400"
                    : "text-slate-300"
                }`}
              />
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {REVIEW_QUICK_TAGS.map((tag) => {
            const active = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#00AA13] bg-[#00AA13] text-white"
                    : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={submittingReview}
          onClick={() => void handleSubmitReview()}
          className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] text-sm font-bold text-white hover:bg-[#00880F] disabled:opacity-60"
        >
          {submittingReview && <Loader2 className="h-4 w-4 animate-spin" />}
          Kirim Ulasan
        </button>
      </div>
    );
  }

  // Rejected or expired notice
  if (ping.status === "rejected" || ping.status === "expired") {
    return (
      <div className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-md rounded-3xl border border-rose-200 bg-rose-50 p-4 shadow-lg md:left-5 md:right-auto md:mx-0">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-rose-800">
              {ping.status === "rejected"
                ? `${vendorName} sedang tidak bisa menepi`
                : "Panggilan dibatalkan"}
            </p>
            <p className="mt-0.5 text-xs text-rose-700">
              Silakan pilih gerobak lain yang aktif di sekitar Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-rose-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const isAccepted = ping.status === "accepted";
  const displayDistance =
    isAccepted && liveDistanceMeters !== null
      ? liveDistanceMeters
      : ping.distance_meters;
  const displayEta =
    isAccepted && liveEtaMinutes !== null
      ? `±${liveEtaMinutes} menit`
      : formatEta(displayDistance);

  return (
    <div className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-md rounded-3xl border border-[#E2E8F0] bg-white p-4 shadow-2xl md:left-5 md:right-auto md:mx-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              isAccepted
                ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                : "bg-green-50 text-[#00AA13] border border-green-200"
            }`}
          >
            {isAccepted ? (
              <Navigation className="h-5 w-5" />
            ) : (
              <Clock className="h-5 w-5 animate-pulse" />
            )}
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#00AA13]">
              {isAccepted ? "Pedagang Menuju Lokasi" : "Menunggu Konfirmasi"}
            </p>
            <h3 className="text-base font-extrabold text-[#0F172A]">
              {vendorName}
            </h3>
            <p className="text-xs text-[#475569]">
              {formatDistance(displayDistance)} •{" "}
              {formatRupiah(ping.estimated_total)}
              {isAccepted && liveDistanceMeters !== null && (
                <span className="ml-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  LIVE
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {isAccepted && ping.checkin_code && (
        <div className="mt-3 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
              Kode Serah Terima
            </p>
            <p className="text-[11px] font-medium text-emerald-800">
              Sebutkan kode ini ke pedagang saat pesanan sampai.
            </p>
          </div>
          <span className="rounded-xl bg-white px-3 py-1.5 font-mono text-lg font-black tracking-[0.2em] text-emerald-700 shadow-sm">
            {ping.checkin_code}
          </span>
        </div>
      )}

      <div className="mt-3 space-y-1 text-xs font-medium text-[#475569]">
        <p>📍 Titik temu: <strong className="text-[#0F172A]">{splitPingNote(ping).meetingPoint}</strong> di lokasimu.</p>
        {splitPingNote(ping).orderNote && (
          <p>📝 Catatan pesanan: <strong className="text-[#0F172A]">{splitPingNote(ping).orderNote}</strong></p>
        )}
        {isAccepted ? (
          <p>🛒 Pedagang sudah menerima dan menuju lokasimu, estimasi tiba <strong className="text-[#0F172A]">{displayEta}</strong>.</p>
        ) : (
          <p>⏳ Panggilanmu sudah terkirim dan dibacakan ke pedagang. Dia punya waktu <strong className="text-[#0F172A]">5 menit</strong> (sampai {new Date(new Date(ping.created_at).getTime() + 5 * 60_000).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}) untuk menerima; kalau lewat, panggilan kedaluwarsa.</p>
        )}
      </div>

      {/* Progress steps */}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <div className="h-1.5 rounded-full bg-[#00AA13]" />
        <div
          className={`h-1.5 rounded-full ${
            isAccepted ? "bg-emerald-500" : "bg-[#E2E8F0]"
          }`}
        />
        <div className="h-1.5 rounded-full bg-[#E2E8F0]" />
      </div>
      <div className="mt-1 grid grid-cols-3 text-center text-[10px] font-bold text-[#475569]">
        <span className="text-[#00880F]">Terkirim</span>
        <span className={isAccepted ? "text-emerald-600" : ""}>Diterima pedagang</span>
        <span>Selesai</span>
      </div>

      <button
        type="button"
        disabled={cancelling}
        onClick={() => void handleCancel()}
        className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#475569] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
      >
        {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Batalkan Panggilan
      </button>
    </div>
  );
}
