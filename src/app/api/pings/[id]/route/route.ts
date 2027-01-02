import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { estimateEtaMinutes, getDistanceMeters } from "@/lib/geo";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

/**
 * GET /api/pings/[id]/route
 * Returns live OSRM foot route geometry + distance + ETA between
 * the vendor's current GPS position and the buyer's ping coordinates.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "ID ping tidak valid" }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Belum login" }, { status: 401 });
    }

    const { data: ping } = await supabase
      .from("pings")
      .select(
        "id, buyer_id, buyer_lat, buyer_lng, status, vendor:vendors(id, owner_id, current_lat, current_lng)"
      )
      .eq("id", id)
      .maybeSingle();

    if (!ping) {
      return NextResponse.json(
        { error: "Panggilan tidak ditemukan" },
        { status: 404 }
      );
    }

    const vendor = ping.vendor as unknown as {
      id: string;
      owner_id: string | null;
      current_lat: number;
      current_lng: number;
    } | null;

    if (
      !vendor ||
      (ping.buyer_id !== user.id && vendor.owner_id !== user.id)
    ) {
      return NextResponse.json(
        { error: "Tidak memiliki akses ke rute panggilan ini" },
        { status: 403 }
      );
    }

    const fromLat = Number(vendor.current_lat);
    const fromLng = Number(vendor.current_lng);
    const toLat = Number(ping.buyer_lat);
    const toLng = Number(ping.buyer_lng);

    let distanceMeters = getDistanceMeters(fromLat, fromLng, toLat, toLng);
    let etaMinutes = estimateEtaMinutes(distanceMeters);
    let geometry: [number, number][] = [
      [fromLat, fromLng],
      [toLat, toLng],
    ];
    let source: "osrm" | "fallback" = "fallback";

    try {
      const coordString = `${fromLng},${fromLat};${toLng},${toLat}`;
      const osrmUrl = `https://router.project-osrm.org/route/v1/foot/${coordString}?overview=full&geometries=geojson`;
      const osrmRes = await fetch(osrmUrl, {
        signal: AbortSignal.timeout(3000),
        headers: { "User-Agent": "Geroobag-Semarang-App/1.0" },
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
          geometry = coords.map(([lng, lat]): [number, number] => [lat, lng]);
          if (typeof route?.distance === "number" && route.distance > 0) {
            distanceMeters = Math.round(route.distance);
            etaMinutes = estimateEtaMinutes(distanceMeters);
          }
          source = "osrm";
        }
      }
    } catch {
      // Fallback to straight-line Haversine geometry
    }

    return NextResponse.json({
      distance_meters: distanceMeters,
      eta_minutes: etaMinutes,
      geometry,
      source,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghitung rute langsung" },
      { status: 500 }
    );
  }
}
