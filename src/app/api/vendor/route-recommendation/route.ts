import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  computeRouteRecommendation,
  estimateCartMinutes,
  type CompetitorVendorRow,
  type DemandSignalRow,
  type HistoricalPingRow,
  type RadarSignalRow,
  type TrafficZone,
} from "@/lib/route-scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { VendorCategory } from "@/types/database";

const scopeSchema = z.enum(["mine", "all"]).default("mine");

export async function GET(request: NextRequest) {
  if (!isSupabaseServerConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsedScope = scopeSchema.safeParse(
    searchParams.get("scope") ?? "mine"
  );
  if (!parsedScope.success) {
    return NextResponse.json(
      { error: "Parameter scope tidak valid" },
      { status: 400 }
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Belum login" }, { status: 401 });
    }

    const { data: vendor } = await supabase
      .from("vendors")
      .select("id, category, current_lat, current_lng")
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!vendor) {
      return NextResponse.json(
        { error: "Akses khusus pedagang" },
        { status: 403 }
      );
    }

    const admin = createAdminClient();
    const thirtyDaysAgo = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000
    ).toISOString();

    // Strictly select anonymized aggregate signals (NEVER buyer_id)
    const cityFilter = searchParams.get("city")?.trim().toLowerCase() || "";
    let zonesQuery = admin
      .from("traffic_zones")
      .select(
        "id, label, lat, lng, prior_pagi, prior_siang, prior_sore, prior_malam, context_note"
      )
      .eq("is_active", true);
    if (cityFilter) {
      zonesQuery = zonesQuery.eq("city", cityFilter);
    }

    const [demandRes, radarRes, historyRes, compRes, zonesRes] =
      await Promise.all([
        admin
          .from("demand_requests")
          .select("category, lat, lng, created_at")
          .gt("expires_at", new Date().toISOString()),
        admin
          .from("geofence_alerts")
          .select("category, target_lat, target_lng")
          .eq("is_active", true),
        admin
          .from("pings")
          .select("buyer_lat, buyer_lng, created_at, vendor_id")
          .eq("status", "completed")
          .gte("created_at", thirtyDaysAgo)
          .limit(500),
        admin
          .from("vendors")
          .select("id, category, current_lat, current_lng")
          .eq("is_online", true)
          .neq("stock_status", "sold_out")
          .neq("id", vendor.id),
        zonesQuery,
      ]);

    const dynamicZones: TrafficZone[] | undefined =
      !zonesRes.error && Array.isArray(zonesRes.data) && zonesRes.data.length > 0
        ? zonesRes.data.map((z) => ({
            id: String(z.id),
            label: String(z.label),
            lat: Number(z.lat),
            lng: Number(z.lng),
            priors: {
              pagi: Number(z.prior_pagi),
              siang: Number(z.prior_siang),
              sore: Number(z.prior_sore),
              malam: Number(z.prior_malam),
            },
            contextNote: String(z.context_note ?? ""),
          }))
        : undefined;

    const recommendation = computeRouteRecommendation({
      originLat: Number(vendor.current_lat),
      originLng: Number(vendor.current_lng),
      vendorCategory: vendor.category as VendorCategory,
      scope: parsedScope.data,
      demandRows: (demandRes.data ?? []) as DemandSignalRow[],
      radarRows: (radarRes.data ?? []) as RadarSignalRow[],
      historicalPings: (historyRes.data ?? []) as HistoricalPingRow[],
      competitors: (compRes.data ?? []) as CompetitorVendorRow[],
      trafficZones: dynamicZones,
    });

    // Try OSRM public foot routing for realistic pushcart street geometry
    if (recommendation.stops.length > 0) {
      const coordString = [
        `${recommendation.origin.lng},${recommendation.origin.lat}`,
        ...recommendation.stops.map((s) => `${s.lng},${s.lat}`),
      ].join(";");

      try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/foot/${coordString}?overview=full&geometries=geojson`;
        const osrmRes = await fetch(osrmUrl, {
          signal: AbortSignal.timeout(3500),
          headers: {
            "User-Agent": "Geroobag-Semarang-App/1.0",
          },
        });

        if (osrmRes.ok) {
          const osrmJson = (await osrmRes.json()) as {
            code?: string;
            routes?: {
              distance?: number;
              geometry?: { coordinates?: [number, number][] };
            }[];
          };
          const route = osrmJson.routes?.[0];
          const coords = route?.geometry?.coordinates;
          if (
            osrmJson.code === "Ok" &&
            Array.isArray(coords) &&
            coords.length >= 2
          ) {
            // Convert GeoJSON [lng, lat] -> Leaflet [lat, lng]
            recommendation.geometry = coords.map(
              ([lng, lat]): [number, number] => [lat, lng]
            );
            if (typeof route?.distance === "number" && route.distance > 0) {
              recommendation.total_distance_meters = Math.round(route.distance);
              recommendation.total_est_minutes = estimateCartMinutes(
                recommendation.total_distance_meters
              );
            }
            recommendation.routing_source = "osrm";
          }
        }
      } catch {
        // Gracefully keep Haversine fallback geometry on timeout/network failure
      }
    }

    return NextResponse.json({ recommendation });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghitung rekomendasi rute" },
      { status: 500 }
    );
  }
}
