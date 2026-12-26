import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

const createGeofenceSchema = z.object({
  category: z.enum([
    "bakso",
    "siomay",
    "mie_ayam",
    "tahu_bulat",
    "minuman",
    "lainnya",
  ]),
  target_lat: z.number().finite().min(-90).max(90),
  target_lng: z.number().finite().min(-180).max(180),
  radius_meters: z.number().int().min(100).max(1500).default(400),
});

export async function GET() {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ alerts: [] });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ alerts: [] });
    }

    const { data, error } = await supabase
      .from("geofence_alerts")
      .select("*")
      .eq("buyer_id", user.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: "Gagal mengambil radar peringatan" },
        { status: 500 }
      );
    }

    return NextResponse.json({ alerts: data ?? [] });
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

  const parsed = createGeofenceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data radar tidak valid", details: parsed.error.flatten() },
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
        { error: "Silakan masuk untuk mengaktifkan Radar Geofence." },
        { status: 401 }
      );
    }

    const { data: alert, error } = await supabase
      .from("geofence_alerts")
      .insert({
        buyer_id: user.id,
        category: parsed.data.category,
        target_lat: parsed.data.target_lat,
        target_lng: parsed.data.target_lng,
        radius_meters: parsed.data.radius_meters,
        is_active: true,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Gagal menyimpan radar peringatan" },
        { status: 500 }
      );
    }

    return NextResponse.json({ alert }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "ID radar tidak valid" }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Belum login" }, { status: 401 });
    }

    const { error } = await supabase
      .from("geofence_alerts")
      .delete()
      .eq("id", id)
      .eq("buyer_id", user.id);

    if (error) {
      return NextResponse.json(
        { error: "Gagal menghapus radar" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
