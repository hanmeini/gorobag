import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

const reviewSchema = z.object({
  ping_id: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  quick_tags: z.array(z.string().trim().min(1).max(40)).max(5).default([]),
});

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

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data ulasan tidak valid", details: parsed.error.flatten() },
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

    const { data: ping } = await supabase
      .from("pings")
      .select("id, buyer_id, vendor_id, status")
      .eq("id", parsed.data.ping_id)
      .maybeSingle();

    if (!ping || ping.buyer_id !== user.id) {
      return NextResponse.json(
        { error: "Pesanan tidak ditemukan" },
        { status: 404 }
      );
    }

    if (ping.status !== "completed") {
      return NextResponse.json(
        { error: "Ulasan hanya bisa diberikan setelah pesanan selesai." },
        { status: 400 }
      );
    }

    const { data: review, error } = await supabase
      .from("reviews")
      .insert({
        ping_id: ping.id,
        vendor_id: ping.vendor_id,
        buyer_id: user.id,
        rating: parsed.data.rating,
        quick_tags: parsed.data.quick_tags,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "Pesanan ini sudah pernah diulas." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Gagal menyimpan ulasan" },
        { status: 500 }
      );
    }

    return NextResponse.json({ review }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
