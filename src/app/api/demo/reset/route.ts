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
    const startWaypoint = DEMO_VENDOR_WAYPOINTS[0];

    // Find demo vendor & demo buyer
    const { data: demoProfiles } = await admin
      .from("profiles")
      .select("id, role")
      .eq("is_demo", true);

    const demoVendorProfile = (demoProfiles ?? []).find(
      (p) => p.role === "vendor"
    );
    const demoBuyerProfile = (demoProfiles ?? []).find(
      (p) => p.role === "buyer"
    );

    if (!demoVendorProfile) {
      return NextResponse.json(
        { error: "Gerobak demo tidak ditemukan. Jalankan npm run seed." },
        { status: 404 }
      );
    }

    const { data: demoVendor } = await admin
      .from("vendors")
      .select("id")
      .eq("owner_id", demoVendorProfile.id)
      .maybeSingle();

    if (!demoVendor) {
      return NextResponse.json(
        { error: "Data gerobak demo tidak ditemukan." },
        { status: 404 }
      );
    }

    // Reset vendor position & clear active demo pings
    const { data: updatedVendor, error: updateErr } = await admin
      .from("vendors")
      .update({
        demo_step_index: 0,
        current_lat: startWaypoint.lat,
        current_lng: startWaypoint.lng,
        is_online: true,
        stock_status: "abundant",
        last_seen_at: new Date().toISOString(),
      })
      .eq("id", demoVendor.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json(
        { error: "Gagal mereset gerobak demo" },
        { status: 500 }
      );
    }

    await admin
      .from("pings")
      .update({ status: "expired" })
      .eq("vendor_id", demoVendor.id)
      .in("status", ["pending", "accepted"]);

    if (demoBuyerProfile) {
      await admin
        .from("profiles")
        .update({ trust_score: 100 })
        .eq("id", demoBuyerProfile.id);
    }

    return NextResponse.json({
      vendor: updatedVendor,
      step: 0,
      waypoint: startWaypoint,
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
