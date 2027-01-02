import { describe, expect, it } from "vitest";
import {
  computeRouteRecommendation,
  type TrafficZone,
} from "@/lib/route-scoring";

describe("route-scoring", () => {
  const fixedNow = new Date("2027-01-02T05:00:00Z"); // 12:00 WIB (siang)

  it("ranks zones higher when fresh demand and active radars cluster nearby", () => {
    const rec = computeRouteRecommendation({
      originLat: -6.9826,
      originLng: 110.4092,
      vendorCategory: "bakso",
      scope: "mine",
      now: fixedNow,
      demandRows: [
        {
          category: "bakso",
          lat: -6.9896,
          lng: 110.4227,
          created_at: new Date(fixedNow.getTime() - 2 * 60_000).toISOString(),
        },
        {
          category: "bakso",
          lat: -6.9897,
          lng: 110.4226,
          created_at: new Date(fixedNow.getTime() - 5 * 60_000).toISOString(),
        },
      ],
      radarRows: [
        { category: "bakso", target_lat: -6.9896, target_lng: 110.4227 },
      ],
      historicalPings: [],
      competitors: [],
    });

    expect(rec.time_slot).toBe("siang");
    expect(rec.stops).toHaveLength(3);
    const simpang = rec.stops.find((s) => s.id === "simpang_lima");
    expect(simpang).toBeDefined();
    expect(simpang!.signals.live_demand).toBe(2);
    expect(simpang!.signals.radar_count).toBe(1);
    expect(rec.voice_summary).toContain("Rute terbaik jam siang");
  });

  it("applies competitor penalty inside 500m radius", () => {
    const base = computeRouteRecommendation({
      originLat: -6.9852,
      originLng: 110.4135,
      vendorCategory: "bakso",
      scope: "mine",
      now: fixedNow,
      demandRows: [],
      radarRows: [],
      historicalPings: [],
      competitors: [],
    });
    const crowded = computeRouteRecommendation({
      originLat: -6.9852,
      originLng: 110.4135,
      vendorCategory: "bakso",
      scope: "mine",
      now: fixedNow,
      demandRows: [],
      radarRows: [],
      historicalPings: [],
      competitors: [
        { id: "c1", category: "bakso", current_lat: -6.9852, current_lng: 110.4135 },
        { id: "c2", category: "bakso", current_lat: -6.9853, current_lng: 110.4136 },
      ],
    });

    const basePandanaran = base.stops.find((s) => s.id === "pandanaran")!;
    const crowdedPandanaran = crowded.stops.find((s) => s.id === "pandanaran");
    expect(basePandanaran).toBeDefined();
    if (crowdedPandanaran) {
      expect(crowdedPandanaran.score).toBeLessThan(basePandanaran.score);
      expect(crowdedPandanaran.signals.competitor_count).toBe(2);
    } else {
      // Dropped out of top 3 due to competitor penalty
      expect(crowded.stops.some((s) => s.id === "pandanaran")).toBe(false);
    }
  });

  it("supports custom multi-city traffic zones from database", () => {
    const bandungZones: TrafficZone[] = [
      {
        id: "dago",
        label: "Dago Atas",
        lat: -6.885,
        lng: 107.613,
        priors: { pagi: 60, siang: 80, sore: 95, malam: 90 },
        contextNote: "Area wisata & kampus",
      },
      {
        id: "braga",
        label: "Jl. Braga",
        lat: -6.9175,
        lng: 107.6095,
        priors: { pagi: 55, siang: 78, sore: 92, malam: 96 },
        contextNote: "Koridor kuliner malam",
      },
      {
        id: "alun_bdg",
        label: "Alun-Alun Bandung",
        lat: -6.9218,
        lng: 107.607,
        priors: { pagi: 50, siang: 70, sore: 88, malam: 84 },
        contextNote: "Pusat kota",
      },
    ];

    const rec = computeRouteRecommendation({
      originLat: -6.91,
      originLng: 107.61,
      vendorCategory: "siomay",
      scope: "mine",
      now: fixedNow,
      demandRows: [],
      radarRows: [],
      historicalPings: [],
      competitors: [],
      trafficZones: bandungZones,
    });

    expect(rec.stops.map((s) => s.id)).toEqual(
      expect.arrayContaining(["dago", "braga", "alun_bdg"])
    );
  });
});
