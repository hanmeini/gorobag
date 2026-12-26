import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

const locationSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

export async function PATCH(request: NextRequest) {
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

  const parsed = locationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Koordinat tidak valid", details: parsed.error.flatten() },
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

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "vendor") {
      return NextResponse.json(
        { error: "Akses khusus pedagang" },
        { status: 403 }
      );
    }

    const { data: vendor, error } = await supabase
      .from("vendors")
      .update({
        current_lat: parsed.data.lat,
        current_lng: parsed.data.lng,
        last_seen_at: new Date().toISOString(),
      })
      .eq("owner_id", user.id)
      .select("*")
      .single();

    if (error || !vendor) {
      return NextResponse.json(
        { error: "Gagal memperbarui lokasi gerobak" },
        { status: 500 }
      );
    }

    return NextResponse.json({ vendor });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
