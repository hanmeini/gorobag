"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin, ShoppingBag, Star, Wallet } from "lucide-react";
import { formatRupiah } from "@/lib/geo";
import type { VendorAnalytics } from "@/types/database";

export default function AnalyticsTab() {
  const [analytics, setAnalytics] = useState<VendorAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadAnalytics() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/vendor/analytics", { cache: "no-store" });
        const json = (await res.json()) as {
          analytics?: VendorAnalytics;
          error?: string;
        };
        if (!mounted) return;
        if (!res.ok || !json.analytics) {
          setErrorMsg(json.error ?? "Gagal memuat analitik.");
          return;
        }
        setAnalytics(json.analytics);
      } catch {
        if (mounted) setErrorMsg("Gangguan jaringan saat memuat rekap omzet.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadAnalytics();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-3xl border border-[#E2E8F0] bg-white p-8">
        <Loader2 className="h-6 w-6 animate-spin text-[#EA580C]" />
      </div>
    );
  }

  if (errorMsg || !analytics) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-semibold text-rose-700">
        {errorMsg ?? "Data analitik belum tersedia."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            <Wallet className="h-4 w-4 text-[#EA580C]" />
            Estimasi Omzet Hari Ini
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-[#0F172A]">
            {formatRupiah(analytics.revenue_today)}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            <ShoppingBag className="h-4 w-4 text-emerald-600" />
            Pesanan Selesai Hari Ini
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-[#0F172A]">
            {analytics.completed_today}
            <span className="ml-1.5 text-sm font-semibold text-[#475569]">
              transaksi
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
            <Star className="h-4 w-4 text-amber-500" />
            Rata-Rata Rating
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-[#0F172A]">
            {analytics.avg_rating !== null
              ? analytics.avg_rating.toFixed(1)
              : "—"}
            <span className="ml-1.5 text-sm font-semibold text-[#475569]">
              ({analytics.review_count} ulasan)
            </span>
          </p>
        </div>
      </div>

      {/* Top 3 Best-Selling Areas */}
      <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#475569]">
          Top 3 Rute & Titik Terlaris (Grid ~200 m)
        </h2>

        {analytics.top_areas.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#E2E8F0] px-4 py-6 text-center text-sm text-[#475569]">
            Belum ada pesanan selesai yang tercatat.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[300px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-bold uppercase tracking-wider text-[#475569]">
                  <th className="py-2.5 pr-3">Area</th>
                  <th className="py-2.5 px-3 text-right">Pesanan</th>
                  <th className="py-2.5 pl-3 text-right">Omzet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {analytics.top_areas.map((area, idx) => (
                  <tr key={`${area.lat}-${area.lng}`}>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2 font-bold text-[#0F172A]">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-xs font-black text-[#EA580C]">
                          {idx + 1}
                        </span>
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#475569]" />
                        <span>{area.label}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[#0F172A]">
                      {area.orders}
                    </td>
                    <td className="py-3 pl-3 text-right font-bold text-emerald-700">
                      {formatRupiah(area.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
