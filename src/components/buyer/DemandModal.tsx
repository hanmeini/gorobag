"use client";

import { useState } from "react";
import { Flame, Loader2, X } from "lucide-react";
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  type VendorCategory,
} from "@/types/database";

interface DemandModalProps {
  buyerLocation: { lat: number; lng: number; label: string };
  onClose: () => void;
  onSuccess: (category: VendorCategory) => void;
}

export default function DemandModal({
  buyerLocation,
  onClose,
  onSuccess,
}: DemandModalProps) {
  const [category, setCategory] = useState<VendorCategory>("bakso");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/demand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          lat: buyerLocation.lat,
          lng: buyerLocation.lng,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? "Gagal mengirim permintaan.");
        return;
      }
      onSuccess(category);
    } catch {
      setErrorMsg("Gangguan jaringan. Silakan coba kembali.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lagi Pengen jajanan"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/40 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-50 text-[#EA580C] border border-orange-200">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A]">
                Lagi Pengen Apa?
              </h2>
              <p className="text-xs text-[#475569]">
                Lokasi disamarkan (~110 m) di Heatmap Pedagang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Lagi Pengen"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {CATEGORY_LIST.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[48px] rounded-2xl border px-3 text-sm font-bold transition-colors ${
                  active
                    ? "border-[#EA580C] bg-[#EA580C] text-white shadow-sm"
                    : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:bg-slate-100"
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-center text-[11px] text-[#475569]">
          Berlaku 2 jam di sekitar <strong>{buyerLocation.label}</strong> (maks.
          1× per kategori per jam).
        </p>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleSubmit()}
          className="mt-4 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0F172A] text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Flame className="h-4 w-4 text-[#EA580C]" />
          )}
          Kirim Sinyal Ramai
        </button>
      </div>
    </div>
  );
}
