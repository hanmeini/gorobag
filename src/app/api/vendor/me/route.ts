import { NextResponse } from "next/server";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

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

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "vendor") {
      return NextResponse.json(
        { error: "Akses khusus pedagang" },
        { status: 403 }
      );
    }

    const { data: vendor } = await supabase
      .from("vendors")
      .select("*")
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!vendor) {
      return NextResponse.json(
        { error: "Data gerobak tidak ditemukan" },
        { status: 404 }
      );
    }

    const [{ data: menus }, { data: activePings }] = await Promise.all([
      supabase
        .from("vendor_menus")
        .select("*")
        .eq("vendor_id", vendor.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("pings")
        .select("*")
        .eq("vendor_id", vendor.id)
        .in("status", ["pending", "accepted"])
        .order("created_at", { ascending: false }),
    ]);

    return NextResponse.json({
      profile,
      vendor,
      menus: menus ?? [],
      active_pings: activePings ?? [],
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat data pedagang" },
      { status: 500 }
    );
  }
}
