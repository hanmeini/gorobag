import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDistanceMeters } from "@/lib/geo";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type {
  NearbyVendor,
  Vendor,
  VendorCategory,
  VendorMenu,
} from "@/types/database";

const nearbyQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
  category: z
    .enum(["bakso", "siomay", "mie_ayam", "tahu_bulat", "minuman", "lainnya"])
    .optional(),
  max_km: z.coerce.number().finite().min(0.2).max(50).default(5),
});

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawCategory = searchParams.get("category");

  const parsed = nearbyQuerySchema.safeParse({
    lat: searchParams.get("lat"),
    lng: searchParams.get("lng"),
    category:
      rawCategory && rawCategory !== "all" ? rawCategory : undefined,
    max_km: searchParams.get("max_km") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Parameter pencarian tidak valid",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { vendors: [], warning: "Supabase belum dikonfigurasi." },
      { status: 200 }
    );
  }

  const { lat, lng, category, max_km } = parsed.data;
  const maxMeters = max_km * 1000;

  try {
    const supabase = await createClient();

    let vendorQuery = supabase
      .from("vendors")
      .select("*")
      .eq("is_online", true)
      .neq("stock_status", "sold_out");

    if (category) {
      vendorQuery = vendorQuery.eq("category", category as VendorCategory);
    }

    const { data: vendorRows, error: vendorErr } = await vendorQuery;

    if (vendorErr) {
      return NextResponse.json(
        { error: "Gagal mengambil data gerobak" },
        { status: 500 }
      );
    }

    const vendors = (vendorRows ?? []) as Vendor[];
    if (vendors.length === 0) {
      return NextResponse.json({ vendors: [] });
    }

    const vendorIds = vendors.map((v) => v.id);

    const [{ data: menuRows }, { data: reviewRows }] = await Promise.all([
      supabase
        .from("vendor_menus")
        .select("*")
        .in("vendor_id", vendorIds)
        .order("created_at", { ascending: true }),
      supabase
        .from("reviews")
        .select("vendor_id, rating, quick_tags")
        .in("vendor_id", vendorIds),
    ]);

    const menusByVendor = new Map<string, VendorMenu[]>();
    for (const row of (menuRows ?? []) as VendorMenu[]) {
      const list = menusByVendor.get(row.vendor_id) ?? [];
      list.push(row);
      menusByVendor.set(row.vendor_id, list);
    }

    const reviewsByVendor = new Map<
      string,
      { total: number; count: number; tags: Map<string, number> }
    >();
    for (const row of (reviewRows ?? []) as {
      vendor_id: string;
      rating: number;
      quick_tags: string[] | null;
    }[]) {
      const acc = reviewsByVendor.get(row.vendor_id) ?? {
        total: 0,
        count: 0,
        tags: new Map<string, number>(),
      };
      acc.total += Number(row.rating);
      acc.count += 1;
      for (const tag of row.quick_tags ?? []) {
        acc.tags.set(tag, (acc.tags.get(tag) ?? 0) + 1);
      }
      reviewsByVendor.set(row.vendor_id, acc);
    }

    const nearby: NearbyVendor[] = vendors
      .map((vendor) => {
        const distance_meters = getDistanceMeters(
          lat,
          lng,
          vendor.current_lat,
          vendor.current_lng
        );
        const rev = reviewsByVendor.get(vendor.id);
        const top_tags = rev
          ? Array.from(rev.tags.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 3)
              .map(([tag]) => tag)
          : [];

        return {
          ...vendor,
          distance_meters,
          menus: menusByVendor.get(vendor.id) ?? [],
          avg_rating:
            rev && rev.count > 0
              ? Math.round((rev.total / rev.count) * 10) / 10
              : null,
          review_count: rev?.count ?? 0,
          top_tags,
        };
      })
      .filter((v) => v.distance_meters <= maxMeters)
      .sort((a, b) => a.distance_meters - b.distance_meters);

    return NextResponse.json({ vendors: nearby });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memuat gerobak terdekat" },
      { status: 500 }
    );
  }
}
