import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

const statusSchema = z
  .object({
    is_online: z.boolean().optional(),
    stock_status: z.enum(["abundant", "low", "sold_out"]).optional(),
  })
  .refine(
    (data) => data.is_online !== undefined || data.stock_status !== undefined,
    { message: "Harus menyertakan is_online atau stock_status" }
  );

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

  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data status tidak valid", details: parsed.error.flatten() },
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

    const updates: Record<string, unknown> = {
      last_seen_at: new Date().toISOString(),
    };
    if (parsed.data.is_online !== undefined) {
      updates.is_online = parsed.data.is_online;
    }
    if (parsed.data.stock_status !== undefined) {
      updates.stock_status = parsed.data.stock_status;
    }

    const { data: vendor, error } = await supabase
      .from("vendors")
      .update(updates)
      .eq("owner_id", user.id)
      .select("*")
      .single();

    if (error || !vendor) {
      return NextResponse.json(
        { error: "Gagal memperbarui status gerobak" },
        { status: 500 }
      );
    }

    // Automatically reject pending pings when vendor goes offline or sells out
    if (
      parsed.data.stock_status === "sold_out" ||
      parsed.data.is_online === false
    ) {
      await supabase
        .from("pings")
        .update({ status: "rejected" })
        .eq("vendor_id", vendor.id)
        .eq("status", "pending");
    }

    return NextResponse.json({ vendor });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
