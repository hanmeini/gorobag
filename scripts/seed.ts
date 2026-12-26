import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { createClient } from "@supabase/supabase-js";
import { DEMO_BUYER_LOCATION, DEMO_VENDOR_WAYPOINTS } from "../src/lib/geo";
import type { VendorCategory } from "../src/types/database";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

const DEMO_PASSWORD = "DemoJuri2027!";

interface SeedVendorSpec {
  email: string;
  password: string;
  fullName: string;
  isDemo: boolean;
  cartName: string;
  category: VendorCategory;
  storyBio: string;
  lat: number;
  lng: number;
  menus: { item_name: string; price: number }[];
}

const VENDOR_SPECS: SeedVendorSpec[] = [
  {
    email: "demo.pedagang@tengteng.id",
    password: DEMO_PASSWORD,
    fullName: "Pak Budi",
    isDemo: true,
    cartName: "Bakso Pak Budi",
    category: "bakso",
    storyBio:
      "Berjualan sejak 2012 di rute Imam Bonjol – Tugu Muda – Pandanaran. Kaldu sapi asli dimasak subuh tanpa pengawet.",
    lat: DEMO_VENDOR_WAYPOINTS[0].lat,
    lng: DEMO_VENDOR_WAYPOINTS[0].lng,
    menus: [
      { item_name: "Bakso Urat Komplit", price: 15000 },
      { item_name: "Bakso Halus Biasa", price: 12000 },
      { item_name: "Bakso Telur Jumbo", price: 18000 },
      { item_name: "Es Teh Manis", price: 4000 },
    ],
  },
  {
    email: "siomay.kangasep@tengteng.id",
    password: DEMO_PASSWORD,
    fullName: "Kang Asep",
    isDemo: false,
    cartName: "Siomay Kang Asep",
    category: "siomay",
    storyBio:
      "Siomay ikan tenggiri Bandung keliling area Simpang Lima dan Pleburan. Bumbu kacang sangrai hangat.",
    lat: -6.9896,
    lng: 110.4227,
    menus: [
      { item_name: "Siomay Komplit", price: 14000 },
      { item_name: "Batagor Crispy", price: 13000 },
      { item_name: "Siomay Telur + Tahu", price: 15000 },
      { item_name: "Es Jeruk Peras", price: 5000 },
    ],
  },
  {
    email: "mieayam.masjoko@tengteng.id",
    password: DEMO_PASSWORD,
    fullName: "Mas Joko",
    isDemo: false,
    cartName: "Mie Ayam Mas Joko",
    category: "mie_ayam",
    storyBio:
      "Mie kenyal buatan sendiri dengan topping ayam kecap manis gurih di sekitar Jl. Pemuda.",
    lat: -6.9794,
    lng: 110.4153,
    menus: [
      { item_name: "Mie Ayam Original", price: 12000 },
      { item_name: "Mie Ayam Bakso", price: 16000 },
      { item_name: "Mie Ayam Ceker", price: 15000 },
      { item_name: "Pangsit Rebus (3 pcs)", price: 5000 },
    ],
  },
  {
    email: "tahubulat.mangujang@tengteng.id",
    password: DEMO_PASSWORD,
    fullName: "Mang Ujang",
    isDemo: false,
    cartName: "Tahu Bulat Mang Ujang",
    category: "tahu_bulat",
    storyBio:
      "Digoreng dadakan hangat-hangat di rute Sekaran dan Tembalang setiap sore hingga malam.",
    lat: -7.0505,
    lng: 110.439,
    menus: [
      { item_name: "Tahu Bulat (10 pcs)", price: 5000 },
      { item_name: "Sotong Gurih (5 pcs)", price: 5000 },
      { item_name: "Paket Campur Pedas", price: 10000 },
    ],
  },
];

async function ensureAuthUser(options: {
  email: string;
  password: string;
  fullName: string;
  role: "buyer" | "vendor";
  isDemo: boolean;
  cartName?: string;
  category?: VendorCategory;
}): Promise<string> {
  const { data: listData, error: listErr } =
    await supabase.auth.admin.listUsers({ perPage: 200 });

  if (listErr) {
    throw listErr;
  }

  const existing = listData.users.find(
    (u) => u.email?.toLowerCase() === options.email.toLowerCase()
  );

  const userMetadata = {
    full_name: options.fullName,
    role: options.role,
    is_demo: options.isDemo,
    ...(options.role === "vendor"
      ? { cart_name: options.cartName, category: options.category }
      : {}),
  };

  if (existing) {
    const { error: updateErr } = await supabase.auth.admin.updateUserById(
      existing.id,
      {
        password: options.password,
        email_confirm: true,
        user_metadata: userMetadata,
      }
    );
    if (updateErr) throw updateErr;
    return existing.id;
  }

  const { data: created, error: createErr } =
    await supabase.auth.admin.createUser({
      email: options.email,
      password: options.password,
      email_confirm: true,
      user_metadata: userMetadata,
    });

  if (createErr || !created.user) {
    throw createErr ?? new Error(`Failed creating user ${options.email}`);
  }

  return created.user.id;
}

async function seed() {
  console.log("Seeding TengTeng Semarang data...");

  // 1. Demo Buyer
  const demoBuyerId = await ensureAuthUser({
    email: "demo.pembeli@tengteng.id",
    password: DEMO_PASSWORD,
    fullName: "Juri Pembeli",
    role: "buyer",
    isDemo: true,
  });

  await supabase.from("profiles").upsert(
    {
      id: demoBuyerId,
      full_name: "Juri Pembeli",
      role: "buyer",
      trust_score: 100,
      is_demo: true,
    },
    { onConflict: "id" }
  );

  console.log("  ✓ Demo buyer ready:", "demo.pembeli@tengteng.id");

  // 2. Vendors + Menus
  let demoVendorId: string | null = null;
  let demoVendorMenus: { id: string; item_name: string; price: number }[] = [];

  for (const spec of VENDOR_SPECS) {
    const userId = await ensureAuthUser({
      email: spec.email,
      password: spec.password,
      fullName: spec.fullName,
      role: "vendor",
      isDemo: spec.isDemo,
      cartName: spec.cartName,
      category: spec.category,
    });

    await supabase.from("profiles").upsert(
      {
        id: userId,
        full_name: spec.fullName,
        role: "vendor",
        trust_score: 100,
        is_demo: spec.isDemo,
      },
      { onConflict: "id" }
    );

    const { data: vendorRow, error: vendorErr } = await supabase
      .from("vendors")
      .upsert(
        {
          owner_id: userId,
          cart_name: spec.cartName,
          category: spec.category,
          story_bio: spec.storyBio,
          is_online: true,
          stock_status: "abundant",
          current_lat: spec.lat,
          current_lng: spec.lng,
          demo_step_index: 0,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "owner_id" }
      )
      .select("id")
      .single();

    if (vendorErr || !vendorRow) {
      throw vendorErr ?? new Error(`Failed upserting vendor ${spec.cartName}`);
    }

    const vendorId = vendorRow.id as string;

    const { data: existingMenus } = await supabase
      .from("vendor_menus")
      .select("id, item_name, price")
      .eq("vendor_id", vendorId);

    let currentMenus = existingMenus ?? [];
    if (currentMenus.length === 0) {
      const { data: insertedMenus, error: menuErr } = await supabase
        .from("vendor_menus")
        .insert(
          spec.menus.map((m) => ({
            vendor_id: vendorId,
            item_name: m.item_name,
            price: m.price,
            is_available: true,
          }))
        )
        .select("id, item_name, price");

      if (menuErr) throw menuErr;
      currentMenus = insertedMenus ?? [];
    }

    if (spec.isDemo) {
      demoVendorId = vendorId;
      demoVendorMenus = currentMenus;
    }

    console.log(`  ✓ Vendor ready: ${spec.cartName} (${currentMenus.length} menu)`);
  }

  // 3. Active Demand Requests (5 points in Pandanaran & Pleburan)
  const { count: demandCount } = await supabase
    .from("demand_requests")
    .select("*", { count: "exact", head: true })
    .gt("expires_at", new Date().toISOString());

  if ((demandCount ?? 0) < 5) {
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const demandPoints = [
      { category: "bakso", lat: -6.9854, lng: 110.4138 },
      { category: "bakso", lat: -6.9851, lng: 110.4142 },
      { category: "siomay", lat: -6.9939, lng: 110.4201 },
      { category: "mie_ayam", lat: -6.9845, lng: 110.4119 },
      { category: "bakso", lat: -6.9946, lng: 110.421 },
    ];

    const { error: demandErr } = await supabase
      .from("demand_requests")
      .insert(
        demandPoints.map((pt) => ({
          buyer_id: demoBuyerId,
          category: pt.category,
          lat: pt.lat,
          lng: pt.lng,
          expires_at: expiresAt,
        }))
      );

    if (demandErr) throw demandErr;
    console.log("  ✓ 5 active demand requests seeded");
  } else {
    console.log("  ✓ Active demand requests already exist");
  }

  // 4. Default Geofence Radar Alert for Demo Buyer (Bakso, 400m at Pandanaran)
  const { count: alertCount } = await supabase
    .from("geofence_alerts")
    .select("*", { count: "exact", head: true })
    .eq("buyer_id", demoBuyerId);

  if ((alertCount ?? 0) === 0) {
    const { error: alertErr } = await supabase.from("geofence_alerts").insert({
      buyer_id: demoBuyerId,
      category: "bakso",
      target_lat: DEMO_BUYER_LOCATION.lat,
      target_lng: DEMO_BUYER_LOCATION.lng,
      radius_meters: 400,
      is_active: true,
    });
    if (alertErr) throw alertErr;
    console.log("  ✓ Default 400m geofence radar alert seeded for demo buyer");
  }

  // 5. Completed Pings + Reviews for Bakso Pak Budi
  if (demoVendorId && demoVendorMenus.length > 0) {
    const { count: completedCount } = await supabase
      .from("pings")
      .select("*", { count: "exact", head: true })
      .eq("vendor_id", demoVendorId)
      .eq("status", "completed");

    if ((completedCount ?? 0) < 2) {
      const m1 = demoVendorMenus[0];
      const m2 = demoVendorMenus[1] ?? demoVendorMenus[0];

      const samplePings = [
        {
          buyer_lat: -6.9852,
          buyer_lng: 110.4135,
          distance_meters: 150,
          items_json: [
            {
              menu_id: m1.id,
              item_name: m1.item_name,
              price: m1.price,
              qty: 2,
            },
          ],
          estimated_total: m1.price * 2,
          note_preset: "Tunggu depan gang",
          rating: 5,
          quick_tags: ["Enak & hangat", "Cepat datang"],
        },
        {
          buyer_lat: -6.9841,
          buyer_lng: 110.4106,
          distance_meters: 95,
          items_json: [
            {
              menu_id: m1.id,
              item_name: m1.item_name,
              price: m1.price,
              qty: 1,
            },
            {
              menu_id: m2.id,
              item_name: m2.item_name,
              price: m2.price,
              qty: 1,
            },
          ],
          estimated_total: m1.price + m2.price,
          note_preset: "Bungkus pisah kuah",
          rating: 5,
          quick_tags: ["Porsi pas", "Ramah"],
        },
      ];

      for (const p of samplePings) {
        const { data: insertedPing, error: pingErr } = await supabase
          .from("pings")
          .insert({
            buyer_id: demoBuyerId,
            vendor_id: demoVendorId,
            buyer_lat: p.buyer_lat,
            buyer_lng: p.buyer_lng,
            distance_meters: p.distance_meters,
            items_json: p.items_json,
            estimated_total: p.estimated_total,
            note_preset: p.note_preset,
            status: "completed",
          })
          .select("id")
          .single();

        if (pingErr || !insertedPing) throw pingErr;

        const { error: revErr } = await supabase.from("reviews").insert({
          ping_id: insertedPing.id,
          vendor_id: demoVendorId,
          buyer_id: demoBuyerId,
          rating: p.rating,
          quick_tags: p.quick_tags,
        });

        if (revErr) throw revErr;
      }

      console.log("  ✓ 2 completed pings & reviews seeded for Bakso Pak Budi");
    } else {
      console.log("  ✓ Completed pings & reviews already exist");
    }
  }

  console.log("Seed complete!");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
