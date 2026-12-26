"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Clock,
  Flame,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Volume2,
} from "lucide-react";
import { speakIndonesian, unlockAudio } from "@/lib/audio";
import { formatDistance, SEMARANG_CENTER } from "@/lib/geo";
import {
  CATEGORY_LABELS,
  type DemandHotspot,
  type DemandPoint,
  type RouteRecommendation,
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
  vendorLat: number;
  vendorLng: number;
}

export default function DemandHeatmapTab({
  vendorCategory,
  vendorLat,
  vendorLng,
}: DemandHeatmapTabProps) {
  const [filterMode, setFilterMode] = useState<"mine" | "all">("all");
  const [points, setPoints] = useState<DemandPoint[]>([]);
  const [hotspots, setHotspots] = useState<DemandHotspot[]>([]);
  const [recommendation, setRecommendation] =
    useState<RouteRecommendation | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const catParam = filterMode === "mine" ? vendorCategory : "all";
      const [demandRes, routeRes] = await Promise.all([
        fetch(`/api/demand?category=${catParam}`, { cache: "no-store" }),
        fetch(`/api/vendor/route-recommendation?scope=${filterMode}`, {
          cache: "no-store",
        }),
      ]);

      if (demandRes.ok) {
        const json = (await demandRes.json()) as {
          points?: DemandPoint[];
          hotspots?: DemandHotspot[];
        };
        setPoints(json.points ?? []);
        setHotspots(json.hotspots ?? []);
      }

      if (routeRes.ok) {
        const rJson = (await routeRes.json()) as {
          recommendation?: RouteRecommendation;
        };
        setRecommendation(rJson.recommendation ?? null);
      }
    } catch {
      // Keep last known heatmap & route data
    } finally {
      setLoading(false);
    }
  }, [filterMode, vendorCategory]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleSpeakRoute() {
    if (!recommendation?.voice_summary) return;
    unlockAudio();
    speakIndonesian(recommendation.voice_summary);
  }

  const totalSignals = points.reduce((sum, p) => sum + p.weight, 0);

  return (
    <div className="space-y-4">
      {/* Header & Scope Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-extrabold text-[#0F172A]">
            Zona Ramai & Rute Terbaik
          </h2>
          <p className="text-xs text-[#475569]">
            Skor multi-sinyal anonim (~110 m) • {totalSignals} sinyal aktif 2
            jam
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
            aria-label="Segarkan heatmap dan rute"
            onClick={() => void loadData()}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Heatmap + Route Polyline Map */}
      <div className="rounded-3xl border border-[#E2E8F0] bg-white p-3 shadow-sm">
        <DemandHeatmap
          center={SEMARANG_CENTER}
          points={points}
          vendorPosition={{ lat: vendorLat, lng: vendorLng }}
          routeStops={recommendation?.stops ?? []}
          routeGeometry={recommendation?.geometry ?? []}
          routingSource={recommendation?.routing_source ?? "fallback"}
        />
      </div>

      {/* Predictive Route Recommendation Card */}
      <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#0F172A]">
              <Route className="h-4 w-4 text-[#EA580C]" />
              Rekomendasi Rute Terbaik
            </h3>
            {recommendation && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#475569]">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-0.5 text-[#0F172A]">
                  <Clock className="h-3 w-3 text-[#EA580C]" />
                  {recommendation.time_slot_label}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Navigation className="h-3 w-3 text-[#EA580C]" />
                  {formatDistance(recommendation.total_distance_meters)} • ~
                  {recommendation.total_est_minutes} mnt dorong
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  {recommendation.routing_source === "osrm"
                    ? "Jalan OSM"
                    : "Estimasi Jarak"}
                </span>
              </div>
            )}
          </div>

          {recommendation && recommendation.stops.length > 0 && (
            <button
              type="button"
              onClick={handleSpeakRoute}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#EA580C] px-3.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#C2410C]"
            >
              <Volume2 className="h-4 w-4" />
              Bacakan Rute
            </button>
          )}
        </div>

        <p className="mt-2 text-xs text-[#475569]">
          Dihitung dari 5 faktor: <strong>Lagi Pengen</strong> (time-decay),{" "}
          <strong>Radar pembeli</strong>, <strong>riwayat jam sama</strong>,{" "}
          <strong>profil keramaian kawasan</strong>, dikurangi{" "}
          <strong>kepadatan kompetitor 500 m</strong>.
        </p>

        {loading && !recommendation ? (
          <div className="mt-4 flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-[#EA580C]" />
          </div>
        ) : !recommendation || recommendation.stops.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-[#E2E8F0] px-4 py-4 text-center text-sm text-[#475569]">
            Belum ada rekomendasi rute tersedia.
          </p>
        ) : (
          <ol className="mt-4 space-y-2.5">
            {recommendation.stops.map((stop) => (
              <li
                key={stop.id}
                className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EA580C] text-sm font-black text-white">
                      {stop.order}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-sm font-extrabold text-[#0F172A]">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#EA580C]" />
                        <span className="truncate">{stop.label}</span>
                      </p>
                      <p className="text-xs font-medium text-[#475569]">
                        +{formatDistance(stop.distance_from_prev_meters)} (~
                        {stop.est_minutes_from_prev} mnt dari titik sebelumnya)
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-black text-[#EA580C]">
                    Skor {stop.score}/100
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5 pl-11">
                  {stop.reasons.map((reason) => (
                    <span
                      key={reason}
                      className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#475569]"
                    >
                      {reason}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Live Demand Hotspots Summary */}
      <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#475569]">
          <Flame className="h-4 w-4 text-[#EA580C]" />
          Top 3 Sinyal “Lagi Pengen” Aktif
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
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-xs font-black text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#0F172A]">
                      {spot.label}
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
