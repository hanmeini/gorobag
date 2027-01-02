import { randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDistanceMeters } from "@/lib/geo";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import { sendPushToUser } from "@/lib/web-push";
import type { PingItem, VendorMenu } from "@/types/database";

const createPingSchema = z.object({
  vendor_id: z.string().uuid(),
  buyer_lat: z.number().finite().min(-90).max(90),
  buyer_lng: z.number().finite().min(-180).max(180),
  items_json: z
    .array(
      z.object({
        menu_id: z.string().uuid(),
        qty: z.number().int().min(1).max(20),
      })
    )
    .max(20)
    .default([]),
  note_preset: z.string().trim().min(1).max(200).default("Tunggu depan gang"),
  meeting_point: z.string().trim().min(1).max(120).optional(),
  order_note: z.string().trim().max(120).optional(),
});

export async function GET() {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ pings: [] });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Belum login" }, { status: 401 });
    }

    const { data: pings, error } = await supabase
      .from("pings")
      .select(
        "*, vendor:vendors(id, cart_name, category, current_lat, current_lng)"
      )
      .eq("buyer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5);

    if (error) {
      return NextResponse.json(
        { error: "Gagal memuat riwayat panggilan" },
        { status: 500 }
      );
    }

    const pingIds = (pings ?? []).map((p) => p.id as string);
    let reviewedSet = new Set<string>();
    if (pingIds.length > 0) {
      const { data: reviewRows } = await supabase
        .from("reviews")
        .select("ping_id")
        .in("ping_id", pingIds);
      reviewedSet = new Set(
        (reviewRows ?? []).map((r) => r.ping_id as string)
      );
    }

    const enriched = (pings ?? []).map((p) => ({
      ...p,
      has_review: reviewedSet.has(p.id as string),
    }));

    return NextResponse.json({ pings: enriched });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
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

  const parsed = createPingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data panggilan tidak valid", details: parsed.error.flatten() },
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
        { error: "Silakan masuk terlebih dahulu untuk memanggil gerobak." },
        { status: 401 }
      );
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, role, trust_score")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile) {
      return NextResponse.json(
        { error: "Profil pengguna tidak ditemukan." },
        { status: 403 }
      );
    }

    // Anti-prank guard 1: Trust Score check
    if (profile.trust_score < 50) {
      return NextResponse.json(
        {
          error:
            "Skor kepercayaan akun Anda terlalu rendah (< 50) untuk memanggil gerobak.",
        },
        { status: 403 }
      );
    }

    // Anti-prank guard 2: Vendor online & stock availability
    const { data: vendor } = await supabase
      .from("vendors")
      .select(
        "id, owner_id, cart_name, category, is_online, stock_status, current_lat, current_lng"
      )
      .eq("id", parsed.data.vendor_id)
      .maybeSingle();

    if (!vendor) {
      return NextResponse.json(
        { error: "Gerobak tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!vendor.is_online || vendor.stock_status === "sold_out") {
      return NextResponse.json(
        { error: "Gerobak sedang istirahat atau stok sudah habis." },
        { status: 400 }
      );
    }

    // Anti-prank guard 3: Server-side Haversine geofence (<= 1000m)
    const distanceMeters = getDistanceMeters(
      parsed.data.buyer_lat,
      parsed.data.buyer_lng,
      vendor.current_lat,
      vendor.current_lng
    );

    if (distanceMeters > 1000) {
      return NextResponse.json(
        {
          error: `Gerobak terlalu jauh (${distanceMeters} m), maksimal 1 km untuk memanggil.`,
        },
        { status: 400 }
      );
    }

    // Anti-prank guard 4: Max 1 active ping (pending/accepted) per buyer
    const { count: activeCount } = await supabase
      .from("pings")
      .select("*", { count: "exact", head: true })
      .eq("buyer_id", user.id)
      .in("status", ["pending", "accepted"]);

    if ((activeCount ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Anda masih memiliki panggilan aktif. Selesaikan atau batalkan terlebih dahulu.",
        },
        { status: 429 }
      );
    }

    // Anti-prank guard 5: Max 3 pings per hour per buyer
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: hourlyCount } = await supabase
      .from("pings")
      .select("*", { count: "exact", head: true })
      .eq("buyer_id", user.id)
      .gte("created_at", oneHourAgo);

    if ((hourlyCount ?? 0) >= 3) {
      return NextResponse.json(
        {
          error:
            "Batas anti-prank tercapai: maksimal 3 panggilan per jam.",
        },
        { status: 429 }
      );
    }

    // Calculate estimated_total STRICTLY from DB vendor_menus prices (never trust client prices)
    const itemsJson: PingItem[] = [];
    let estimatedTotal = 0;

    if (parsed.data.items_json.length > 0) {
      const requestedMenuIds = parsed.data.items_json.map((i) => i.menu_id);
      const { data: dbMenus } = await supabase
        .from("vendor_menus")
        .select("*")
        .eq("vendor_id", vendor.id)
        .in("id", requestedMenuIds);

      const menuMap = new Map<string, VendorMenu>(
        ((dbMenus ?? []) as VendorMenu[]).map((m) => [m.id, m])
      );

      // Merge duplicate menu lines so repeating a menu_id cannot bypass
      // the per-item qty cap (20) validated by the schema.
      const mergedQty = new Map<string, number>();
      for (const reqItem of parsed.data.items_json) {
        mergedQty.set(
          reqItem.menu_id,
          Math.min(20, (mergedQty.get(reqItem.menu_id) ?? 0) + reqItem.qty)
        );
      }

      for (const [menuId, qty] of mergedQty) {
        const dbMenu = menuMap.get(menuId);
        if (!dbMenu || !dbMenu.is_available) {
          // Never silently drop a requested item: the buyer would be
          // pinging for a different (possibly empty) order than shown.
          return NextResponse.json(
            {
              error:
                "Ada menu yang sudah tidak tersedia. Muat ulang lalu coba lagi.",
            },
            { status: 400 }
          );
        }
        itemsJson.push({
          menu_id: dbMenu.id,
          item_name: dbMenu.item_name,
          price: dbMenu.price,
          qty,
        });
        estimatedTotal += dbMenu.price * qty;
      }
    }

    const checkinCode = String(randomInt(1000, 10000));
    const basePing = {
      buyer_id: user.id,
      vendor_id: vendor.id,
      buyer_lat: parsed.data.buyer_lat,
      buyer_lng: parsed.data.buyer_lng,
      distance_meters: distanceMeters,
      items_json: itemsJson,
      estimated_total: estimatedTotal,
      note_preset: parsed.data.note_preset,
      status: "pending",
    };
    let { data: createdPing, error: insertErr } = await supabase
      .from("pings")
      .insert({
        ...basePing,
        meeting_point: parsed.data.meeting_point ?? null,
        order_note: parsed.data.order_note ?? null,
        checkin_code: checkinCode,
      })
      .select(
        "*, vendor:vendors(id, cart_name, category, current_lat, current_lng)"
      )
      .single();
    // Database lama belum punya kolom meeting_point/order_note/checkin_code
    // (migrasi belum dijalankan): simpan tanpa kolom baru.
    if (
      insertErr &&
      /meeting_point|order_note|checkin_code/.test(insertErr.message ?? "")
    ) {
      ({ data: createdPing, error: insertErr } = await supabase
        .from("pings")
        .insert(basePing)
        .select(
          "*, vendor:vendors(id, cart_name, category, current_lat, current_lng)"
        )
        .single());
      if (createdPing) {
        createdPing = {
          ...createdPing,
          meeting_point: parsed.data.meeting_point ?? null,
          order_note: parsed.data.order_note ?? null,
          checkin_code: null,
        };
      }
    }

    if (insertErr || !createdPing) {
      return NextResponse.json(
        { error: "Gagal mengirim panggilan ke pedagang." },
        { status: 500 }
      );
    }

    // Best-effort background Web Push notification to vendor
    void sendPushToUser(vendor.owner_id, {
      title: `Panggilan baru untuk ${vendor.cart_name}!`,
      body: `Jarak ${distanceMeters} m • ${parsed.data.meeting_point ?? parsed.data.note_preset}`,
      url: "/vendor",
      tag: `ping-${createdPing.id}`,
    });

    return NextResponse.json({ ping: createdPing }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memproses panggilan." },
      { status: 500 }
    );
  }
}
