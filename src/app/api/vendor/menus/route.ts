import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

const createMenuSchema = z.object({
  item_name: z.string().trim().min(2).max(80),
  price: z.number().int().min(0).max(500000),
});

const updateMenuSchema = z
  .object({
    id: z.string().uuid(),
    is_available: z.boolean().optional(),
    item_name: z.string().trim().min(2).max(80).optional(),
    price: z.number().int().min(0).max(500000).optional(),
  })
  .refine(
    (data) =>
      data.is_available !== undefined ||
      data.item_name !== undefined ||
      data.price !== undefined,
    { message: "Harus menyertakan perubahan menu" }
  );

const deleteMenuSchema = z.object({
  id: z.string().uuid(),
});

async function getAuthenticatedVendorId() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Belum login" },
        { status: 401 }
      ),
    };
  }

  const { data: vendor } = await supabase
    .from("vendors")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!vendor) {
    return {
      errorResponse: NextResponse.json(
        { error: "Akses khusus pedagang" },
        { status: 403 }
      ),
    };
  }

  return { supabase, vendorId: vendor.id as string };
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

  const parsed = createMenuSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data menu tidak valid", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const auth = await getAuthenticatedVendorId();
  if ("errorResponse" in auth) return auth.errorResponse;

  const { data: menu, error } = await auth.supabase
    .from("vendor_menus")
    .insert({
      vendor_id: auth.vendorId,
      item_name: parsed.data.item_name,
      price: parsed.data.price,
      is_available: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Gagal menambahkan menu" },
      { status: 500 }
    );
  }

  return NextResponse.json({ menu }, { status: 201 });
}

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

  const parsed = updateMenuSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data pembaruan menu tidak valid" },
      { status: 400 }
    );
  }

  const auth = await getAuthenticatedVendorId();
  if ("errorResponse" in auth) return auth.errorResponse;

  const updates: Record<string, unknown> = {};
  if (parsed.data.is_available !== undefined) {
    updates.is_available = parsed.data.is_available;
  }
  if (parsed.data.item_name !== undefined) {
    updates.item_name = parsed.data.item_name;
  }
  if (parsed.data.price !== undefined) {
    updates.price = parsed.data.price;
  }

  const { data: menu, error } = await auth.supabase
    .from("vendor_menus")
    .update(updates)
    .eq("id", parsed.data.id)
    .eq("vendor_id", auth.vendorId)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Gagal memperbarui menu" },
      { status: 500 }
    );
  }

  return NextResponse.json({ menu });
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = deleteMenuSchema.safeParse({ id: searchParams.get("id") });
  if (!parsed.success) {
    return NextResponse.json({ error: "ID menu tidak valid" }, { status: 400 });
  }

  const auth = await getAuthenticatedVendorId();
  if ("errorResponse" in auth) return auth.errorResponse;

  const { error } = await auth.supabase
    .from("vendor_menus")
    .delete()
    .eq("id", parsed.data.id)
    .eq("vendor_id", auth.vendorId);

  if (error) {
    return NextResponse.json(
      { error: "Gagal menghapus menu" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
