import { redirect } from "next/navigation";
import VendorDashboard from "@/components/vendor/VendorDashboard";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import type { Ping, Profile, Vendor, VendorMenu } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function VendorPage() {
  if (!isSupabaseServerConfigured()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="max-w-md rounded-3xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#0F172A]">
            Supabase Belum Dikonfigurasi
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Lengkapi file <code>.env.local</code> terlebih dahulu untuk mengakses
            Dashboard Pedagang.
          </p>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/vendor");
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const profile = profileRow as Profile | null;
  if (!profile || profile.role !== "vendor") {
    redirect("/");
  }

  const { data: vendorRow } = await supabase
    .from("vendors")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!vendorRow) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="max-w-md rounded-3xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#0F172A]">
            Gerobak Belum Terdaftar
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Jalankan <code>npm run seed</code> atau buat akun pedagang baru untuk
            menginisialisasi data gerobak.
          </p>
        </div>
      </main>
    );
  }

  const vendor = vendorRow as Vendor;
  const [{ data: menuRows }, { data: activePingRows }] = await Promise.all([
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

  return (
    <VendorDashboard
      initialProfile={profile}
      initialVendor={vendor}
      initialMenus={(menuRows ?? []) as VendorMenu[]}
      initialActivePings={(activePingRows ?? []) as Ping[]}
    />
  );
}
