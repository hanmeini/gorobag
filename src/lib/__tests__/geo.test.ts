import { describe, expect, it } from "vitest";
import {
  DEMO_BUYER_LOCATION,
  DEMO_VENDOR_WAYPOINTS,
  estimateEtaMinutes,
  formatDistance,
  formatRupiah,
  getAreaLabel,
  getDistanceMeters,
} from "@/lib/geo";

describe("geo helpers", () => {
  it("computes accurate Haversine distances for Semarang waypoints", () => {
    const startToBuyer = getDistanceMeters(
      DEMO_VENDOR_WAYPOINTS[0].lat,
      DEMO_VENDOR_WAYPOINTS[0].lng,
      DEMO_BUYER_LOCATION.lat,
      DEMO_BUYER_LOCATION.lng
    );
    expect(startToBuyer).toBeGreaterThan(500);
    expect(startToBuyer).toBeLessThan(620);

    const tuguToBuyer = getDistanceMeters(
      DEMO_VENDOR_WAYPOINTS[1].lat,
      DEMO_VENDOR_WAYPOINTS[1].lng,
      DEMO_BUYER_LOCATION.lat,
      DEMO_BUYER_LOCATION.lng
    );
    expect(tuguToBuyer).toBeLessThan(400);
  });

  it("returns 0 for identical coordinates", () => {
    expect(getDistanceMeters(-6.985, 110.415, -6.985, 110.415)).toBe(0);
  });

  it("formats distance, ETA, and Rupiah cleanly", () => {
    expect(formatDistance(350)).toBe("350 m");
    expect(formatDistance(1460)).toBe("1.5 km");
    expect(estimateEtaMinutes(10)).toBe(1);
    expect(estimateEtaMinutes(400)).toBe(6);
    expect(formatRupiah(15000)).toMatch(/15\.000/);
  });

  it("labels nearby Semarang landmarks and falls back outside 2.5km", () => {
    expect(getAreaLabel(-6.9852, 110.4135)).toBe("Jl. Pandanaran");
    expect(getAreaLabel(-7.2, 110.8)).toBe("Area Semarang");
  });
});
