import { NextResponse } from "next/server";
import { getAreaLabel } from "@/lib/geo";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { VendorAnalytics } from "@/types/database";

function roundGrid200m(value: number): number {
  return Math.round(value * 500) / 500;
}

export async function GET() {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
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
      .select("id")
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!vendor) {
      return NextResponse.json(
        { error: "Akses khusus pedagang" },
        { status: 403 }
      );
    }

    // Start of today in WIB (UTC+7), independent of server timezone.
    const nowMs = Date.now();
    const wibNow = new Date(nowMs + 7 * 60 * 60 * 1000);
    const startOfToday = new Date(
      Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), wibNow.getUTCDate()) -
        7 * 60 * 60 * 1000
    );

    const [{ data: completedPings }, { data: reviews }] = await Promise.all([
      supabase
        .from("pings")
        .select("buyer_lat, buyer_lng, estimated_total, created_at")
        .eq("vendor_id", vendor.id)
        .eq("status", "completed"),
      supabase
        .from("reviews")
        .select("rating")
        .eq("vendor_id", vendor.id),
    ]);

    const allCompleted = (completedPings ?? []) as {
      buyer_lat: number;
      buyer_lng: number;
      estimated_total: number;
      created_at: string;
    }[];

    const todayOrders = allCompleted.filter(
      (p) => new Date(p.created_at) >= startOfToday
    );

    const completed_today = todayOrders.length;
    const revenue_today = todayOrders.reduce(
      (sum, p) => sum + Number(p.estimated_total ?? 0),
      0
    );

    const reviewList = (reviews ?? []) as { rating: number }[];
    const review_count = reviewList.length;
    const avg_rating =
      review_count > 0
        ? Math.round(
            (reviewList.reduce((s, r) => s + Number(r.rating), 0) /
              review_count) *
              10
          ) / 10
        : null;

    // Group completed orders by ~200m coordinate grid
    const gridMap = new Map<
      string,
      { lat: number; lng: number; label: string; orders: number; revenue: number }
    >();

    for (const order of allCompleted) {
      const gLat = roundGrid200m(Number(order.buyer_lat));
      const gLng = roundGrid200m(Number(order.buyer_lng));
      const key = `${gLat}:${gLng}`;
      const existing = gridMap.get(key);
      if (existing) {
        existing.orders += 1;
        existing.revenue += Number(order.estimated_total ?? 0);
      } else {
        gridMap.set(key, {
          lat: gLat,
          lng: gLng,
          label: getAreaLabel(gLat, gLng),
          orders: 1,
          revenue: Number(order.estimated_total ?? 0),
        });
      }
    }

    const top_areas = Array.from(gridMap.values())
      .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue)
      .slice(0, 3);

    const analytics: VendorAnalytics = {
      completed_today,
      revenue_today,
      avg_rating,
      review_count,
      top_areas,
    };

    return NextResponse.json({ analytics });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat analitik pedagang" },
      { status: 500 }
    );
  }
}
