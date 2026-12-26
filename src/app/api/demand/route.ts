import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAreaLabel } from "@/lib/geo";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type {
  DemandHotspot,
  DemandPoint,
  VendorCategory,
} from "@/types/database";

const createDemandSchema = z.object({
  category: z.enum([
    "bakso",
    "siomay",
    "mie_ayam",
    "tahu_bulat",
    "minuman",
    "lainnya",
  ]),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export async function GET(request: NextRequest) {
  if (!isSupabaseServerConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ points: [], hotspots: [] });
  }

  const { searchParams } = new URL(request.url);
  const rawCategory = searchParams.get("category");

  const validCategory =
    rawCategory &&
    rawCategory !== "all" &&
    z
      .enum([
        "bakso",
        "siomay",
        "mie_ayam",
        "tahu_bulat",
        "minuman",
        "lainnya",
      ])
      .safeParse(rawCategory).success
      ? (rawCategory as VendorCategory)
      : null;

  try {
    const admin = createAdminClient();

    // Privacy: strictly select ONLY category, lat, lng — NEVER buyer_id
    let query = admin
      .from("demand_requests")
      .select("category, lat, lng")
      .gt("expires_at", new Date().toISOString());

    if (validCategory) {
      query = query.eq("category", validCategory);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        { error: "Gagal mengambil data permintaan area" },
        { status: 500 }
      );
    }

    const bucketMap = new Map<string, DemandPoint>();

    for (const row of (data ?? []) as {
      category: VendorCategory;
      lat: number;
      lng: number;
    }[]) {
      // Mandatory privacy anonymization: round lat/lng to 3 decimal places (~110m precision)
      const rLat = round3(Number(row.lat));
      const rLng = round3(Number(row.lng));
      const key = `${rLat}:${rLng}:${row.category}`;

      const existing = bucketMap.get(key);
      if (existing) {
        existing.weight += 1;
      } else {
        bucketMap.set(key, {
          lat: rLat,
          lng: rLng,
          category: row.category,
          weight: 1,
        });
      }
    }

    const points = Array.from(bucketMap.values());

    // Aggregate top 3 hotspots by rounded coordinate grid
    const areaMap = new Map<string, DemandHotspot>();
    for (const pt of points) {
      const label = getAreaLabel(pt.lat, pt.lng);
      const existing = areaMap.get(label);
      if (existing) {
        existing.count += pt.weight;
      } else {
        areaMap.set(label, {
          lat: pt.lat,
          lng: pt.lng,
          label,
          category: pt.category,
          count: pt.weight,
        });
      }
    }

    const hotspots = Array.from(areaMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    return NextResponse.json({ points, hotspots });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memuat heatmap" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body JSON tidak valid" },
      { status: 400 }
    );
  }

  const parsed = createDemandSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data permintaan tidak valid", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Silakan masuk terlebih dahulu untuk mengirim Lagi Pengen." },
        { status: 401 }
      );
    }

    // Rate limit: max 1 request per category per 1 hour per buyer_id
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from("demand_requests")
      .select("*", { count: "exact", head: true })
      .eq("buyer_id", user.id)
      .eq("category", parsed.data.category)
      .gte("created_at", oneHourAgo);

    if ((count ?? 0) >= 1) {
      return NextResponse.json(
        {
          error:
            "Anda sudah mengirim permintaan untuk kategori ini dalam 1 jam terakhir.",
        },
        { status: 429 }
      );
    }

    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const { error: insertErr } = await supabase.from("demand_requests").insert({
      buyer_id: user.id,
      category: parsed.data.category,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      expires_at: expiresAt,
    });

    if (insertErr) {
      return NextResponse.json(
        { error: "Gagal mengirim sinyal permintaan." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, expires_at: expiresAt }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
