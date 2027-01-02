import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPatunganTableMissing, summarizeGroupOrders } from "@/lib/patungan";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { GroupOrder } from "@/types/database";

const createSchema = z
  .object({
    meeting_point: z.string().trim().min(3).max(120),
    meeting_lat: z.number().finite().min(-90).max(90).optional(),
    meeting_lng: z.number().finite().min(-180).max(180).optional(),
    min_participants: z.number().int().min(2).max(20).default(3),
    max_participants: z.number().int().min(2).max(50).default(20),
    min_total_amount: z.number().int().min(0).max(1_000_000).default(0),
    duration_minutes: z.number().int().min(15).max(360).default(60),
    title: z.string().trim().max(80).default(""),
  })
  .refine((v) => v.max_participants >= v.min_participants, {
    message: "Kuota maksimal harus >= target peserta",
  });

const NOT_READY =
  "Fitur patungan belum diaktifkan di database. Jalankan migrasi supabase/migrations/20270102_patungan.sql di Supabase SQL Editor.";

/**
 * GET /api/patungan?lat=&lng=  -> patungan aktif di sekitar pembeli
 * GET /api/patungan?mine=vendor -> patungan milik pedagang + peserta
 */
export async function GET(request: NextRequest) {
  if (!isSupabaseServerConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ patungan: [], available: false });
  }
  const { searchParams } = new URL(request.url);
  const mine = searchParams.get("mine");
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (mine === "vendor") {
      if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
      const { data: vendor } = await supabase
        .from("vendors")
        .select("id")
        .eq("owner_id", user.id)
        .maybeSingle();
      if (!vendor) return NextResponse.json({ patungan: [], available: true });
      const { data, error } = await supabase
        .from("group_orders")
        .select("*")
        .eq("vendor_id", vendor.id)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) {
        if (isPatunganTableMissing(error)) {
          return NextResponse.json({ patungan: [], available: false, error: NOT_READY });
        }
        return NextResponse.json({ error: "Gagal memuat patungan" }, { status: 500 });
      }
      const patungan = await summarizeGroupOrders((data ?? []) as GroupOrder[], {
        myUserId: user.id,
        withMembers: true,
      });
      return NextResponse.json({ patungan, available: true });
    }

    const { data, error } = await supabase
      .from("group_orders")
      .select("*")
      .in("status", ["open", "reached"])
      .order("deadline", { ascending: true })
      .limit(30);
    if (error) {
      if (isPatunganTableMissing(error)) {
        return NextResponse.json({ patungan: [], available: false });
      }
      return NextResponse.json({ error: "Gagal memuat patungan" }, { status: 500 });
    }
    let patungan = await summarizeGroupOrders((data ?? []) as GroupOrder[], {
      myUserId: user?.id ?? null,
      buyerLat: hasCoords ? lat : undefined,
      buyerLng: hasCoords ? lng : undefined,
      withMenus: true,
    });
    // Sembunyikan yang baru saja dinyatakan gagal/kedaluwarsa.
    patungan = patungan.filter(
      (p) =>
        (p.status === "open" || p.status === "reached") &&
        // Patungan tercapai yang deadline-nya lewat hanya tetap
        // tampil untuk pesertanya sendiri (menunggu pedagang datang).
        (new Date(p.deadline).getTime() > Date.now() || p.my_membership)
    );
    if (hasCoords) {
      patungan = patungan
        .filter((p) => (p.distance_meters ?? Infinity) <= 2000)
        .sort((a, b) => (a.distance_meters ?? 0) - (b.distance_meters ?? 0));
    }
    return NextResponse.json({ patungan, available: true });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}

/** POST /api/patungan -> pedagang membuka patungan titik kumpul. */
export async function POST(request: NextRequest) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ error: "Supabase belum dikonfigurasi" }, { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data patungan tidak valid", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
    }
    const { data: vendor } = await supabase
      .from("vendors")
      .select("id, is_online, stock_status, current_lat, current_lng")
      .eq("owner_id", user.id)
      .maybeSingle();
    if (!vendor) {
      return NextResponse.json(
        { error: "Hanya pedagang yang bisa membuka patungan." },
        { status: 403 }
      );
    }
    if (!vendor.is_online || vendor.stock_status === "sold_out") {
      return NextResponse.json(
        { error: "Nyalakan status keliling dan pastikan stok tidak habis dulu ya." },
        { status: 400 }
      );
    }

    const deadline = new Date(
      Date.now() + parsed.data.duration_minutes * 60_000
    ).toISOString();
    const { data: created, error } = await supabase
      .from("group_orders")
      .insert({
        vendor_id: vendor.id,
        title: parsed.data.title,
        meeting_point: parsed.data.meeting_point,
        meeting_lat: parsed.data.meeting_lat ?? vendor.current_lat,
        meeting_lng: parsed.data.meeting_lng ?? vendor.current_lng,
        min_participants: parsed.data.min_participants,
        max_participants: parsed.data.max_participants,
        min_total_amount: parsed.data.min_total_amount,
        deadline,
        status: "open",
      })
      .select("*")
      .single();
    if (error || !created) {
      if (isPatunganTableMissing(error)) {
        return NextResponse.json({ error: NOT_READY }, { status: 503 });
      }
      if (error?.code === "23505") {
        return NextResponse.json(
          { error: "Kamu masih punya patungan aktif. Tutup dulu sebelum buka baru." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: "Gagal membuka patungan." }, { status: 500 });
    }
    const [summary] = await summarizeGroupOrders([created as GroupOrder], {
      myUserId: user.id,
      withMembers: true,
    });
    return NextResponse.json({ patungan: summary }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}
