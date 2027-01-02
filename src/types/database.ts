export type UserRole = "buyer" | "vendor";

export type VendorCategory =
  | "bakso"
  | "siomay"
  | "mie_ayam"
  | "tahu_bulat"
  | "minuman"
  | "lainnya";

export type StockStatus = "abundant" | "low" | "sold_out";

export type PingStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "completed"
  | "expired";

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  phone: string | null;
  trust_score: number;
  is_demo: boolean;
  created_at: string;
}

export interface Vendor {
  id: string;
  owner_id: string | null;
  cart_name: string;
  category: VendorCategory;
  story_bio: string;
  is_online: boolean;
  stock_status: StockStatus;
  current_lat: number;
  current_lng: number;
  demo_step_index: number;
  last_seen_at: string;
  created_at: string;
}

export interface VendorMenu {
  id: string;
  vendor_id: string;
  item_name: string;
  price: number;
  is_available: boolean;
  created_at: string;
}

export interface PingItem {
  menu_id: string;
  item_name: string;
  price: number;
  qty: number;
}

export interface Ping {
  id: string;
  buyer_id: string;
  vendor_id: string;
  buyer_lat: number;
  buyer_lng: number;
  distance_meters: number;
  items_json: PingItem[];
  estimated_total: number;
  note_preset: string;
  /** Titik temu pembeli (dipisah dari catatan pesanan). */
  meeting_point?: string | null;
  /** Catatan pesanan, mis. "Tidak pakai pedas". */
  order_note?: string | null;
  /** Kode verifikasi 4 digit saat serah terima untuk mencegah ulasan/omzet fiktif. */
  checkin_code?: string | null;
  /** Waktu transaksi diverifikasi dengan kode check-in. */
  verified_at?: string | null;
  status: PingStatus;
  created_at: string;
  updated_at: string;
  vendor?: Pick<
    Vendor,
    "id" | "cart_name" | "category" | "current_lat" | "current_lng"
  >;
  has_review?: boolean;
}

export interface DemandRequest {
  id: string;
  buyer_id: string;
  category: VendorCategory;
  lat: number;
  lng: number;
  created_at: string;
  expires_at: string;
}

export interface GeofenceAlert {
  id: string;
  buyer_id: string;
  category: VendorCategory;
  target_lat: number;
  target_lng: number;
  radius_meters: number;
  is_active: boolean;
  created_at: string;
}

export interface Review {
  id: string;
  ping_id: string;
  vendor_id: string;
  buyer_id: string;
  rating: number;
  quick_tags: string[];
  created_at: string;
}

export interface NearbyVendor extends Vendor {
  distance_meters: number;
  menus: VendorMenu[];
  avg_rating: number | null;
  review_count: number;
  top_tags: string[];
}

export interface DemandPoint {
  lat: number;
  lng: number;
  category: VendorCategory;
  weight: number;
}

export interface DemandHotspot {
  lat: number;
  lng: number;
  label: string;
  category: VendorCategory;
  count: number;
}

export interface VendorAnalytics {
  completed_today: number;
  revenue_today: number;
  avg_rating: number | null;
  review_count: number;
  top_areas: {
    lat: number;
    lng: number;
    label: string;
    orders: number;
    revenue: number;
  }[];
}

export type TimeSlotId = "pagi" | "siang" | "sore" | "malam";

export interface RouteStop {
  order: number;
  id: string;
  label: string;
  lat: number;
  lng: number;
  score: number;
  distance_from_prev_meters: number;
  est_minutes_from_prev: number;
  signals: {
    live_demand: number;
    radar_count: number;
    historical_orders: number;
    competitor_count: number;
    traffic_prior: number;
  };
  reasons: string[];
}

export interface RouteRecommendation {
  time_slot: TimeSlotId;
  time_slot_label: string;
  origin: { lat: number; lng: number; label: string };
  stops: RouteStop[];
  total_distance_meters: number;
  total_est_minutes: number;
  geometry: [number, number][];
  routing_source: "osrm" | "fallback";
  voice_summary: string;
}

export const CATEGORY_LIST: VendorCategory[] = [
  "bakso",
  "siomay",
  "mie_ayam",
  "tahu_bulat",
  "minuman",
  "lainnya",
];

export const CATEGORY_LABELS: Record<VendorCategory, string> = {
  bakso: "Bakso",
  siomay: "Siomay",
  mie_ayam: "Mie Ayam",
  tahu_bulat: "Tahu Bulat",
  minuman: "Minuman",
  lainnya: "Lainnya",
};

export const STOCK_STATUS_META: Record<
  StockStatus,
  {
    label: string;
    shortLabel: string;
    color: string;
    bgClass: string;
    textClass: string;
    dotClass: string;
  }
> = {
  abundant: {
    label: "Masih Banyak",
    shortLabel: "Banyak",
    color: "#10B981",
    bgClass: "bg-emerald-50 border-emerald-200",
    textClass: "text-emerald-700",
    dotClass: "bg-emerald-500",
  },
  low: {
    label: "Tinggal Sedikit",
    shortLabel: "Sedikit",
    color: "#F59E0B",
    bgClass: "bg-amber-50 border-amber-200",
    textClass: "text-amber-700",
    dotClass: "bg-amber-500",
  },
  sold_out: {
    label: "Habis",
    shortLabel: "Habis",
    color: "#EF4444",
    bgClass: "bg-rose-50 border-rose-200",
    textClass: "text-rose-700",
    dotClass: "bg-rose-500",
  },
};

/** Preset titik temu: di mana pembeli menunggu gerobak. */
export const MEETING_POINT_PRESETS = [
  "Tunggu depan gang",
  "Depan pagar biru",
  "Depan minimarket",
  "Di pinggir jalan besar",
] as const;

/** Preset catatan pesanan: bagaimana makanan disiapkan/dibayar. */
export const ORDER_NOTE_PRESETS = [
  "Bungkus pisah kuah",
  "Tidak pakai pedas",
  "Pedas sedang",
  "Bawa uang pas",
] as const;

/** @deprecated Gunakan MEETING_POINT_PRESETS / ORDER_NOTE_PRESETS. */
export const PING_NOTE_PRESETS = [
  ...MEETING_POINT_PRESETS,
  ...ORDER_NOTE_PRESETS,
] as const;

/** Pisahkan note_preset lama menjadi titik temu + catatan pesanan. */
export function splitPingNote(ping: {
  note_preset: string;
  meeting_point?: string | null;
  order_note?: string | null;
}): { meetingPoint: string; orderNote: string | null } {
  if (ping.meeting_point) {
    return { meetingPoint: ping.meeting_point, orderNote: ping.order_note ?? null };
  }
  const note = ping.note_preset ?? "";
  // Format gabungan baru: "Titik temu: X. Catatan: Y"
  const combined = note.match(/^Titik temu: (.+?)(?:\. Catatan: (.+))?$/);
  if (combined) {
    return { meetingPoint: combined[1], orderNote: combined[2] ?? null };
  }
  if ((ORDER_NOTE_PRESETS as readonly string[]).includes(note)) {
    return { meetingPoint: "lokasi kamu", orderNote: note };
  }
  return { meetingPoint: note || "lokasi kamu", orderNote: null };
}

// ---- Patungan titik kumpul (group order) ----
export type GroupOrderStatus =
  | "open"
  | "reached"
  | "failed"
  | "cancelled"
  | "completed";

export interface GroupOrder {
  id: string;
  vendor_id: string;
  title: string;
  meeting_point: string;
  meeting_lat: number;
  meeting_lng: number;
  min_participants: number;
  max_participants: number;
  min_total_amount: number;
  deadline: string;
  status: GroupOrderStatus;
  created_at: string;
  closed_at: string | null;
}

export interface GroupOrderMember {
  id: string;
  group_order_id: string;
  buyer_id: string;
  items_json: PingItem[];
  amount: number;
  status: "joined" | "cancelled";
  created_at: string;
  buyer_name?: string;
}

/** Patungan + agregat aman untuk ditampilkan ke pembeli/pedagang. */
export interface GroupOrderSummary extends GroupOrder {
  vendor_name: string;
  vendor_category: VendorCategory;
  participant_count: number;
  total_amount: number;
  distance_meters: number | null;
  target_reached: boolean;
  my_membership: { amount: number; items_json: PingItem[] } | null;
  menus?: VendorMenu[];
  members?: GroupOrderMember[];
}

export const GROUP_ORDER_STATUS_LABELS: Record<GroupOrderStatus, string> = {
  open: "Sedang patungan",
  reached: "Target tercapai",
  failed: "Tidak tercapai",
  cancelled: "Dibatalkan pedagang",
  completed: "Selesai",
};

export interface TrafficZoneRecord {
  id: string;
  city: string;
  label: string;
  lat: number;
  lng: number;
  prior_pagi: number;
  prior_siang: number;
  prior_sore: number;
  prior_malam: number;
  context_note: string;
  is_active: boolean;
}

export const REVIEW_QUICK_TAGS = [
  "Enak & hangat",
  "Porsi pas",
  "Cepat datang",
  "Ramah",
  "Harga terjangkau",
] as const;
