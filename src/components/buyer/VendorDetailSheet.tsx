"use client";

import { BellRing, MapPin, Star, X } from "lucide-react";
import { CategoryArt } from "@/components/illustrations";
import { formatDistance, formatEta, formatRupiah } from "@/lib/geo";
import {
  CATEGORY_LABELS,
  STOCK_STATUS_META,
  type NearbyVendor,
} from "@/types/database";

interface VendorDetailSheetProps {
  vendor: NearbyVendor;
  onClose: () => void;
  onPingClick: (vendor: NearbyVendor) => void;
  disabledPing?: boolean;
  pingDisabledReason?: string | null;
}

export default function VendorDetailSheet({
  vendor,
  onClose,
  onPingClick,
  disabledPing = false,
  pingDisabledReason = null,
}: VendorDetailSheetProps) {
  const stockMeta = STOCK_STATUS_META[vendor.stock_status];
  const tooFar = vendor.distance_meters > 1000;
  const availableMenus = vendor.menus.filter((m) => m.is_available);

  return (
    <section
      aria-label={`Detail ${vendor.cart_name}`}
      className="fixed inset-x-0 bottom-0 z-30 max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-[#E2E8F0] bg-white shadow-[0_-8px_32px_rgba(15,23,42,0.12)] md:inset-x-auto md:bottom-5 md:left-5 md:w-[390px] md:max-h-[calc(100vh-120px)] md:rounded-3xl md:border md:shadow-xl"
    >
      {/* Hero ilustrasi kategori */}
      <div className="relative h-36 shrink-0">
        <CategoryArt
          category={vendor.category}
          className="absolute inset-0 h-full w-full"
        />
        <div className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-white/80 md:hidden" />
        <span className="absolute bottom-3 left-4 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[#00880F] shadow-sm">
          {CATEGORY_LABELS[vendor.category]}
        </span>
        <span
          className={`absolute bottom-3 right-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold shadow-sm ${stockMeta.textClass}`}
        >
          <span className={`h-2 w-2 rounded-full ${stockMeta.dotClass}`} />
          {stockMeta.label}
        </span>
      </div>

      <div className="px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-4 md:pb-5">

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-black tracking-tight text-[#0F172A]">
            {vendor.cart_name}
          </h2>

          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-medium text-[#475569]">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#00AA13]" />
              {formatDistance(vendor.distance_meters)} dari Anda • tiba {formatEta(vendor.distance_meters)}
            </span>
            {vendor.avg_rating !== null && (
              <span className="inline-flex items-center gap-1 text-[#0F172A]">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {vendor.avg_rating.toFixed(1)}
                <span className="text-[#475569]">
                  ({vendor.review_count})
                </span>
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup detail gerobak"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] transition-colors hover:bg-slate-100 hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {vendor.story_bio && (
        <p className="mt-3 text-sm leading-relaxed text-[#475569]">
          {vendor.story_bio}
        </p>
      )}

      {vendor.top_tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {vendor.top_tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#475569]"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Menu list */}
      <div className="mt-4">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#475569]">
          Daftar Menu ({availableMenus.length})
        </h3>

        {vendor.menus.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm text-[#475569]">
            Belum ada menu yang ditampilkan pedagang.
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E8F0] rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]">
            {vendor.menus.map((menu) => (
              <li
                key={menu.id}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm ${
                  menu.is_available ? "text-[#0F172A]" : "opacity-50 line-through"
                }`}
              >
                <span className="relative block h-11 w-14 shrink-0 overflow-hidden rounded-xl">
                  <CategoryArt
                    category={vendor.category}
                    className="absolute inset-0 h-full w-full"
                  />
                </span>
                <span className="min-w-0 flex-1 font-semibold">{menu.item_name}</span>
                <span className="shrink-0 rounded-full bg-green-50 px-2.5 py-1 text-xs font-extrabold text-[#00880F]">
                  {formatRupiah(menu.price)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Anti-prank radius notice */}
      {tooFar && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          Gerobak berjarak {formatDistance(vendor.distance_meters)} (maksimal 1 km untuk memanggil).
        </div>
      )}

      {pingDisabledReason && !tooFar && (
        <div className="mt-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#475569]">
          {pingDisabledReason}
        </div>
      )}

      <button
        type="button"
        disabled={tooFar || disabledPing}
        onClick={() => onPingClick(vendor)}
        className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#00AA13] px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#00880F] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
      >
        <BellRing className="h-4 w-4" />
        {tooFar ? "Di Luar Radius 1 km" : "Panggil Gerobak"}
      </button>
      </div>
    </section>
  );
}
