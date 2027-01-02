"use client";

import { useEffect, useRef } from "react";
import { Check, Loader2, MapPin, Volume2, X } from "lucide-react";
import { buildPingAnnouncement, speakIndonesian } from "@/lib/audio";
import { formatDistance, formatRupiah } from "@/lib/geo";
import { splitPingNote, type Ping } from "@/types/database";

interface IncomingPingOverlayProps {
  ping: Ping;
  processing: boolean;
  onRespond: (pingId: string, status: "accepted" | "rejected") => void;
}

export default function IncomingPingOverlay({
  ping,
  processing,
  onRespond,
}: IncomingPingOverlayProps) {
  const spokenIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (spokenIdRef.current !== ping.id) {
      spokenIdRef.current = ping.id;
      const text = buildPingAnnouncement(ping);
      speakIndonesian(text);
    }
  }, [ping]);

  function handleRepeatSpeech() {
    speakIndonesian(buildPingAnnouncement(ping));
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Panggilan baru masuk"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0F172A] p-5 text-white sm:items-center sm:justify-center sm:p-8"
    >
      <div className="mx-auto w-full max-w-lg flex flex-col justify-between h-full sm:h-auto sm:rounded-3xl sm:border sm:border-white/15 sm:bg-slate-900 sm:p-8 sm:shadow-2xl">
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#00AA13] px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
              <span className="h-2.5 w-2.5 animate-ping rounded-full bg-white" />
              Panggilan Masuk
            </span>

            <button
              type="button"
              onClick={handleRepeatSpeech}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-3.5 text-xs font-bold text-white hover:bg-white/20"
            >
              <Volume2 className="h-4 w-4" />
              Ulangi Suara
            </button>
          </div>

          <div className="mt-6 flex items-baseline gap-2">
            <MapPin className="h-6 w-6 shrink-0 text-[#00AA13]" />
            <p className="text-4xl font-black tracking-tight sm:text-5xl">
              {formatDistance(ping.distance_meters)}
            </p>
            <span className="text-sm font-medium text-slate-300">
              dari Anda
            </span>
          </div>

          <div className="mt-5 rounded-3xl border border-white/15 bg-white/10 p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-green-300">
              📍 Titik Temu Pembeli
            </p>
            <p className="mt-1 text-2xl font-extrabold leading-snug text-white">
              “{splitPingNote(ping).meetingPoint}”
            </p>
            {splitPingNote(ping).orderNote && (
              <p className="mt-2 text-base font-semibold text-slate-200">
                📝 Catatan pesanan: “{splitPingNote(ping).orderNote}”
              </p>
            )}

            {ping.items_json.length > 0 && (
              <ul className="mt-4 space-y-1.5 border-t border-white/15 pt-4 text-base font-semibold">
                {ping.items_json.map((item, idx) => (
                  <li
                    key={`${item.menu_id}-${idx}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      {item.qty}× {item.item_name}
                    </span>
                    <span className="text-slate-300">
                      {formatRupiah(item.price * item.qty)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3">
              <span className="text-xs uppercase tracking-wider text-slate-300">
                Estimasi Total
              </span>
              <span className="text-xl font-black text-emerald-400">
                {formatRupiah(ping.estimated_total)}
              </span>
            </div>
          </div>
        </div>

        {/* Oversized Hands-Free Action Buttons */}
        <div className="mt-8 grid grid-cols-2 gap-3.5">
          <button
            type="button"
            disabled={processing}
            onClick={() => onRespond(ping.id, "rejected")}
            className="flex min-h-[82px] flex-col items-center justify-center gap-1 rounded-3xl border-2 border-rose-400 bg-rose-600 px-4 py-4 text-white transition-colors hover:bg-rose-700 active:scale-[0.98] disabled:opacity-60"
          >
            <X className="h-7 w-7 stroke-[2.6]" />
            <span className="text-lg font-black tracking-wide">LEWATI</span>
          </button>

          <button
            type="button"
            disabled={processing}
            onClick={() => onRespond(ping.id, "accepted")}
            className="flex min-h-[82px] flex-col items-center justify-center gap-1 rounded-3xl border-2 border-emerald-300 bg-emerald-500 px-4 py-4 text-white transition-colors hover:bg-emerald-600 active:scale-[0.98] disabled:opacity-60"
          >
            {processing ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : (
              <Check className="h-7 w-7 stroke-[2.6]" />
            )}
            <span className="text-lg font-black tracking-wide">TERIMA</span>
          </button>
        </div>
      </div>
    </div>
  );
}
