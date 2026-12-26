import { NextResponse } from "next/server";
import { DEMO_VENDOR_WAYPOINTS } from "@/lib/geo";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

export async function POST() {
  if (!isSupabaseServerConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Supabase admin belum dikonfigurasi" },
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
      .select("is_demo")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile?.is_demo) {
      return NextResponse.json(
        { error: "Fitur ini hanya untuk Akun Demo Juri." },
        { status: 403 }
      );
    }

    const admin = createAdminClient();

    // Find the demo vendor ("Bakso Pak Budi")
    const { data: demoVendorProfile } = await admin
      .from("profiles")
      .select("id")
      .eq("role", "vendor")
      .eq("is_demo", true)
      .limit(1)
      .maybeSingle();

    if (!demoVendorProfile) {
      return NextResponse.json(
        { error: "Gerobak demo tidak ditemukan. Jalankan npm run seed." },
        { status: 404 }
      );
    }

    const { data: demoVendor } = await admin
      .from("vendors")
      .select("id, demo_step_index")
      .eq("owner_id", demoVendorProfile.id)
      .maybeSingle();

    if (!demoVendor) {
      return NextResponse.json(
        { error: "Data gerobak demo tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextStep =
      (Number(demoVendor.demo_step_index ?? 0) + 1) %
      DEMO_VENDOR_WAYPOINTS.length;
    const waypoint = DEMO_VENDOR_WAYPOINTS[nextStep];

    const { data: updatedVendor, error: updateErr } = await admin
      .from("vendors")
      .update({
        demo_step_index: nextStep,
        current_lat: waypoint.lat,
        current_lng: waypoint.lng,
        is_online: true,
        stock_status: "abundant",
        last_seen_at: new Date().toISOString(),
      })
      .eq("id", demoVendor.id)
      .select("*")
      .single();

    if (updateErr || !updatedVendor) {
      return NextResponse.json(
        { error: "Gagal menggerakkan gerobak demo" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      vendor: updatedVendor,
      step: nextStep,
      waypoint,
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
