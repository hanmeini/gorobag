"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Flame, Loader2, MapPin, RefreshCw } from "lucide-react";
import { SEMARANG_CENTER } from "@/lib/geo";
import {
  CATEGORY_LABELS,
  type DemandHotspot,
  type DemandPoint,
  type VendorCategory,
} from "@/types/database";

const DemandHeatmap = dynamic(() => import("@/components/map/DemandHeatmap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[340px] w-full items-center justify-center rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9]">
      <Loader2 className="h-5 w-5 animate-spin text-[#EA580C]" />
    </div>
  ),
});

interface DemandHeatmapTabProps {
  vendorCategory: VendorCategory;
}

export default function DemandHeatmapTab({
  vendorCategory,
}: DemandHeatmapTabProps) {
  const [filterMode, setFilterMode] = useState<"mine" | "all">("all");
  const [points, setPoints] = useState<DemandPoint[]>([]);
  const [hotspots, setHotspots] = useState<DemandHotspot[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDemand = useCallback(async () => {
    setLoading(true);
    try {
      const catParam = filterMode === "mine" ? vendorCategory : "all";
      const res = await fetch(`/api/demand?category=${catParam}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        points?: DemandPoint[];
        hotspots?: DemandHotspot[];
      };
      setPoints(json.points ?? []);
      setHotspots(json.hotspots ?? []);
    } catch {
      // Keep last known heatmap data
    } finally {
      setLoading(false);
    }
  }, [filterMode, vendorCategory]);

  useEffect(() => {
    void loadDemand();
  }, [loadDemand]);

  const totalSignals = points.reduce((sum, p) => sum + p.weight, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-extrabold text-[#0F172A]">
            Zona Ramai “Lagi Pengen”
          </h2>
          <p className="text-xs text-[#475569]">
            Data anonim (~110 m) • {totalSignals} sinyal aktif dalam 2 jam
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                filterMode === "all"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#475569]"
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("mine")}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                filterMode === "mine"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#475569]"
              }`}
            >
              {CATEGORY_LABELS[vendorCategory]}
            </button>
          </div>
          <button
            type="button"
            aria-label="Segarkan heatmap"
            onClick={() => void loadDemand()}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      <div className="rounded-3xl border border-[#E2E8F0] bg-white p-3 shadow-sm">
        <DemandHeatmap center={SEMARANG_CENTER} points={points} />
      </div>

      <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#475569]">
          <Flame className="h-4 w-4 text-[#EA580C]" />
          Top 3 Area Paling Ramai
        </h3>

        {hotspots.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#E2E8F0] px-4 py-4 text-center text-sm text-[#475569]">
            Belum ada sinyal permintaan aktif untuk filter ini.
          </p>
        ) : (
          <ol className="space-y-2.5">
            {hotspots.map((spot, idx) => (
              <li
                key={`${spot.label}-${idx}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EA580C] text-sm font-black text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-sm font-bold text-[#0F172A]">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#EA580C]" />
                      <span className="truncate">{spot.label}</span>
                    </p>
                    <p className="text-xs text-[#475569]">
                      Dominan {CATEGORY_LABELS[spot.category]}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-extrabold text-[#EA580C]">
                  {spot.count} permintaan
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
