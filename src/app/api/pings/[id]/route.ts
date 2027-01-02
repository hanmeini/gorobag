import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import { sendPushToUser } from "@/lib/web-push";
import type { PingStatus } from "@/types/database";

const updatePingSchema = z.object({
  status: z.enum(["accepted", "rejected", "completed", "expired"]),
  checkin_code: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Kode serah terima harus 4 digit angka.")
    .optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: "Supabase belum dikonfigurasi" },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "ID ping tidak valid" }, { status: 400 });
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

  const parsed = updatePingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Status tujuan tidak valid" },
      { status: 400 }
    );
  }

  const nextStatus: PingStatus = parsed.data.status;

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
      .select("*, vendor:vendors(id, owner_id)")
      .eq("id", id)
      .maybeSingle();

    if (!ping) {
      return NextResponse.json(
        { error: "Panggilan tidak ditemukan" },
        { status: 404 }
      );
    }

    const currentStatus = ping.status as PingStatus;
    const isBuyer = ping.buyer_id === user.id;
    const vendorRelation = ping.vendor as { id: string; owner_id: string } | null;
    const isVendorOwner = vendorRelation?.owner_id === user.id;

    if (!isBuyer && !isVendorOwner) {
      return NextResponse.json(
        { error: "Anda tidak berhak mengubah panggilan ini" },
        { status: 403 }
      );
    }

    let allowed = false;
    let deductTrust = false;

    if (isVendorOwner) {
      if (
        currentStatus === "pending" &&
        (nextStatus === "accepted" || nextStatus === "rejected")
      ) {
        allowed = true;
      } else if (currentStatus === "accepted" && nextStatus === "completed") {
        allowed = true;
      }
    }

    if (isBuyer && nextStatus === "expired") {
      if (currentStatus === "pending") {
        allowed = true;
      } else if (currentStatus === "accepted") {
        allowed = true;
        deductTrust = true;
      }
    }

    if (!allowed) {
      return NextResponse.json(
        {
          error: `Perubahan status dari "${currentStatus}" ke "${nextStatus}" tidak diizinkan.`,
        },
        { status: 400 }
      );
    }

    const updatePayload: { status: PingStatus; verified_at?: string } = {
      status: nextStatus,
    };

    if (
      isVendorOwner &&
      nextStatus === "completed" &&
      parsed.data.checkin_code !== undefined
    ) {
      const storedCode = (ping as { checkin_code?: string | null }).checkin_code;
      if (storedCode && parsed.data.checkin_code !== storedCode) {
        return NextResponse.json(
          {
            error:
              "Kode serah terima tidak cocok. Minta 4 digit kode di layar pembeli.",
          },
          { status: 400 }
        );
      }
      if (storedCode && parsed.data.checkin_code === storedCode) {
        updatePayload.verified_at = new Date().toISOString();
      }
    }

    let { data: updatedPing, error: updateErr } = await supabase
      .from("pings")
      .update(updatePayload)
      .eq("id", id)
      .select(
        "*, vendor:vendors(id, cart_name, category, current_lat, current_lng)"
      )
      .single();

    if (
      updateErr &&
      updatePayload.verified_at &&
      /verified_at/.test(updateErr.message ?? "")
    ) {
      ({ data: updatedPing, error: updateErr } = await supabase
        .from("pings")
        .update({ status: nextStatus })
        .eq("id", id)
        .select(
          "*, vendor:vendors(id, cart_name, category, current_lat, current_lng)"
        )
        .single());
    }

    if (updateErr || !updatedPing) {
      return NextResponse.json(
        { error: "Gagal memperbarui status panggilan" },
        { status: 500 }
      );
    }

    let newTrustScore: number | undefined;
    if (deductTrust && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient();
      const { data: buyerProfile } = await admin
        .from("profiles")
        .select("trust_score")
        .eq("id", ping.buyer_id)
        .maybeSingle();

      const currentScore = buyerProfile?.trust_score ?? 100;
      newTrustScore = Math.max(0, currentScore - 15);

      await admin
        .from("profiles")
        .update({ trust_score: newTrustScore })
        .eq("id", ping.buyer_id);
    }

    // Best-effort background Web Push notification to buyer on status updates
    if (isVendorOwner) {
      const vendorLabel =
        (
          updatedPing.vendor as { cart_name?: string } | null | undefined
        )?.cart_name ?? "Gerobak keliling";
      const copy =
        nextStatus === "accepted"
          ? {
              title: `${vendorLabel} menerima panggilanmu!`,
              body: "Gerobak sedang menuju lokasimu. Pantau rute & kode serah terima di Geroobag.",
            }
          : nextStatus === "completed"
            ? {
                title: `Pesanan di ${vendorLabel} selesai`,
                body: "Terima kasih! Beri ulasan singkat agar pedagang makin laris.",
              }
            : nextStatus === "rejected"
              ? {
                  title: `${vendorLabel} sedang tidak bisa menepi`,
                  body: "Coba pilih gerobak aktif lainnya di sekitar kamu.",
                }
              : null;
      if (copy) {
        void sendPushToUser(ping.buyer_id, {
          ...copy,
          url: "/",
          tag: `ping-${id}`,
        });
      }
    }

    return NextResponse.json({
      ping: updatedPing,
      ...(newTrustScore !== undefined ? { trust_score: newTrustScore } : {}),
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
