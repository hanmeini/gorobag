import { getAreaLabel, getDistanceMeters } from "@/lib/geo";
import type {
  RouteRecommendation,
  RouteStop,
  TimeSlotId,
  VendorCategory,
} from "@/types/database";

export interface TrafficZone {
  id: string;
  label: string;
  lat: number;
  lng: number;
  /** Baseline crowd/traffic intensity (0-100) by WIB time slot */
  priors: Record<TimeSlotId, number>;
  contextNote: string;
}

export const SEMARANG_TRAFFIC_ZONES: readonly TrafficZone[] = [
  {
    id: "udinus",
    label: "UDINUS / Imam Bonjol",
    lat: -6.9826,
    lng: 110.4092,
    priors: { pagi: 62, siang: 88, sore: 80, malam: 55 },
    contextNote: "Ramai mahasiswa & jam kuliah",
  },
  {
    id: "tugu_muda",
    label: "Tugu Muda",
    lat: -6.984,
    lng: 110.4105,
    priors: { pagi: 55, siang: 68, sore: 82, malam: 76 },
    contextNote: "Simpul wisata & lintas kota",
  },
  {
    id: "pandanaran",
    label: "Jl. Pandanaran",
    lat: -6.9852,
    lng: 110.4135,
    priors: { pagi: 58, siang: 90, sore: 85, malam: 72 },
    contextNote: "Koridor perkantoran & oleh-oleh",
  },
  {
    id: "pemuda",
    label: "Jl. Pemuda",
    lat: -6.9794,
    lng: 110.4153,
    priors: { pagi: 60, siang: 86, sore: 74, malam: 58 },
    contextNote: "Area bisnis & perkantoran",
  },
  {
    id: "simpang_lima",
    label: "Simpang Lima",
    lat: -6.9896,
    lng: 110.4227,
    priors: { pagi: 50, siang: 74, sore: 94, malam: 96 },
    contextNote: "Pusat keramaian sore–malam",
  },
  {
    id: "pleburan",
    label: "Pleburan",
    lat: -6.9942,
    lng: 110.4205,
    priors: { pagi: 54, siang: 82, sore: 90, malam: 84 },
    contextNote: "Kawasan kos & kuliner malam",
  },
  {
    id: "tembalang",
    label: "Sekaran / Tembalang",
    lat: -7.0505,
    lng: 110.439,
    priors: { pagi: 60, siang: 84, sore: 88, malam: 78 },
    contextNote: "Kawasan kampus selatan",
  },
] as const;

export function getWibTimeSlot(date: Date = new Date()): {
  id: TimeSlotId;
  label: string;
} {
  // Convert to WIB (UTC+7)
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60_000;
  const wibHour = new Date(utcMs + 7 * 60 * 60_000).getHours();

  if (wibHour >= 6 && wibHour <= 10) {
    return { id: "pagi", label: "Pagi (06–10 WIB)" };
  }
  if (wibHour >= 11 && wibHour <= 14) {
    return { id: "siang", label: "Siang (11–14 WIB)" };
  }
  if (wibHour >= 15 && wibHour <= 18) {
    return { id: "sore", label: "Sore (15–18 WIB)" };
  }
  return { id: "malam", label: "Malam (19–05 WIB)" };
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Walking / pushcart average speed: ~4.5 km/h = 75 m/min */
export function estimateCartMinutes(distanceMeters: number): number {
  return Math.max(1, Math.round(distanceMeters / 75));
}

export interface DemandSignalRow {
  category: VendorCategory;
  lat: number;
  lng: number;
  created_at: string;
}

export interface RadarSignalRow {
  category: VendorCategory;
  target_lat: number;
  target_lng: number;
}

export interface HistoricalPingRow {
  buyer_lat: number;
  buyer_lng: number;
  created_at: string;
  vendor_id: string;
}

export interface CompetitorVendorRow {
  id: string;
  category: VendorCategory;
  current_lat: number;
  current_lng: number;
}

interface CandidateZoneScore {
  id: string;
  label: string;
  lat: number;
  lng: number;
  score: number;
  signals: {
    live_demand: number;
    radar_count: number;
    historical_orders: number;
    competitor_count: number;
    traffic_prior: number;
  };
  reasons: string[];
}

const ZONE_MATCH_RADIUS_METERS = 550;
const COMPETITOR_RADIUS_METERS = 500;
const DECAY_HALF_SCALE_MINUTES = 45;

/**
 * Pure TypeScript Spatial-Temporal Multi-Criteria Scoring (WLC)
 * + Greedy Nearest-Neighbor route ordering for street food pushcarts.
 */
export function computeRouteRecommendation(input: {
  originLat: number;
  originLng: number;
  vendorCategory: VendorCategory;
  scope: "mine" | "all";
  demandRows: DemandSignalRow[];
  radarRows: RadarSignalRow[];
  historicalPings: HistoricalPingRow[];
  competitors: CompetitorVendorRow[];
  trafficZones?: readonly TrafficZone[];
  now?: Date;
}): RouteRecommendation {
  const now = input.now ?? new Date();
  const timeSlot = getWibTimeSlot(now);
  const nowMs = now.getTime();
  const zones =
    input.trafficZones && input.trafficZones.length > 0
      ? input.trafficZones
      : SEMARANG_TRAFFIC_ZONES;

  const filteredDemand =
    input.scope === "mine"
      ? input.demandRows.filter((d) => d.category === input.vendorCategory)
      : input.demandRows;

  const filteredRadar =
    input.scope === "mine"
      ? input.radarRows.filter((r) => r.category === input.vendorCategory)
      : input.radarRows;

  const filteredCompetitors =
    input.scope === "mine"
      ? input.competitors.filter((c) => c.category === input.vendorCategory)
      : input.competitors;

  // Score every traffic zone using Weighted Linear Combination (WLC)
  const candidates: CandidateZoneScore[] = zones.map(
    (zone) => {
      let liveDemandCount = 0;
      let decayedDemandSum = 0;

      for (const row of filteredDemand) {
        const dist = getDistanceMeters(
          zone.lat,
          zone.lng,
          Number(row.lat),
          Number(row.lng)
        );
        if (dist <= ZONE_MATCH_RADIUS_METERS) {
          liveDemandCount += 1;
          const ageMinutes = Math.max(
            0,
            (nowMs - new Date(row.created_at).getTime()) / 60_000
          );
          // Exponential time decay: fresher signals weigh higher
          decayedDemandSum += Math.exp(-ageMinutes / DECAY_HALF_SCALE_MINUTES);
        }
      }

      let radarCount = 0;
      for (const row of filteredRadar) {
        const dist = getDistanceMeters(
          zone.lat,
          zone.lng,
          Number(row.target_lat),
          Number(row.target_lng)
        );
        if (dist <= ZONE_MATCH_RADIUS_METERS) {
          radarCount += 1;
        }
      }

      let historicalOrders = 0;
      let weightedHistorical = 0;
      for (const row of input.historicalPings) {
        const dist = getDistanceMeters(
          zone.lat,
          zone.lng,
          Number(row.buyer_lat),
          Number(row.buyer_lng)
        );
        if (dist <= ZONE_MATCH_RADIUS_METERS) {
          historicalOrders += 1;
          const pingSlot = getWibTimeSlot(new Date(row.created_at));
          // 1.5x boost when historical transaction occurred in same WIB slot
          weightedHistorical += pingSlot.id === timeSlot.id ? 1.5 : 0.7;
        }
      }

      let competitorCount = 0;
      for (const comp of filteredCompetitors) {
        const dist = getDistanceMeters(
          zone.lat,
          zone.lng,
          Number(comp.current_lat),
          Number(comp.current_lng)
        );
        if (dist <= COMPETITOR_RADIUS_METERS) {
          competitorCount += 1;
        }
      }

      const trafficPrior = zone.priors[timeSlot.id];

      // Normalize components to 0..100 before weighting
      const normDemand = Math.min(100, decayedDemandSum * 42);
      const normRadar = Math.min(100, radarCount * 45);
      const normHistory = Math.min(100, weightedHistorical * 28);
      const normTraffic = trafficPrior;
      const competitorPenalty = Math.min(35, competitorCount * 14);

      const rawScore =
        0.34 * normDemand +
        0.2 * normRadar +
        0.18 * normHistory +
        0.28 * normTraffic -
        competitorPenalty;

      const score = Math.max(8, Math.min(99, Math.round(rawScore)));

      const reasons: string[] = [];
      if (liveDemandCount > 0) {
        reasons.push(`${liveDemandCount} sinyal Lagi Pengen`);
      }
      if (radarCount > 0) {
        reasons.push(`${radarCount} radar aktif`);
      }
      if (historicalOrders > 0) {
        reasons.push(`${historicalOrders} transaksi historis`);
      }
      if (competitorCount === 0) {
        reasons.push("0 kompetitor 500m");
      } else {
        reasons.push(`${competitorCount} kompetitor 500m`);
      }
      if (reasons.length < 3) {
        reasons.push(zone.contextNote);
      }

      return {
        id: zone.id,
        label: zone.label,
        lat: round3(zone.lat),
        lng: round3(zone.lng),
        score,
        signals: {
          live_demand: liveDemandCount,
          radar_count: radarCount,
          historical_orders: historicalOrders,
          competitor_count: competitorCount,
          traffic_prior: trafficPrior,
        },
        reasons: reasons.slice(0, 4),
      };
    }
  );

  // Prefer zones within 6 km of vendor origin so route stays pushcart-feasible
  const nearbyPool = candidates.filter(
    (z) => getDistanceMeters(input.originLat, input.originLng, z.lat, z.lng) <= 6000
  );
  const pool = nearbyPool.length >= 3 ? nearbyPool : candidates;

  // Pick top 3 highest-scoring zones
  const top3 = [...pool].sort((a, b) => b.score - a.score).slice(0, 3);

  // Order the top 3 using greedy nearest-neighbor balanced by score/distance ratio
  const remaining = [...top3];
  const orderedStops: RouteStop[] = [];
  let cursorLat = input.originLat;
  let cursorLng = input.originLng;
  let totalDistance = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestUtility = -Infinity;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const dist = getDistanceMeters(
        cursorLat,
        cursorLng,
        candidate.lat,
        candidate.lng
      );
      // Higher score & closer distance yield higher utility
      const utility = candidate.score / Math.pow(Math.max(dist, 200), 0.35);
      if (utility > bestUtility) {
        bestUtility = utility;
        bestIdx = i;
      }
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    const legMeters = getDistanceMeters(
      cursorLat,
      cursorLng,
      chosen.lat,
      chosen.lng
    );
    const legMinutes = estimateCartMinutes(legMeters);
    totalDistance += legMeters;

    orderedStops.push({
      order: orderedStops.length + 1,
      id: chosen.id,
      label: chosen.label,
      lat: chosen.lat,
      lng: chosen.lng,
      score: chosen.score,
      distance_from_prev_meters: legMeters,
      est_minutes_from_prev: legMinutes,
      signals: chosen.signals,
      reasons: chosen.reasons,
    });

    cursorLat = chosen.lat;
    cursorLng = chosen.lng;
  }

  const totalEstMinutes = estimateCartMinutes(totalDistance);
  const origin = {
    lat: round3(input.originLat),
    lng: round3(input.originLng),
    label: getAreaLabel(input.originLat, input.originLng),
  };

  const fallbackGeometry: [number, number][] = [
    [origin.lat, origin.lng],
    ...orderedStops.map((s): [number, number] => [s.lat, s.lng]),
  ];

  const firstStop = orderedStops[0];
  const stopListText = orderedStops.map((s) => s.label).join(", lalu ");
  const voiceSummary = firstStop
    ? `Rute terbaik jam ${timeSlot.id} sekarang: ${stopListText}. Titik pertama ${firstStop.label} punya skor peluang ${firstStop.score} dari 100 dengan ${firstStop.signals.live_demand} permintaan aktif dan ${firstStop.signals.competitor_count} pesaing dalam 500 meter.`
    : "Belum ada rekomendasi rute tersedia saat ini.";

  return {
    time_slot: timeSlot.id,
    time_slot_label: timeSlot.label,
    origin,
    stops: orderedStops,
    total_distance_meters: totalDistance,
    total_est_minutes: totalEstMinutes,
    geometry: fallbackGeometry,
    routing_source: "fallback",
    voice_summary: voiceSummary,
  };
}
