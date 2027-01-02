import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDistanceMeters } from "@/lib/geo";
import {
  isPatunganTableMissing,
  summarizeGroupOrders,
  targetReached,
} from "@/lib/patungan";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { GroupOrder, PingItem, VendorMenu } from "@/types/database";

const joinSchema = z.object({
  buyer_lat: z.number().finite().min(-90).max(90),
  buyer_lng: z.number().finite().min(-180).max(180),
  items_json: z
    .array(
      z.object({
        menu_id: z.string().uuid(),
        qty: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(20),
});

const actionSchema = z.object({
  action: z.enum(["close", "cancel", "complete"]),
});

async function loadOrder(id: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("group_orders")
    .select("*, vendor:vendors(id, owner_id, cart_name, is_online, stock_status)")
    .eq("id", id)
    .maybeSingle();
  return { admin, order: data as (GroupOrder & {
    vendor: { id: string; owner_id: string | null; cart_name: string; is_online: boolean; stock_status: string } | null;
  }) | null, error };
}

/** POST /api/patungan/[id] -> pembeli bergabung (1 akun 1 slot). */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseServerConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Patungan belum tersedia." }, { status: 503 });
  }
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }
  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Pilih minimal 1 menu untuk ikut patungan." }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: "Silakan masuk dulu untuk ikut patungan, biar tidak ada slot iseng." },
        { status: 401 }
      );
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, role, trust_score")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile || profile.trust_score < 50) {
      return NextResponse.json(
        { error: "Skor kepercayaan akunmu terlalu rendah untuk ikut patungan." },
        { status: 403 }
      );
    }

    const { admin, order, error } = await loadOrder(id);
    if (error && isPatunganTableMissing(error)) {
      return NextResponse.json({ error: "Patungan belum diaktifkan di database." }, { status: 503 });
    }
    if (!order) return NextResponse.json({ error: "Patungan tidak ditemukan." }, { status: 404 });
    if (order.vendor?.owner_id === user.id) {
      return NextResponse.json({ error: "Pedagang tidak bisa ikut patungannya sendiri." }, { status: 400 });
    }
    if (order.status !== "open" && order.status !== "reached") {
      return NextResponse.json({ error: "Patungan ini sudah ditutup." }, { status: 400 });
    }
    if (new Date(order.deadline).getTime() <= Date.now()) {
      return NextResponse.json({ error: "Batas waktu patungan sudah lewat." }, { status: 400 });
    }
    if (!order.vendor?.is_online || order.vendor.stock_status === "sold_out") {
      return NextResponse.json({ error: "Gerobak sedang istirahat atau stok habis." }, { status: 400 });
    }

    // Anti-prank: pembeli harus benar-benar di sekitar titik kumpul.
    const distance = getDistanceMeters(
      parsed.data.buyer_lat,
      parsed.data.buyer_lng,
      order.meeting_lat,
      order.meeting_lng
    );
    if (distance > 1500) {
      return NextResponse.json(
        { error: `Titik kumpul terlalu jauh (${distance} m), maksimal 1,5 km.` },
        { status: 400 }
      );
    }

    // Batas gabung: maksimal 2 patungan aktif per pembeli.
    const { count: activeJoins } = await admin
      .from("group_order_members")
      .select("*, group_orders!inner(status, deadline)", { count: "exact", head: true })
      .eq("buyer_id", user.id)
      .eq("status", "joined")
      .in("group_orders.status", ["open", "reached"])
      .gt("group_orders.deadline", new Date().toISOString())
      .neq("group_order_id", id);
    if ((activeJoins ?? 0) >= 2) {
      return NextResponse.json(
        { error: "Kamu sudah ikut 2 patungan aktif. Selesaikan salah satu dulu ya." },
        { status: 429 }
      );
    }

    // Kuota peserta.
    const { count: memberCount } = await admin
      .from("group_order_members")
      .select("*", { count: "exact", head: true })
      .eq("group_order_id", id)
      .eq("status", "joined");
    const { data: existing } = await admin
      .from("group_order_members")
      .select("id, status")
      .eq("group_order_id", id)
      .eq("buyer_id", user.id)
      .maybeSingle();
    if (!existing && (memberCount ?? 0) >= order.max_participants) {
      return NextResponse.json({ error: "Kuota patungan sudah penuh." }, { status: 409 });
    }

    // Harga selalu dari DB, duplikat menu digabung (cap 20/item).
    const merged = new Map<string, number>();
    for (const item of parsed.data.items_json) {
      merged.set(item.menu_id, Math.min(20, (merged.get(item.menu_id) ?? 0) + item.qty));
    }
    const { data: dbMenus } = await admin
      .from("vendor_menus")
      .select("*")
      .eq("vendor_id", order.vendor_id)
      .in("id", [...merged.keys()]);
    const menuMap = new Map(((dbMenus ?? []) as VendorMenu[]).map((m) => [m.id, m]));
    const items: PingItem[] = [];
    let amount = 0;
    for (const [menuId, qty] of merged) {
      const menu = menuMap.get(menuId);
      if (!menu || !menu.is_available) {
        return NextResponse.json(
          { error: "Ada menu yang sudah tidak tersedia. Muat ulang lalu coba lagi." },
          { status: 400 }
        );
      }
      items.push({ menu_id: menu.id, item_name: menu.item_name, price: menu.price, qty });
      amount += menu.price * qty;
    }
    if (amount <= 0) {
      return NextResponse.json({ error: "Pesanan patungan harus lebih dari Rp0." }, { status: 400 });
    }

    // Upsert slot sendiri: gabung ulang setelah batal memakai slot yang sama.
    const { error: upsertErr } = await admin
      .from("group_order_members")
      .upsert(
        {
          group_order_id: id,
          buyer_id: user.id,
          items_json: items,
          amount,
          status: "joined",
        },
        { onConflict: "group_order_id,buyer_id" }
      );
    if (upsertErr) {
      return NextResponse.json({ error: "Gagal bergabung ke patungan." }, { status: 500 });
    }

    const [summary] = await summarizeGroupOrders([order], {
      myUserId: user.id,
      buyerLat: parsed.data.buyer_lat,
      buyerLng: parsed.data.buyer_lng,
      withMenus: true,
    });
    return NextResponse.json({ patungan: summary }, { status: existing ? 200 : 201 });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}

/** DELETE /api/patungan/[id] -> pembeli keluar dari patungan. */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ error: "Supabase belum dikonfigurasi" }, { status: 503 });
  }
  const { id } = await params;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

    const { order } = await loadOrder(id);
    if (!order) return NextResponse.json({ error: "Patungan tidak ditemukan." }, { status: 404 });
    if (order.status === "completed" || order.status === "cancelled") {
      return NextResponse.json({ error: "Patungan sudah selesai/dibatalkan." }, { status: 400 });
    }
    const isReached = order.status === "reached";
    // Setelah target tercapai & deadline lewat, slot terkunci agar
    // pedagang tidak berangkat untuk peserta yang hilang.
    if (isReached && new Date(order.deadline).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "Target sudah tercapai dan batas waktu lewat, slot tidak bisa dibatalkan. Hubungi pedagang di titik kumpul ya." },
        { status: 400 }
      );
    }
    const { data: cancelledRows, error } = await supabase
      .from("group_order_members")
      .update({ status: "cancelled" })
      .eq("group_order_id", id)
      .eq("buyer_id", user.id)
      .eq("status", "joined")
      .select("id");
    if (error) {
      if (isPatunganTableMissing(error)) {
        return NextResponse.json({ error: "Patungan belum diaktifkan di database." }, { status: 503 });
      }
      return NextResponse.json({ error: "Gagal keluar dari patungan." }, { status: 500 });
    }
    // Komitmen patungan: membatalkan setelah target tercapai mengurangi Trust Score (-10).
    let newTrustScore: number | undefined;
    if (
      isReached &&
      (cancelledRows?.length ?? 0) > 0 &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      const admin = createAdminClient();
      const { data: buyerProfile } = await admin
        .from("profiles")
        .select("trust_score")
        .eq("id", user.id)
        .maybeSingle();
      newTrustScore = Math.max(0, (buyerProfile?.trust_score ?? 100) - 10);
      await admin
        .from("profiles")
        .update({ trust_score: newTrustScore })
        .eq("id", user.id);
    }
    const [summary] = await summarizeGroupOrders([order], {
      myUserId: user.id,
      withMenus: true,
    });
    return NextResponse.json({
      patungan: summary,
      ...(newTrustScore !== undefined ? { trust_score: newTrustScore } : {}),
    });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}

/** PATCH /api/patungan/[id] -> pedagang tutup/batalkan/selesaikan. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseServerConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Patungan belum tersedia." }, { status: 503 });
  }
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Aksi tidak valid" }, { status: 400 });
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

    const { admin, order } = await loadOrder(id);
    if (!order) return NextResponse.json({ error: "Patungan tidak ditemukan." }, { status: 404 });
    if (order.vendor?.owner_id !== user.id) {
      return NextResponse.json({ error: "Bukan patungan gerobakmu." }, { status: 403 });
    }
    if (["cancelled", "completed", "failed"].includes(order.status)) {
      return NextResponse.json({ error: "Patungan sudah berakhir." }, { status: 400 });
    }

    const { data: members } = await admin
      .from("group_order_members")
      .select("amount")
      .eq("group_order_id", id)
      .eq("status", "joined");
    const count = members?.length ?? 0;
    const total = (members ?? []).reduce((s, m) => s + (m.amount as number), 0);
    const reached = targetReached(order, count, total);

    let status: GroupOrder["status"];
    if (parsed.data.action === "cancel") status = "cancelled";
    else if (parsed.data.action === "complete") {
      if (!reached && order.status !== "reached") {
        return NextResponse.json(
          { error: "Target belum tercapai, patungan belum bisa diselesaikan." },
          { status: 400 }
        );
      }
      status = "completed";
    } else {
      // Tutup pendaftaran lebih awal: nilai dari target saat ini.
      status = reached ? "reached" : "failed";
    }

    const { data: updated, error } = await admin
      .from("group_orders")
      .update({
        status,
        closed_at: status === "reached" && parsed.data.action === "close"
          ? new Date().toISOString()
          : new Date().toISOString(),
        // Menutup lebih awal mengakhiri masa gabung.
        ...(parsed.data.action === "close"
          ? { deadline: new Date().toISOString() }
          : {}),
      })
      .eq("id", id)
      .select("*")
      .single();
    if (error || !updated) {
      return NextResponse.json({ error: "Gagal memperbarui patungan." }, { status: 500 });
    }
    const [summary] = await summarizeGroupOrders([updated as GroupOrder], {
      myUserId: user.id,
      withMembers: true,
    });
    return NextResponse.json({ patungan: summary });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}
