import { getDistanceMeters } from "@/lib/geo";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  GroupOrder,
  GroupOrderMember,
  GroupOrderSummary,
  VendorMenu,
} from "@/types/database";

/**
 * Helper server patungan titik kumpul.
 * Agregat peserta/total dihitung dengan admin client agar identitas
 * peserta lain tidak terekspos ke pembeli (RLS members hanya
 * mengizinkan slot sendiri / pedagang pemilik).
 */

export function isPatunganTableMissing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /group_orders|group_order_members/.test(error.message ?? "") &&
      /does not exist|not find|schema cache/i.test(error.message ?? "")
  );
}

export function targetReached(
  order: Pick<GroupOrder, "min_participants" | "min_total_amount">,
  participantCount: number,
  totalAmount: number
): boolean {
  return (
    participantCount >= order.min_participants &&
    totalAmount >= order.min_total_amount
  );
}

interface MemberAgg {
  count: number;
  total: number;
  mine: { amount: number; items_json: GroupOrderMember["items_json"] } | null;
  members: GroupOrderMember[];
}

async function aggregateMembers(
  orderIds: string[],
  myUserId: string | null,
  withMembers: boolean
): Promise<Map<string, MemberAgg>> {
  const map = new Map<string, MemberAgg>();
  if (orderIds.length === 0) return map;
  const admin = createAdminClient();
  const { data } = await admin
    .from("group_order_members")
    .select("*")
    .in("group_order_id", orderIds)
    .eq("status", "joined");
  const rows = (data ?? []) as GroupOrderMember[];

  let names = new Map<string, string>();
  if (withMembers && rows.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", [...new Set(rows.map((r) => r.buyer_id))]);
    names = new Map(
      ((profiles ?? []) as { id: string; full_name: string }[]).map((p) => [
        p.id,
        p.full_name,
      ])
    );
  }

  for (const row of rows) {
    const agg = map.get(row.group_order_id) ?? {
      count: 0,
      total: 0,
      mine: null,
      members: [],
    };
    agg.count += 1;
    agg.total += row.amount;
    if (myUserId && row.buyer_id === myUserId) {
      agg.mine = { amount: row.amount, items_json: row.items_json };
    }
    if (withMembers) {
      agg.members.push({ ...row, buyer_name: names.get(row.buyer_id) ?? "Pembeli" });
    }
    map.set(row.group_order_id, agg);
  }
  return map;
}

/**
 * Evaluasi status patungan yang sudah lewat batas waktu:
 * target terpenuhi -> reached, kalau tidak -> failed.
 * Patungan open yang targetnya terpenuhi lebih awal -> reached
 * (tetap bisa gabung sampai deadline / kuota penuh).
 */
export async function refreshGroupOrderStatuses(
  orders: GroupOrder[],
  aggs: Map<string, MemberAgg>
): Promise<GroupOrder[]> {
  const now = Date.now();
  const admin = createAdminClient();
  const updated: GroupOrder[] = [];
  for (const order of orders) {
    const agg = aggs.get(order.id);
    const reached = targetReached(order, agg?.count ?? 0, agg?.total ?? 0);
    let next = order;
    if (order.status === "open" && reached) {
      next = { ...order, status: "reached" };
    } else if (
      (order.status === "open" || order.status === "reached") &&
      new Date(order.deadline).getTime() <= now
    ) {
      next = {
        ...order,
        status: reached ? "reached" : "failed",
        closed_at: order.closed_at ?? new Date().toISOString(),
      };
    }
    if (next.status !== order.status || next.closed_at !== order.closed_at) {
      await admin
        .from("group_orders")
        .update({ status: next.status, closed_at: next.closed_at })
        .eq("id", order.id)
        .in("status", ["open", "reached"]);
    }
    updated.push(next);
  }
  return updated;
}

export async function summarizeGroupOrders(
  orders: GroupOrder[],
  opts: {
    myUserId: string | null;
    buyerLat?: number;
    buyerLng?: number;
    withMembers?: boolean;
    withMenus?: boolean;
  }
): Promise<GroupOrderSummary[]> {
  if (orders.length === 0) return [];
  const admin = createAdminClient();
  const aggs = await aggregateMembers(
    orders.map((o) => o.id),
    opts.myUserId,
    Boolean(opts.withMembers)
  );
  const refreshed = await refreshGroupOrderStatuses(orders, aggs);

  const vendorIds = [...new Set(refreshed.map((o) => o.vendor_id))];
  const { data: vendors } = await admin
    .from("vendors")
    .select("id, cart_name, category")
    .in("id", vendorIds);
  const vendorMap = new Map(
    ((vendors ?? []) as { id: string; cart_name: string; category: GroupOrderSummary["vendor_category"] }[]).map(
      (v) => [v.id, v]
    )
  );

  let menusByVendor = new Map<string, VendorMenu[]>();
  if (opts.withMenus) {
    const { data: menus } = await admin
      .from("vendor_menus")
      .select("*")
      .in("vendor_id", vendorIds)
      .eq("is_available", true);
    menusByVendor = new Map();
    for (const menu of (menus ?? []) as VendorMenu[]) {
      const list = menusByVendor.get(menu.vendor_id) ?? [];
      list.push(menu);
      menusByVendor.set(menu.vendor_id, list);
    }
  }

  return refreshed.map((order) => {
    const agg = aggs.get(order.id);
    const vendor = vendorMap.get(order.vendor_id);
    return {
      ...order,
      vendor_name: vendor?.cart_name ?? "Gerobak Keliling",
      vendor_category: vendor?.category ?? "lainnya",
      participant_count: agg?.count ?? 0,
      total_amount: agg?.total ?? 0,
      distance_meters:
        opts.buyerLat !== undefined && opts.buyerLng !== undefined
          ? getDistanceMeters(opts.buyerLat, opts.buyerLng, order.meeting_lat, order.meeting_lng)
          : null,
      target_reached: targetReached(order, agg?.count ?? 0, agg?.total ?? 0),
      my_membership: agg?.mine ?? null,
      ...(opts.withMenus ? { menus: menusByVendor.get(order.vendor_id) ?? [] } : {}),
      ...(opts.withMembers ? { members: agg?.members ?? [] } : {}),
    };
  });
}
