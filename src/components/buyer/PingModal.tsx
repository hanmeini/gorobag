"use client";

import { useMemo, useState } from "react";
import { BellRing, Loader2, Minus, Plus, X } from "lucide-react";
import { formatDistance, formatEta, formatRupiah } from "@/lib/geo";
import {
  MEETING_POINT_PRESETS,
  ORDER_NOTE_PRESETS,
  type NearbyVendor,
  type Ping,
} from "@/types/database";

interface PingModalProps {
  vendor: NearbyVendor;
  buyerLocation: { lat: number; lng: number; label?: string };
  onClose: () => void;
  onSuccess: (ping: Ping) => void;
}

export default function PingModal({
  vendor,
  buyerLocation,
  onClose,
  onSuccess,
}: PingModalProps) {
  const availableMenus = useMemo(
    () => vendor.menus.filter((m) => m.is_available),
    [vendor.menus]
  );

  // Sengaja kosong: pembeli memilih sendiri, tidak ada menu/catatan pra-pilih.
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [meetingPoint, setMeetingPoint] = useState<string>("");
  const [orderNote, setOrderNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const estimatedTotal = useMemo(
    () =>
      availableMenus.reduce(
        (sum, menu) => sum + (quantities[menu.id] ?? 0) * menu.price,
        0
      ),
    [availableMenus, quantities]
  );

  function updateQty(menuId: string, delta: number) {
    setQuantities((prev) => {
      const next = Math.max(0, Math.min(20, (prev[menuId] ?? 0) + delta));
      return { ...prev, [menuId]: next };
    });
  }

  async function handleSubmit() {
    if (availableMenus.length > 0 && estimatedTotal === 0) {
      setErrorMsg("Pilih minimal 1 porsi dulu ya.");
      return;
    }
    if (!meetingPoint) {
      setErrorMsg("Pilih titik temu dulu ya, biar pedagang tahu kamu menunggu di mana.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);

    const itemsPayload = Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([menu_id, qty]) => ({ menu_id, qty }));

    try {
      const res = await fetch("/api/pings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: vendor.id,
          buyer_lat: buyerLocation.lat,
          buyer_lng: buyerLocation.lng,
          items_json: itemsPayload,
          meeting_point: meetingPoint,
          order_note: orderNote || undefined,
          note_preset: orderNote
            ? `Titik temu: ${meetingPoint}. Catatan: ${orderNote}`
            : `Titik temu: ${meetingPoint}`,
        }),
      });

      const json = (await res.json()) as { ping?: Ping; error?: string };
      if (!res.ok || !json.ping) {
        setErrorMsg(json.error ?? "Gagal mengirim panggilan ke gerobak.");
        return;
      }

      onSuccess(json.ping);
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
      aria-label={`Panggil ${vendor.cart_name}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl border border-[#E2E8F0] bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#00AA13]">
              1-Tap Ping • {formatDistance(vendor.distance_meters)}
            </p>
            <h2 className="mt-0.5 text-xl font-extrabold text-[#0F172A]">
              {vendor.cart_name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal panggilan"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]"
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

        {/* Menu Picker */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            Pilih Porsi
          </h3>
          {availableMenus.length === 0 ? (
            <p className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs text-[#475569]">
              Belum ada menu terdaftar. Anda tetap bisa memanggil gerobak untuk menepi.
            </p>
          ) : (
            <ul className="space-y-2">
              {availableMenus.map((menu) => {
                const qty = quantities[menu.id] ?? 0;
                return (
                  <li
                    key={menu.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                      qty > 0
                        ? "border-[#00AA13]/40 bg-green-50/50"
                        : "border-[#E2E8F0] bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0F172A]">
                        {menu.item_name}
                      </p>
                      <p className="text-xs font-medium text-[#475569]">
                        {formatRupiah(menu.price)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Kurangi ${menu.item_name}`}
                        onClick={() => updateQty(menu.id, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-5 text-center text-sm font-bold text-[#0F172A]">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah ${menu.item_name}`}
                        onClick={() => updateQty(menu.id, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#00AA13] text-white hover:bg-[#00880F]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Titik temu (di mana pembeli menunggu) */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            📍 Titik Temu (Kamu Menunggu Di Mana)
          </h3>
          <div className="flex flex-wrap gap-2">
            {MEETING_POINT_PRESETS.map((preset) => {
              const active = meetingPoint === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMeetingPoint(meetingPoint === preset ? "" : preset)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#00AA13] bg-[#00AA13] text-white"
                      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:bg-slate-100"
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* Catatan pesanan (opsional, terpisah dari titik temu) */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            📝 Catatan Pesanan (Opsional, Dibacakan ke Pedagang)
          </h3>
          <div className="flex flex-wrap gap-2">
            {ORDER_NOTE_PRESETS.map((preset) => {
              const active = orderNote === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setOrderNote(orderNote === preset ? "" : preset)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#00AA13] bg-[#00AA13] text-white"
                      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:bg-slate-100"
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* Summary & CTA */}
        <div className="mt-5 flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <span className="text-xs font-medium text-[#475569]">
            Estimasi total bayar di tempat
          </span>
          <span className="text-base font-extrabold text-[#0F172A]">
            {formatRupiah(estimatedTotal)}
          </span>
        </div>

        <div className="mt-3 space-y-1 rounded-2xl bg-green-50 px-4 py-3 text-xs font-medium text-[#475569]">
          <p>📍 Titik temu: <strong className="text-[#0F172A]">{buyerLocation.label ?? "lokasi kamu"}</strong>{meetingPoint ? ` — ${meetingPoint}` : ""}</p>
          <p>🛒 Estimasi gerobak tiba: <strong className="text-[#0F172A]">{formatEta(vendor.distance_meters)}</strong> setelah pedagang menerima.</p>
          <p>⏳ Pedagang punya waktu <strong className="text-[#0F172A]">5 menit</strong> untuk konfirmasi; lewat itu panggilan dianggap kedaluwarsa dan kamu bebas panggil gerobak lain.</p>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleSubmit()}
          className="mt-4 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] px-4 py-3 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#00880F] disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <BellRing className="h-4 w-4" />
          )}
          Kirim Panggilan Sekarang
        </button>
      </div>
    </div>
  );
}
